import { DitherAlgorithm, FrameBlendMode, ShaderParams, ColorMode } from '../types/shader';
import { GlyphAtlasResult } from './glyphAtlas';
import { hexToRgbNorm } from './timelineUtils';

const VERTEX_SHADER_SRC = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// Pass 1: Temporal Frame-Blending accumulation pass (ping-pong FBO)
const BLEND_FRAGMENT_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_currentFrame;
uniform sampler2D u_prevAccum;
uniform int u_blendMode;     // 0=off, 1=mix, 2=trails, 3=shutter
uniform float u_blendAmount; // 0..0.96
uniform float u_motionSmooth;
uniform float u_hasHistory;

void main() {
  // Flip Y when sampling DOM canvas/video source
  vec2 srcUv = vec2(v_uv.x, 1.0 - v_uv.y);
  vec4 curr = texture(u_currentFrame, srcUv);

  if (u_blendMode == 0 || u_hasHistory < 0.5 || u_blendAmount <= 0.001) {
    outColor = curr;
    return;
  }

  vec4 prev = texture(u_prevAccum, v_uv);

  if (u_blendMode == 1) {
    // Frame Mix: smooth exponential temporal blend
    float keep = clamp(u_blendAmount, 0.0, 0.96);
    outColor = mix(curr, prev, keep);
  } else if (u_blendMode == 2) {
    // Optical Motion Trails: bright highlight persistence with smooth decay
    float decay = clamp(u_blendAmount, 0.0, 0.96);
    vec3 decayedPrev = prev.rgb * decay;
    vec3 trail = max(curr.rgb, decayedPrev);
    vec3 blended = mix(trail, mix(curr.rgb, prev.rgb, decay * 0.65), u_motionSmooth * 0.45);
    outColor = vec4(blended, 1.0);
  } else {
    // Shutter Averaging: motion-adaptive multi-frame smoothing
    float diff = length(curr.rgb - prev.rgb);
    float adaptiveWeight = clamp(u_blendAmount * (1.0 - diff * (0.55 - u_motionSmooth * 0.4)), 0.0, 0.94);
    outColor = mix(curr, prev, adaptiveWeight);
  }
}
`;

// Pass 2: Hardware-accelerated ASCII Typography Dithering Shader
export const ASCII_FRAGMENT_SRC = `#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 outColor;

uniform sampler2D u_sourceTex;
uniform sampler2D u_glyphAtlas;

uniform vec2 u_resolution;
uniform float u_density;
uniform float u_cellAspect;
uniform float u_glyphScale;
uniform float u_cellJitter;
uniform float u_glyphCount;

uniform float u_thresholdLow;
uniform float u_thresholdHigh;
uniform float u_gamma;
uniform float u_brightness;
uniform float u_contrast;

uniform int u_ditherMode;      // 0=none,1=bayer2,2=bayer4,3=bayer8,4=ign,5=halftone,6=sobel
uniform float u_ditherStrength;
uniform float u_ditherScale;
uniform float u_edgeSensitivity;

uniform int u_colorMode;       // 0=monochrome,1=source,2=duotone,3=tint_source
uniform vec3 u_fgColor;
uniform vec3 u_bgColor;
uniform vec3 u_duotoneShadow;
uniform vec3 u_duotoneHighlight;
uniform float u_sourceMix;
uniform float u_transparentBg;
uniform float u_scanlines;

uniform float u_splitPos;      // -1 = disabled, 0..1 = split wipe position
uniform float u_time;

float getLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Recursive exact Bayer matrix helper (returns 0..1)
float bayer2(vec2 a) {
  a = floor(a);
  return fract(a.x * 0.5 + a.y * a.y * 0.75);
}

float bayer4(vec2 a) {
  return bayer2(0.5 * a) * 0.25 + bayer2(a);
}

float bayer8(vec2 a) {
  return bayer4(0.5 * a) * 0.25 + bayer2(a);
}

// Interleaved Gradient Noise (Jorge Jimenez)
float interleavedGradientNoise(vec2 p) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(p, magic.xy)));
}

