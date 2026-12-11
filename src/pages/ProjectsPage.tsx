import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Home,
  Clock,
  Folder,
  Users,
  Search,
  LayoutGrid,
  List,
  MoreHorizontal,
  Play,
  BarChart3,
  Edit3,
  Copy,
  Trash2,
  Share2,
  LogOut,
  Radio,
  AlertTriangle,
  Pencil,
  Check,
  X,
} from 'lucide-react';
import { formatRoomCode } from '../../shared/roomCode.js';
import type { Deck, DeckId, DeckSummary, ServerInfoResponse } from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { formatCount } from '../lib/format.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { NativeDialog } from '../components/ui/NativeDialog.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';
import { CollaborateDialog } from '../components/editor/CollaborateDialog.js';

type NavFilter = 'home' | 'recents' | 'mine' | 'shared';
type SortBy = 'updated' | 'title' | 'responses';

interface CardMenuAnchor {
  deck: DeckSummary;
  left: number;
  top: number;
}

function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'U';
  const chars = Array.from(clean);
  return chars.slice(0, 2).join('').toUpperCase();
}

function formatUpdated(ts: number): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export default function ProjectsPage() {
  const { user, logout, clearUser } = useAuth();
  const navigate = useNavigate();

  const [decks, setDecks] = useState<DeckSummary[]>([]);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [navFilter, setNavFilter] = useState<NavFilter>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // New project dialog
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [withStarterSlides, setWithStarterSlides] = useState(true);
  const [creating, setCreating] = useState(false);

  // Card portal menu
  const [menuAnchor, setMenuAnchor] = useState<CardMenuAnchor | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Collaborate & Delete confirm dialogs
  const [collabDeck, setCollabDeck] = useState<Deck | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeckSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Inline rename
  const [renamingId, setRenamingId] = useState<DeckId | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);

  const [toast, setToast] = useState<ToastItem | null>(null);

  const showToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    setToast({ id: String(Date.now()), message, tone });
  }, []);

  const startRename = useCallback((d: DeckSummary) => {
    setMenuAnchor(null);
    setRenamingId(d.id);
    setRenameValue(d.title);
  }, []);

  const cancelRename = useCallback(() => {
    setRenamingId(null);
    setRenameValue('');
  }, []);

  const commitRename = useCallback(
    async (d: DeckSummary) => {
      const nextTitle = renameValue.trim();
      if (!nextTitle || nextTitle === d.title) {
        cancelRename();
        return;
      }
      setRenaming(true);
      try {
        const full = await api.getDeck(d.id);
        const res = await api.patchDeck(d.id, {
          version: full.deck.version,
          title: nextTitle,
        });
        setDecks((prev) =>
          prev.map((item) =>
            item.id === d.id
              ? { ...item, title: res.deck.title, updatedAt: res.deck.updatedAt }
              : item,
          ),
        );
        setRenamingId(null);
        setRenameValue('');
        showToast('เปลี่ยนชื่อโปรเจกต์แล้ว', 'success');
      } catch (err) {
        showToast(
          err instanceof ApiError ? err.message : 'เปลี่ยนชื่อโปรเจกต์ไม่สำเร็จ',
          'danger',
        );
      } finally {
        setRenaming(false);
      }
    },
    [renameValue, cancelRename, showToast],
  );

  const loadDecks = useCallback(async () => {
    try {
      const [listRes, infoRes] = await Promise.all([
        api.listDecks(),
        api.serverInfo().catch(() => null),
      ]);
      setDecks(listRes.decks);
      if (infoRes) setServerInfo(infoRes);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearUser();
        return;
      }
      showToast('โหลดรายการโปรเจกต์ไม่สำเร็จ', 'danger');
    } finally {
      setLoading(false);
    }
  }, [clearUser, showToast]);

  useEffect(() => {
    void loadDecks();
  }, [loadDecks]);

  // Close portal card menu on outside click / Esc / scroll
  useEffect(() => {
    if (!menuAnchor) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (menuRef.current && target && !menuRef.current.contains(target)) {
        if (target.closest('[data-card-menu-trigger="true"]')) return;
        setMenuAnchor(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAnchor(null);
    };
    const onScroll = () => setMenuAnchor(null);

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menuAnchor]);

  const filteredDecks = useMemo(() => {
    let list = [...decks];
    if (navFilter === 'mine') {
      list = list.filter((d) => d.myRole === 'owner');
    } else if (navFilter === 'shared') {
      list = list.filter((d) => d.myRole === 'collaborator');
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (d) =>
          d.title.toLowerCase().includes(q) ||
          d.roomCode.includes(q) ||
          d.ownerName.toLowerCase().includes(q),
      );
    }

    list.sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'th');
      if (sortBy === 'responses') return b.responseCount - a.responseCount || b.updatedAt - a.updatedAt;
      return b.updatedAt - a.updatedAt;
    });

    if (navFilter === 'recents') {
      list = list.slice(0, 12);
    }
    return list;
  }, [decks, navFilter, searchQuery, sortBy]);

  const sectionHeading =
    navFilter === 'home'
      ? 'Home'
      : navFilter === 'recents'
        ? 'Recents'
        : navFilter === 'mine'
          ? 'My Projects'
          : 'Shared with me';

  const openCardMenu = (summary: DeckSummary, triggerEl: HTMLElement) => {
    if (menuAnchor?.deck.id === summary.id) {
      setMenuAnchor(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 200;
    const menuHeight = 230;
    const left = Math.min(
      Math.max(8, rect.right - menuWidth),
      window.innerWidth - menuWidth - 8,
    );
    const top = Math.min(
      Math.max(8, rect.bottom + 4),
      window.innerHeight - menuHeight - 8,
    );
    setMenuAnchor({ deck: summary, left, top });
  };

  const handleCreateProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createDeck({
        title: newTitle.trim() || 'โปรเจกต์ใหม่ · Untitled',
        withStarterSlides,
      });
      setNewDialogOpen(false);
      setNewTitle('');
      navigate(`/edit/${res.deck.id}`);
    } catch {
      showToast('สร้างโปรเจกต์ไม่สำเร็จ', 'danger');
    } finally {
      setCreating(false);
    }
  };

  const handleOpenCollab = async (deckId: DeckId) => {
    try {
      const res = await api.getDeck(deckId);
      setCollabDeck(res.deck);
    } catch {
      showToast('โหลดข้อมูลโปรเจกต์ไม่สำเร็จ', 'danger');
    }
  };

  const handleDuplicate = async (deckId: DeckId) => {
    try {
      const res = await api.duplicateDeck(deckId);
      await loadDecks();
      showToast(`ทำสำเนา "${res.deck.title}" แล้ว`, 'success');
    } catch {
      showToast('ทำสำเนาโปรเจกต์ไม่สำเร็จ', 'danger');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteDeck(deleteTarget.id);
      setDecks((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast('ลบโปรเจกต์แล้ว', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'ลบโปรเจกต์ไม่สำเร็จ', 'danger');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[var(--ml-canvas)] text-[var(--ml-ink)] flex flex-col lg:flex-row">
      {/* Left Sidebar (matching Mentimeter Home reference) */}
      <aside
        aria-label="เมนูหลัก"
        className="w-full lg:w-[232px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--ml-divider)] bg-[var(--ml-canvas)] flex flex-col justify-between p-4 gap-4"
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between px-1">
            <BrandLogo size={26} />
          </div>

          <button
            type="button"
            onClick={() => {
              setNewTitle('');
              setWithStarterSlides(true);
              setNewDialogOpen(true);
            }}
            className="w-full h-10 px-4 rounded-full bg-[#101834] hover:bg-[#1E294D] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Project</span>
          </button>

          <nav aria-label="ตัวกรองโปรเจกต์" className="flex flex-row lg:flex-col gap-1 overflow-x-auto">
            {(
              [
                { id: 'home', label: 'Home', icon: Home },
                { id: 'recents', label: 'Recents', icon: Clock },
                { id: 'mine', label: 'My Projects', icon: Folder },
                { id: 'shared', label: 'Shared with me', icon: Users },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = navFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setNavFilter(item.id)}
                  className={`h-9 px-3 rounded-lg text-sm font-medium inline-flex items-center gap-2.5 whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] font-semibold'
                      : 'text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] hover:text-[var(--ml-ink)]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Current User Badge + Sign Out */}
        {user && (
          <div className="pt-3 border-t border-[var(--ml-divider)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-xs font-bold inline-flex items-center justify-center shrink-0">
                {getInitials(user.displayName)}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ml-ink)] truncate">
                  {user.displayName}
                </div>
                <div className="text-[11px] text-[var(--ml-muted)] truncate">
                  @{user.username}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
              className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[var(--ml-muted)] hover:bg-[var(--ml-danger-soft)] hover:text-[var(--ml-danger)] cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#FAFAFB]">
        {serverInfo && serverInfo.storageMode === 'memory' && !serverInfo.persistent && (
          <div
            role="status"
            className="px-4 py-1.5 bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-xs font-medium flex items-center justify-center gap-2 border-b border-[var(--ml-warning)]/20"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {serverInfo.storageWarning ??
                'โหมดหน่วยความจำชั่วคราว (ไม่มี Redis): ข้อมูลอาจไม่แชร์ข้ามอินสแตนซ์บน Vercel'}
            </span>
          </div>
        )}

        {/* Top Bar */}
        <header className="px-6 py-5 bg-[var(--ml-canvas)] border-b border-[var(--ml-divider)] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="m-0 text-2xl font-bold text-[var(--ml-ink)]">
              {sectionHeading}
            </h1>
            <span className="text-sm text-[var(--ml-muted)] tabular-nums">
              ({filteredDecks.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[var(--ml-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาโปรเจกต์…"
                aria-label="ค้นหาโปรเจกต์"
                className="ml-field-input h-9 pl-9 pr-3 text-sm w-48 sm:w-64 rounded-full"
              />
            </div>

            <select
              aria-label="เรียงลำดับโปรเจกต์"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="ml-field-input h-9 px-3 text-xs font-semibold rounded-full cursor-pointer"
            >
              <option value="updated">แก้ไขล่าสุด</option>
              <option value="title">ชื่อ A–Z</option>
              <option value="responses">คำตอบมากสุด</option>
            </select>

            <div className="inline-flex rounded-full border border-[var(--ml-divider)] bg-white p-0.5">
              <button
                type="button"
                aria-label="มุมมองตาราง"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[var(--ml-workspace)] text-[var(--ml-ink)]'
                    : 'text-[var(--ml-muted)]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="มุมมองรายการ"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                className={`w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[var(--ml-workspace)] text-[var(--ml-ink)]'
                    : 'text-[var(--ml-muted)]'
                }`}
              >
                <List className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {user && (
              <span
                title={user.displayName}
                className="hidden sm:inline-flex w-9 h-9 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-bold items-center justify-center"
              >
                {getInitials(user.displayName)}
              </span>
            )}
          </div>
        </header>

        {/* Projects Grid / List */}
        <main className="flex-1 p-6 overflow-y-auto">
          {loading ? (
            <div className="py-16 text-center text-sm text-[var(--ml-muted)]">
              กำลังโหลดโปรเจกต์ของคุณ…
            </div>
          ) : filteredDecks.length === 0 ? (
            <div className="max-w-md mx-auto my-12 rounded-2xl bg-white p-8 text-center shadow-[var(--shadow-1)] space-y-4">
              <div className="text-lg font-bold text-[var(--ml-ink)]">
                {searchQuery ? 'ไม่พบโปรเจกต์ที่ค้นหา' : 'ยังไม่มีโปรเจกต์ในหมวดนี้'}
              </div>
              <p className="m-0 text-sm text-[var(--ml-muted)]">
                สร้างโปรเจกต์ใหม่เพื่อเริ่มทำ Word Cloud และ Multiple Choice แบบเรียลไทม์
              </p>
              <button
                type="button"
                onClick={() => {
                  setNewTitle('');
                  setWithStarterSlides(true);
                  setNewDialogOpen(true);
                }}
                className="h-10 px-5 rounded-full bg-[#101834] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                New Project
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {filteredDecks.map((d) => (
                <article
                  key={d.id}
                  className="group flex flex-col"
                >
                  {/* 16:9 white preview card */}
                  <div
                    onClick={() => navigate(`/edit/${d.id}`)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/edit/${d.id}`);
                      }
                    }}
                    className="relative aspect-[16/9] rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:border-[var(--ml-primary)] hover:shadow-[var(--shadow-2)] transition-all p-4 flex flex-col justify-between cursor-pointer overflow-hidden"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-[11px] font-bold tabular-nums">
                        รหัส {formatRoomCode(d.roomCode)}
                      </span>
                      <BrandLogo size={16} />
                    </div>

                    <div className="flex items-center justify-between text-xs text-[var(--ml-muted)]">
                      <span className="tabular-nums">{d.slideCount} สไลด์</span>
                      {d.isLive && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--ml-danger-soft)] text-[var(--ml-accent)] text-[11px] font-bold">
                          <Radio className="w-3 h-3" aria-hidden="true" />
                          LIVE
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div className="mt-2.5 flex items-start justify-between gap-1.5 px-0.5">
                    <div className="min-w-0 flex-1">
                      {renamingId === d.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename(d);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            type="text"
                            autoFocus
                            maxLength={120}
                            disabled={renaming}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelRename();
                              }
                            }}
                            aria-label="แก้ไขชื่อโปรเจกต์"
                            className="ml-field-input h-7 px-2 py-0 text-sm font-semibold w-full min-w-0"
                          />
                          <button
                            type="submit"
                            disabled={renaming}
                            title="บันทึกชื่อ"
                            aria-label="บันทึกชื่อ"
                            className="w-7 h-7 rounded-full bg-[var(--ml-primary)] text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={renaming}
                            onClick={cancelRename}
                            title="ยกเลิก"
                            aria-label="ยกเลิก"
                            className="w-7 h-7 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1 min-w-0">
                          <button
                            type="button"
                            onClick={() => navigate(`/edit/${d.id}`)}
                            className="text-left text-sm font-semibold text-[var(--ml-ink)] hover:text-[var(--ml-primary)] truncate cursor-pointer min-w-0"
                          >
                            {d.title}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(d);
                            }}
                            title="เปลี่ยนชื่อโปรเจกต์"
                            aria-label={`เปลี่ยนชื่อโปรเจกต์ ${d.title}`}
                            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--ml-muted)] hover:text-[var(--ml-primary)] hover:bg-[var(--ml-primary-soft)] transition-colors shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}

                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => navigate(`/edit/${d.id}?tab=results`)}
                          className="text-[var(--ml-primary)] hover:underline font-medium cursor-pointer"
                        >
                          Results available ({formatCount(d.responseCount)})
                        </button>
                        <span className="text-[var(--ml-muted)]">·</span>
                        <span className="text-[var(--ml-muted)]">
                          {d.myRole === 'owner'
                            ? d.collaboratorCount > 0
                              ? `แชร์กับ ${d.collaboratorCount} คน`
                              : 'เจ้าของ'
                            : `แชร์โดย ${d.ownerName}`}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      data-card-menu-trigger="true"
                      aria-label={`เมนูของโปรเจกต์ ${d.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openCardMenu(d, e.currentTarget);
                      }}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] cursor-pointer shrink-0"
                    >
                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] shadow-[var(--shadow-1)]">
              {filteredDecks.map((d) => (
                <div
                  key={d.id}
                  className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[var(--ml-surface-hover)]/40"
                >
                  <div className="flex-1 min-w-0 text-left">
                    <div className="flex items-center gap-2">
                      {renamingId === d.id ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitRename(d);
                          }}
                          className="flex items-center gap-1.5 flex-1 max-w-md"
                        >
                          <input
                            type="text"
                            autoFocus
                            maxLength={120}
                            disabled={renaming}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault();
                                cancelRename();
                              }
                            }}
                            aria-label="แก้ไขชื่อโปรเจกต์"
                            className="ml-field-input h-8 px-2.5 py-0 text-sm font-semibold flex-1 min-w-0"
                          />
                          <button
                            type="submit"
                            disabled={renaming}
                            aria-label="บันทึกชื่อ"
                            className="w-7 h-7 rounded-full bg-[var(--ml-primary)] text-white inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={renaming}
                            onClick={cancelRename}
                            aria-label="ยกเลิก"
                            className="w-7 h-7 rounded-full hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink-2)] inline-flex items-center justify-center shrink-0 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </form>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate(`/edit/${d.id}`)}
                            className="font-semibold text-sm text-[var(--ml-ink)] hover:text-[var(--ml-primary)] truncate cursor-pointer text-left"
                          >
                            {d.title}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startRename(d);
                            }}
                            title="เปลี่ยนชื่อโปรเจกต์"
                            aria-label={`เปลี่ยนชื่อโปรเจกต์ ${d.title}`}
                            className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[var(--ml-muted)] hover:text-[var(--ml-primary)] hover:bg-[var(--ml-primary-soft)] transition-colors shrink-0 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}
                      <span className="px-2 py-0.5 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-[11px] font-bold tabular-nums shrink-0">
                        {formatRoomCode(d.roomCode)}
                      </span>
                      {d.isLive && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--ml-danger-soft)] text-[var(--ml-accent)] text-[11px] font-bold shrink-0">
                          LIVE
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--ml-muted)] mt-0.5 tabular-nums">
                      {d.slideCount} สไลด์ · {formatCount(d.responseCount)} คำตอบ ·{' '}
                      {d.myRole === 'owner' ? 'เจ้าของ' : `แชร์โดย ${d.ownerName}`} ·{' '}
                      {formatUpdated(d.updatedAt)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/edit/${d.id}?tab=results`)}
                      className="hidden sm:inline-flex h-8 px-3 rounded-full border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-primary)] hover:bg-[var(--ml-primary-soft)] cursor-pointer items-center"
                    >
                      Results ({formatCount(d.responseCount)})
                    </button>
                    <button
                      type="button"
                      data-card-menu-trigger="true"
                      aria-label={`เมนูของโปรเจกต์ ${d.title}`}
                      onClick={(e) => openCardMenu(d, e.currentTarget)}
                      className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] cursor-pointer"
                    >
                      <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Portal-rendered card ... menu */}
      {menuAnchor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              left: `${menuAnchor.left}px`,
              top: `${menuAnchor.top}px`,
              zIndex: 60,
            }}
            className="w-52 rounded-xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-1.5 text-xs font-medium text-[var(--ml-ink)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = menuAnchor.deck.id;
                setMenuAnchor(null);
                navigate(`/edit/${id}`);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Edit3 className="w-4 h-4" aria-hidden="true" />
              แก้ไข (Edit)
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => startRename(menuAnchor.deck)}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              เปลี่ยนชื่อ (Rename)
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = menuAnchor.deck.id;
                setMenuAnchor(null);
                navigate(`/edit/${id}?tab=results`);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <BarChart3 className="w-4 h-4" aria-hidden="true" />
              ดูผลลัพธ์ (Results)
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const code = menuAnchor.deck.roomCode;
                setMenuAnchor(null);
                window.open(`/present/${code}`, 'dentlive-present');
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              นำเสนอ (Present)
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = menuAnchor.deck.id;
                setMenuAnchor(null);
                void handleOpenCollab(id);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              แชร์ / Collaborate &amp; Logs
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const id = menuAnchor.deck.id;
                setMenuAnchor(null);
                void handleDuplicate(id);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              ทำสำเนา
            </button>

            {menuAnchor.deck.myRole === 'owner' && (
              <>
                <hr className="my-1 border-0 border-t border-[var(--ml-divider)]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const target = menuAnchor.deck;
                    setMenuAnchor(null);
                    setDeleteTarget(target);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] flex items-center gap-2.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                  ลบโปรเจกต์
                </button>
              </>
            )}
          </div>,
          document.body,
        )}

      {/* + New Project Native Dialog */}
      <NativeDialog
        open={newDialogOpen}
        onClose={() => setNewDialogOpen(false)}
        title="สร้างโปรเจกต์ใหม่ · New Project"
        className="w-[440px]"
        bodyClassName="p-6"
      >
        <form onSubmit={(e) => void handleCreateProject(e)} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="new-project-title"
              className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
            >
              ชื่อโปรเจกต์
            </label>
            <input
              id="new-project-title"
              type="text"
              autoFocus
              maxLength={120}
              placeholder="Name Project"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="ml-field-input w-full text-sm"
            />
          </div>

          <label className="flex items-start gap-2.5 text-sm text-[var(--ml-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={withStarterSlides}
              onChange={(e) => setWithStarterSlides(e.target.checked)}
              className="mt-1 w-4 h-4 accent-[var(--ml-primary)]"
            />
            <span>เริ่มด้วยสไลด์ตัวอย่าง (Word Cloud + Multiple Choice)</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewDialogOpen(false)}
              className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={creating}
              className="h-10 px-5 rounded-full bg-[#101834] hover:bg-[#1E294D] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {creating ? 'กำลังสร้าง…' : 'สร้างโปรเจกต์'}
            </button>
          </div>
        </form>
      </NativeDialog>

      {/* Collaborate & Logs Dialog */}
      <CollaborateDialog
        open={collabDeck !== null}
        deck={collabDeck}
        onClose={() => setCollabDeck(null)}
        onDeckUpdated={(updated) => {
          setCollabDeck(updated);
          void loadDecks();
        }}
        onNotify={showToast}
      />

      {/* Delete Project Confirmation */}
      <NativeDialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="ลบโปรเจกต์นี้?"
        closedBy="closerequest"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <p className="mt-3 text-sm text-[var(--ml-ink-2)] leading-[1.6]">
          โปรเจกต์ <strong>{deleteTarget?.title}</strong> และผลลัพธ์ทั้งหมดจะถูกลบถาวร
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDeleteTarget(null)}
            className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void handleDeleteConfirm()}
            className="h-10 px-5 rounded-full bg-[var(--ml-danger)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {deleting ? 'กำลังลบ…' : 'ลบโปรเจกต์'}
          </button>
        </div>
      </NativeDialog>

      <ToastContainer toast={toast} onDismiss={() => setToast(null)} position="bottom" />
    </div>
  );
}
