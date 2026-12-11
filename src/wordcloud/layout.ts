import { LIMITS } from '../../shared/constants.js';
import type { ThemeId, WordCount } from '../../shared/types.js';
import { measureWord } from './measure.js';
import { getWordColor } from './palette.js';

export interface PlacedWord {
  key: string;
  text: string;
  count: number;
  size: number;
  weight: number;
  x: number;
  y: number;
  w: number;
  h: number;
  baselineY: number;
  color: string;
}

export interface WordCloudLayoutResult {
  placed: PlacedWord[];
  droppedCount: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CELL = 48;

class SpatialHash {
  private readonly cells = new Map<number, Rect[]>();

  private cellKey(cx: number, cy: number): number {
    return ((cx + 512) << 12) ^ (cy + 512);
  }

  collides(r: Rect): boolean {
    const x0 = Math.floor(r.x / CELL);
    const x1 = Math.floor((r.x + r.w) / CELL);
    const y0 = Math.floor(r.y / CELL);
    const y1 = Math.floor((r.y + r.h) / CELL);

    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const list = this.cells.get(this.cellKey(cx, cy));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const o = list[i]!;
          if (r.x < o.x + o.w && r.x + r.w > o.x && r.y < o.y + o.h && r.y + r.h > o.y) {
            return true;
          }
        }
      }
    }
    return false;
  }

  insert(r: Rect): void {
    const x0 = Math.floor(r.x / CELL);
    const x1 = Math.floor((r.x + r.w) / CELL);
    const y0 = Math.floor(r.y / CELL);
    const y1 = Math.floor((r.y + r.h) / CELL);

    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const k = this.cellKey(cx, cy);
        let list = this.cells.get(k);
        if (!list) {
          list = [];
          this.cells.set(k, list);
        }
        list.push(r);
      }
    }
  }
}

function quantizeSize(s: number): number {
  return Math.max(10, Math.round(s));
}

/**
 * Deterministic horizontal-only Archimedean spiral Word Cloud layout inside a WxH stage region
 * (typically inside the 1920x1080 reference coordinate system).
 *
 * - Highest-frequency word is always placed largest at the exact center.
 * - Ranks 2, 3, 4, 5... progressively step down in size by frequency & rank.
 * - Progressively shrinks font scale until ALL words fit on screen without dropping any.
 */
