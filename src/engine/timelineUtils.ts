import { Keyframe, KeyframeTracks, KeyframeableParam, ShaderParams } from '../types/shader';

/**
 * Formats seconds into SMPTE broadcast timecode HH:MM:SS:FF
 */
export function formatTimecode(seconds: number, fps: number): string {
  const clamped = Math.max(0, seconds);
  const totalFrames = Math.floor(clamped * fps + 0.0001);
  const ff = totalFrames % fps;
  const totalSecs = Math.floor(totalFrames / fps);
  const ss = totalSecs % 60;
  const totalMins = Math.floor(totalSecs / 60);
  const mm = totalMins % 60;
  const hh = Math.floor(totalMins / 60);

  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hh)}:${pad(mm)}:${pad(ss)}:${pad(ff)}`;
}

/**
 * Snaps time to exact frame boundary for clean After Effects scrubbing.
 */
export function snapToFrame(seconds: number, fps: number): number {
  return Math.round(seconds * fps) / fps;
}

/**
 * Smoothstep ease-in-out curve for keyframe interpolation.
 */
function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Evaluates a single keyframe track at time `t`.
 */
export function evaluateTrack(keyframes: Keyframe[], time: number): number | null {
  if (!keyframes || keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  if (time <= sorted[0].time) return sorted[0].value;
  if (time >= sorted[sorted.length - 1].time) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (time >= k0.time && time <= k1.time) {
      const span = k1.time - k0.time;
      if (span <= 0.0001) return k1.value;
      const rawT = (time - k0.time) / span;
      const t = k0.easing === 'easeInOut' ? easeInOutCubic(rawT) : rawT;
      return k0.value + (k1.value - k0.value) * t;
    }
  }
  return sorted[sorted.length - 1].value;
}

/**
 * Evaluates all active keyframe tracks onto a base ShaderParams object for the current frame time.
 */
export function evaluateParamsAtTime(
  baseParams: ShaderParams,
  tracks: KeyframeTracks,
  time: number
): ShaderParams {
  const keys = Object.keys(tracks) as KeyframeableParam[];
  if (keys.length === 0) return baseParams;

  let changed = false;
  const resolved: ShaderParams = { ...baseParams };

  for (const key of keys) {
    const kfs = tracks[key];
    if (!kfs || kfs.length === 0) continue;
    const val = evaluateTrack(kfs, time);
    if (val !== null) {
      if (key === 'density') {
        resolved.density = Math.round(val);
      } else {
        resolved[key] = val;
      }
      changed = true;
    }
  }

  // Ensure thresholdLow always stays safely below thresholdHigh
  if (resolved.thresholdLow >= resolved.thresholdHigh - 0.04) {
    resolved.thresholdHigh = Math.min(1, resolved.thresholdLow + 0.05);
  }

  return changed ? resolved : baseParams;
}

/**
 * Converts hex color (#RRGGBB) to normalized RGB float triplet for WebGL uniforms.
 */
export function hexToRgbNorm(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}
