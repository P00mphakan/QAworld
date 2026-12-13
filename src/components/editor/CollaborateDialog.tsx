import { useCallback, useEffect, useState } from 'react';
import {
  UserPlus,
  Trash2,
  Search,
  Crown,
  History,
  Users,
  AlertCircle,
} from 'lucide-react';
import type {
  Deck,
  ProjectLogEntry,
  UserAccount,
  UserId,
} from '../../../shared/types.js';
import { api, ApiError } from '../../lib/api.js';
import { formatTimeShort } from '../../lib/format.js';
import { useAuth } from '../../lib/auth.js';
import { NativeDialog } from '../ui/NativeDialog.js';

interface CollaborateDialogProps {
  open: boolean;
  deck: Deck | null;
  onClose: () => void;
  onDeckUpdated: (deck: Deck) => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'warning' | 'danger') => void;
}

const ACTION_LABELS: Record<string, string> = {
  project_created: 'สร้างโปรเจกต์',
  project_updated: 'แก้ไขโปรเจกต์',
  slide_added: 'เพิ่มสไลด์',
  slide_updated: 'แก้ไขสไลด์',
  slide_deleted: 'ลบสไลด์',
  live_started: 'เริ่มนำเสนอสด',
  live_stopped: 'หยุดนำเสนอสด',
  collaborator_added: 'เพิ่มสมาชิก',
  collaborator_removed: 'นำสมาชิกออก',
  results_reset: 'ล้างผลลัพธ์',
  results_exported: 'ส่งออกผลลัพธ์',
};

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return formatTimeShort(ts);
  }
}