void main() {
  // Split-screen original footage comparison
  if (u_splitPos >= 0.0 && v_uv.x < u_splitPos) {
    vec3 orig = texture(u_sourceTex, v_uv).rgb;
    outColor = vec4(orig, 1.0);
    return;
  }

  // Compute aspect-correct character cell grid
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  float cols = max(12.0, u_density);
  float rows = max(8.0, cols / (aspect * max(0.3, u_cellAspect)));
  vec2 gridDims = vec2(cols, rows);

  vec2 gridPos = v_uv * gridDims;
  vec2 cellIdx = floor(gridPos);
  vec2 localUv = fract(gridPos);

  // Optional subtle organic cell jitter
  if (u_cellJitter > 0.001) {
    float jx = (hash21(cellIdx + floor(u_time * 12.0) * 0.07) - 0.5) * 0.22 * u_cellJitter;
    float jy = (hash21(cellIdx.yx + 17.3 + floor(u_time * 12.0) * 0.07) - 0.5) * 0.22 * u_cellJitter;
    localUv = localUv + vec2(jx, jy);
  }

  vec2 cellCenterUv = (cellIdx + 0.5) / gridDims;
  vec2 texelStep = (1.0 / gridDims) * 0.34;

  // 3x3 box-filtered sample per character cell to eliminate shimmer/aliasing
  vec3 c00 = texture(u_sourceTex, clamp(cellCenterUv + vec2(-texelStep.x, -texelStep.y), 0.0, 1.0)).rgb;
  vec3 c10 = texture(u_sourceTex, clamp(cellCenterUv + vec2(0.0, -texelStep.y), 0.0, 1.0)).rgb;
  vec3 c20 = texture(u_sourceTex, clamp(cellCenterUv + vec2(texelStep.x, -texelStep.y), 0.0, 1.0)).rgb;
  vec3 c01 = texture(u_sourceTex, clamp(cellCenterUv + vec2(-texelStep.x, 0.0), 0.0, 1.0)).rgb;
  vec3 c11 = texture(u_sourceTex, clamp(cellCenterUv, 0.0, 1.0)).rgb;
  vec3 c21 = texture(u_sourceTex, clamp(cellCenterUv + vec2(texelStep.x, 0.0), 0.0, 1.0)).rgb;
  vec3 c02 = texture(u_sourceTex, clamp(cellCenterUv + vec2(-texelStep.x, texelStep.y), 0.0, 1.0)).rgb;
  vec3 c12 = texture(u_sourceTex, clamp(cellCenterUv + vec2(0.0, texelStep.y), 0.0, 1.0)).rgb;
  vec3 c22 = texture(u_sourceTex, clamp(cellCenterUv + vec2(texelStep.x, texelStep.y), 0.0, 1.0)).rgb;

  vec3 cellColor = (c00 + c10 + c20 + c01 + c11 * 2.0 + c21 + c02 + c12 + c22) / 10.0;

  // Raw luminance
  float rawLuma = getLuma(cellColor);

  // Brightness, contrast, gamma shaping
  float luma = (rawLuma - 0.5) * u_contrast + 0.5 + u_brightness;
  luma = clamp(luma, 0.0, 1.0);
  luma = pow(luma, 1.0 / max(0.05, u_gamma));

  // Brightness threshold window remapping
  float tSpan = max(0.02, u_thresholdHigh - u_thresholdLow);
  luma = clamp((luma - u_thresholdLow) / tSpan, 0.0, 1.0);

  // Compute dither offset (-0.5 .. +0.5)
  float ditherThreshold = 0.5;
  vec2 dCoord = floor(cellIdx / max(1.0, u_ditherScale));

  if (u_ditherMode == 1) {
    ditherThreshold = bayer2(dCoord);
  } else if (u_ditherMode == 2) {
    ditherThreshold = bayer4(dCoord);
  } else if (u_ditherMode == 3) {
    ditherThreshold = bayer8(dCoord);
  } else if (u_ditherMode == 4) {
    ditherThreshold = interleavedGradientNoise(dCoord + fract(u_time * 0.001));
  } else if (u_ditherMode == 5) {
    // Radial Halftone cluster screen
    vec2 hCell = fract(dCoord * 0.25) - 0.5;
    ditherThreshold = clamp(length(hCell) * 1.42, 0.0, 1.0);
  } else if (u_ditherMode == 6) {
    // Edge-Aware Sobel gradient boost + Bayer 4x4 interior dithering
    float l00 = getLuma(c00);
    float l10 = getLuma(c10);
    float l20 = getLuma(c20);
    float l01 = getLuma(c01);
    float l21 = getLuma(c21);
    float l02 = getLuma(c02);
    float l12 = getLuma(c12);
    float l22 = getLuma(c22);
    float gx = -l00 - 2.0 * l01 - l02 + l20 + 2.0 * l21 + l22;
    float gy = -l00 - 2.0 * l10 - l20 + l02 + 2.0 * l12 + l22;
    float edgeMag = clamp(length(vec2(gx, gy)) * 1.85, 0.0, 1.0);
    luma = clamp(mix(luma, max(luma, edgeMag), u_edgeSensitivity), 0.0, 1.0);
    ditherThreshold = bayer4(dCoord);
  }

  float levels = max(2.0, u_glyphCount);
  float ditherOffset = (u_ditherMode == 0) ? 0.0 : ((ditherThreshold - 0.5) * u_ditherStrength / max(1.0, levels * 0.45));
  float quantized = clamp(luma + ditherOffset, 0.0, 0.9999);

  float glyphIndex = floor(quantized * levels);

  // Scale glyph inside cell around center (0.5, 0.5)
  vec2 scaledLocal = (localUv - 0.5) / max(0.25, u_glyphScale) + 0.5;
  float glyphMask = 0.0;
  if (scaledLocal.x >= 0.0 && scaledLocal.x <= 1.0 && scaledLocal.y >= 0.0 && scaledLocal.y <= 1.0) {
    // Flip Y for canvas-rendered glyph atlas
    float atlasU = (glyphIndex + scaledLocal.x) / levels;
    float atlasV = 1.0 - scaledLocal.y;
    glyphMask = texture(u_glyphAtlas, vec2(atlasU, atlasV)).a;
  }

  // Determine foreground glyph color
  vec3 glyphColor = u_fgColor;
  if (u_colorMode == 1) {
    // Source video color
    glyphColor = cellColor;
  } else if (u_colorMode == 2) {
    // Duotone luminance gradient
    glyphColor = mix(u_duotoneShadow, u_duotoneHighlight, luma);
  } else if (u_colorMode == 3) {
    // Tinted source color
    glyphColor = mix(cellColor, cellColor * u_fgColor * 1.35, 0.65);
  }

  // Background composite (optional original footage mix behind glyphs)
  vec3 origPixel = texture(u_sourceTex, v_uv).rgb;
  vec3 bgCol = mix(u_bgColor, origPixel, u_sourceMix);

  vec3 finalRgb = mix(bgCol, glyphColor, glyphMask);

  // Subtle CRT scanline modulation
  if (u_scanlines > 0.001) {
    float scan = sin(v_uv.y * u_resolution.y * 1.45) * 0.5 + 0.5;
    finalRgb *= (1.0 - u_scanlines * (1.0 - scan));
  }

  float finalAlpha = u_transparentBg > 0.5 ? max(glyphMask, u_sourceMix) : 1.0;
  outColor = vec4(finalRgb, finalAlpha);
}
`;

function mapDitherMode(mode: DitherAlgorithm): number {
  switch (mode) {
    case 'none': return 0;
    case 'bayer2': return 1;
    case 'bayer4': return 2;
    case 'bayer8': return 3;
    case 'ign': return 4;
    case 'halftone': return 5;
    case 'edge_sobel': return 6;
  }
}

function mapColorMode(mode: ColorMode): number {
  switch (mode) {
    case 'monochrome': return 0;
    case 'source': return 1;
    case 'duotone': return 2;
    case 'tint_source': return 3;
  }
}

function mapBlendMode(mode: FrameBlendMode): number {
  switch (mode) {
    case 'off': return 0;
    case 'mix': return 1;
    case 'trails': return 2;
    case 'shutter': return 3;
  }
}

export class WebGLAsciiEngine {
  private gl: WebGL2RenderingContext;
  private canvas: HTMLCanvasElement;

  private blendProgram: WebGLProgram;
  private asciiProgram: WebGLProgram;
  private quadVao: WebGLVertexArrayObject;

  private sourceTex: WebGLTexture;
  private glyphTex: WebGLTexture;

  private accumTex: [WebGLTexture, WebGLTexture];
  private accumFbo: [WebGLFramebuffer, WebGLFramebuffer];
  private pingIndex = 0;
  private hasHistory = false;
  private fboWidth = 0;
  private fboHeight = 0;

  private glyphCount = 10;
  private gpuRendererInfo = 'WebGL2 Hardware Accelerated';

  // Cached uniform locations
  private blendUniforms: Record<string, WebGLUniformLocation | null> = {};
  private asciiUniforms: Record<string, WebGLUniformLocation | null> = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      throw new Error('WebGL2 is required for hardware-accelerated ASCII shading.');
    }
    this.gl = gl;

    // Query GPU info if available
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof renderer === 'string' && renderer.trim().length > 0) {
        this.gpuRendererInfo = renderer;
      }
    }

    this.blendProgram = this.createProgram(VERTEX_SHADER_SRC, BLEND_FRAGMENT_SRC);
    this.asciiProgram = this.createProgram(VERTEX_SHADER_SRC, ASCII_FRAGMENT_SRC);

    // Full-screen triangle-strip quad VAO
    const vao = gl.createVertexArray();
    if (!vao) throw new Error('Failed to create VAO');
    this.quadVao = vao;
    gl.bindVertexArray(vao);

    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );

    const locBlend = gl.getAttribLocation(this.blendProgram, 'a_pos');
    if (locBlend >= 0) {
      gl.enableVertexAttribArray(locBlend);
      gl.vertexAttribPointer(locBlend, 2, gl.FLOAT, false, 0, 0);
    }

    gl.bindVertexArray(null);

    this.sourceTex = this.createTexture(gl.LINEAR);
    this.glyphTex = this.createTexture(gl.LINEAR);

    this.accumTex = [this.createTexture(gl.LINEAR), this.createTexture(gl.LINEAR)];
    this.accumFbo = [this.createFbo(this.accumTex[0]), this.createFbo(this.accumTex[1])];

    this.cacheUniformLocations();
  }

  public getGpuInfo(): string {
    return this.gpuRendererInfo;
  }

  private compileShader(type: number, source: string): WebGLShader {
    const { gl } = this;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Failed to allocate shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error(`Shader compilation failed: ${log}`);
    }
    return shader;
  }

  private createProgram(vsSrc: string, fsSrc: string): WebGLProgram {
    const { gl } = this;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    if (!prog) throw new Error('Failed to create shader program');
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`Program link failed: ${log}`);
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return prog;
  }

  private createTexture(filter: number): WebGLTexture {
    const { gl } = this;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return tex;
  }

  private createFbo(tex: WebGLTexture): WebGLFramebuffer {
    const { gl } = this;
    const fbo = gl.createFramebuffer();
    if (!fbo) throw new Error('Failed to create framebuffer');
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return fbo;
  }

  private cacheUniformLocations() {
    const { gl } = this;
    const blendNames = [
      'u_currentFrame',
      'u_prevAccum',
      'u_blendMode',
      'u_blendAmount',
      'u_motionSmooth',
      'u_hasHistory',
    ];
    for (const name of blendNames) {
      this.blendUniforms[name] = gl.getUniformLocation(this.blendProgram, name);
    }

    const asciiNames = [
      'u_sourceTex',
      'u_glyphAtlas',
      'u_resolution',
      'u_density',
      'u_cellAspect',
      'u_glyphScale',
      'u_cellJitter',
      'u_glyphCount',
      'u_thresholdLow',
      'u_thresholdHigh',
      'u_gamma',
      'u_brightness',
      'u_contrast',
      'u_ditherMode',
      'u_ditherStrength',
      'u_ditherScale',
      'u_edgeSensitivity',
      'u_colorMode',
      'u_fgColor',
      'u_bgColor',
      'u_duotoneShadow',
      'u_duotoneHighlight',
      'u_sourceMix',
      'u_transparentBg',
      'u_scanlines',
      'u_splitPos',
      'u_time',
    ];
    for (const name of asciiNames) {
      this.asciiUniforms[name] = gl.getUniformLocation(this.asciiProgram, name);
    }
  }

  private ensureFboSize(width: number, height: number) {
    if (this.fboWidth === width && this.fboHeight === height) return;
    const { gl } = this;
    this.fboWidth = width;
    this.fboHeight = height;

    for (let i = 0; i < 2; i++) {
      gl.bindTexture(gl.TEXTURE_2D, this.accumTex[i]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    this.hasHistory = false;
  }

  public updateGlyphAtlas(atlas: GlyphAtlasResult, crisp: boolean) {
    const { gl } = this;
    this.glyphCount = atlas.glyphCount;
    const filter = crisp ? gl.NEAREST : gl.LINEAR;
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
  }

  public resetTemporalBuffer() {
    this.hasHistory = false;
  }

  public render(
    source: TexImageSource,
    width: number,
    height: number,
    params: ShaderParams,
    timeSec: number,
    splitPos: number, // -1 when disabled, 0..1 when enabled
    accumulateFrame: boolean
  ) {
    const { gl } = this;
    const targetW = Math.max(64, Math.round(width));
    const targetH = Math.max(64, Math.round(height));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    this.ensureFboSize(targetW, targetH);

    // Upload current video / procedural frame to GPU
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    // Pass 1: Temporal Frame Blending into ping-pong FBO
    const writeIdx = accumulateFrame ? 1 - this.pingIndex : this.pingIndex;
    const readIdx = this.pingIndex;

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.accumFbo[writeIdx]);
    gl.viewport(0, 0, targetW, targetH);
    gl.useProgram(this.blendProgram);
    gl.bindVertexArray(this.quadVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTex);
    gl.uniform1i(this.blendUniforms.u_currentFrame, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.accumTex[readIdx]);
    gl.uniform1i(this.blendUniforms.u_prevAccum, 1);

    gl.uniform1i(this.blendUniforms.u_blendMode, mapBlendMode(params.frameBlendMode));
    gl.uniform1f(this.blendUniforms.u_blendAmount, params.frameBlendAmount);
    gl.uniform1f(this.blendUniforms.u_motionSmooth, params.motionSmoothing);
    gl.uniform1f(this.blendUniforms.u_hasHistory, this.hasHistory && accumulateFrame ? 1.0 : 0.0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    if (accumulateFrame) {
      this.pingIndex = writeIdx;
      this.hasHistory = true;
    } else if (!this.hasHistory) {
      this.pingIndex = writeIdx;
      this.hasHistory = true;
    }

    // Pass 2: ASCII Typography Dithering Shader to Canvas
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, targetW, targetH);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(this.asciiProgram);
    gl.bindVertexArray(this.quadVao);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.accumTex[writeIdx]);
    gl.uniform1i(this.asciiUniforms.u_sourceTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.glyphTex);
    gl.uniform1i(this.asciiUniforms.u_glyphAtlas, 1);

    gl.uniform2f(this.asciiUniforms.u_resolution, targetW, targetH);
    gl.uniform1f(this.asciiUniforms.u_density, params.density);
    gl.uniform1f(this.asciiUniforms.u_cellAspect, params.cellAspect);
    gl.uniform1f(this.asciiUniforms.u_glyphScale, params.glyphScale);
    gl.uniform1f(this.asciiUniforms.u_cellJitter, params.cellJitter);
    gl.uniform1f(this.asciiUniforms.u_glyphCount, this.glyphCount);

    gl.uniform1f(this.asciiUniforms.u_thresholdLow, params.thresholdLow);
    gl.uniform1f(this.asciiUniforms.u_thresholdHigh, params.thresholdHigh);
    gl.uniform1f(this.asciiUniforms.u_gamma, params.gamma);
    gl.uniform1f(this.asciiUniforms.u_brightness, params.brightness);
    gl.uniform1f(this.asciiUniforms.u_contrast, params.contrast);

    gl.uniform1i(this.asciiUniforms.u_ditherMode, mapDitherMode(params.ditherMode));
    gl.uniform1f(this.asciiUniforms.u_ditherStrength, params.ditherStrength);
    gl.uniform1f(this.asciiUniforms.u_ditherScale, params.ditherScale);
    gl.uniform1f(this.asciiUniforms.u_edgeSensitivity, params.edgeSensitivity);

    gl.uniform1i(this.asciiUniforms.u_colorMode, mapColorMode(params.colorMode));
    const fg = hexToRgbNorm(params.fgColor);
    const bg = hexToRgbNorm(params.bgColor);
    const ds = hexToRgbNorm(params.duotoneShadow);
    const dh = hexToRgbNorm(params.duotoneHighlight);

    gl.uniform3f(this.asciiUniforms.u_fgColor, fg[0], fg[1], fg[2]);
    gl.uniform3f(this.asciiUniforms.u_bgColor, bg[0], bg[1], bg[2]);
    gl.uniform3f(this.asciiUniforms.u_duotoneShadow, ds[0], ds[1], ds[2]);
    gl.uniform3f(this.asciiUniforms.u_duotoneHighlight, dh[0], dh[1], dh[2]);
    gl.uniform1f(this.asciiUniforms.u_sourceMix, params.sourceMix);
    gl.uniform1f(this.asciiUniforms.u_transparentBg, params.transparentBg ? 1.0 : 0.0);
    gl.uniform1f(this.asciiUniforms.u_scanlines, params.scanlines);
    gl.uniform1f(this.asciiUniforms.u_splitPos, splitPos);
    gl.uniform1f(this.asciiUniforms.u_time, timeSec);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  public dispose() {
    const { gl } = this;
    gl.deleteTexture(this.sourceTex);
    gl.deleteTexture(this.glyphTex);
    gl.deleteTexture(this.accumTex[0]);
    gl.deleteTexture(this.accumTex[1]);
    gl.deleteFramebuffer(this.accumFbo[0]);
    gl.deleteFramebuffer(this.accumFbo[1]);
    gl.deleteProgram(this.blendProgram);
    gl.deleteProgram(this.asciiProgram);
    gl.deleteVertexArray(this.quadVao);
  }
}

/**
 * Computes a lightweight 32-bin luminance histogram from a downsampled source canvas
 * for the Brightness Threshold live display.
 */
export function computeLuminanceHistogram(sourceCanvas: HTMLCanvasElement): number[] {
  const bins = new Array<number>(32).fill(0);
  const sampleW = 96;
  const sampleH = 54;
  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return bins;

  ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
  const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

  for (let i = 0; i < data.length; i += 4) {
    const luma = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    const idx = Math.min(31, Math.max(0, Math.floor(luma * 32)));
    bins[idx] += 1;
  }

  const maxCount = Math.max(1, ...bins);
  return bins.map((v) => v / maxCount);
}

/**
 * Extracts crisp plain-text ASCII art matching the active shader parameters.
 */
export function extractAsciiText(
  sourceCanvas: HTMLCanvasElement,
  params: ShaderParams,
  chars: string[]
): string {
  const aspect = sourceCanvas.width / Math.max(1, sourceCanvas.height);
  const cols = Math.max(16, Math.round(params.density));
  const rows = Math.max(10, Math.round(cols / (aspect * Math.max(0.35, params.cellAspect))));

  const tmp = document.createElement('canvas');
  tmp.width = cols;
  tmp.height = rows;
  const ctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!ctx) return '';

  ctx.drawImage(sourceCanvas, 0, 0, cols, rows);
  const data = ctx.getImageData(0, 0, cols, rows).data;

  const bayer4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];

  const tSpan = Math.max(0.02, params.thresholdHigh - params.thresholdLow);
  const lines: string[] = [];

  for (let y = 0; y < rows; y++) {
    let line = '';
    for (let x = 0; x < cols; x++) {
      const idx = (y * cols + x) * 4;
      const raw = (0.2126 * data[idx] + 0.7152 * data[idx + 1] + 0.0722 * data[idx + 2]) / 255;
      let luma = Math.min(1, Math.max(0, (raw - 0.5) * params.contrast + 0.5 + params.brightness));
      luma = Math.pow(luma, 1 / Math.max(0.05, params.gamma));
      luma = Math.min(1, Math.max(0, (luma - params.thresholdLow) / tSpan));

      if (params.ditherMode !== 'none') {
        const bVal = bayer4[y % 4][x % 4] / 16 - 0.5;
        luma = Math.min(0.999, Math.max(0, luma + (bVal * params.ditherStrength) / Math.max(1, chars.length * 0.45)));
      }
      const gIdx = Math.min(chars.length - 1, Math.floor(luma * chars.length));
      line += chars[gIdx];
    }
    lines.push(line);
  }
  return lines.join('\n');
}

/**
 * Generates an SVG vector document of the current ASCII frame for scalable print/AE import.
 */
export function extractAsciiSvg(
  sourceCanvas: HTMLCanvasElement,
  params: ShaderParams,
  chars: string[],
  outWidth = 1920,
  outHeight = 1080
): string {
  const ascii = extractAsciiText(sourceCanvas, params, chars);
  const lines = ascii.split('\n');
  const rows = Math.max(1, lines.length);
  const cols = Math.max(1, lines[0]?.length || 1);
  const cellH = outHeight / rows;
  const fontSize = (cellH * params.glyphScale).toFixed(2);
  const fontFamily = (params.fontFamily === 'monospace' ? params.customFontFamily : params.fontFamily).replace(/"/g, "'");

  const escapeXml = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const tspans = lines
    .map((line, i) => {
      const y = ((i + 0.82) * cellH).toFixed(2);
      return `  <text x="0" y="${y}" textLength="${outWidth}" lengthAdjust="spacingAndGlyphs">${escapeXml(line)}</text>`;
    })
    .join('\n');

  const bgRect = params.transparentBg
    ? ''
    : `  <rect width="100%" height="100%" fill="${params.bgColor}" />\n`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${outWidth} ${outHeight}" width="${outWidth}" height="${outHeight}">
${bgRect}  <g fill="${params.fgColor}" font-family="${fontFamily}" font-weight="${params.fontWeight}" font-size="${fontSize}" xml:space="preserve">
${tspans}
  </g>
</svg>`;
}
