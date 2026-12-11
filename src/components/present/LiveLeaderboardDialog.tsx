import { useEffect, useState } from 'react';
import { Trophy, Clock } from 'lucide-react';
import type { DeckId, DeckResultsSummaryResponse } from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { formatCount } from '../../lib/format.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface LiveLeaderboardDialogProps {
  open: boolean;
  deckId: DeckId;
  onClose: () => void;
}

export function LiveLeaderboardDialog({
  open,
  deckId,
  onClose,
}: LiveLeaderboardDialogProps) {
  const [summary, setSummary] = useState<DeckResultsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    void api
      .getResultsSummary(deckId)
      .then((res) => setSummary(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open, deckId]);

  const top10 = summary?.leaderboard.slice(0, 10) ?? [];

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2 text-xl font-bold text-[var(--ml-ink)]">
          <Trophy className="w-6 h-6 text-[#D97706]" aria-hidden="true" />
          <span>Leaderboard — อันดับคะแนนและความเร็ว</span>
        </span>
      }
      className="w-[min(92vw,720px)]"
      bodyClassName="p-6 md:p-8"
    >
      {loading && top10.length === 0 ? (
        <div className="py-12 text-center text-sm text-[var(--ml-muted)]">
          กำลังโหลด Leaderboard…
        </div>
      ) : top10.length === 0 ? (
        <div className="py-12 text-center text-sm text-[var(--ml-muted)]">
          ยังไม่มีคะแนนผู้เล่นในเซสชันนี้
        </div>
      ) : (
        <div className="mt-5 space-y-5">
          {/* Top 3 Podium */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {top10.slice(0, 3).map((entry) => {
              const style =
                entry.rank === 1
                  ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E]'
                  : entry.rank === 2
                    ? 'bg-[#F3F4F6] border-[#9CA3AF] text-[#374151]'
                    : 'bg-[#FFEDD5] border-[#FB923C] text-[#9A3412]';
              return (
                <div
                  key={entry.participantId}
                  className={`rounded-2xl border p-4 flex flex-col justify-between gap-2 ${style}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xl font-extrabold tabular-nums">#{entry.rank}</span>
                    <span className="text-xs font-semibold tabular-nums">
                      ถูก {entry.correctCount}/{entry.quizCount}
                    </span>
                  </div>
                  <div className="font-bold text-base truncate text-[var(--ml-ink)]">
                    {entry.name}
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-black/10 tabular-nums">
                    <span className="font-extrabold text-base text-[var(--ml-primary)]">
                      {formatCount(entry.totalPoints)} pts
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      {entry.avgResponseMs !== null
                        ? `${(entry.avgResponseMs / 1000).toFixed(2)}s`
                        : '—'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ranks 4..10 */}
          {top10.length > 3 && (
            <div className="rounded-xl border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)]">
              {top10.slice(3).map((row) => (
                <div
                  key={row.participantId}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 font-bold tabular-nums text-[var(--ml-muted)]">
                      #{row.rank}
                    </span>
                    <span className="font-semibold text-[var(--ml-ink)] truncate">
                      {row.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 tabular-nums text-xs">
                    <span className="text-[var(--ml-muted)]">
                      ถูก {row.correctCount}/{row.quizCount}
                    </span>
                    <span className="text-[var(--ml-muted)]">
                      {row.avgResponseMs !== null
                        ? `${(row.avgResponseMs / 1000).toFixed(2)}s`
                        : '—'}
                    </span>
                    <span className="font-bold text-sm text-[var(--ml-primary)] w-20 text-right">
                      {formatCount(row.totalPoints)} pts
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </NativeDialog>
  );
}
