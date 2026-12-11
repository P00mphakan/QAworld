import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { graphemeLength } from '../../../shared/normalize.js';
import type { PublicSlide } from '../../../shared/types.js';
import { QuizCountdownBadge } from '../results/QuizCountdownBadge.js';

type TypeAnswerPublicSlide = Extract<PublicSlide, { type: 'type_answer' }>;

interface TypeAnswerFormProps {
  slide: TypeAnswerPublicSlide;
  submitting: boolean;
  error: string | null;
  onSubmitText: (text: string) => Promise<boolean>;
}

export function TypeAnswerForm({
  slide,
  submitting,
  error,
  onSubmitText,
}: TypeAnswerFormProps) {
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setText('');
    setLocalError(null);
  }, [slide.id]);

  useEffect(() => {
    if (!slide.quizEndsAt || slide.answerRevealed) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 100);
    const msLeft = slide.quizEndsAt - Date.now();
    const exactId =
      msLeft > 0 ? window.setTimeout(() => setNow(Date.now()), msLeft + 5) : null;
    return () => {
      window.clearInterval(id);
      if (exactId !== null) window.clearTimeout(exactId);
    };
  }, [slide.quizEndsAt, slide.answerRevealed]);

  const maxLen = slide.settings.maxLength;
  const gLen = graphemeLength(text.trim());
  const isOver = gLen > maxLen;
  const timeExpired = Boolean(slide.quizEndsAt && now >= slide.quizEndsAt);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (timeExpired) return;
    setLocalError(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setLocalError('กรุณาพิมพ์คำตอบของคุณ');
      return;
    }
    if (isOver) {
      setLocalError(`คำตอบยาวได้ไม่เกิน ${maxLen} ตัวอักษร`);
      return;
    }
    await onSubmitText(trimmed);
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <div className="space-y-4 flex-1">
        <div className="flex items-center justify-between">
          <QuizCountdownBadge
            key={slide.id}
            compact
            timerSeconds={slide.settings.timerSeconds}
            quizStartedAt={slide.quizStartedAt}
            quizEndsAt={slide.quizEndsAt}
            answerRevealed={slide.answerRevealed}
            votingLocked={slide.votingLocked}
          />
        </div>

        <h1 className="m-0 text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)]">
          {slide.question}
        </h1>

        <div className="space-y-1.5">
          <label htmlFor="type-answer-input" className="sr-only">
            พิมพ์คำตอบของคุณ
          </label>
          <input
            id="type-answer-input"
            type="text"
            disabled={timeExpired}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="send"
            placeholder="พิมพ์คำตอบที่ถูกต้อง…"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setLocalError(null);
            }}
            className={`ml-field-input w-full min-h-[54px] text-base ${
              isOver ? 'border-[var(--ml-danger)]' : ''
            }`}
          />
          <div className="flex justify-end text-xs tabular-nums">
            <span className={isOver ? 'text-[var(--ml-danger)] font-bold' : 'text-[var(--ml-muted)]'}>
              {gLen}/{maxLen}
            </span>
          </div>
        </div>

        {timeExpired && (
          <div
            role="status"
            className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-sm font-semibold"
          >
            ⏱ หมดเวลาแล้ว — ปิดรับคำตอบสำหรับสไลด์นี้
          </div>
        )}

        {(localError || error) && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{localError ?? error}</span>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 pt-4 pb-2 bg-[var(--ml-workspace)]">
        <button
          type="submit"
          disabled={submitting || !text.trim() || isOver || timeExpired}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {timeExpired ? 'หมดเวลาแล้ว' : submitting ? 'กำลังส่ง…' : 'ส่งคำตอบ'}
        </button>
      </div>
    </form>
  );
}
