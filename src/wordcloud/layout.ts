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
  return Math.max(24, Math.round(s / 2) * 2);
}

/**
 * Deterministic horizontal-only Archimedean spiral Word Cloud layout inside a WxH stage region
 * (typically inside the 1920x1080 reference coordinate system).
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

  const capped = words.slice(0, LIMITS.wcTopN);
  const cMax = capped[0]!.count;
  const cMin = capped[capped.length - 1]!.count;
  const span = Math.max(1, cMax - cMin);

  // Base min/max font sizes from UX spec (28u .. 168u on 1080u height)
  const baseMinF = Math.max(28, Math.round(H * 0.038));
  let baseMaxF = Math.min(168, Math.round(H * 0.23));
  if (capped.length > 60) {
    baseMaxF = Math.round(baseMaxF * 0.8);
  }

  // Ensure the longest or top word fits horizontally within 88% of width
  const topWord = capped[0]!;
  const probeBox = measureWord(topWord.text, 100, 700);
  if (probeBox.w > 0) {
    const maxAllowedByWidth = Math.floor((W * 0.88 * 100) / probeBox.w);
    baseMaxF = Math.min(baseMaxF, Math.max(baseMinF + 6, maxAllowedByWidth));
  }

  const sorted = [...capped].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
  });

  const cxStage = W / 2;
  const cyStage = H / 2;
  const aspect = W / Math.max(1, H);
  const topKey = sorted[0]?.key;

  let scale = 1;
  let bestPlaced: PlacedWord[] = [];

  for (let attempt = 0; attempt < 6; attempt++) {
    const grid = new SpatialHash();
    const placed: PlacedWord[] = [];
    let top30Missed = false;

    for (let i = 0; i < sorted.length; i++) {
      const item = sorted[i]!;
      const isTop = item.key === topKey && !pastel;
      const weight = isTop ? 700 : 600;
      const ratio = cMax === cMin ? (i === 0 ? 1 : Math.max(0.2, 1 - i * 0.08)) : (item.count - cMin) / span;
      const rawSize = (baseMinF + (baseMaxF - baseMinF) * Math.sqrt(ratio)) * scale;
      const size = quantizeSize(rawSize);

      const m = measureWord(item.text, size, weight);
      const padH = Math.ceil(size * 0.16);
      const padV = Math.ceil(size * 0.12);
      const w = m.w + padH * 2;
      const h = m.h + padV * 2;

      if (w > W || h > H) {
        if (i < 30) top30Missed = true;
        continue;
      }

      let placedRect: Rect | null = null;

      // Try previous center first for visual stability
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

      // Archimedean spiral center-out
      if (!placedRect) {
        const startTheta = (i * 0.7) % (Math.PI * 2);
        for (let step = 0; step < 2000; step++) {
          const theta = startTheta + step * 0.35;
          const r = 4 * step * 0.35;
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
      } else if (i < 30) {
        top30Missed = true;
      }
    }

    bestPlaced = placed;
    if (!top30Missed) break;
    scale *= 0.88;
  }

  return {
    placed: bestPlaced,
    droppedCount: Math.max(0, words.length - bestPlaced.length),
  };
}
