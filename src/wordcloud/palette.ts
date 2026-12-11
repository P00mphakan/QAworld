import type { ThemeId } from '../../shared/types.js';

export const WC_PALETTES: Record<
  ThemeId,
  { vibrant: readonly string[]; pastel: readonly string[] }
> = {
  light: {
    vibrant: [
      '#4353D6',
      '#C73B34',
      '#4A5068',
      '#B0406E',
      '#0F7F72',
      '#A65F00',
      '#7A4BD0',
      '#1F6FB8',
    ],
    pastel: [
      '#C9CDF6',
      '#F2C9C4',
      '#C8CAD6',
      '#EBC6D3',
      '#BFE3DD',
      '#F1DDBB',
      '#DCCDF5',
      '#C3DCF2',
    ],
  },
  warm: {
    vibrant: [
      '#B4462B',
      '#8A5A00',
      '#2F6F5E',
      '#A23B5C',
      '#5B4BA8',
      '#7A4E2D',
      '#2E6497',
      '#6B7A1E',
    ],
    pastel: [
      '#E6BFB5',
      '#E5D0A8',
      '#B8D4CC',
      '#E2BAC6',
      '#C4BEE3',
      '#D6C3B4',
      '#B9CDE2',
      '#CFD6A7',
    ],
  },
  dark: {
    vibrant: [
      '#8C9BFF',
      '#FF8A80',
      '#5EE0C8',
      '#FFB86B',
      '#D59BFF',
      '#7CC7FF',
      '#FF8FC0',
      '#C6E86B',
    ],
    pastel: [
      '#3B4275',
      '#683F44',
      '#2C5C5E',
      '#674F3D',
      '#574475',
      '#365475',
      '#673F5B',
      '#51613C',
    ],
  },
};

/** FNV-1a 32-bit hash for deterministic slot selection across re-layouts. */
export function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function getWordColor(
  key: string,
  theme: ThemeId,
  opts?: { pastel?: boolean; isTop?: boolean },
): string {
  const palette = opts?.pastel ? WC_PALETTES[theme].pastel : WC_PALETTES[theme].vibrant;
  if (opts?.isTop) {
    return palette[0]!;
  }
  return palette[hashKey(key) % palette.length]!;
}

export function getMcBarColor(
  theme: ThemeId,
  index: number,
  opts?: { pastel?: boolean; singleColor?: boolean; customColor?: string },
): string {
  if (opts?.singleColor) {
    return WC_PALETTES[theme].vibrant[0]!;
  }
  if (opts?.customColor && !opts.pastel) {
    return opts.customColor;
  }
  const palette = opts?.pastel ? WC_PALETTES[theme].pastel : WC_PALETTES[theme].vibrant;
  return palette[index % palette.length]!;
}