export function layoutWordCloud(
  words: readonly WordCount[],
  opts: {
    width: number;
    height: number;
    theme: ThemeId;
    pastel?: boolean;
    prevPositions?: ReadonlyMap<string, { cx: number; cy: number }>;
  },
): WordCloudLayoutResult {
  const { width: W, height: H, theme, pastel = false, prevPositions } = opts;
  if (words.length === 0 || W <= 0 || H <= 0) {
    return { placed: [], droppedCount: 0 };
  }

  const sorted = [...words]
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    })
    .slice(0, LIMITS.wcTopN);

  const cMax = sorted[0]!.count;
  const cMin = sorted[sorted.length - 1]!.count;
  const span = Math.max(1, cMax - cMin);

  // Base min/max font sizes on 1080u stage height; starts smaller when word count is already large
  const countDampen =
    sorted.length <= 12
      ? 1
      : sorted.length <= 30
        ? 0.84
        : sorted.length <= 60
          ? 0.68
          : sorted.length <= 120
            ? 0.52
            : 0.38;

  const baseMinF = Math.max(16, Math.round(H * 0.036 * countDampen));
  let baseMaxF = Math.min(168, Math.round(H * 0.22 * countDampen));

  // Ensure the #1 word fits comfortably horizontally within 78% of width
  const topWord = sorted[0]!;
  const probeBox = measureWord(topWord.text, 100, 700);
  if (probeBox.w > 0) {
    const maxAllowedByWidth = Math.floor((W * 0.78 * 100) / probeBox.w);
    baseMaxF = Math.min(baseMaxF, Math.max(baseMinF + 8, maxAllowedByWidth));
  }

  const cxStage = W / 2;
  const cyStage = H / 2;
  const aspect = W / Math.max(1, H);
  const topKey = sorted[0]?.key;

  let scale = 1;
  let bestPlaced: PlacedWord[] = [];

  // Adaptive shrink loop: keep shrinking font sizes until 100% of words fit on screen
  for (let attempt = 0; attempt < 16; attempt++) {
    const grid = new SpatialHash();
    const placed: PlacedWord[] = [];
    let anyMissed = false;

    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i]!;
      const isTop = item.key === topKey && !pastel;
      const weight = isTop ? 700 : i < 5 ? 600 : 500;

      // Frequency ratio + progressive rank step-down for Ranks 1 -> 2 -> 3 -> 4 -> 5 -> rest
      let weightFactor: number;
      if (cMax === cMin) {
        // All counts equal: gentle, balanced sizes (Rank 1 slightly larger at center)
        weightFactor = i === 0 ? 0.65 : Math.max(0.22, 0.55 - Math.min(i, 12) * 0.025);
      } else {
        const freqRatio = (item.count - cMin) / span; // 1.0 for #1, 0.0 for lowest
        const rankTaper = i === 0 ? 1.0 : Math.max(0.45, Math.pow(0.91, Math.min(i, 6)));
        weightFactor = Math.pow(freqRatio, 0.75) * rankTaper;
      }

      let rawSize = (baseMinF + (baseMaxF - baseMinF) * weightFactor) * scale;
      let size = quantizeSize(rawSize);

      // Clamp any very long word so it never exceeds 92% of stage width
      let m = measureWord(item.text, size, weight);
      if (m.w > W * 0.9) {
        size = quantizeSize((size * (W * 0.88)) / m.w);
        m = measureWord(item.text, size, weight);
      }

      const padH = Math.max(4, Math.ceil(size * 0.14));
      const padV = Math.max(3, Math.ceil(size * 0.1));
      const w = m.w + padH * 2;
      const h = m.h + padV * 2;

      if (w > W || h > H) {
        anyMissed = true;
        break;
      }

      let placedRect: Rect | null = null;

      // #1 word (highest frequency) is ALWAYS centered first
      if (i === 0) {
        const rx = Math.round(cxStage - w / 2);
        const ry = Math.round(cyStage - h / 2);
        if (rx >= 0 && ry >= 0 && rx + w <= W && ry + h <= H) {
          placedRect = { x: rx, y: ry, w, h };
        }
      }

      // For other words on the first attempt, try previous center for smooth transitions
      if (!placedRect && attempt === 0 && i > 0) {
        const prev = prevPositions?.get(item.key);
        if (prev) {
          const rx = Math.round(prev.cx - w / 2);
          const ry = Math.round(prev.cy - h / 2);
          if (rx >= 0 && ry >= 0 && rx + w <= W && ry + h <= H) {
            const candidate: Rect = { x: rx, y: ry, w, h };
            if (!grid.collides(candidate)) {
              placedRect = candidate;
            }
          }
        }
      }

      // Tight Archimedean spiral center-out
      if (!placedRect) {
        const startTheta = (i * 0.85) % (Math.PI * 2);
        const radiusStep = Math.max(1.8, Math.min(4, size * 0.08));
        for (let step = 0; step < 3000; step++) {
          const theta = startTheta + step * 0.32;
          const r = radiusStep * step * 0.32;
          const x = Math.round(cxStage + r * Math.cos(theta) * aspect - w / 2);
          const y = Math.round(cyStage + r * Math.sin(theta) - h / 2);
          if (x < 0 || y < 0 || x + w > W || y + h > H) {
            if (r > Math.max(W, H)) break;
            continue;
          }
          const candidate: Rect = { x, y, w, h };
          if (!grid.collides(candidate)) {
            placedRect = candidate;
            break;
          }
        }
      }

      if (placedRect) {
        grid.insert(placedRect);
        const extraV = Math.max(0, m.h - (m.ascent + m.descent));
        const baselineY = placedRect.y + padV + Math.round(extraV / 2) + m.ascent;
        placed.push({
          key: item.key,
          text: item.text,
          count: item.count,
          size,
          weight,
          x: placedRect.x,
          y: placedRect.y,
          w: placedRect.w,
          h: placedRect.h,
          baselineY,
          color: getWordColor(item.key, theme, { pastel, isTop }),
        });
      } else {
        anyMissed = true;
        break;
      }
    }

    if (placed.length >= bestPlaced.length) {
      bestPlaced = placed;
    }
    if (!anyMissed) break;
    scale *= 0.84;
  }

  return {
    placed: bestPlaced,
    droppedCount: Math.max(0, words.length - bestPlaced.length),
  };
}
