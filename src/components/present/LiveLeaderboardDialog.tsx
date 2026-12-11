import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { DEFAULT_LEADERBOARD_SETTINGS } from '../../../shared/constants.js';
import type {
  DeckId,
  DeckResultsSummaryResponse,
  LeaderboardAggregate,
} from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { NativeDialog } from '../ui/NativeDialog.js';
import { LeaderboardView } from '../results/LeaderboardView.js';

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

  const aggregate: LeaderboardAggregate | undefined = summary
    ? {
        type: 'leaderboard',
        slideId: 'live-modal',
        totalParticipants: summary.totalParticipants,
        entries: summary.leaderboard,
        updatedAt: Date.now(),
      }
    : undefined;

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={
        <span className="inline-flex items-center gap-2 text-xl font-bold text-[var(--ml-ink)]">
          <Trophy className="w-6 h-6 text-[#D97706]" aria-hidden="true" />
          <span>Leaderboard — อันดับคะแนน Top 5 และทั้งหมด</span>
        </span>
      }
      className="w-[min(94vw,820px)]"
      bodyClassName="p-6 md:p-8"
    >
      {loading && !summary ? (
        <div className="py-12 text-center text-sm text-[var(--ml-muted)]">
          กำลังโหลด Leaderboard…
        </div>
      ) : (
        <div className="mt-4 h-[460px] flex flex-col">
          <LeaderboardView
            aggregate={aggregate}
            settings={DEFAULT_LEADERBOARD_SETTINGS}
            mode="modal"
          />
        </div>
      )}
    </NativeDialog>
  );
}
