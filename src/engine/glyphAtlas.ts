export interface GlyphAtlasResult {
  canvas: HTMLCanvasElement;
  glyphCount: number;
  cellSize: number;
  chars: string[];
}

const CELL_SIZE = 64;

/**
 * Splits a string into visual Unicode characters (handling multi-codepoint glyphs cleanly)
 * and ensures at least 2 characters exist for the shader ramp.
 */
export function splitGlyphs(charset: string): string[] {
  const chars = Array.from(charset || '');
  if (chars.length === 0) return [' ', '@'];
  if (chars.length === 1) return [' ', chars[0]];
  return chars.slice(0, 128);
}

/**
 * Builds a horizontal sprite-strip canvas texture containing each character
 * centered cleanly in its own 64x64 cell for crisp GPU fragment sampling.
 */
export function buildGlyphAtlas(
  charset: string,
  fontFamily: string,
  fontWeight: number,
  invertRamp: boolean
): GlyphAtlasResult {
  const rawChars = splitGlyphs(charset);
  const chars = invertRamp ? [...rawChars].reverse() : rawChars;
  const glyphCount = chars.length;

  const canvas = document.createElement('canvas');
  canvas.width = glyphCount * CELL_SIZE;
  canvas.height = CELL_SIZE;

  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) {
    return { canvas, glyphCount, cellSize: CELL_SIZE, chars };
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const fontSize = Math.round(CELL_SIZE * 0.78);
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;

  for (let i = 0; i < glyphCount; i++) {
    const ch = chars[i];
    const cx = i * CELL_SIZE + CELL_SIZE * 0.5;
    const cy = CELL_SIZE * 0.53;
    ctx.fillText(ch, cx, cy);
  }

  return {
    canvas,
    glyphCount,
    cellSize: CELL_SIZE,
    chars,
  };
}

/**
 * Measures the actual rendered ink coverage of each character in the active font
 * and returns the character map sorted optically from lightest (darkest bg) to densest ink.
 */
export function sortCharsetByVisualWeight(
  charset: string,
  fontFamily: string,
  fontWeight: number
): string {
  const uniqueChars: string[] = [];
  const seen = new Set<string>();
  for (const ch of Array.from(charset)) {
    if (!seen.has(ch)) {
      seen.add(ch);
      uniqueChars.push(ch);
    }
  }
  if (uniqueChars.length <= 2) return uniqueChars.join('');

  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return uniqueChars.join('');

  const scored = uniqueChars.map((ch) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${fontWeight} ${Math.round(size * 0.76)}px ${fontFamily}`;
    ctx.fillText(ch, size * 0.5, size * 0.52);

    const data = ctx.getImageData(0, 0, size, size).data;
    let alphaSum = 0;
    for (let i = 3; i < data.length; i += 4) {
      alphaSum += data[i];
    }
    return { ch, weight: alphaSum / (size * size * 255) };
  });

  scored.sort((a, b) => a.weight - b.weight);
  return scored.map((item) => item.ch).join('');
}
