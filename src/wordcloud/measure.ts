const FONT_STACK = `"Plus Jakarta Sans", "Sarabun", "Noto Sans Thai", system-ui, sans-serif`;

export interface TextBox {
  w: number;
  ascent: number;
  descent: number;
  h: number;
}

const cache = new Map<string, TextBox>();
let measureCtx: CanvasRenderingContext2D | null = null;

function getCtx(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  measureCtx = canvas.getContext('2d');
  return measureCtx;
}

/**
 * Measures word ink + font bounding box so Thai above-vowels, tone marks, and
 * below-vowels never clip (line-height 1.45 safety floor).
 */
export function measureWord(text: string, size: number, weight = 600): TextBox {
  const key = `${weight}|${size}|${text}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const ctx = getCtx();
  let box: TextBox;
  if (!ctx) {
    const ascent = Math.ceil(size * 1.05);
    const descent = Math.ceil(size * 0.4);
    box = {
      w: Math.ceil(text.length * size * 0.62),
      ascent,
      descent,
      h: Math.max(ascent + descent, Math.ceil(size * 1.45)),
    };
  } else {
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    const m = ctx.measureText(text);
    const inkW = (m.actualBoundingBoxLeft ?? 0) + (m.actualBoundingBoxRight ?? m.width);
    const w = Math.max(m.width, inkW);
    const ascent = Math.max(
      m.actualBoundingBoxAscent ?? 0,
      m.fontBoundingBoxAscent ?? size * 1.02,
      size * 0.98,
    );
    const descent = Math.max(
      m.actualBoundingBoxDescent ?? 0,
      m.fontBoundingBoxDescent ?? size * 0.38,
      size * 0.34,
    );
    // Guarantee at least 1.45 * size vertical envelope for stacked Thai diacritics
    const minH = Math.ceil(size * 1.45);
    const rawH = Math.ceil(ascent + descent);
    const h = Math.max(rawH, minH);
    box = {
      w: Math.ceil(w),
      ascent: Math.ceil(ascent),
      descent: Math.ceil(descent),
      h,
    };
  }

  if (cache.size > 5000) {
    cache.clear();
  }
  cache.set(key, box);
  return box;
}

export function clearMeasureCache(): void {
  cache.clear();
}
