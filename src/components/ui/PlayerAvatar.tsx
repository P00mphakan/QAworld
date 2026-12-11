import { useMemo } from 'react';

interface PlayerAvatarProps {
  seed: string;
  size?: number | string;
  className?: string;
}

const AVATAR_THEMES = [
  { bg: '#A5A6F6', fg: '#4B368F' }, // Lavender + deep purple (like Mentimeter ref)
  { bg: '#FCD34D', fg: '#92400E' }, // Sunny gold + amber
  { bg: '#6EE7B7', fg: '#065F46' }, // Mint + emerald
  { bg: '#FCA5A5', fg: '#991B1B' }, // Coral + crimson
  { bg: '#93C5FD', fg: '#1E3A8A' }, // Sky + navy
  { bg: '#F9A8D4', fg: '#831843' }, // Pink + berry
  { bg: '#C4B5FD', fg: '#4C1D95' }, // Violet + plum
  { bg: '#FDBA74', fg: '#9A3412' }, // Peach + rust
] as const;

function hashSeed(seed: string): number {
  let h = 2166136261;
  const str = seed || 'player';
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Cute deterministic symmetric 9x9 pixel-monster / geometric SVG avatar
 * inspired by Mentimeter's quiz join avatar.
 */
export function PlayerAvatar({ seed, size = 64, className = '' }: PlayerAvatarProps) {
  const { bg, fg, rects } = useMemo(() => {
    const h = hashSeed(seed.trim() || 'MentiPlayer');
    const theme = AVATAR_THEMES[h % AVATAR_THEMES.length]!;
    const variant = (h >>> 4) % 4;
    const pixels: Array<{ x: number; y: number }> = [];

    // Symmetric 9x9 pixel grid (cols 0..8, rows 0..8)
    // Ears / horns
    if (variant === 0) {
      pixels.push({ x: 2, y: 1 }, { x: 6, y: 1 });
    } else if (variant === 1) {
      pixels.push({ x: 1, y: 2 }, { x: 7, y: 2 });
    } else if (variant === 2) {
      pixels.push({ x: 3, y: 1 }, { x: 5, y: 1 });
    } else {
      pixels.push({ x: 2, y: 1 }, { x: 4, y: 1 }, { x: 6, y: 1 });
    }

    // Head body (rows 2..6, cols 2..6, with eyes carved out)
    for (let y = 2; y <= 6; y++) {
      for (let x = 2; x <= 6; x++) {
        // Cut corners at top row
        if (y === 2 && (x === 2 || x === 6)) continue;
        // Eyes at y=3..4, x=3 and x=5
        if ((y === 3 || y === 4) && (x === 3 || x === 5)) continue;
        // Smile/gap at y=6, x=4
        if (y === 6 && x === 4) continue;
        pixels.push({ x, y });
      }
    }

    // Little arms (variant-dependent)
    if (variant % 2 === 0) {
      pixels.push({ x: 1, y: 4 }, { x: 1, y: 3 }, { x: 7, y: 4 }, { x: 7, y: 3 });
    } else {
      pixels.push({ x: 1, y: 4 }, { x: 1, y: 5 }, { x: 7, y: 4 }, { x: 7, y: 5 });
    }

    // Feet
    pixels.push({ x: 2, y: 7 }, { x: 6, y: 7 });

    return { bg: theme.bg, fg: theme.fg, rects: pixels };
  }, [seed]);

  const dim = typeof size === 'number' ? `${size}px` : size;

  return (
    <svg
      viewBox="0 0 11 11"
      style={{ width: dim, height: dim }}
      className={`rounded-full shrink-0 block select-none ${className}`}
      aria-hidden="true"
    >
      <circle cx="5.5" cy="5.5" r="5.5" fill={bg} />
      <g transform="translate(1, 1)">
        {rects.map((p, idx) => (
          <rect
            key={idx}
            x={p.x}
            y={p.y}
            width="1.02"
            height="1.02"
            fill={fg}
          />
        ))}
      </g>
    </svg>
  );
}
