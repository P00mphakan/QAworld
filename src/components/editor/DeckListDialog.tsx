import { Plus, Copy, Trash2, Radio } from 'lucide-react';
import { formatRoomCode } from '../../../shared/roomCode.js';
import type { DeckId, DeckSummary } from '../../../shared/types.js';
import { formatCount } from '../../lib/format.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface DeckListDialogProps {
  open: boolean;
  decks: DeckSummary[];
  currentDeckId: DeckId;
  onClose: () => void;
  onSelectDeck: (deckId: DeckId) => void;
  onCreateDeck: () => void;
  onDuplicateDeck: (deckId: DeckId) => void;
  onDeleteDeck: (deckId: DeckId) => void;
}

export function DeckListDialog({
  open,
  decks,
  currentDeckId,
  onClose,
  onSelectDeck,
  onCreateDeck,
  onDuplicateDeck,
  onDeleteDeck,
}: DeckListDialogProps) {
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title="งานนำเสนอทั้งหมด · Presentations"
      className="w-[520px]"
      bodyClassName="p-6"
    >
      <div className="mt-4 flex justify-between items-center">
        <span className="text-xs text-[var(--ml-muted)]">{decks.length} งานนำเสนอ</span>
        <button
          type="button"
          onClick={() => {
            onCreateDeck();
            onClose();
          }}
          className="h-9 px-4 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          งานนำเสนอใหม่
        </button>
      </div>

      <div className="mt-3 divide-y divide-[var(--ml-divider)] border border-[var(--ml-divider)] rounded-xl max-h-[380px] overflow-y-auto">
        {decks.map((d) => {
          const isCurrent = d.id === currentDeckId;
          return (
            <div
              key={d.id}
              className={`px-3.5 py-3 flex items-center justify-between gap-2 ${
                isCurrent ? 'bg-[var(--ml-primary-soft)]/55' : 'hover:bg-[var(--ml-surface-hover)]/60'
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  onSelectDeck(d.id);
                  onClose();
                }}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-[var(--ml-ink)] truncate">
                    {d.title}
                  </span>
                  {d.isLive && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--ml-danger-soft)] text-[var(--ml-accent)]">
                      <Radio className="w-3 h-3" aria-hidden="true" />
                      LIVE
                    </span>
                  )}
                </div>
                <div className="text-xs text-[var(--ml-muted)] mt-0.5 tabular-nums">
                  รหัส {formatRoomCode(d.roomCode)} · {d.slideCount} สไลด์ ·{' '}
                  {formatCount(d.responseCount)} คำตอบ
                </div>
              </button>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  title="ทำสำเนา"
                  aria-label={`ทำสำเนา ${d.title}`}
                  onClick={() => onDuplicateDeck(d.id)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] cursor-pointer"
                >
                  <Copy className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={decks.length <= 1}
                  title="ลบงานนำเสนอ"
                  aria-label={`ลบ ${d.title}`}
                  onClick={() => onDeleteDeck(d.id)}
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-danger-soft)] hover:text-[var(--ml-danger)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </NativeDialog>
  );
}
