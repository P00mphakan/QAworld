import type { CSSProperties } from 'react';

interface BrandLogoProps {
  size?: number | string;
  showWordmark?: boolean;
  stageThemed?: boolean;
  className?: string;
}

export function BrandLogo({
  size = 28,
  showWordmark = true,
  stageThemed = false,
  className = '',
}: BrandLogoProps) {
  const heightVal = typeof size === 'number' ? `${size}px` : size;
  const style: CSSProperties = {
    height: heightVal,
    fontSize: `calc(${heightVal} * 0.68)`,
    lineHeight: 1.2,
    color: stageThemed ? 'var(--stage-ink, #101834)' : 'var(--ml-ink, #101834)',
  };

  return (
    <span
      className={`inline-flex items-center gap-[0.42em] font-bold tracking-tight select-none ${className}`}
      style={style}
    >
      <svg
        viewBox="0 0 36 28"
        style={{ height: '0.88em', width: 'auto', display: 'block', flexShrink: 0 }}
        aria-hidden="true"
      >
        <rect x="0" y="6" width="14" height="22" rx="4" fill="#C73B34" />
        <rect x="18" y="0" width="18" height="28" rx="4" fill="#4353D6" />
      </svg>
      {showWordmark && (
        <span lang="en" style={{ fontFamily: 'var(--font-num)' }}>
          DENT QA LIVE
        </span>
      )}
    </span>
  );
}
