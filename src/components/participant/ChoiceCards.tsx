import { useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import type { OptionId, PublicSlide, ThemeId } from '../../../shared/types.js';
import { getMcBarColor } from '../../wordcloud/palette.js';

type McPublicSlide = Extract<PublicSlide, { type: 'multiple_choice' }>;

interface ChoiceCardsProps {
  slide: McPublicSlide;
  theme: ThemeId;
  initialSelection?: OptionId[];
  submitting: boolean;
  error: string | null;
  onSubmitChoices: (choiceIds: OptionId[]) => Promise<boolean>;
}

export function ChoiceCards({
  slide,
  theme,
  initialSelection = [],
  submitting,
  error,
  onSubmitChoices,
}: ChoiceCardsProps) {
  const isMulti = slide.settings.allowMultipleSelection;
  const maxSel = isMulti ? slide.settings.maxSelections : 1;

  const [selected, setSelected] = useState<OptionId[]>(initialSelection);
  const [limitShaking, setLimitShaking] = useState(false);

  useEffect(() => {
    setSelected(initialSelection);
  }, [slide.id, initialSelection]);

  const toggleOption = (optId: OptionId) => {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(10);
      } catch {
        // ignore
      }
    }

    if (!isMulti) {
      setSelected([optId]);
      return;
    }

    setSelected((curr) => {
      if (curr.includes(optId)) {
        return curr.filter((id) => id !== optId);
      }
      if (curr.length >= maxSel) {
        setLimitShaking(true);
        window.setTimeout(() => setLimitShaking(false), 300);
        return curr;
      }
      return [...curr, optId];
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selected.length === 0) return;
    await onSubmitChoices(selected);
  };

  const reachedMax = isMulti && selected.length >= maxSel;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <fieldset className="border-0 p-0 m-0 flex-1 space-y-3">
        <legend className="text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)] mb-1 p-0">
          {slide.question}
        </legend>

        <p
          className={`m-0 text-sm ${
            reachedMax
              ? 'text-[var(--ml-primary)] font-semibold'
              : 'text-[var(--ml-muted)]'
          } ${limitShaking ? 'animate-ml-shake' : ''}`}
        >
          {isMulti
            ? reachedMax
              ? `เลือกครบ ${maxSel} ข้อแล้ว`
              : `เลือกได้สูงสุด ${maxSel} ข้อ`
            : 'เลือก 1 ข้อ'}
        </p>

        <div className="space-y-2.5 pt-1">
          {slide.options.map((opt, idx) => {
            const isChecked = selected.includes(opt.id);
            const isLockedOut = isMulti && reachedMax && !isChecked;
            const dotColor = getMcBarColor(theme === 'dark' ? 'light' : theme, idx, {
              customColor: opt.color,
            });

            return (
              <label
                key={opt.id}
                className={`relative flex items-center gap-3 min-h-[60px] px-4 py-3 rounded-xl bg-white transition-all cursor-pointer select-none active:scale-[0.99] ${
                  isChecked
                    ? 'ring-2 ring-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/50 shadow-[var(--shadow-1)]'
                    : 'shadow-[var(--shadow-1)] hover:bg-[var(--ml-surface-hover)]/40'
                } ${isLockedOut ? 'opacity-55' : ''}`}
              >
                <input
                  type={isMulti ? 'checkbox' : 'radio'}
                  name={`mc-${slide.id}`}
                  value={opt.id}
                  checked={isChecked}
                  onChange={() => toggleOption(opt.id)}
                  className={`appearance-none shrink-0 w-[22px] h-[22px] border-2 transition-colors ${
                    isMulti ? 'rounded-md' : 'rounded-full'
                  } ${
                    isChecked
                      ? 'border-[var(--ml-primary)] bg-[var(--ml-primary)]'
                      : 'border-[var(--ml-border-field)] bg-white'
                  }`}
                />

                {isChecked && (
                  <Check
                    className="w-3.5 h-3.5 text-white absolute left-[20px] pointer-events-none"
                    strokeWidth={3}
                    aria-hidden="true"
                  />
                )}

                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: dotColor }}
                  aria-hidden="true"
                />

                <span className="flex-1 text-base font-medium text-[var(--ml-ink)] leading-[1.5] break-words">
                  {opt.label}
                </span>
              </label>
            );
          })}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </fieldset>

      <div className="sticky bottom-0 pt-4 pb-2 bg-[var(--ml-workspace)]">
        <button
          type="submit"
          disabled={submitting || selected.length === 0}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {submitting ? 'กำลังส่ง…' : 'ส่งคำตอบ'}
        </button>
      </div>
    </form>
  );
}
