import { useState } from 'react';
import { ThumbsUp, Send, Check, AlertCircle } from 'lucide-react';
import { LIMITS } from '../../../shared/constants.js';
import { graphemeLength } from '../../../shared/normalize.js';
import type { PublicSlide, QaItem, RoomCode, SubmissionId } from '../../../shared/types.js';
import { api } from '../../lib/api.js';

type QaPublicSlide = Extract<PublicSlide, { type: 'qa' }>;

interface QaFormProps {
  roomCode: RoomCode;
  token: string;
  slide: QaPublicSlide;
  qaItems: QaItem[];
  submitting: boolean;
  error: string | null;
  onSubmitQuestion: (text: string) => Promise<boolean>;
}

export function QaForm({
  roomCode,
  token,
  slide,
  qaItems,
  submitting,
  error,
  onSubmitQuestion,
}: QaFormProps) {
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [upvotedMap, setUpvotedMap] = useState<Record<SubmissionId, { upvoted: boolean; upvotes: number }>>({});
  const [upvotingId, setUpvotingId] = useState<SubmissionId | null>(null);

  const gLen = graphemeLength(text.trim());
  const isOver = gLen > LIMITS.qaMaxLen;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setLocalError('กรุณาพิมพ์คำถามก่อนส่ง');
      return;
    }
    if (isOver) {
      setLocalError(`คำถามยาวได้ไม่เกิน ${LIMITS.qaMaxLen} ตัวอักษร`);
      return;
    }
    const ok = await onSubmitQuestion(trimmed);
    if (ok) {
      setText('');
    }
  };

  const handleUpvote = async (item: QaItem) => {
    if (!slide.settings.allowUpvotes || upvotingId === item.submissionId) return;
    setUpvotingId(item.submissionId);
    try {
      const res = await api.qaUpvote(roomCode, token, {
        slideId: slide.id,
        submissionId: item.submissionId,
      });
      setUpvotedMap((prev) => ({
        ...prev,
        [item.submissionId]: { upvoted: res.upvoted, upvotes: res.upvotes },
      }));
    } catch {
      // ignore transient error
    } finally {
      setUpvotingId(null);
    }
  };

  return (
    <div className="flex flex-col flex-1 space-y-5">
      <div>
        <h1 className="m-0 text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)]">
          {slide.question}
        </h1>
      </div>

      {/* Ask a question card */}
      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="rounded-2xl bg-white p-4 shadow-[var(--shadow-1)] space-y-3"
      >
        <label htmlFor="qa-question-input" className="sr-only">
          พิมพ์คำถามของคุณ
        </label>
        <textarea
          id="qa-question-input"
          rows={3}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setLocalError(null);
          }}
          placeholder="ถามคำถามของคุณที่นี่…"
          className="ml-field-input w-full text-base resize-none"
        />
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-xs tabular-nums ${
              isOver ? 'text-[var(--ml-danger)] font-bold' : 'text-[var(--ml-muted)]'
            }`}
          >
            {gLen}/{LIMITS.qaMaxLen}
          </span>
          <button
            type="submit"
            disabled={submitting || !text.trim() || isOver}
            className="h-10 px-5 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>{submitting ? 'กำลังส่ง…' : 'ส่งคำถาม'}</span>
          </button>
        </div>

        {(localError || error) && (
          <div
            role="alert"
            className="px-3 py-2 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-xs font-medium flex items-center gap-1.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{localError ?? error}</span>
          </div>
        )}
      </form>

      {/* Live Q&A items for upvoting */}
      <div className="space-y-2.5 pb-4">
        <div className="text-xs font-semibold text-[var(--ml-muted)]">
          คำถามจากผู้เข้าร่วม ({qaItems.length})
        </div>
        {qaItems.length === 0 ? (
          <div className="rounded-2xl bg-white p-6 text-center text-sm text-[var(--ml-muted)] shadow-[var(--shadow-1)]">
            ยังไม่มีคำถาม — เป็นคนแรกที่ถามเลย!
          </div>
        ) : (
          qaItems.map((item) => {
            const override = upvotedMap[item.submissionId];
            const upvoteCount = override ? override.upvotes : item.upvotes;
            const isUpvoted = override?.upvoted ?? false;

            return (
              <div
                key={item.submissionId}
                className={`rounded-2xl bg-white p-3.5 shadow-[var(--shadow-1)] flex items-start justify-between gap-3 ${
                  item.answered ? 'opacity-65' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p
                    className={`m-0 text-sm font-medium text-[var(--ml-ink)] leading-[1.55] break-words ${
                      item.answered ? 'line-through' : ''
                    }`}
                  >
                    {item.text}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-[var(--ml-muted)]">
                    <span>{item.participantName}</span>
                    {item.answered && (
                      <span className="inline-flex items-center gap-0.5 text-[var(--ml-success)] font-semibold">
                        <Check className="w-3 h-3" aria-hidden="true" />
                        ตอบแล้ว
                      </span>
                    )}
                  </div>
                </div>

                {slide.settings.allowUpvotes && (
                  <button
                    type="button"
                    disabled={upvotingId === item.submissionId}
                    onClick={() => void handleUpvote(item)}
                    aria-pressed={isUpvoted}
                    aria-label={`โหวตคำถาม: ${item.text}`}
                    className={`shrink-0 min-w-[52px] h-11 px-2.5 rounded-xl border flex flex-col items-center justify-center text-xs font-bold tabular-nums cursor-pointer transition-colors ${
                      isUpvoted
                        ? 'bg-[var(--ml-primary)] border-[var(--ml-primary)] text-white'
                        : 'bg-[var(--ml-workspace)] border-[var(--ml-divider)] text-[var(--ml-ink)] hover:bg-[var(--ml-primary-soft)]'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{upvoteCount}</span>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
