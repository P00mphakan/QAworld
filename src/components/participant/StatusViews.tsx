import { Lock, Plus, Edit3, Trophy, X } from 'lucide-react';
import { formatCount } from '../../lib/format.js';
import { BrandLogo } from '../ui/BrandLogo.js';

interface SubmittedViewProps {
  participantName: string;
  answerPreview: string;
  submittedCount: number;
  canSubmitMore: boolean;
  canChangeAnswer: boolean;
  quizFeedback?: { isCorrect?: boolean; points?: number } | null;
  onAction: () => void;
}

export function SubmittedView({
  participantName,
  answerPreview,
  submittedCount,
  canSubmitMore,
  canChangeAnswer,
  quizFeedback,
  onAction,
}: SubmittedViewProps) {
  const isCorrect = quizFeedback?.isCorrect;
  const points = quizFeedback?.points;

  return (
    <div role="status" className="flex-1 flex flex-col items-center justify-center text-center py-6 space-y-5">
      <div
        className={`w-16 h-16 rounded-full flex items-center justify-center ${
          isCorrect === false
            ? 'bg-[var(--ml-danger-soft)] text-[var(--ml-danger)]'
            : 'bg-[var(--ml-success-soft)] text-[var(--ml-success)]'
        }`}
      >
        {isCorrect === false ? (
          <X className="w-8 h-8" strokeWidth={2.8} aria-hidden="true" />
        ) : (
          <svg viewBox="0 0 24 24" className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path
              d="M5 13l4 4L19 7"
              style={{
                strokeDasharray: 48,
                animation: 'ml-check-draw 400ms var(--ease-spring) forwards',
              }}
            />
          </svg>
        )}
      </div>

      <div>
        {isCorrect === true ? (
          <>
            <h2 className="m-0 text-2xl font-bold text-[var(--ml-success)]">
              ถูกต้อง! 🎉
            </h2>
            {typeof points === 'number' && (
              <div className="mt-1 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] text-sm font-bold tabular-nums">
                <Trophy className="w-4 h-4" aria-hidden="true" />
                +{formatCount(points)} คะแนน
              </div>
            )}
          </>
        ) : isCorrect === false ? (
          <>
            <h2 className="m-0 text-2xl font-bold text-[var(--ml-danger)]">ยังไม่ถูก</h2>
            <p className="m-0 mt-1 text-base text-[var(--ml-ink-2)]">
              รอข้อถัดไปนะ สู้ๆ!
            </p>
          </>
        ) : (
          <>
            <h2 className="m-0 text-2xl font-bold text-[var(--ml-ink)]">ส่งคำตอบแล้ว!</h2>
            <p className="m-0 mt-1 text-base text-[var(--ml-ink-2)]">
              ดูคำตอบของคุณบนจอได้เลย 👀
            </p>
          </>
        )}
      </div>

      {answerPreview && (
        <div className="w-full rounded-2xl bg-white p-4 text-left shadow-[var(--shadow-1)]">
          <div className="text-sm font-bold text-[var(--ml-primary)] truncate">
            {participantName}
          </div>
          <div className="text-base text-[var(--ml-ink)] mt-0.5 break-words leading-[1.5]">
            {answerPreview}
          </div>
        </div>
      )}

      {canSubmitMore ? (
        <div className="w-full space-y-2">
          <button
            type="button"
            onClick={onAction}
            className="w-full min-h-[52px] rounded-full bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:bg-[var(--ml-surface-hover)] text-base font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-5 h-5" aria-hidden="true" />
            ส่งคำเพิ่ม
          </button>
          {submittedCount > 0 && (
            <div className="text-xs text-[var(--ml-muted)] tabular-nums">
              ส่งไปแล้ว {submittedCount} ครั้ง
            </div>
          )}
        </div>
      ) : canChangeAnswer ? (
        <button
          type="button"
          onClick={onAction}
          className="w-full min-h-[52px] rounded-full bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:bg-[var(--ml-surface-hover)] text-base font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-2 cursor-pointer"
        >
          <Edit3 className="w-4 h-4" aria-hidden="true" />
          เปลี่ยนคำตอบ
        </button>
      ) : (
        <p className="m-0 text-sm text-[var(--ml-muted)]">
          รอคำถามถัดไปจากผู้นำเสนอ…
        </p>
      )}
    </div>
  );
}

interface LockedViewProps {
  question: string;
  participantName?: string;
  answerPreview?: string;
}

export function LockedView({ question, participantName, answerPreview }: LockedViewProps) {
  return (
    <div className="flex-1 flex flex-col justify-center space-y-6 py-4">
      <h2 className="m-0 text-xl font-semibold text-[var(--ml-ink)] leading-[1.45]">
        {question}
      </h2>

      <div className="rounded-2xl bg-white p-6 text-center shadow-[var(--shadow-1)] space-y-3">
        <div className="mx-auto w-14 h-14 rounded-full bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] flex items-center justify-center">
          <Lock className="w-7 h-7" aria-hidden="true" />
        </div>
        <div className="text-lg font-bold text-[var(--ml-ink)]">ปิดรับคำตอบแล้ว</div>
        <p className="m-0 text-sm text-[var(--ml-ink-2)]">
          ขอบคุณที่ร่วมสนุก! รอคำถามถัดไปจากผู้นำเสนอ
        </p>
      </div>

      {answerPreview && participantName && (
        <div className="rounded-2xl bg-white p-4 shadow-[var(--shadow-1)]">
          <div className="text-xs text-[var(--ml-muted)] mb-1">คำตอบที่คุณส่งไว้</div>
          <div className="text-sm font-bold text-[var(--ml-primary)]">{participantName}</div>
          <div className="text-base text-[var(--ml-ink)]">{answerPreview}</div>
        </div>
      )}
    </div>
  );
}

export function WaitingView({ ended = false }: { ended?: boolean }) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center py-10 space-y-5">
      <BrandLogo size={32} />
      {ended ? (
        <>
          <div className="text-xl font-bold text-[var(--ml-ink)]">
            จบกิจกรรมแล้ว ขอบคุณที่เข้าร่วม 🎉
          </div>
          <p className="m-0 text-sm text-[var(--ml-muted)]" lang="en">
            Thank you for participating!
          </p>
        </>
      ) : (
        <>
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-[var(--ml-primary)] animate-ml-pulse-soft" />
            <span
              className="w-2.5 h-2.5 rounded-full bg-[var(--ml-primary)] animate-ml-pulse-soft"
              style={{ animationDelay: '300ms' }}
            />
            <span
              className="w-2.5 h-2.5 rounded-full bg-[var(--ml-primary)] animate-ml-pulse-soft"
              style={{ animationDelay: '600ms' }}
            />
          </div>
          <div>
            <div className="text-lg font-semibold text-[var(--ml-ink)]">
              รอผู้นำเสนอเริ่มกิจกรรม…
            </div>
            <div lang="en" className="text-sm text-[var(--ml-muted)] mt-1">
              Waiting for the presenter…
            </div>
          </div>
        </>
      )}
    </div>
  );
}