export function CollaborateDialog({
  open,
  deck,
  onClose,
  onDeckUpdated,
  onNotify,
}: CollaborateDialogProps) {
  const { user } = useAuth();
  const [tab, setTab] = useState<'members' | 'logs'>('members');
  const [identifier, setIdentifier] = useState('');
  const [searchResults, setSearchResults] = useState<UserAccount[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<ProjectLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const loadLogs = useCallback(async () => {
    if (!deck) return;
    setLoadingLogs(true);
    try {
      const res = await api.getProjectLogs(deck.id);
      setLogs(res.logs);
    } catch {
      // keep existing
    } finally {
      setLoadingLogs(false);
    }
  }, [deck]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setIdentifier('');
    setSearchResults([]);
    if (tab === 'logs') {
      void loadLogs();
    }
  }, [open, tab, loadLogs]);

  // Debounced member search
  useEffect(() => {
    if (!open || tab !== 'members') return;
    const q = identifier.trim();
    if (q.length < 3) {
      setSearchResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchUsers(q);
        setSearchResults(res.users);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [identifier, open, tab]);

  if (!deck) return null;

  const isOwner = user?.id === deck.ownerId;

  const handleAdd = async (targetIdentifier: string) => {
    const clean = targetIdentifier.trim();
    if (!clean) return;
    setAdding(true);
    setError(null);
    try {
      const res = await api.addCollaborator(deck.id, { identifier: clean });
      onDeckUpdated(res.deck);
      setIdentifier('');
      setSearchResults([]);
      onNotify?.('เพิ่มสมาชิกเข้าร่วมโปรเจกต์แล้ว', 'success');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('เพิ่มสมาชิกไม่สำเร็จ');
      }
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (userId: UserId, name: string) => {
    setError(null);
    try {
      const res = await api.removeCollaborator(deck.id, userId);
      onDeckUpdated(res.deck);
      onNotify?.(`นำ ${name} ออกจากโปรเจกต์แล้ว`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('นำสมาชิกออกไม่สำเร็จ');
      }
    }
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      title={
        <div className="min-w-0">
          <div className="text-lg font-bold text-[var(--ml-ink)] truncate">
            แชร์และประวัติโปรเจกต์
          </div>
          <div className="text-xs font-normal text-[var(--ml-muted)] truncate mt-0.5">
            {deck.title}
          </div>
        </div>
      }
      className="w-[540px]"
      bodyClassName="p-6"
    >
      {/* Tabs */}
      <div
        role="tablist"
        aria-label="แท็บการทำงานร่วมกัน"
        className="mt-4 grid grid-cols-2 gap-1 p-1 rounded-full bg-[var(--ml-workspace)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'members'}
          onClick={() => setTab('members')}
          className={`h-9 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            tab === 'members'
              ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
              : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
          }`}
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span>สมาชิก ({1 + deck.collaborators.length})</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          onClick={() => {
            setTab('logs');
            void loadLogs();
          }}
          className={`h-9 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
            tab === 'logs'
              ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
              : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
          }`}
        >
          <History className="w-4 h-4" aria-hidden="true" />
          <span>บันทึกกิจกรรม · Log</span>
        </button>
      </div>

      {tab === 'members' ? (
        <div className="mt-4 space-y-4">
          {/* Add registered member form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAdd(identifier);
            }}
            className="space-y-2"
          >
            <label
              htmlFor="collab-identifier"
              className="block text-xs font-semibold text-[var(--ml-ink-2)]"
            >
              พิมพ์อีเมลหรือชื่อผู้ใช้ (ตรงตัว) เพื่อเชิญสมาชิก
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search
                  className="w-4 h-4 text-[var(--ml-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="collab-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setError(null);
                  }}
                  placeholder="พิมพ์อีเมลหรือชื่อผู้ใช้ (ตรงตัว) เพื่อเชิญสมาชิก"
                  className="ml-field-input w-full pl-9 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={adding || !identifier.trim()}
                className="h-10 px-4 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] disabled:opacity-45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                {adding ? 'กำลังเพิ่ม…' : 'เพิ่ม'}
              </button>
            </div>

            {searching && (
              <div className="text-xs text-[var(--ml-muted)]">กำลังค้นหาสมาชิก…</div>
            )}

            {searchResults.length > 0 && (
              <div className="rounded-xl border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] max-h-40 overflow-y-auto bg-[var(--ml-workspace)]/40">
                {searchResults.map((u) => {
                  const alreadyIn =
                    u.id === deck.ownerId ||
                    deck.collaborators.some((c) => c.userId === u.id);
                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={alreadyIn || adding}
                      onClick={() => void handleAdd(u.email)}
                      className="w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-[var(--ml-surface-hover)] disabled:opacity-55 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--ml-ink)] truncate">
                          {u.displayName}{' '}
                          <span className="font-normal text-[var(--ml-muted)]">
                            @{u.username}
                          </span>
                        </div>
                        <div className="text-[var(--ml-muted)] truncate">{u.email}</div>
                      </div>
                      <span className="text-[var(--ml-primary)] font-semibold shrink-0">
                        {alreadyIn ? 'อยู่ในโปรเจกต์แล้ว' : '+ เพิ่ม'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] text-xs font-medium flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </form>

          {/* Members List */}
          <div className="rounded-xl border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] max-h-[260px] overflow-y-auto">
            {/* Owner */}
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--ml-ink)] truncate">
                  {deck.ownerName}
                </div>
                <div className="text-xs text-[var(--ml-muted)]">เจ้าของโปรเจกต์</div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-xs font-semibold shrink-0">
                <Crown className="w-3 h-3" aria-hidden="true" />
                Owner
              </span>
            </div>

            {deck.collaborators.map((c) => {
              const canRemove = isOwner || user?.id === c.userId;
              return (
                <div
                  key={c.userId}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--ml-ink)] truncate">
                      {c.displayName}{' '}
                      <span className="text-xs font-normal text-[var(--ml-muted)]">
                        @{c.username}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--ml-muted)] truncate">{c.email}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-ink-2)] text-xs font-medium">
                      Editor
                    </span>
                    {canRemove && (
                      <button
                        type="button"
                        onClick={() => void handleRemove(c.userId, c.displayName)}
                        aria-label={`นำ ${c.displayName} ออก`}
                        className="p-1.5 rounded-lg text-[var(--ml-muted)] hover:bg-[var(--ml-danger-soft)] hover:text-[var(--ml-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {deck.collaborators.length === 0 && (
              <div className="px-3.5 py-4 text-center text-xs text-[var(--ml-muted)]">
                ยังไม่มีผู้ร่วมงานอื่นในโปรเจกต์นี้
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Project Activity Log Tab */
        <div className="mt-4">
          <div className="rounded-xl border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] max-h-[340px] overflow-y-auto">
            {loadingLogs ? (
              <div className="p-6 text-center text-xs text-[var(--ml-muted)]">
                กำลังโหลดบันทึกกิจกรรม…
              </div>
            ) : logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--ml-muted)]">
                ยังไม่มีบันทึกกิจกรรมในโปรเจกต์นี้
              </div>
            ) : (
              logs.map((log) => (
                <div key={log.id} className="px-3.5 py-2.5 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--ml-ink)]">
                      {log.userName}{' '}
                      <span className="font-medium text-[var(--ml-primary)]">
                        · {ACTION_LABELS[log.action] ?? log.action}
                      </span>
                    </span>
                    <span className="text-[var(--ml-muted)] tabular-nums shrink-0">
                      {formatDateTime(log.ts)}
                    </span>
                  </div>
                  {log.detail && (
                    <div className="text-[var(--ml-ink-2)] break-words leading-[1.5]">
                      {log.detail}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </NativeDialog>
  );
}
