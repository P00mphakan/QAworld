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

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
      if (t >= quizEndsAt + 100) {
        window.clearInterval(id);
      }
    }, 80);

    // Exact-millisecond timeout trigger at quizEndsAt
    const msLeft = quizEndsAt - Date.now();
    const exactId =
      msLeft > 0
        ? window.setTimeout(() => {
            setNow(Date.now());
          }, msLeft + 5)
        : null;

    return () => {
      window.clearInterval(id);
      if (exactId !== null) window.clearTimeout(exactId);
    };
  }, [quizEndsAt, answerRevealed]);

  const fontSize = compact ? '13px' : 'calc(22 * var(--u))';
  const pad = compact ? '5px 12px' : 'calc(6 * var(--u)) calc(18 * var(--u))';
  const iconSize = compact ? '15px' : 'calc(20 * var(--u))';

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
    const urgent = !ended && remainingSec <= 5;

    return (
      <span
        className={`inline-flex items-center rounded-full font-bold tabular-nums ${
          urgent ? 'animate-ml-pulse-soft' : ''
        }`}
        style={{
          backgroundColor: ended
            ? 'var(--ml-warning-soft)'
            : urgent
              ? 'var(--ml-danger-soft)'
              : 'var(--ml-primary-soft)',
          color: ended
            ? 'var(--ml-warning)'
            : urgent
              ? 'var(--ml-danger)'
              : 'var(--ml-primary)',
          fontSize,
          padding: pad,
          gap: compact ? '6px' : 'calc(10 * var(--u))',
        }}
      >
        <Timer style={{ width: iconSize, height: iconSize }} aria-hidden="true" />
        {ended ? (
          <span>⏱ หมดเวลา — ปิดรับคำตอบแล้ว</span>
        ) : (
          <>
            <span>{formatMmSs(remainingSec)}</span>
            <span
              className="rounded-full overflow-hidden"
              style={{
                width: compact ? '56px' : 'calc(84 * var(--u))',
                height: compact ? '6px' : 'calc(8 * var(--u))',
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
      <span>จับเวลา {formatMmSs(timerSeconds)}</span>
    </span>
  );
}
