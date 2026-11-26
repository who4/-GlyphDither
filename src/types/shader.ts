export type DitherAlgorithm =
  | 'none'
  | 'bayer2'
  | 'bayer4'
  | 'bayer8'
  | 'ign'
  | 'halftone'
  | 'edge_sobel';

export type ColorMode = 'monochrome' | 'source' | 'duotone' | 'tint_source';

export type FrameBlendMode = 'off' | 'mix' | 'trails' | 'shutter';

export type PreviewScale = 1 | 0.5 | 0.333 | 0.25;

export type SourceKind =
  | 'procedural_torus'
  | 'procedural_plasma'
  | 'procedural_tunnel'
  | 'plate_sculpture'
  | 'plate_atrium'
  | 'upload_video'
  | 'upload_image'
  | 'webcam';

export interface ShaderParams {
  // Character Grid
  density: number; // Columns across width (24 - 260)
  cellAspect: number; // Height-to-width ratio of character cell (0.45 - 1.2)
  glyphScale: number; // Scale of glyph inside cell (0.55 - 1.35)
  cellJitter: number; // Subtle spatial jitter (0 - 1)

  // Typography & Character Map
  fontFamily: string;
  customFontFamily: string;
  fontWeight: 400 | 500 | 600 | 700;
  fontCrisp: boolean;
  charset: string;
  charsetPresetId: string;
  invertRamp: boolean;

  // Brightness & Threshold
  thresholdLow: number; // Black point cutoff (0 - 0.92)
  thresholdHigh: number; // White point ceiling (0.08 - 1.0)
  gamma: number; // Midtone gamma (0.25 - 3.0)
  brightness: number; // -0.5 to 0.5
  contrast: number; // 0.2 to 2.5

  // Dithering Engine
  ditherMode: DitherAlgorithm;
  ditherStrength: number; // 0 to 1
  ditherScale: number; // 1 to 4
  edgeSensitivity: number; // 0 to 1 (used in edge_sobel mode)

  // Frame Blending (GPU temporal accumulation)
  frameBlendMode: FrameBlendMode;
  frameBlendAmount: number; // 0 to 0.96
  motionSmoothing: number; // 0 to 1

  // Color & Compositing
  colorMode: ColorMode;
  fgColor: string;
  bgColor: string;
  duotoneShadow: string;
  duotoneHighlight: string;
  sourceMix: number; // 0 to 1 (original video mixed behind glyphs)
  transparentBg: boolean;
  scanlines: number; // 0 to 0.45
}

export type KeyframeableParam =
  | 'density'
  | 'thresholdLow'
  | 'thresholdHigh'
  | 'contrast'
  | 'ditherStrength'
  | 'frameBlendAmount'
  | 'sourceMix';

export interface Keyframe {
  id: string;
  time: number; // seconds
  value: number;
  easing: 'linear' | 'easeInOut';
}

export type KeyframeTracks = Partial<Record<KeyframeableParam, Keyframe[]>>;

export interface TimelineState {
  currentTime: number;
  duration: number;
  fps: 24 | 25 | 30 | 60;
  isPlaying: boolean;
  loop: boolean;
  playbackRate: 0.25 | 0.5 | 1 | 2;
  workAreaStart: number;
  workAreaEnd: number;
}

export interface ShaderPreset {
  id: string;
  name: string;
  category: string;
  description: string;
  isCustom?: boolean;
  params: ShaderParams;
}

export interface CharsetPreset {
  id: string;
  name: string;
  chars: string;
  note: string;
}

export interface FontOption {
  id: string;
  label: string;
  family: string;
  styleNote: string;
}

export interface KeyframeParamMeta {
  key: KeyframeableParam;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}
