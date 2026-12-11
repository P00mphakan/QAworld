import { useState } from 'react';
import { Check, PlusCircle } from 'lucide-react';
import type {
  DeckId,
  SlideId,
  TypeAnswerAggregate,
  TypeAnswerCount,
  TypeAnswerSettings,
} from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { formatCount } from '../../lib/format.js';

const SAMPLE_ANSWERS: TypeAnswerCount[] = [
  { key: '32 ซี่', text: '32 ซี่', count: 14, isCorrect: true },
  { key: '28 ซี่', text: '28 ซี่', count: 5, isCorrect: false },
  { key: '30 ซี่', text: '30 ซี่', count: 2, isCorrect: false },
];

interface TypeAnswerViewProps {
  deckId?: DeckId;
  slideId: SlideId;
  settings: TypeAnswerSettings;
  aggregate?: TypeAnswerAggregate;
  answerRevealed?: boolean;
  showSample?: boolean;
  interactive?: boolean;
  joinHintText?: string;
  onApproved?: (agg: TypeAnswerAggregate) => void;
}

export function TypeAnswerView({
  deckId,
  slideId,
  settings,
  aggregate,
  answerRevealed = false,
  showSample = false,
  interactive = true,
  joinHintText,
  onApproved,
}: TypeAnswerViewProps) {
  const [approvingKey, setApprovingKey] = useState<string | null>(null);
  const realAnswers = aggregate?.topAnswers ?? [];
  const useSample = showSample && realAnswers.length === 0;
  const answers = useSample ? SAMPLE_ANSWERS : realAnswers;

  const validAccepted = settings.acceptedAnswers.filter((a) => a.trim().length > 0);

  const handleApprove = async (item: TypeAnswerCount) => {
    if (!deckId || !interactive || useSample) return;
    setApprovingKey(item.key);
    try {
      const res = await api.approveTypeAnswer(deckId, slideId, { answerText: item.text });
      if (res.aggregate.type === 'type_answer') {
        onApproved?.(res.aggregate);
      }
    } finally {
      setApprovingKey(null);
    }
  };

  if (!useSample && answers.length === 0 && !answerRevealed) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center text-center"
        style={{ gap: 'calc(16 * var(--u))' }}
      >
        <p
          className="font-medium m-0"
          style={{ fontSize: 'calc(36 * var(--u))', color: 'var(--stage-ink-2)' }}
        >
          รอคำตอบจากผู้เล่น…
        </p>
        {joinHintText && (
          <p
            className="m-0"
            style={{ fontSize: 'calc(26 * var(--u))', color: 'var(--stage-ink-2)', opacity: 0.85 }}
          >
            {joinHintText}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col overflow-y-auto" style={{ gap: 'calc(20 * var(--u))' }}>
      {/* Accepted Answers Banner when revealed */}
      {answerRevealed && validAccepted.length > 0 && (
        <div
          className="shrink-0 flex flex-wrap items-center rounded-2xl"
          style={{
            backgroundColor: 'var(--ml-success-soft)',
            color: 'var(--ml-success)',
            padding: 'calc(16 * var(--u)) calc(24 * var(--u))',
            gap: 'calc(12 * var(--u))',
          }}
        >
          <span className="font-bold" style={{ fontSize: 'calc(24 * var(--u))' }}>
            เฉลยคำตอบที่ถูกต้อง:
          </span>
          {validAccepted.map((ans, idx) => (
            <span
              key={idx}
              className="rounded-full font-bold bg-white"
              style={{
                padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
                fontSize: 'calc(24 * var(--u))',
                color: 'var(--ml-success)',
              }}
            >
              ✓ {ans}
            </span>
          ))}
        </div>
      )}

      {/* Submitted answer chips */}
      <div className="flex flex-wrap content-start" style={{ gap: 'calc(14 * var(--u))' }} aria-hidden={useSample ? 'true' : undefined}>
        {answers.map((item) => {
          const highlightCorrect = (answerRevealed || useSample) && item.isCorrect;
          return (
            <div
              key={item.key}
              className="group inline-flex items-center rounded-2xl border transition-all"
              style={{
                backgroundColor: highlightCorrect ? 'var(--ml-success-soft)' : 'var(--stage-surface)',
                borderColor: highlightCorrect ? '#177A4C' : 'var(--stage-border)',
                boxShadow: 'var(--stage-shadow-item)',
                padding: 'calc(14 * var(--u)) calc(22 * var(--u))',
                gap: 'calc(14 * var(--u))',
                opacity: useSample ? 0.65 : 1,
              }}
            >
              {highlightCorrect && (
                <Check
                  style={{ width: 'calc(24 * var(--u))', height: 'calc(24 * var(--u))', color: '#177A4C' }}
                  strokeWidth={3}
                  aria-hidden="true"
                />
              )}
              <span
                className="font-semibold"
                style={{
                  fontSize: 'calc(28 * var(--u))',
                  color: highlightCorrect ? '#177A4C' : 'var(--stage-ink)',
                }}
              >
                {item.text}
              </span>
              <span
                className="rounded-full font-bold tabular-nums"
                style={{
                  fontSize: 'calc(22 * var(--u))',
                  padding: 'calc(4 * var(--u)) calc(12 * var(--u))',
                  backgroundColor: highlightCorrect ? '#177A4C' : 'var(--stage-track)',
                  color: highlightCorrect ? '#FFFFFF' : 'var(--stage-ink-2)',
                }}
              >
                {formatCount(item.count)}
              </span>

              {interactive && !useSample && deckId && !item.isCorrect && (
                <button
                  type="button"
                  disabled={approvingKey === item.key}
                  onClick={() => void handleApprove(item)}
                  title="อนุมัติคำตอบนี้เป็นคำตอบที่ถูกต้อง"
                  className="inline-flex items-center rounded-full font-semibold cursor-pointer opacity-80 hover:opacity-100 transition-opacity"
                  style={{
                    fontSize: 'calc(18 * var(--u))',
                    padding: 'calc(4 * var(--u)) calc(12 * var(--u))',
                    gap: 'calc(6 * var(--u))',
                    backgroundColor: 'var(--ml-primary-soft)',
                    color: 'var(--ml-primary)',
                  }}
                >
                  <PlusCircle style={{ width: 'calc(16 * var(--u))', height: 'calc(16 * var(--u))' }} aria-hidden="true" />
                  <span>อนุมัติเป็นถูก</span>
                </button>
              )}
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
