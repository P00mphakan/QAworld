import { useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import type { OptionId, PublicSlide, ThemeId } from '../../../shared/types.js';
import { getMcBarColor } from '../../wordcloud/palette.js';
import { QuizCountdownBadge } from '../results/QuizCountdownBadge.js';

type SelectAnswerPublicSlide = Extract<PublicSlide, { type: 'select_answer' }>;

interface SelectAnswerFormProps {
  slide: SelectAnswerPublicSlide;
  theme: ThemeId;
  submitting: boolean;
  error: string | null;
  onSubmitChoices: (choiceIds: OptionId[]) => Promise<boolean>;
}

export function SelectAnswerForm({
  slide,
  theme,
  submitting,
  error,
  onSubmitChoices,
}: SelectAnswerFormProps) {
  const isMulti = slide.settings.allowMultipleSelection;
  const [selected, setSelected] = useState<OptionId[]>([]);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setSelected([]);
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

  const timeExpired = Boolean(slide.quizEndsAt && now >= slide.quizEndsAt);
  const notStarted = !slide.quizEndsAt && !slide.answerRevealed;

  const toggleOption = (optId: OptionId) => {
    if (timeExpired) return;
    if (!isMulti) {
      setSelected([optId]);
      return;
    }
    setSelected((curr) =>
      curr.includes(optId) ? curr.filter((id) => id !== optId) : [...curr, optId],
    );
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (selected.length === 0 || timeExpired) return;
    await onSubmitChoices(selected);
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col flex-1">
      <fieldset className="border-0 p-0 m-0 flex-1 space-y-3">
        <div className="flex items-center justify-between gap-2">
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

        <legend className="text-[22px] font-semibold leading-[1.45] text-[var(--ml-ink)] p-0">
          {slide.question}
        </legend>

        {notStarted && (
          <div className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-xs font-semibold">
            รอผู้นำเสนอกดเริ่มจับเวลา หรือตอบได้เลยหากเปิดรับอยู่
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          {slide.options.map((opt, idx) => {
            const isChecked = selected.includes(opt.id);
            const dotColor = getMcBarColor(theme === 'dark' ? 'light' : theme, idx, {
              customColor: opt.color,
            });
            const revealCorrect = Boolean(slide.answerRevealed && opt.isCorrect);

            return (
              <label
                key={opt.id}
                className={`relative flex items-center gap-3 min-h-[60px] px-4 py-3 rounded-xl bg-white transition-all cursor-pointer select-none ${
                  revealCorrect
                    ? 'ring-2 ring-[var(--ml-success)] bg-[var(--ml-success-soft)]/50'
                    : isChecked
                      ? 'ring-2 ring-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/50 shadow-[var(--shadow-1)]'
                      : 'shadow-[var(--shadow-1)]'
                } ${timeExpired ? 'opacity-65 cursor-not-allowed' : ''}`}
              >
                <input
                  type={isMulti ? 'checkbox' : 'radio'}
                  name={`quiz-${slide.id}`}
                  value={opt.id}
                  disabled={timeExpired}
                  checked={isChecked}
                  onChange={() => toggleOption(opt.id)}
                  className={`appearance-none shrink-0 w-[22px] h-[22px] border-2 ${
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

        {timeExpired && (
          <div
            role="status"
            className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-sm font-semibold"
          >
            ⏱ หมดเวลาแล้ว — ปิดรับคำตอบสำหรับสไลด์นี้
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-sm font-medium flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </fieldset>

      <div className="sticky bottom-0 pt-4 pb-2 bg-[var(--ml-workspace)]">
        <button
          type="submit"
          disabled={submitting || selected.length === 0 || timeExpired}
          aria-busy={submitting}
          className="w-full min-h-[56px] rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-40 text-white text-lg font-semibold transition-colors cursor-pointer"
        >
          {timeExpired ? 'หมดเวลาแล้ว' : submitting ? 'กำลังส่ง…' : 'ส่งคำตอบ'}
        </button>
      </div>
    </form>
  );
}
