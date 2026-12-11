import { Check } from 'lucide-react';
import type {
  ChoiceOption,
  SelectAnswerAggregate,
  SelectAnswerSettings,
  ThemeId,
} from '../../../shared/types.js';
import { formatCount, formatPercent } from '../../lib/format.js';
import { getMcBarColor } from '../../wordcloud/palette.js';

const SAMPLE_COUNTS = [14, 6, 4, 2, 1, 1];

interface SelectAnswerViewProps {
  options: readonly ChoiceOption[];
  settings: SelectAnswerSettings;
  aggregate?: SelectAnswerAggregate;
  theme: ThemeId;
  answerRevealed?: boolean;
  showSample?: boolean;
}

export function SelectAnswerView({
  options,
  aggregate,
  theme,
  answerRevealed = false,
  showSample = false,
}: SelectAnswerViewProps) {
  const totalRespondents = aggregate?.respondents ?? 0;
  const totalSelections = aggregate?.totalSelections ?? 0;
  const useSample = showSample && totalSelections === 0;

  const counts = options.map((opt, idx) =>
    useSample ? SAMPLE_COUNTS[idx % SAMPLE_COUNTS.length]! : (aggregate?.counts[opt.id] ?? 0),
  );
  const maxCount = Math.max(1, ...counts);
  const denom = useSample
    ? counts.reduce((a, b) => a + b, 0)
    : Math.max(1, totalRespondents || totalSelections);

  const count = options.length;
  const barWidthU = count <= 4 ? 190 : 145;
  const gapU = Math.max(32, Math.round(barWidthU * 0.45));

  return (
    <div className="relative w-full h-full flex flex-col justify-end">
      <div
        className="w-full h-full flex items-end justify-center"
        style={{ gap: `calc(${gapU} * var(--u))`, paddingBottom: 'calc(16 * var(--u))' }}
        aria-hidden={useSample ? 'true' : undefined}
      >
        {options.map((opt, idx) => {
          const val = counts[idx] ?? 0;
          const pctHeight = maxCount > 0 ? Math.max(val > 0 ? 4 : 0, (val / maxCount) * 100) : 0;
          const baseColor = getMcBarColor(theme, idx, {
            pastel: useSample,
            customColor: opt.color,
          });
          const isCorrect = Boolean(opt.isCorrect);
          const barColor = answerRevealed && isCorrect ? '#177A4C' : baseColor;
          const dimBar = answerRevealed && !isCorrect;

          return (
            <div
              key={opt.id}
              className="relative flex flex-col items-center h-full justify-end transition-opacity duration-300"
              style={{
                width: `calc(${barWidthU} * var(--u))`,
                opacity: dimBar ? 0.42 : 1,
              }}
            >
              <div
                className="tabular-nums text-center mb-[calc(10*var(--u))] flex items-center gap-1.5"
                style={{
                  fontSize: 'calc(38 * var(--u))',
                  lineHeight: 1.2,
                  fontWeight: answerRevealed && isCorrect ? 800 : 600,
                  color: answerRevealed && isCorrect ? '#177A4C' : 'var(--stage-ink)',
                  fontFamily: 'var(--font-num)',
                }}
              >
                {answerRevealed && isCorrect && (
                  <Check
                    style={{ width: 'calc(32 * var(--u))', height: 'calc(32 * var(--u))' }}
                    strokeWidth={3}
                    aria-hidden="true"
                  />
                )}
                <span>{formatCount(val)}</span>
                <span style={{ fontSize: 'calc(24 * var(--u))', opacity: 0.7 }}>
                  ({formatPercent(val, denom)})
                </span>
              </div>

              <div
                className="relative w-full overflow-hidden"
                style={{
                  height: '60%',
                  backgroundColor: 'var(--stage-track)',
                  borderRadius: 'calc(12 * var(--u)) calc(12 * var(--u)) 0 0',
                  boxShadow:
                    answerRevealed && isCorrect ? '0 0 0 3px #177A4C' : undefined,
                }}
              >
                <div
                  className="absolute bottom-0 left-0 right-0"
                  style={{
                    height: `${pctHeight}%`,
                    backgroundColor: barColor,
                    borderRadius: 'calc(12 * var(--u)) calc(12 * var(--u)) 0 0',
                    transition: 'height var(--dur-4) var(--ease-out-expo)',
                  }}
                />
              </div>

              <div
                className="w-full"
                style={{
                  height: 'calc(2 * var(--u))',
                  backgroundColor: 'var(--stage-border)',
                }}
              />

              <div
                title={opt.label}
                className="thai-clamp-2 w-full text-center font-medium"
                style={{
                  marginTop: 'calc(16 * var(--u))',
                  minHeight: 'calc(92 * var(--u))',
                  fontSize: 'calc(30 * var(--u))',
                  color: answerRevealed && isCorrect ? '#177A4C' : 'var(--stage-ink)',
                  fontWeight: answerRevealed && isCorrect ? 700 : 500,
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
          }}
        >
          ตัวอย่าง · Sample
        </div>
      )}
    </div>
  );
}
