import { useEffect, useMemo, useRef, useState } from 'react';
import type { DeckId, SlideId, ThemeId, WordCloudAggregate, WordCount } from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { formatCount, formatPercent } from '../../lib/format.js';
import { useFontsReady } from '../../hooks/useFontsReady.js';
import { layoutWordCloud, type PlacedWord } from '../../wordcloud/layout.js';

const SAMPLE_WORDS: WordCount[] = [
  { key: 'ประทับใจ', text: 'ประทับใจ', count: 14 },
  { key: 'สนุก', text: 'สนุก', count: 11 },
  { key: 'fun', text: 'fun', count: 9 },
  { key: 'ได้ความรู้', text: 'ได้ความรู้', count: 8 },
  { key: 'อยากเรียนทันตะ', text: 'อยากเรียนทันตะ', count: 7 },
  { key: 'creative', text: 'creative', count: 6 },
  { key: 'inspiring', text: 'inspiring', count: 5 },
  { key: 'อบอุ่น', text: 'อบอุ่น', count: 4 },
];

interface WordCloudViewProps {
  deckId?: DeckId;
  slideId: SlideId;
  aggregate?: WordCloudAggregate;
  theme: ThemeId;
  widthUnits?: number;
  heightUnits?: number;
  showSample?: boolean;
  showNamesInFeed?: boolean;
  interactive?: boolean;
  joinHintText?: string;
}

interface TooltipState {
  word: PlacedWord;
  pinned: boolean;
  names: string[] | null;
  loading: boolean;
}

