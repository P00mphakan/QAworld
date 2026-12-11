import { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { graphemeLength } from '../../../shared/normalize.js';
import type { PublicSlide } from '../../../shared/types.js';

type OpenEndedPublicSlide = Extract<PublicSlide, { type: 'open_ended' }>;

interface OpenEndedFormProps {
  slide: OpenEndedPublicSlide;
  submitting: boolean;
  error: string | null;
  onSubmitText: (text: string) => Promise<boolean>;
}

export function OpenEndedForm({
  slide,
  submitting,
  error,
  onSubmitText,
}: OpenEndedFormProps) {
  const [text, setText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const maxLen = slide.settings.maxLength;
  const gLen = graphemeLength(text.trim());
  const isOver = gLen > maxLen;

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = text.trim();
    if (!trimmed) {
      setLocalError('กรุณาพิมพ์คำตอบของคุณก่อนส่ง');
      return;
    }
    if (isOver) {
      setLocalError(`ข้อความยาวได้ไม่เกิน ${maxLen} ตัวอักษร`);
      return;
    }
    const ok = await onSubmitText(trimmed);
    if (ok) {
      setText('');
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <div className="space-y-4 flex-1">
        <h1 className="m-0 text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)]">
          {slide.question}
        </h1>

        <div className="space-y-1.5">
          <label htmlFor="open-ended-input" className="sr-only">
            คำตอบของคุณ
          </label>
          <textarea
            id="open-ended-input"
            rows={5}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setLocalError(null);
            }}
            placeholder="พิมพ์คำตอบหรือความคิดเห็นของคุณที่นี่…"
            aria-invalid={isOver ? 'true' : 'false'}
            className={`ml-field-input w-full text-base resize-y ${
              isOver ? 'border-[var(--ml-danger)]' : ''
            }`}
          />
          <div className="flex justify-end text-xs tabular-nums">
            <span className={isOver ? 'text-[var(--ml-danger)] font-bold' : 'text-[var(--ml-muted)]'}>
              {gLen}/{maxLen}
            </span>
          </div>
        </div>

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
          disabled={submitting || !text.trim() || isOver}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'กำลังส่ง…' : 'ส่งคำตอบ'}
        </button>
      </div>
    </form>
  );
}
