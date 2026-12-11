import { useState } from 'react';
import { ThumbsUp, Check } from 'lucide-react';
import type { DeckId, QaAggregate, QaItem, SlideId, SubmissionId } from '../../../shared/types.js';
import { api } from '../../lib/api.js';

const SAMPLE_QA: QaItem[] = [
  {
    submissionId: 'q1',
    participantName: 'น้องเฟิร์น',
    text: 'รอบ Portfolio ต้องเตรียมผลงานด้านไหนบ้างคะ?',
    upvotes: 18,
    answered: false,
    submittedAt: 1,
  },
  {
    submissionId: 'q2',
    participantName: 'Tonkla',
    text: 'เรียนทันตะปี 1-2 มีเรียนวิชาอะไรบ้าง และหนักไหมครับ?',
    upvotes: 12,
    answered: false,
    submittedAt: 2,
  },
  {
    submissionId: 'q3',
    participantName: 'Mint',
    text: 'มีหอพักนักศึกษาใกล้คณะไหมคะ?',
    upvotes: 7,
    answered: true,
    submittedAt: 3,
  },
];

interface QaViewProps {
  deckId?: DeckId;
  slideId: SlideId;
  aggregate?: QaAggregate;
  showSample?: boolean;
  showNames?: boolean;
  interactive?: boolean;
  joinHintText?: string;
  onAggregateUpdated?: (agg: QaAggregate) => void;
}

export function QaView({
  deckId,
  slideId,
  aggregate,
  showSample = false,
  showNames = true,
  interactive = false,
  joinHintText,
  onAggregateUpdated,
}: QaViewProps) {
  const [busyId, setBusyId] = useState<SubmissionId | null>(null);
  const realItems = aggregate?.items ?? [];
  const useSample = showSample && realItems.length === 0;
  const items = useSample ? SAMPLE_QA : realItems;

  if (!useSample && items.length === 0) {
    return (
      <div
        className="w-full h-full flex flex-col items-center justify-center text-center"
        style={{ gap: 'calc(16 * var(--u))' }}
      >
        <p
          className="font-medium m-0"
          style={{ fontSize: 'calc(36 * var(--u))', color: 'var(--stage-ink-2)' }}
        >
          ยังไม่มีคำถามจากผู้ฟัง…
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

  const handleToggleAnswered = async (item: QaItem) => {
    if (!deckId || !interactive || useSample) return;
    setBusyId(item.submissionId);
    try {
      const res = await api.qaMarkAnswered(deckId, slideId, item.submissionId, {
        answered: !item.answered,
      });
      if (res.aggregate.type === 'qa') {
        onAggregateUpdated?.(res.aggregate);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="relative w-full h-full overflow-y-auto pr-1">
      <div className="flex flex-col" style={{ gap: 'calc(14 * var(--u))' }} aria-hidden={useSample ? 'true' : undefined}>
        {items.slice(0, 30).map((item) => (
          <div
            key={item.submissionId}
            className="flex items-center justify-between"
            style={{
              backgroundColor: 'var(--stage-surface)',
              border: '1px solid var(--stage-border)',
              boxShadow: 'var(--stage-shadow-item)',
              borderRadius: 'calc(18 * var(--u))',
              padding: 'calc(18 * var(--u)) calc(24 * var(--u))',
              gap: 'calc(20 * var(--u))',
              opacity: useSample ? 0.65 : item.answered ? 0.55 : 1,
            }}
          >
            {/* Upvote pill */}
            <div
              className="shrink-0 flex flex-col items-center justify-center font-bold tabular-nums"
              style={{
                minWidth: 'calc(84 * var(--u))',
                padding: 'calc(10 * var(--u)) calc(14 * var(--u))',
                borderRadius: 'calc(14 * var(--u))',
                backgroundColor: 'var(--ml-primary-soft)',
                color: 'var(--ml-primary)',
                fontSize: 'calc(26 * var(--u))',
              }}
            >
              <ThumbsUp style={{ width: 'calc(22 * var(--u))', height: 'calc(22 * var(--u))' }} aria-hidden="true" />
              <span>{item.upvotes}</span>
            </div>

            {/* Question text + author */}
            <div className="flex-1 min-w-0">
              <p
                className="m-0 font-medium break-words"
                style={{
                  fontSize: 'calc(28 * var(--u))',
                  lineHeight: 1.45,
                  color: 'var(--stage-ink)',
                  textDecoration: item.answered ? 'line-through' : 'none',
                }}
              >
                {item.text}
              </p>
              {showNames && item.participantName && (
                <div
                  className="mt-1 font-semibold"
                  style={{ fontSize: 'calc(20 * var(--u))', color: 'var(--stage-ink-2)' }}
                >
                  โดย {item.participantName}
                </div>
              )}
            </div>

            {/* Presenter Answered toggle */}
            {interactive && !useSample && deckId ? (
              <button
                type="button"
                disabled={busyId === item.submissionId}
                onClick={() => void handleToggleAnswered(item)}
                className="shrink-0 inline-flex items-center rounded-full font-semibold cursor-pointer border transition-colors"
                style={{
                  fontSize: 'calc(20 * var(--u))',
                  padding: 'calc(8 * var(--u)) calc(18 * var(--u))',
                  gap: 'calc(8 * var(--u))',
                  backgroundColor: item.answered ? 'var(--ml-success-soft)' : 'var(--stage-track)',
                  borderColor: item.answered ? 'var(--ml-success)' : 'var(--stage-border)',
                  color: item.answered ? 'var(--ml-success)' : 'var(--stage-ink-2)',
                }}
              >
                <Check style={{ width: 'calc(18 * var(--u))', height: 'calc(18 * var(--u))' }} aria-hidden="true" />
                <span>{item.answered ? 'ตอบแล้ว ✓' : 'ตอบแล้ว'}</span>
              </button>
            ) : item.answered ? (
              <span
                className="shrink-0 inline-flex items-center rounded-full font-semibold"
                style={{
                  fontSize: 'calc(18 * var(--u))',
                  padding: 'calc(6 * var(--u)) calc(14 * var(--u))',
                  backgroundColor: 'var(--ml-success-soft)',
                  color: 'var(--ml-success)',
                }}
              >
                ตอบแล้ว ✓
              </span>
            ) : null}
          </div>
        ))}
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