export function WordCloudView({
  deckId,
  slideId,
  aggregate,
  theme,
  widthUnits = 1776,
  heightUnits = 690,
  showSample = false,
  showNamesInFeed = true,
  interactive = true,
  joinHintText,
}: WordCloudViewProps) {
  const fontsRev = useFontsReady();
  const realWords = aggregate?.top ?? [];
  const hasRealData = realWords.length > 0;
  const useSample = showSample && !hasRealData;

  const wordsToRender = useSample ? SAMPLE_WORDS : realWords;
  const prevPositionsRef = useRef<Map<string, { cx: number; cy: number }>>(new Map());
  const prevCountsRef = useRef<Map<string, number>>(new Map());
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const respondentsCacheRef = useRef<Map<string, string[]>>(new Map());
  const hoverTimerRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Clear respondent cache when aggregate updates
  useEffect(() => {
    respondentsCacheRef.current.clear();
  }, [aggregate?.updatedAt, slideId]);

  const layout = useMemo(() => {
    void fontsRev;
    return layoutWordCloud(wordsToRender, {
      width: widthUnits,
      height: heightUnits,
      theme,
      pastel: useSample,
      prevPositions: prevPositionsRef.current,
    });
  }, [wordsToRender, widthUnits, heightUnits, theme, useSample, fontsRev]);

  // Track which keys grew or are new for subtle pop/ring feedback (max 3 rings)
  const { newKeys, grownKeys } = useMemo(() => {
    const nextNew = new Set<string>();
    const nextGrown = new Set<string>();
    if (!useSample) {
      const prevCounts = prevCountsRef.current;
      for (const p of layout.placed) {
        const prev = prevCounts.get(p.key);
        if (prev === undefined) {
          nextNew.add(p.key);
        } else if (p.count > prev && nextGrown.size < 3) {
          nextGrown.add(p.key);
        }
      }
    }
    return { newKeys: nextNew, grownKeys: nextGrown };
  }, [layout.placed, useSample]);

  useEffect(() => {
    const posMap = new Map<string, { cx: number; cy: number }>();
    const countMap = new Map<string, number>();
    for (const p of layout.placed) {
      posMap.set(p.key, { cx: p.x + p.w / 2, cy: p.y + p.h / 2 });
      countMap.set(p.key, p.count);
    }
    prevPositionsRef.current = posMap;
    prevCountsRef.current = countMap;
  }, [layout.placed]);

  // Close pinned tooltip on Escape or click outside
  useEffect(() => {
    if (!tooltip) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTooltip(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setTooltip(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [tooltip]);

  const loadTooltip = (word: PlacedWord, pinned: boolean) => {
    if (!interactive || useSample) return;
    const cacheKey = `${slideId}:${word.key}`;
    const cached = respondentsCacheRef.current.get(cacheKey);
    if (!showNamesInFeed || !deckId) {
      setTooltip({ word, pinned, names: [], loading: false });
      return;
    }
    if (cached) {
      setTooltip({ word, pinned, names: cached, loading: false });
      return;
    }
    setTooltip({ word, pinned, names: null, loading: true });
    void api
      .getWordRespondents(deckId, slideId, word.key)
      .then((res) => {
        respondentsCacheRef.current.set(cacheKey, res.names);
        setTooltip((curr) =>
          curr && curr.word.key === word.key
            ? { ...curr, names: res.names, loading: false }
            : curr,
        );
      })
      .catch(() => {
        setTooltip((curr) =>
          curr && curr.word.key === word.key
            ? { ...curr, names: [], loading: false }
            : curr,
        );
      });
  };

  if (!useSample && wordsToRender.length === 0) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center text-center"
        style={{ gap: 'calc(16 * var(--u))' }}
      >
        <svg
          viewBox="0 0 96 96"
          className="animate-ml-float"
          style={{ width: 'calc(112 * var(--u))', height: 'calc(112 * var(--u))' }}
          aria-hidden="true"
        >
          <circle cx="34" cy="34" r="18" fill="#E5566A" opacity="0.35" />
          <circle cx="62" cy="34" r="18" fill="#4353D6" opacity="0.35" />
          <circle cx="34" cy="62" r="18" fill="#0F7F72" opacity="0.35" />
          <circle cx="62" cy="62" r="18" fill="#A65F00" opacity="0.35" />
        </svg>
        <p
          className="font-medium m-0"
          style={{
            fontSize: 'calc(36 * var(--u))',
            lineHeight: 1.5,
            color: 'var(--stage-ink-2)',
          }}
        >
          รอคำตอบแรก…
        </p>
        {joinHintText && (
          <p
            className="m-0"
            style={{
              fontSize: 'calc(26 * var(--u))',
              lineHeight: 1.5,
              color: 'var(--stage-ink-2)',
              opacity: 0.85,
            }}
          >
            {joinHintText}
          </p>
        )}
      </div>
    );
  }

  const totalEntries = aggregate?.totalEntries ?? 0;
  const extraWords = Math.max(
    layout.droppedCount,
    (aggregate?.distinctWords ?? 0) - layout.placed.length,
  );

  return (
    <div ref={containerRef} className="relative w-full h-full">
      {/* Screen-reader accessible summary */}
      {!useSample && (
        <ol className="sr-only">
          {realWords.slice(0, 20).map((w) => (
            <li key={w.key}>
              {w.text}: {w.count} คน
            </li>
          ))}
        </ol>
      )}

      <svg
        viewBox={`0 0 ${widthUnits} ${heightUnits}`}
        width="100%"
        height="100%"
        overflow="visible"
        aria-hidden={useSample ? 'true' : undefined}
      >
        {layout.placed.map((p) => {
          const isNew = newKeys.has(p.key);
          const isGrown = grownKeys.has(p.key);
          return (
            <g
              key={p.key}
              style={{
                transform: `translate(${p.x + p.w / 2}px, ${p.baselineY}px)`,
                transition: 'transform 600ms var(--ease-out-expo), opacity 300ms var(--ease-standard)',
                cursor: interactive && !useSample ? 'pointer' : 'default',
              }}
              tabIndex={interactive && !useSample ? 0 : undefined}
              role={interactive && !useSample ? 'button' : undefined}
              aria-label={interactive && !useSample ? `${p.text}, ${p.count} ครั้ง` : undefined}
              onMouseEnter={() => {
                if (!interactive || useSample) return;
                if (hoverTimerRef.current) window.clearTimeout(hoverTimerRef.current);
                hoverTimerRef.current = window.setTimeout(() => {
                  setTooltip((curr) => {
                    if (curr?.pinned && curr.word.key !== p.key) return curr;
                    loadTooltip(p, false);
                    return curr;
                  });
                }, 150);
              }}
              onMouseLeave={() => {
                if (hoverTimerRef.current) {
                  window.clearTimeout(hoverTimerRef.current);
                  hoverTimerRef.current = null;
                }
                setTooltip((curr) => (curr && !curr.pinned ? null : curr));
              }}
              onClick={(e) => {
                if (!interactive || useSample) return;
                e.stopPropagation();
                loadTooltip(p, true);
              }}
              onKeyDown={(e) => {
                if (!interactive || useSample) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  loadTooltip(p, true);
                }
              }}
            >
              {isGrown && (
                <rect
                  x={-p.w / 2 - 4}
                  y={-p.h * 0.72}
                  width={p.w + 8}
                  height={p.h}
                  rx={12}
                  fill="none"
                  stroke={p.color}
                  strokeWidth={3}
                  opacity={0.35}
                />
              )}
              <text
                textAnchor="middle"
                fontSize={p.size}
                fontWeight={p.weight}
                fill={p.color}
                style={{
                  fontFamily: 'var(--font-sans)',
                  transition: 'font-size 600ms var(--ease-out-expo)',
                  animation: isNew ? 'ml-word-pop 600ms var(--ease-spring) both' : undefined,
                }}
              >
                {p.text}
              </text>
            </g>
          );
        })}
      </svg>

      {useSample && (
        <div
          className="absolute right-0 bottom-0 rounded-full font-semibold pointer-events-none"
          style={{
            backgroundColor: 'var(--stage-track)',
            color: 'var(--stage-ink-2)',
            fontSize: 'calc(20 * var(--u))',
            padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
            lineHeight: 1.4,
          }}
        >
          ตัวอย่าง · Sample
        </div>
      )}

      {!useSample && extraWords > 0 && (
        <div
          className="absolute right-0 bottom-0 rounded-full font-semibold"
          style={{
            backgroundColor: 'var(--stage-track)',
            color: 'var(--stage-ink-2)',
            fontSize: 'calc(20 * var(--u))',
            padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
            lineHeight: 1.4,
          }}
        >
          +{formatCount(extraWords)} คำอื่น
        </div>
      )}

      {tooltip && (
        <div
          role="dialog"
          aria-label={`รายละเอียดคำว่า ${tooltip.word.text}`}
          className="absolute z-[var(--z-popover)] rounded-xl"
          style={{
            left: `${Math.min(72, Math.max(28, ((tooltip.word.x + tooltip.word.w / 2) / widthUnits) * 100))}%`,
            top: `${Math.min(72, Math.max(12, (tooltip.word.y / heightUnits) * 100))}%`,
            transform: 'translate(-50%, -105%)',
            minWidth: '220px',
            maxWidth: '320px',
            backgroundColor: 'var(--stage-surface)',
            color: 'var(--stage-ink)',
            border: '1px solid var(--stage-border)',
            boxShadow: 'var(--stage-shadow-card)',
            padding: '12px 14px',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="font-bold text-base leading-[1.4] break-words">{tooltip.word.text}</div>
          <div
            className="text-xs tabular-nums mt-0.5 leading-[1.5]"
            style={{ color: 'var(--stage-ink-2)' }}
          >
            {formatCount(tooltip.word.count)} ครั้ง
            {totalEntries > 0 ? ` · ${formatPercent(tooltip.word.count, totalEntries)} ของคำตอบ` : ''}
          </div>
          {showNamesInFeed && (
            <div
              className="mt-2 pt-2 text-xs leading-[1.6] break-words"
              style={{ borderTop: '1px solid var(--stage-border)', overflowWrap: 'anywhere' }}
            >
              {tooltip.loading ? (
                <span style={{ color: 'var(--stage-ink-2)' }}>กำลังโหลดรายชื่อ…</span>
              ) : tooltip.names && tooltip.names.length > 0 ? (
                <>
                  <span>{tooltip.names.slice(0, 10).join(', ')}</span>
                  {tooltip.names.length > 10 && (
                    <span style={{ color: 'var(--stage-ink-2)' }}>
                      {' '}
                      … และอีก {tooltip.names.length - 10} คน
                    </span>
                  )}
                </>
              ) : (
                <span style={{ color: 'var(--stage-ink-2)' }}>ไม่พบรายชื่อผู้ตอบ</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
