import { useEffect, useState } from 'react';
import { Timer, CheckCircle2, Clock } from 'lucide-react';

interface QuizCountdownBadgeProps {
  timerSeconds: number;
  quizStartedAt?: number | null;
  quizEndsAt?: number | null;
  answerRevealed?: boolean;
  votingLocked?: boolean;
  compact?: boolean;
}

export function QuizCountdownBadge({
  timerSeconds,
  quizStartedAt,
  quizEndsAt,
  answerRevealed,
  votingLocked,
  compact = false,
}: QuizCountdownBadgeProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!quizEndsAt || answerRevealed) return;
    setNow(Date.now());
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= quizEndsAt + 200) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [quizEndsAt, answerRevealed]);

  const fontSize = compact ? '12px' : 'calc(22 * var(--u))';
  const pad = compact ? '4px 10px' : 'calc(6 * var(--u)) calc(18 * var(--u))';
  const iconSize = compact ? '14px' : 'calc(20 * var(--u))';

  if (answerRevealed) {
    return (
      <span
        className="inline-flex items-center rounded-full font-semibold"
        style={{
          backgroundColor: 'var(--ml-success-soft)',
          color: 'var(--ml-success)',
          fontSize,
          padding: pad,
          gap: compact ? '6px' : 'calc(8 * var(--u))',
        }}
      >
        <CheckCircle2 style={{ width: iconSize, height: iconSize }} aria-hidden="true" />
        <span>เฉลยคำตอบแล้ว</span>
      </span>
    );
  }

  if (quizEndsAt) {
    const remainingMs = Math.max(0, quizEndsAt - now);
    const remainingSec = Math.ceil(remainingMs / 1000);
    const totalMs = Math.max(1000, quizEndsAt - (quizStartedAt ?? quizEndsAt - timerSeconds * 1000));
    const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
    const ended = remainingMs <= 0 || votingLocked;

    return (
      <span
        className="inline-flex items-center rounded-full font-bold tabular-nums"
        style={{
          backgroundColor: ended
            ? 'var(--ml-warning-soft)'
            : remainingSec <= 5
              ? 'var(--ml-danger-soft)'
              : 'var(--ml-primary-soft)',
          color: ended
            ? 'var(--ml-warning)'
            : remainingSec <= 5
              ? 'var(--ml-danger)'
              : 'var(--ml-primary)',
          fontSize,
          padding: pad,
          gap: compact ? '6px' : 'calc(8 * var(--u))',
        }}
      >
        <Timer style={{ width: iconSize, height: iconSize }} aria-hidden="true" />
        {ended ? (
          <span>หมดเวลา · Time&apos;s up</span>
        ) : (
          <>
            <span>{remainingSec}s</span>
            {!compact && (
              <span
                className="rounded-full overflow-hidden"
                style={{
                  width: 'calc(72 * var(--u))',
                  height: 'calc(8 * var(--u))',
                  backgroundColor: 'rgba(16,24,52,0.12)',
                }}
              >
                <span
                  className="block h-full rounded-full transition-all duration-100"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: 'currentColor',
                  }}
                />
              </span>
            )}
          </>
        )}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center rounded-full font-semibold tabular-nums"
      style={{
        backgroundColor: 'var(--stage-track, var(--ml-workspace))',
        color: 'var(--stage-ink-2, var(--ml-ink-2))',
        fontSize,
        padding: pad,
        gap: compact ? '6px' : 'calc(8 * var(--u))',
      }}
    >
      <Clock style={{ width: iconSize, height: iconSize }} aria-hidden="true" />
      <span>จับเวลา {timerSeconds} วินาที</span>
    </span>
  );
}
