import { useEffect, useRef, useState } from 'react';
import type {
  ChoiceOption,
  MultipleChoiceAggregate,
  ThemeId,
} from '../../../shared/types.js';
import { formatCount, formatPercent } from '../../lib/format.js';
import { getMcBarColor } from '../../wordcloud/palette.js';

const SAMPLE_WEIGHTS = [40, 25, 20, 15, 12, 10, 8, 6];

interface McBarChartProps {
  options: readonly ChoiceOption[];
  aggregate?: MultipleChoiceAggregate;
  theme: ThemeId;
  showPercentages: boolean;
  showSample?: boolean;
  singleColor?: boolean;
  interactive?: boolean;
  orientation?: 'vertical' | 'horizontal';
  compact?: boolean;
}

export function McBarChart({
  options,
  aggregate,
  theme,
  showPercentages,
  showSample = false,
  singleColor = false,
  interactive = true,
  orientation = 'vertical',
  compact = false,
}: McBarChartProps) {
  const totalRespondents = aggregate?.respondents ?? 0;
  const totalSelections = aggregate?.totalSelections ?? 0;
  const hasRealData = totalSelections > 0;
  const useSample = showSample && !hasRealData;

  const counts = options.map((opt, idx) =>
    useSample ? SAMPLE_WEIGHTS[idx % SAMPLE_WEIGHTS.length]! : (aggregate?.counts[opt.id] ?? 0),
  );
  const maxCount = Math.max(1, ...counts);
  const sampleTotal = counts.reduce((acc, n) => acc + n, 0);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hoveredId) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setHoveredId(null);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [hoveredId]);

  const count = options.length;
  // Bar width in stage units: up to 200u, shrink cleanly for 6-8 options
  const barWidthU = count <= 4 ? 190 : count <= 6 ? 150 : 120;
  const gapU = Math.max(32, Math.round(barWidthU * 0.45));

  if (orientation === 'horizontal') {
    const rowGapU = count <= 4 ? 22 : count <= 6 ? 14 : 10;
    const barHeightU = count <= 4 ? 44 : count <= 6 ? 32 : 24;
    const labelSizeU = count <= 4 ? 28 : count <= 6 ? 24 : 20;
    const valSizeU = count <= 4 ? 28 : count <= 6 ? 24 : 20;

    return (
      <div ref={containerRef} className="relative w-full h-full flex flex-col justify-center">
        {!useSample && (
          <ol className="sr-only">
            {options.map((opt, idx) => (
              <li key={opt.id}>
                {opt.label}: {counts[idx] ?? 0} คน (
                {formatPercent(counts[idx] ?? 0, totalRespondents || totalSelections)})
              </li>
            ))}
          </ol>
        )}

        <div
          className="w-full flex flex-col justify-center"
          style={{ gap: `calc(${rowGapU} * var(--u))` }}
          aria-hidden={useSample ? 'true' : undefined}
        >
          {options.map((opt, idx) => {
            const val = counts[idx] ?? 0;
            const pctWidth = maxCount > 0 ? Math.max(val > 0 ? 4 : 0, (val / maxCount) * 100) : 0;
            const isLeader = !useSample && val > 0 && val === maxCount;
            const color = getMcBarColor(theme, idx, {
              pastel: useSample,
              singleColor,
              customColor: opt.color,
            });
            const pctDenom = useSample ? sampleTotal : Math.max(1, totalRespondents || totalSelections);
            const displayValue = showPercentages
              ? formatPercent(val, pctDenom)
              : formatCount(val);

            return (
              <div key={opt.id} className="w-full flex flex-col" style={{ gap: 'calc(8 * var(--u))' }}>
                <div className="flex items-baseline justify-between gap-3">
                  <div
                    title={opt.label}
                    className="truncate font-medium min-w-0 flex-1"
                    style={{
                      fontSize: `calc(${labelSizeU} * var(--u))`,
                      lineHeight: 1.3,
                      color: 'var(--stage-ink)',
                    }}
                  >
                    {opt.label}
                  </div>
                  <div
                    className="tabular-nums shrink-0"
                    style={{
                      fontSize: `calc(${valSizeU} * var(--u))`,
                      lineHeight: 1.2,
                      fontWeight: isLeader ? 700 : 600,
                      color: 'var(--stage-ink)',
                      fontFamily: 'var(--font-num)',
                    }}
                  >
                    {displayValue}
                  </div>
                </div>
                <div
                  className="relative w-full overflow-hidden"
                  style={{
                    height: `calc(${barHeightU} * var(--u))`,
                    backgroundColor: 'var(--stage-track)',
                    borderRadius: 'calc(10 * var(--u))',
                  }}
                >
                  <div
                    className="absolute inset-y-0 left-0"
                    style={{
                      width: `${pctWidth}%`,
                      backgroundColor: color,
                      borderRadius: 'calc(10 * var(--u))',
                      transition: 'width var(--dur-4) var(--ease-out-expo)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {useSample && (
          <div
            className="absolute right-0 bottom-0 rounded-full font-semibold pointer-events-none"
            style={{
              backgroundColor: 'var(--stage-track)',
              color: 'var(--stage-ink-2)',
              fontSize: 'calc(18 * var(--u))',
              padding: 'calc(4 * var(--u)) calc(14 * var(--u))',
              lineHeight: 1.4,
            }}
          >
            ตัวอย่าง · Sample
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative w-full h-full flex flex-col justify-end">
      {!useSample && (
        <ol className="sr-only">
          {options.map((opt, idx) => (
            <li key={opt.id}>
              {opt.label}: {counts[idx] ?? 0} คน (
              {formatPercent(counts[idx] ?? 0, totalRespondents || totalSelections)})
            </li>
          ))}
        </ol>
      )}

      <div
        className="w-full h-full flex items-end justify-center"
        style={{ gap: `calc(${gapU} * var(--u))`, paddingBottom: 'calc(16 * var(--u))' }}
        aria-hidden={useSample ? 'true' : undefined}
      >
        {options.map((opt, idx) => {
          const val = counts[idx] ?? 0;
          const pctHeight = maxCount > 0 ? Math.max(val > 0 ? 4 : 0, (val / maxCount) * 100) : 0;
          const isLeader = !useSample && val > 0 && val === maxCount;
          const color = getMcBarColor(theme, idx, {
            pastel: useSample,
            singleColor,
            customColor: opt.color,
          });
          const pctDenom = useSample ? sampleTotal : Math.max(1, totalRespondents || totalSelections);
          const displayValue = showPercentages
            ? formatPercent(val, pctDenom)
            : formatCount(val);

          const isTooltipOpen = interactive && !useSample && hoveredId === opt.id;

          return (
            <div
              key={opt.id}
              className="relative flex flex-col items-center h-full justify-end"
              style={{ width: `calc(${barWidthU} * var(--u))` }}
            >
              {/* Tooltip */}
              {isTooltipOpen && (
                <div
                  role="status"
                  className="absolute z-[var(--z-popover)] rounded-xl pointer-events-none"
                  style={{
                    bottom: 'calc(100% + 8px)',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    minWidth: '180px',
                    maxWidth: '280px',
                    backgroundColor: 'var(--stage-surface)',
                    color: 'var(--stage-ink)',
                    border: '1px solid var(--stage-border)',
                    boxShadow: 'var(--stage-shadow-card)',
                    padding: '10px 14px',
                  }}
                >
                  <div className="font-semibold text-sm leading-[1.45] break-words">
                    {opt.label}
                  </div>
                  <div
                    className="text-xs tabular-nums mt-0.5 leading-[1.4]"
                    style={{ color: 'var(--stage-ink-2)' }}
                  >
                    {formatCount(val)} คน ({formatPercent(val, pctDenom)})
                  </div>
                </div>
              )}

              {/* Value label above bar */}
              <div
                className="tabular-nums text-center"
                style={{
                  marginBottom: compact ? 'calc(6 * var(--u))' : 'calc(12 * var(--u))',
                  fontSize: compact ? 'calc(32 * var(--u))' : 'calc(44 * var(--u))',
                  lineHeight: 1.2,
                  fontWeight: isLeader ? 700 : 600,
                  color: 'var(--stage-ink)',
                  fontFamily: 'var(--font-num)',
                }}
              >
                {displayValue}
              </div>

              {/* Ghost track + animated fill */}
              <button
                type="button"
                disabled={!interactive || useSample}
                title={`${opt.label} — ${formatCount(val)} (${formatPercent(val, pctDenom)})`}
                onMouseEnter={() => {
                  if (interactive && !useSample) setHoveredId(opt.id);
                }}
                onMouseLeave={() => {
                  setHoveredId((curr) => (curr === opt.id ? null : curr));
                }}
                onClick={() => {
                  if (interactive && !useSample) {
                    setHoveredId((curr) => (curr === opt.id ? null : opt.id));
                  }
                }}
                className="relative w-full overflow-hidden border-0 p-0 bg-transparent text-left focus-visible:outline-2"
                style={{
                  height: '62%',
                  backgroundColor: 'var(--stage-track)',
                  borderRadius: 'calc(12 * var(--u)) calc(12 * var(--u)) 0 0',
                  cursor: interactive && !useSample ? 'pointer' : 'default',
                }}
              >
                <div
                  className="absolute bottom-0 left-0 right-0"
                  style={{
                    height: `${pctHeight}%`,
                    backgroundColor: color,
                    borderRadius: 'calc(12 * var(--u)) calc(12 * var(--u)) 0 0',
                    transition: 'height var(--dur-4) var(--ease-out-expo)',
                  }}
                />
              </button>

              {/* Baseline */}
              <div
                className="w-full"
                style={{
                  height: 'calc(2 * var(--u))',
                  backgroundColor: 'var(--stage-border)',
                }}
              />

              {/* Option label (2-line Thai-safe clamp) */}
              <div
                title={opt.label}
                className="thai-clamp-2 w-full text-center font-medium"
                style={{
                  marginTop: compact ? 'calc(10 * var(--u))' : 'calc(16 * var(--u))',
                  minHeight: compact ? 'calc(56 * var(--u))' : 'calc(92 * var(--u))',
                  fontSize: compact ? 'calc(24 * var(--u))' : 'calc(30 * var(--u))',
                  color: 'var(--stage-ink)',
                  textWrap: 'balance',
                }}
              >
                {opt.label}
              </div>
            </div>
          );
        })}
      </div>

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
    </div>
  );
}
