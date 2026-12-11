import { useEffect, useRef, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { graphemeLength, normalizeWordEntry } from '../../../shared/normalize.js';
import type { PublicSlide, RoomCode } from '../../../shared/types.js';
import { clearWordDraft, getWordDraft, setWordDraft } from '../../lib/storage.js';

type WordCloudPublicSlide = Extract<PublicSlide, { type: 'wordcloud' }>;

interface WordCloudFormProps {
  roomCode: RoomCode;
  slide: WordCloudPublicSlide;
  submitting: boolean;
  error: string | null;
  onSubmitWords: (words: string[]) => Promise<boolean>;
}

export function WordCloudForm({
  roomCode,
  slide,
  submitting,
  error,
  onSubmitWords,
}: WordCloudFormProps) {
  const count = slide.settings.wordsPerSubmission;
  const maxLen = slide.settings.maxWordLength;

  const [values, setValues] = useState<string[]>(() => {
    const saved = getWordDraft(roomCode, slide.id);
    const out = Array.from({ length: count }, (_, i) => saved?.[i] ?? '');
    return out;
  });
  const [localError, setLocalError] = useState<string | null>(null);
  const [dedupeNotice, setDedupeNotice] = useState(false);
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const composingRef = useRef(false);

  // Sync draft when slide changes
  useEffect(() => {
    const saved = getWordDraft(roomCode, slide.id);
    setValues(Array.from({ length: count }, (_, i) => saved?.[i] ?? ''));
    setLocalError(null);
    setDedupeNotice(false);
  }, [roomCode, slide.id, count]);

  useEffect(() => {
    setWordDraft(roomCode, slide.id, values);
  }, [roomCode, slide.id, values]);

  const hasNonEmpty = values.some((v) => v.trim().length > 0);
  const hasTooLong = values.some((v) => graphemeLength(v.trim()) > maxLen);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setLocalError(null);
    setDedupeNotice(false);

    const nonEmpty = values.map((v) => v.trim()).filter(Boolean);
    if (nonEmpty.length === 0) {
      setLocalError('กรุณาพิมพ์อย่างน้อย 1 คำ');
      inputsRef.current[0]?.focus();
      return;
    }

    const seenKeys = new Set<string>();
    const cleanWords: string[] = [];
    let mergedDuplicate = false;

    for (let i = 0; i < nonEmpty.length; i++) {
      const res = normalizeWordEntry(nonEmpty[i]!, maxLen);
      if (!res.ok) {
        setLocalError(
          res.code === 'TEXT_TOO_LONG'
            ? `แต่ละคำยาวได้ไม่เกิน ${maxLen} ตัวอักษร`
            : 'กรุณาพิมพ์คำที่ถูกต้อง',
        );
        return;
      }
      if (seenKeys.has(res.entry.key)) {
        mergedDuplicate = true;
      } else {
        seenKeys.add(res.entry.key);
        cleanWords.push(res.entry.text);
      }
    }

    if (mergedDuplicate) {
      setDedupeNotice(true);
    }

    const ok = await onSubmitWords(cleanWords);
    if (ok) {
      clearWordDraft(roomCode, slide.id);
      setValues(Array.from({ length: count }, () => ''));
    }
  };

  return (
    <form noValidate onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <div className="space-y-4 flex-1">
        <div>
          <h1 className="m-0 text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)]">
            {slide.question}
          </h1>
          {count > 1 && (
            <p className="m-0 mt-1 text-sm text-[var(--ml-muted)]">
              พิมพ์ได้สูงสุด {count} คำ (คำละไม่เกิน {maxLen} ตัวอักษร)
            </p>
          )}
        </div>

        <div className="space-y-3">
          {values.map((val, idx) => {
            const gLen = graphemeLength(val.trim());
            const showCounter = gLen >= 20 || gLen > maxLen;
            const isOver = gLen > maxLen;

            return (
              <div key={idx} className="space-y-1">
                <label htmlFor={`wc-word-${idx}`} className="sr-only">
                  คำที่ {idx + 1}
                </label>
                <div className="relative">
                  <input
                    ref={(el) => {
                      inputsRef.current[idx] = el;
                    }}
                    id={`wc-word-${idx}`}
                    type="text"
                    required={idx === 0}
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    enterKeyHint={idx < count - 1 ? 'next' : 'send'}
                    placeholder={
                      idx === 0
                        ? count === 1
                          ? 'พิมพ์คำตอบของคุณ…'
                          : 'คำที่ 1'
                        : `คำที่ ${idx + 1} (ไม่บังคับ)`
                    }
                    aria-invalid={isOver ? 'true' : 'false'}
                    value={val}
                    onCompositionStart={() => {
                      composingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      composingRef.current = false;
                      const next = [...values];
                      next[idx] = e.currentTarget.value;
                      setValues(next);
                    }}
                    onChange={(e) => {
                      const next = [...values];
                      next[idx] = e.target.value;
                      setValues(next);
                      setLocalError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !composingRef.current && idx < count - 1) {
                        e.preventDefault();
                        inputsRef.current[idx + 1]?.focus();
                      }
                    }}
                    className={`ml-field-input w-full min-h-[52px] text-base pr-14 ${
                      isOver ? 'border-[var(--ml-danger)]' : ''
                    }`}
                  />
                  {showCounter && (
                    <span
                      aria-live={gLen === maxLen ? 'polite' : 'off'}
                      className={`absolute right-3 top-1/2 -translate-y-1/2 text-xs tabular-nums ${
                        isOver ? 'text-[var(--ml-danger)] font-bold' : 'text-[var(--ml-muted)]'
                      }`}
                    >
                      {gLen}/{maxLen}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {dedupeNotice && (
          <p className="m-0 text-xs text-[var(--ml-ink-2)]">คำซ้ำถูกรวมแล้ว</p>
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

      {/* Sticky action bar */}
      <div className="sticky bottom-0 pt-4 pb-2 bg-[var(--ml-workspace)]">
        <button
          type="submit"
          disabled={submitting || !hasNonEmpty || hasTooLong}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'กำลังส่ง…' : 'ส่งคำตอบ'}
        </button>
      </div>
    </form>
  );
}
