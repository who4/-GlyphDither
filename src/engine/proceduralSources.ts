import { SourceKind } from '../types/shader';

/**
 * Renders deterministic, high-contrast procedural motion footage synchronized to
 * exact timeline time `t` (in seconds), or composites static studio plates with
 * subtle optional motion/lighting sweeps so scrubbing and offline export are frame-exact.
 */
export function renderProceduralOrPlateFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  sourceKind: SourceKind,
  timeSec: number,
  plateImage: HTMLImageElement | null,
  animatePlate: boolean
): void {
  ctx.save();
  ctx.fillStyle = '#040507';
  ctx.fillRect(0, 0, width, height);

  if (sourceKind === 'procedural_torus') {
    drawKineticTorus(ctx, width, height, timeSec);
  } else if (sourceKind === 'procedural_plasma') {
    drawFluidWaves(ctx, width, height, timeSec);
  } else if (sourceKind === 'procedural_tunnel') {
    drawArchitecturalTunnel(ctx, width, height, timeSec);
  } else if (
    (sourceKind === 'plate_sculpture' ||
      sourceKind === 'plate_atrium' ||
      sourceKind === 'upload_image') &&
    plateImage &&
    plateImage.complete &&
    plateImage.naturalWidth > 0
  ) {
    drawCoverImage(ctx, width, height, plateImage, timeSec, animatePlate);
  }

  ctx.restore();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  img: HTMLImageElement,
  timeSec: number,
  animatePlate: boolean
) {
  const imgAspect = img.naturalWidth / img.naturalHeight;
  const canvasAspect = width / height;

  let drawW = width;
  let drawH = height;
  if (imgAspect > canvasAspect) {
    drawH = height;
    drawW = height * imgAspect;
  } else {
    drawW = width;
    drawH = width / imgAspect;
  }

  const zoom = animatePlate ? 1.0 + 0.055 * (0.5 - 0.5 * Math.cos(timeSec * 0.65)) : 1.0;
  const panX = animatePlate ? Math.sin(timeSec * 0.45) * width * 0.018 : 0;
  const panY = animatePlate ? Math.cos(timeSec * 0.35) * height * 0.012 : 0;

  const finalW = drawW * zoom;
  const finalH = drawH * zoom;
  const x = (width - finalW) * 0.5 + panX;
  const y = (height - finalH) * 0.5 + panY;

  ctx.drawImage(img, x, y, finalW, finalH);

  // Subtle moving volumetric rim sweep when animating static plates
  if (animatePlate) {
    const sweepX = ((timeSec * 0.22) % 1.6 - 0.3) * width;
    const grad = ctx.createLinearGradient(sweepX - width * 0.28, 0, sweepX + width * 0.28, height * 0.4);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/**
 * 3D-projected shaded rotating torus knot with directional key & rim illumination.
 * Rich tonal gradients and smooth silhouettes ideal for evaluating ASCII dithering & frame blending.
 */
function drawKineticTorus(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number
) {
  const cx = width * 0.5;
  const cy = height * 0.5;
  const scale = Math.min(width, height) * 0.31;

  // Deep studio radial backdrop glow
  const bgGrad = ctx.createRadialGradient(cx, cy, scale * 0.1, cx, cy, scale * 1.9);
  bgGrad.addColorStop(0, '#1B202C');
  bgGrad.addColorStop(0.55, '#0B0D12');
  bgGrad.addColorStop(1, '#030406');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const rotY = t * 0.85;
  const rotX = t * 0.52 + 0.4;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);

  const p = 2;
  const q = 3;
  const steps = 160;
  const rings = 12;

  interface NodePoint {
    x: number;
    y: number;
    z: number;
    r: number;
    lum: number;
    hue: number;
  }

  const points: NodePoint[] = [];

  for (let i = 0; i < steps; i++) {
    const u = (i / steps) * Math.PI * 2;
    const cosQu = Math.cos(q * u);
    const sinQu = Math.sin(q * u);
    const cosPu = Math.cos(p * u);
    const sinPu = Math.sin(p * u);

    const rBase = 2.0 + cosQu * 0.72;
    const bx = rBase * cosPu;
    const by = rBase * sinPu;
    const bz = sinQu * 0.85;

    // Tangent approx
    const du = 0.01;
    const rBase2 = 2.0 + Math.cos(q * (u + du)) * 0.72;
    const tx = rBase2 * Math.cos(p * (u + du)) - bx;
    const ty = rBase2 * Math.sin(p * (u + du)) - by;
    const tz = Math.sin(q * (u + du)) * 0.85 - bz;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    const ntx = tx / tLen;
    const nty = ty / tLen;
    const ntz = tz / tLen;

    // Binormal/Normal frame
    const nx0 = -nty;
    const ny0 = ntx;
    const nz0 = 0;
    const nLen = Math.hypot(nx0, ny0, nz0) || 1;
    const nx = nx0 / nLen;
    const ny = ny0 / nLen;
    const nz = nz0 / nLen;

    const bnx = nty * nz - ntz * ny;
    const bny = ntz * nx - ntx * nz;
    const bnz = ntx * ny - nty * nx;

    const tubeRadius = 0.44 + 0.08 * Math.sin(u * 4 + t * 2);

    for (let j = 0; j < rings; j++) {
      const v = (j / rings) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);

      const surfx = nx * cv + bnx * sv;
      const surfy = ny * cv + bny * sv;
      const surfz = nz * cv + bnz * sv;

      const x0 = bx + surfx * tubeRadius;
      const y0 = by + surfy * tubeRadius;
      const z0 = bz + surfz * tubeRadius;

      // Rotate Y then X
      const x1 = x0 * cosY - z0 * sinY;
      const z1 = x0 * sinY + z0 * cosY;
      const y2 = y0 * cosX - z1 * sinX;
      const z2 = y0 * sinX + z1 * cosX;

      // Rotate normal for directional studio lighting
      const snx1 = surfx * cosY - surfz * sinY;
      const snz1 = surfx * sinY + surfz * cosY;
      const sny2 = surfy * cosX - snz1 * sinX;
      const snz2 = surfy * sinX + snz1 * cosX;

      // Key light from top-left-front + cool rim light
      const keyDot = Math.max(0, snx1 * -0.5 + sny2 * -0.55 + snz2 * 0.67);
      const rimDot = Math.pow(Math.max(0, 1 - Math.abs(snz2)), 2.2) * 0.48;
      const spec = Math.pow(keyDot, 6) * 0.55;
      const lum = Math.min(1, 0.08 + keyDot * 0.72 + rimDot + spec);

      const persp = 5.4 / (6.8 - z2);
      const px = cx + x1 * scale * 0.38 * persp;
      const py = cy + y2 * scale * 0.38 * persp;
      const radius = Math.max(2, scale * 0.068 * persp);

      points.push({
        x: px,
        y: py,
        z: z2,
        r: radius,
        lum,
        hue: (208 + u * 26 + t * 18) % 360,
      });
    }
  }

  // Depth sort back-to-front
  points.sort((a, b) => a.z - b.z);

  for (let i = 0; i < points.length; i++) {
    const pt = points[i];
    const l = Math.round(pt.lum * 94);
    const s = Math.round(35 + pt.lum * 38);
    ctx.fillStyle = `hsl(${pt.hue.toFixed(0)}, ${s}%, ${l}%)`;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Layered domain-warped fluid wave topography with high-contrast specular bands.
 */
function drawFluidWaves(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number
) {
  const cols = 72;
  const rows = 42;
  const cellW = width / cols;
  const cellH = height / rows;

  for (let y = 0; y < rows; y++) {
    const ny = y / rows;
    for (let x = 0; x < cols; x++) {
      const nx = x / cols;

      const wx = nx * 4.2 + Math.sin(ny * 3.8 + t * 1.15) * 0.7;
      const wy = ny * 3.4 + Math.cos(nx * 4.4 - t * 0.95) * 0.7;

      const v1 = Math.sin(wx * 1.8 + t * 1.3);
      const v2 = Math.cos(wy * 2.1 - t * 0.85);
      const v3 = Math.sin((wx + wy) * 1.6 + t * 0.7);
      const dist = Math.hypot(nx - 0.5, ny - 0.5);
      const v4 = Math.cos(dist * 12.0 - t * 2.2);

      const raw = (v1 + v2 + v3 + v4 * 0.85) / 3.85;
      const lum = Math.max(0, Math.min(1, raw * 0.55 + 0.5));
      const shaped = Math.pow(lum, 1.35);

      const r = Math.round(shaped * 245);
      const g = Math.round(Math.pow(lum, 1.1) * 215);
      const b = Math.round(Math.min(1, shaped * 0.9 + 0.14 * (1 - dist)) * 255);

      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x * cellW, y * cellH, cellW + 1, cellH + 1);
    }
  }
}

/**
 * High-speed architectural geometric corridor — ideal for testing frame blending & optical trails.
 */
function drawArchitecturalTunnel(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number
) {
  const cx = width * 0.5 + Math.sin(t * 0.9) * width * 0.08;
  const cy = height * 0.5 + Math.cos(t * 0.7) * height * 0.07;

  // Radial depth vignette
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(width, height) * 0.7);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.12, '#64748B');
  bg.addColorStop(0.45, '#12151E');
  bg.addColorStop(1, '#020305');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const frameCount = 18;
  const maxDim = Math.max(width, height) * 1.15;

  for (let i = 0; i < frameCount; i++) {
    const phase = ((i / frameCount) + (t * 0.55)) % 1;
    const depth = Math.pow(phase, 2.35);
    const size = 18 + depth * maxDim;
    const rot = Math.sin(t * 0.5 + phase * 1.8) * 0.35;
    const alpha = Math.sin(phase * Math.PI);
    const strokeW = Math.max(2, depth * 28);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    const lum = Math.round(50 + alpha * 205);
    ctx.strokeStyle = `rgba(${lum}, ${Math.round(lum * 0.96)}, ${Math.min(255, Math.round(lum * 1.05))}, ${alpha.toFixed(3)})`;
    ctx.lineWidth = strokeW;
    ctx.strokeRect(-size * 0.5, -size * 0.34, size, size * 0.68);
    ctx.restore();
  }

  // Orbiting high-contrast light bar to accentuate temporal trails
  const orbAngle = t * 2.1;
  const ox = cx + Math.cos(orbAngle) * width * 0.28;
  const oy = cy + Math.sin(orbAngle * 1.5) * height * 0.24;
  const orbGrad = ctx.createRadialGradient(ox, oy, 2, ox, oy, Math.min(width, height) * 0.14);
  orbGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  orbGrad.addColorStop(0.4, 'rgba(210, 230, 255, 0.65)');
  orbGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = orbGrad;
  ctx.beginPath();
  ctx.arc(ox, oy, Math.min(width, height) * 0.14, 0, Math.PI * 2);
  ctx.fill();
}
