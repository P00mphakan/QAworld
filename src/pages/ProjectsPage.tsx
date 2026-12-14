import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Home,
  Clock,
  Folder,
  FolderPlus,
  FolderInput,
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
  AlertTriangle,
  Pencil,
  Check,
  X,
  ArrowLeft,
  Sparkles,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { formatRoomCode } from '../../shared/roomCode.js';
import {
  PROJECT_TEMPLATES,
  SLIDE_TYPE_LABELS,
  buildTemplatePreviewSlide,
  type TemplateId,
} from '../../shared/templates.js';
import type {
  Deck,
  DeckId,
  DeckSummary,
  FolderId,
  ProjectFolder,
  ServerInfoResponse,
} from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { formatCount } from '../lib/format.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { NativeDialog } from '../components/ui/NativeDialog.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';
import { CollaborateDialog } from '../components/editor/CollaborateDialog.js';
import { ProjectCardPreview } from '../components/projects/ProjectCardPreview.js';
import { TemplatesSection } from '../components/projects/TemplatesSection.js';
import { FolderSelect } from '../components/projects/FolderSelect.js';
import { SlideStage } from '../components/results/SlideStage.js';

type NavFilter = 'home' | 'recents' | 'mine' | 'shared' | 'templates';
type SortBy = 'updated' | 'title' | 'responses';
type RootFolderFilter = 'outside' | 'all';

interface CardMenuAnchor {
  deck: DeckSummary;
  left: number;
  top: number;
}

interface FolderMenuAnchor {
  folder: ProjectFolder;
  left: number;
  top: number;
}

interface ProfileMenuAnchor {
  left: number;
  top: number;
  width: number;
}

interface TransferState {
  mode: 'move' | 'copy';
  deck: DeckSummary;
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
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [navFilter, setNavFilter] = useState<NavFilter>('home');
  const [activeFolderId, setActiveFolderId] = useState<FolderId | null>(null);
  const [rootFolderFilter, setRootFolderFilter] = useState<RootFolderFilter>('outside');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortBy>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  // New project dialog
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newFolderId, setNewFolderId] = useState<FolderId | ''>('');
  const [newTemplateId, setNewTemplateId] = useState<TemplateId | ''>('');
  const [creating, setCreating] = useState(false);
  const [creatingTemplateId, setCreatingTemplateId] = useState<TemplateId | null>(null);
  const [templatesCollapsed, setTemplatesCollapsed] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('dentqalive_templates_collapsed');
      if (saved === '0') return false;
      if (saved === '1') return true;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  const toggleTemplatesCollapsed = () => {
    setTemplatesCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('dentqalive_templates_collapsed', next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // New / Rename / Delete folder dialogs
  const [newFolderDialogOpen, setNewFolderDialogOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [renameFolderTarget, setRenameFolderTarget] = useState<ProjectFolder | null>(null);
  const [renameFolderValue, setRenameFolderValue] = useState('');
  const [renamingFolder, setRenamingFolder] = useState(false);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<ProjectFolder | null>(null);
  const [deletingFolder, setDeletingFolder] = useState(false);

  // Move / Copy across folders dialog
  const [transferState, setTransferState] = useState<TransferState | null>(null);
  const [transferTargetFolderId, setTransferTargetFolderId] = useState<FolderId | ''>('');
  const [transferring, setTransferring] = useState(false);
  const [inlineFolderCreating, setInlineFolderCreating] = useState(false);
  const [inlineFolderName, setInlineFolderName] = useState('');
  const [savingInlineFolder, setSavingInlineFolder] = useState(false);

  // Card, Folder & Profile menus
  const [menuAnchor, setMenuAnchor] = useState<CardMenuAnchor | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [folderMenuAnchor, setFolderMenuAnchor] = useState<FolderMenuAnchor | null>(null);
  const folderMenuRef = useRef<HTMLDivElement>(null);
  const [profileMenuAnchor, setProfileMenuAnchor] = useState<ProfileMenuAnchor | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);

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
      const [listRes, folderRes, infoRes] = await Promise.all([
        api.listDecks(),
        api.listFolders().catch((err) => {
          if (err instanceof ApiError && err.status === 401) throw err;
          return { ok: true as const, folders: [] as ProjectFolder[] };
        }),
        api.serverInfo().catch(() => null),
      ]);
      setDecks(listRes.decks);
      setFolders(folderRes.folders);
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

  // Close portal card / folder / profile menus on outside click / Esc / scroll / resize
  useEffect(() => {
    if (!menuAnchor && !folderMenuAnchor && !profileMenuAnchor) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (menuAnchor && menuRef.current && !menuRef.current.contains(target)) {
        if (!target.closest('[data-card-menu-trigger="true"]')) {
          setMenuAnchor(null);
        }
      }
      if (folderMenuAnchor && folderMenuRef.current && !folderMenuRef.current.contains(target)) {
        if (!target.closest('[data-folder-menu-trigger="true"]')) {
          setFolderMenuAnchor(null);
        }
      }
      if (profileMenuAnchor && profileMenuRef.current && !profileMenuRef.current.contains(target)) {
        if (!target.closest('[data-profile-menu-trigger="true"]')) {
          setProfileMenuAnchor(null);
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuAnchor(null);
        setFolderMenuAnchor(null);
        setProfileMenuAnchor(null);
      }
    };
    const onScroll = () => {
      setMenuAnchor(null);
      setFolderMenuAnchor(null);
      setProfileMenuAnchor(null);
    };
    const onResize = () => {
      setProfileMenuAnchor(null);
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [menuAnchor, folderMenuAnchor, profileMenuAnchor]);

  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f])), [folders]);
  const activeFolder = activeFolderId ? folderMap.get(activeFolderId) ?? null : null;

  useEffect(() => {
    if (activeFolderId && !loading && !folderMap.has(activeFolderId)) {
      setActiveFolderId(null);
    }
  }, [activeFolderId, folderMap, loading]);

  const folderCounts = useMemo(() => {
    const map = new Map<FolderId, number>();
    for (const d of decks) {
      if (!d.folderId) continue;
      if (navFilter === 'mine' && d.myRole !== 'owner') continue;
      map.set(d.folderId, (map.get(d.folderId) ?? 0) + 1);
    }
    return map;
  }, [decks, navFilter]);

  const isSearching = searchQuery.trim().length > 0;
  const isFolderCapableNav = navFilter === 'home' || navFilter === 'mine';
  const showFolderSection = !isSearching && isFolderCapableNav && activeFolderId === null;
  const showBreadcrumb = !isSearching && isFolderCapableNav && activeFolder !== null;

  const filteredDecks = useMemo(() => {
    let list = [...decks];
    if (navFilter === 'mine') {
      list = list.filter((d) => d.myRole === 'owner');
    } else if (navFilter === 'shared') {
      list = list.filter((d) => d.myRole === 'collaborator');
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((d) => {
        const folderName = d.folderId ? folderMap.get(d.folderId)?.name.toLowerCase() ?? '' : '';
        return (
          d.title.toLowerCase().includes(q) ||
          d.roomCode.includes(q) ||
          d.ownerName.toLowerCase().includes(q) ||
          folderName.includes(q)
        );
      });
    } else if (isFolderCapableNav) {
      if (activeFolderId !== null) {
        list = list.filter((d) => d.folderId === activeFolderId);
      } else if (rootFolderFilter === 'outside') {
        list = list.filter((d) => !d.folderId);
      }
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
  }, [
    decks,
    navFilter,
    searchQuery,
    sortBy,
    folderMap,
    isFolderCapableNav,
    activeFolderId,
    rootFolderFilter,
  ]);

  const sectionHeading =
    showBreadcrumb && activeFolder
      ? activeFolder.name
      : navFilter === 'home'
        ? 'Home'
        : navFilter === 'recents'
          ? 'Recents'
          : navFilter === 'mine'
            ? 'My Projects'
            : navFilter === 'templates'
              ? 'สร้างจากเทมเพลต'
              : 'Shared with me';

  const openNewProjectDialog = useCallback(
    (defaultFolderId?: FolderId | null) => {
      setNewTitle('');
      setNewFolderId(defaultFolderId ?? activeFolderId ?? '');
      setNewTemplateId('');
      setNewDialogOpen(true);
    },
    [activeFolderId],
  );

  const openCardMenu = (summary: DeckSummary, triggerEl: HTMLElement) => {
    setFolderMenuAnchor(null);
    setProfileMenuAnchor(null);
    if (menuAnchor?.deck.id === summary.id) {
      setMenuAnchor(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 320;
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

  const openFolderMenu = (folder: ProjectFolder, triggerEl: HTMLElement) => {
    setMenuAnchor(null);
    setProfileMenuAnchor(null);
    if (folderMenuAnchor?.folder.id === folder.id) {
      setFolderMenuAnchor(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const menuWidth = 192;
    const menuHeight = 148;
    const left = Math.min(
      Math.max(8, rect.right - menuWidth),
      window.innerWidth - menuWidth - 8,
    );
    const top = Math.min(
      Math.max(8, rect.bottom + 4),
      window.innerHeight - menuHeight - 8,
    );
    setFolderMenuAnchor({ folder, left, top });
  };

  const openProfileMenu = (triggerEl: HTMLElement) => {
    setMenuAnchor(null);
    setFolderMenuAnchor(null);
    if (profileMenuAnchor) {
      setProfileMenuAnchor(null);
      return;
    }
    const rect = triggerEl.getBoundingClientRect();
    const width = Math.min(256, Math.max(200, window.innerWidth - 16));
    const estimatedHeight = 220;
    const left = Math.min(
      Math.max(8, rect.right - width),
      Math.max(8, window.innerWidth - width - 8),
    );
    const top = Math.min(
      Math.max(8, rect.bottom + 8),
      Math.max(8, window.innerHeight - estimatedHeight - 8),
    );
    setProfileMenuAnchor({ left, top, width });
  };

  const handleCreateFromTemplate = async (templateId: TemplateId) => {
    setCreatingTemplateId(templateId);
    try {
      const res = await api.createDeck({
        templateId,
        folderId: activeFolderId,
      });
      navigate(`/edit/${res.deck.id}`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'สร้างจากเทมเพลตไม่สำเร็จ', 'danger');
    } finally {
      setCreatingTemplateId(null);
    }
  };

  const handleCreateProject = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await api.createDeck(
        newTemplateId
          ? {
              ...(newTitle.trim() ? { title: newTitle.trim() } : {}),
              templateId: newTemplateId,
              folderId: newFolderId || null,
            }
          : {
              title: newTitle.trim() || 'โปรเจกต์ใหม่ · Untitled',
              withStarterSlides: false,
              folderId: newFolderId || null,
            },
      );
      setNewDialogOpen(false);
      setNewTitle('');
      setNewTemplateId('');
      navigate(`/edit/${res.deck.id}`);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'สร้างโปรเจกต์ไม่สำเร็จ', 'danger');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) {
      showToast('กรุณากรอกชื่อโฟลเดอร์', 'warning');
      return;
    }
    setCreatingFolder(true);
    try {
      const res = await api.createFolder(clean);
      setFolders((prev) => [res.folder, ...prev]);
      setNewFolderDialogOpen(false);
      setNewFolderName('');
      showToast(`สร้างโฟลเดอร์ "${res.folder.name}" แล้ว`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'สร้างโฟลเดอร์ไม่สำเร็จ', 'danger');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleRenameFolderSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!renameFolderTarget) return;
    const clean = renameFolderValue.trim();
    if (!clean || clean === renameFolderTarget.name) {
      setRenameFolderTarget(null);
      return;
    }
    setRenamingFolder(true);
    try {
      const res = await api.renameFolder(renameFolderTarget.id, clean);
      setFolders((prev) => prev.map((f) => (f.id === res.folder.id ? res.folder : f)));
      setRenameFolderTarget(null);
      setRenameFolderValue('');
      showToast('เปลี่ยนชื่อโฟลเดอร์แล้ว', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'เปลี่ยนชื่อโฟลเดอร์ไม่สำเร็จ', 'danger');
    } finally {
      setRenamingFolder(false);
    }
  };

  const handleDeleteFolderConfirm = async () => {
    if (!deleteFolderTarget) return;
    setDeletingFolder(true);
    const targetId = deleteFolderTarget.id;
    try {
      await api.deleteFolder(targetId);
      setFolders((prev) => prev.filter((f) => f.id !== targetId));
      setDecks((prev) =>
        prev.map((d) => (d.folderId === targetId ? { ...d, folderId: null } : d)),
      );
      if (activeFolderId === targetId) {
        setActiveFolderId(null);
      }
      setDeleteFolderTarget(null);
      showToast('ลบโฟลเดอร์แล้ว โปรเจกต์ทั้งหมดถูกย้ายกลับไปหน้าหลัก', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'ลบโฟลเดอร์ไม่สำเร็จ', 'danger');
    } finally {
      setDeletingFolder(false);
    }
  };

  const openTransferDialog = (mode: 'move' | 'copy', deck: DeckSummary) => {
    setMenuAnchor(null);
    setTransferState({ mode, deck });
    setTransferTargetFolderId(deck.folderId ?? '');
    setInlineFolderCreating(false);
    setInlineFolderName('');
  };

  const handleCreateInlineFolder = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const clean = inlineFolderName.trim();
    if (!clean) {
      showToast('กรุณากรอกชื่อโฟลเดอร์', 'warning');
      return;
    }
    setSavingInlineFolder(true);
    try {
      const res = await api.createFolder(clean);
      setFolders((prev) => [res.folder, ...prev]);
      setTransferTargetFolderId(res.folder.id);
      setInlineFolderCreating(false);
      setInlineFolderName('');
      showToast(`สร้างโฟลเดอร์ "${res.folder.name}" แล้ว`, 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'สร้างโฟลเดอร์ไม่สำเร็จ', 'danger');
    } finally {
      setSavingInlineFolder(false);
    }
  };

  const handleTransferConfirm = async () => {
    if (!transferState) return;
    setTransferring(true);
    const targetFolderId = transferTargetFolderId || null;
    try {
      if (transferState.mode === 'move') {
        const full = await api.getDeck(transferState.deck.id);
        await api.patchDeck(transferState.deck.id, {
          version: full.deck.version,
          folderId: targetFolderId,
        });
        await loadDecks();
        setTransferState(null);
        showToast('ย้ายโปรเจกต์เรียบร้อยแล้ว', 'success');
      } else {
        await api.duplicateDeck(transferState.deck.id, { folderId: targetFolderId });
        await loadDecks();
        setTransferState(null);
        showToast('คัดลอกโปรเจกต์เรียบร้อยแล้ว', 'success');
      }
    } catch (err) {
      showToast(
        err instanceof ApiError
          ? err.message
          : transferState.mode === 'move'
            ? 'ย้ายโปรเจกต์ไม่สำเร็จ'
            : 'คัดลอกโปรเจกต์ไม่สำเร็จ',
        'danger',
      );
    } finally {
      setTransferring(false);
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
            onClick={() => openNewProjectDialog()}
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
                { id: 'templates', label: 'สร้างจากเทมเพลต', icon: Sparkles },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = navFilter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setNavFilter(item.id);
                    setActiveFolderId(null);
                  }}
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
            <button
              type="button"
              onClick={() => navigate('/account')}
              title="Account settings"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-lg p-1 -m-1 hover:bg-[var(--ml-surface-hover)] transition-colors cursor-pointer"
            >
              {user.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-[var(--ml-divider)]"
                />
              ) : (
                <span className="w-8 h-8 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-xs font-bold inline-flex items-center justify-center shrink-0">
                  {getInitials(user.displayName)}
                </span>
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-[var(--ml-ink)] truncate">
                  {user.displayName}
                </div>
                <div className="text-[11px] text-[var(--ml-muted)] truncate">
                  @{user.username}
                </div>
              </div>
            </button>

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
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="m-0 text-2xl font-bold text-[var(--ml-ink)]">
              {sectionHeading}
            </h1>
            <span className="text-sm text-[var(--ml-muted)] tabular-nums">
              ({navFilter === 'templates' ? PROJECT_TEMPLATES.length : filteredDecks.length})
            </span>
            <button
              type="button"
              onClick={() => {
                setNewFolderName('');
                setNewFolderDialogOpen(true);
              }}
              className="h-8 px-3.5 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New folder</span>
            </button>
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
              <div className="relative">
                <button
                  type="button"
                  data-profile-menu-trigger="true"
                  title={user.displayName}
                  aria-label="เมนูบัญชีผู้ใช้"
                  aria-haspopup="menu"
                  aria-expanded={Boolean(profileMenuAnchor)}
                  onClick={(e) => openProfileMenu(e.currentTarget)}
                  className="w-9 h-9 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-bold inline-flex items-center justify-center overflow-hidden border border-transparent hover:ring-2 hover:ring-[var(--ml-primary-ring)] transition-shadow cursor-pointer"
                >
                  {user.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.displayName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    getInitials(user.displayName)
                  )}
                </button>

                {profileMenuAnchor &&
                  createPortal(
                    <div
                      ref={profileMenuRef}
                      role="menu"
                      aria-label="เมนูโปรไฟล์"
                      style={{
                        left: `${profileMenuAnchor.left}px`,
                        top: `${profileMenuAnchor.top}px`,
                        width: `${profileMenuAnchor.width}px`,
                      }}
                      className="fixed rounded-2xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-2 z-50 text-sm text-[var(--ml-ink)]"
                    >
                      <div className="px-4 py-2.5 flex items-center gap-3">
                        {user.avatarUrl ? (
                          <img
                            src={user.avatarUrl}
                            alt=""
                            className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--ml-divider)]"
                          />
                        ) : (
                          <span className="w-9 h-9 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] text-xs font-bold inline-flex items-center justify-center shrink-0">
                            {getInitials(user.displayName)}
                          </span>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[var(--ml-ink)] truncate">
                            {user.displayName}
                          </div>
                          <div className="text-xs text-[var(--ml-muted)] truncate">
                            {user.email}
                          </div>
                        </div>
                      </div>

                      <hr className="my-1.5 border-0 border-t border-[var(--ml-divider)]" />

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuAnchor(null);
                          navigate('/account');
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-medium text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <Settings className="w-4 h-4 text-[var(--ml-ink-2)]" aria-hidden="true" />
                        <span>Account settings</span>
                      </button>

                      {user.email.trim().toLowerCase() === 'poomphakan@gmail.com' && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setProfileMenuAnchor(null);
                            navigate('/owner-admin');
                          }}
                          className="w-full px-4 py-2.5 text-left text-sm font-medium text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer transition-colors"
                        >
                          <ShieldCheck className="w-4 h-4 text-[#4353D6]" aria-hidden="true" />
                          <span>Owner Analytics</span>
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setProfileMenuAnchor(null);
                          void logout();
                        }}
                        className="w-full px-4 py-2.5 text-left text-sm font-medium text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer transition-colors"
                      >
                        <LogOut className="w-4 h-4 text-[var(--ml-ink-2)]" aria-hidden="true" />
                        <span>Sign out</span>
                      </button>
                    </div>,
                    document.body,
                  )}
              </div>
            )}
          </div>
        </header>

        {/* Projects Grid / List or Templates Gallery */}
        <main className="flex-1 p-6 overflow-y-auto space-y-7">
          {navFilter === 'templates' ? (
            <div className="space-y-4">
              <p className="m-0 text-sm text-[var(--ml-muted)]">
                เลือกเทมเพลตมาตรฐานที่พร้อมใช้งานจริง ครอบคลุมครบทุกประเภทสไลด์ เพื่อเริ่มสร้างโปรเจกต์ใหม่ได้ทันที
              </p>
              <TemplatesSection
                showHeader={false}
                creatingTemplateId={creatingTemplateId}
                onUseTemplate={(tplId) => void handleCreateFromTemplate(tplId)}
              />
            </div>
          ) : (
            <>
          {/* Breadcrumb Bar inside a folder */}
          {showBreadcrumb && activeFolder && (
            <div className="rounded-2xl bg-white border border-[var(--ml-divider)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[var(--shadow-1)]">
              <div className="flex flex-wrap items-center gap-2 text-sm min-w-0">
                <button
                  type="button"
                  onClick={() => setActiveFolderId(null)}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--ml-primary)] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                  <span>หน้าหลัก</span>
                </button>
                <span className="text-[var(--ml-muted)]">/</span>
                <span className="inline-flex items-center gap-2 font-bold text-[var(--ml-ink)] truncate">
                  <Folder className="w-4 h-4 text-[#F5A623] fill-[#F5A623] shrink-0" aria-hidden="true" />
                  <span className="truncate">{activeFolder.name}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openNewProjectDialog(activeFolder.id)}
                  className="h-8 px-3.5 rounded-full bg-[#101834] hover:bg-[#1E294D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>New Project ในโฟลเดอร์นี้</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenameFolderTarget(activeFolder);
                    setRenameFolderValue(activeFolder.name);
                  }}
                  className="h-8 px-3 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>เปลี่ยนชื่อโฟลเดอร์</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteFolderTarget(activeFolder)}
                  className="h-8 px-3 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-danger-soft)] hover:text-[var(--ml-danger)] text-xs font-semibold text-[var(--ml-ink-2)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>ลบโฟลเดอร์</span>
                </button>
              </div>
            </div>
          )}

          {/* Folders Section (Mentimeter Home style) */}
          {!loading && showFolderSection && (
            <section aria-label="โฟลเดอร์โปรเจกต์" className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="m-0 text-sm font-bold text-[var(--ml-ink)]">
                  Folders ({folders.length})
                </h2>
                {folders.length === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewFolderName('');
                      setNewFolderDialogOpen(true);
                    }}
                    className="text-xs font-semibold text-[var(--ml-primary)] hover:underline cursor-pointer"
                  >
                    + สร้างโฟลเดอร์แรก
                  </button>
                )}
              </div>

              {folders.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {folders.map((folder) => {
                    const count = folderCounts.get(folder.id) ?? folder.projectCount ?? 0;
                    return (
                      <div
                        key={folder.id}
                        className="group relative rounded-xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] hover:border-[var(--ml-primary)] hover:shadow-[var(--shadow-2)] transition-all px-4 py-3 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveFolderId(folder.id)}
                          className="flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer"
                        >
                          <span className="w-9 h-9 rounded-lg bg-[#FEF6E6] inline-flex items-center justify-center shrink-0">
                            <Folder
                              className="w-5 h-5 text-[#F5A623] fill-[#F5A623]"
                              aria-hidden="true"
                            />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-semibold text-[var(--ml-ink)] truncate group-hover:text-[var(--ml-primary)]">
                              {folder.name}
                            </div>
                            <div className="text-[11px] text-[var(--ml-muted)] tabular-nums">
                              {count} โปรเจกต์
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          data-folder-menu-trigger="true"
                          aria-label={`เมนูโฟลเดอร์ ${folder.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            openFolderMenu(folder, e.currentTarget);
                          }}
                          className="w-8 h-8 rounded-full inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] cursor-pointer shrink-0"
                        >
                          <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Projects Section */}
          {loading ? (
            <div className="py-16 text-center text-sm text-[var(--ml-muted)]">
              กำลังโหลดโปรเจกต์ของคุณ…
            </div>
          ) : (
            <section aria-label="รายการโปรเจกต์" className="space-y-3">
              {showFolderSection && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="m-0 text-sm font-bold text-[var(--ml-ink)]">
                    Projects ({rootFolderFilter === 'outside' ? `นอกโฟลเดอร์ · ${filteredDecks.length}` : `ทั้งหมด · ${filteredDecks.length}`})
                  </h2>
                  <div
                    role="group"
                    aria-label="ตัวกรองโฟลเดอร์ของโปรเจกต์"
                    className="inline-flex rounded-full border border-[var(--ml-divider)] bg-white p-0.5 text-xs font-semibold"
                  >
                    <button
                      type="button"
                      aria-pressed={rootFolderFilter === 'outside'}
                      onClick={() => setRootFolderFilter('outside')}
                      className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                        rootFolderFilter === 'outside'
                          ? 'bg-[#101834] text-white'
                          : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
                      }`}
                    >
                      เฉพาะนอกโฟลเดอร์
                    </button>
                    <button
                      type="button"
                      aria-pressed={rootFolderFilter === 'all'}
                      onClick={() => setRootFolderFilter('all')}
                      className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                        rootFolderFilter === 'all'
                          ? 'bg-[#101834] text-white'
                          : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
                      }`}
                    >
                      ทั้งหมด
                    </button>
                  </div>
                </div>
              )}

              {filteredDecks.length === 0 ? (
                <div className="max-w-md mx-auto my-8 rounded-2xl bg-white p-8 text-center shadow-[var(--shadow-1)] space-y-4">
                  <div className="text-lg font-bold text-[var(--ml-ink)]">
                    {searchQuery
                      ? 'ไม่พบโปรเจกต์ที่ค้นหา'
                      : showBreadcrumb && activeFolder
                        ? `ยังไม่มีโปรเจกต์ในโฟลเดอร์ "${activeFolder.name}"`
                        : showFolderSection && rootFolderFilter === 'outside' && decks.length > 0
                          ? 'ไม่มีโปรเจกต์นอกโฟลเดอร์'
                          : 'ยังไม่มีโปรเจกต์ในหมวดนี้'}
                  </div>
                  <p className="m-0 text-sm text-[var(--ml-muted)]">
                    {showFolderSection && rootFolderFilter === 'outside' && decks.length > 0
                      ? 'โปรเจกต์ของคุณถูกจัดเก็บไว้ในโฟลเดอร์แล้ว หรือสร้างโปรเจกต์ใหม่ได้ทันที'
                      : 'สร้างโปรเจกต์ใหม่เพื่อเริ่มทำ Word Cloud, Multiple Choice และ Quiz แบบเรียลไทม์'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {showFolderSection && rootFolderFilter === 'outside' && decks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setRootFolderFilter('all')}
                        className="h-10 px-4 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-sm font-semibold cursor-pointer"
                      >
                        ดูโปรเจกต์ทั้งหมด ({decks.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openNewProjectDialog()}
                      className="h-10 px-5 rounded-full bg-[#101834] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      New Project
                    </button>
                  </div>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {filteredDecks.map((d) => {
                    const cardFolder = d.folderId ? folderMap.get(d.folderId) : undefined;
                    const showFolderBadge = Boolean(cardFolder && (activeFolderId === null || isSearching));
                    return (
                      <article key={d.id} className="group flex flex-col">
                        <ProjectCardPreview
                          deck={d}
                          folder={cardFolder}
                          showFolderBadge={showFolderBadge}
                          onOpenProject={() => navigate(`/edit/${d.id}`)}
                          onOpenFolder={(fid) => {
                            setNavFilter('home');
                            setSearchQuery('');
                            setActiveFolderId(fid);
                          }}
                        />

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
                    );
                  })}
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-[var(--ml-divider)] divide-y divide-[var(--ml-divider)] shadow-[var(--shadow-1)]">
              {filteredDecks.map((d) => {
                const cardFolder = d.folderId ? folderMap.get(d.folderId) : undefined;
                const showFolderBadge = Boolean(cardFolder && (activeFolderId === null || isSearching));
                return (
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
                      {showFolderBadge && cardFolder && (
                        <button
                          type="button"
                          onClick={() => {
                            setNavFilter('home');
                            setSearchQuery('');
                            setActiveFolderId(cardFolder.id);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FEF6E6] text-[#B45309] text-[11px] font-semibold max-w-[150px] truncate hover:bg-[#FDE8C3] cursor-pointer shrink-0"
                        >
                          <Folder className="w-3 h-3 text-[#F5A623] fill-[#F5A623] shrink-0" aria-hidden="true" />
                          <span className="truncate">{cardFolder.name}</span>
                        </button>
                      )}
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
                );
              })}
            </div>
          )}
            </section>
          )}

          {!loading && navFilter === 'home' && !activeFolderId && !isSearching && (
            <div className="pt-2 border-t border-[var(--ml-divider)]/70">
              <TemplatesSection
                creatingTemplateId={creatingTemplateId}
                onUseTemplate={(tplId) => void handleCreateFromTemplate(tplId)}
                onViewAll={() => setNavFilter('templates')}
                collapsible
                collapsed={templatesCollapsed}
                onToggleCollapse={toggleTemplatesCollapsed}
              />
            </div>
          )}
            </>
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
            className="w-56 rounded-xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-1.5 text-xs font-medium text-[var(--ml-ink)]"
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

            <hr className="my-1 border-0 border-t border-[var(--ml-divider)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => openTransferDialog('move', menuAnchor.deck)}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <FolderInput className="w-4 h-4" aria-hidden="true" />
              ย้ายไปโฟลเดอร์… (Move)
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => openTransferDialog('copy', menuAnchor.deck)}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <FolderPlus className="w-4 h-4" aria-hidden="true" />
              คัดลอกไปโฟลเดอร์… (Copy)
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
              ทำสำเนาทันที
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

      {/* Portal-rendered folder ... menu */}
      {folderMenuAnchor &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={folderMenuRef}
            role="menu"
            style={{
              position: 'fixed',
              left: `${folderMenuAnchor.left}px`,
              top: `${folderMenuAnchor.top}px`,
              zIndex: 60,
            }}
            className="w-48 rounded-xl bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] py-1.5 text-xs font-medium text-[var(--ml-ink)]"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const folder = folderMenuAnchor.folder;
                setFolderMenuAnchor(null);
                setActiveFolderId(folder.id);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Folder className="w-4 h-4 text-[#F5A623] fill-[#F5A623]" aria-hidden="true" />
              เปิดโฟลเดอร์
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const folder = folderMenuAnchor.folder;
                setFolderMenuAnchor(null);
                setRenameFolderTarget(folder);
                setRenameFolderValue(folder.name);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-surface-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Pencil className="w-4 h-4" aria-hidden="true" />
              เปลี่ยนชื่อโฟลเดอร์
            </button>

            <hr className="my-1 border-0 border-t border-[var(--ml-divider)]" />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const folder = folderMenuAnchor.folder;
                setFolderMenuAnchor(null);
                setDeleteFolderTarget(folder);
              }}
              className="w-full px-3.5 py-2 text-left hover:bg-[var(--ml-danger-soft)] text-[var(--ml-danger)] flex items-center gap-2.5 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              ลบโฟลเดอร์
            </button>
          </div>,
          document.body,
        )}

      {/* + New Project Native Dialog */}
      <NativeDialog
        open={newDialogOpen}
        onClose={() => setNewDialogOpen(false)}
        title="สร้างโปรเจกต์ใหม่ · New Project"
        className="w-[680px]"
        bodyClassName="p-6"
      >
        <form onSubmit={(e) => void handleCreateProject(e)} className="mt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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

            <div>
              <label
                htmlFor="new-project-folder"
                className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
              >
                ตำแหน่งที่เก็บ · Folder
              </label>
              <FolderSelect
                id="new-project-folder"
                value={newFolderId}
                folders={folders}
                onChange={setNewFolderId}
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--ml-ink)]">
                สร้างจากเทมเพลต · Start from Template
              </span>
              <span className="text-xs text-[var(--ml-muted)]">
                {newTemplateId ? 'ใช้เทมเพลตที่เลือก' : 'เริ่มจากหน้าว่าง'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[340px] overflow-y-auto pr-0.5 py-0.5">
              {/* Blank Project Thumbnail Card */}
              <button
                type="button"
                onClick={() => setNewTemplateId('')}
                className={`group rounded-xl border p-2 text-left transition-all cursor-pointer flex flex-col gap-2 ${
                  newTemplateId === ''
                    ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/40 ring-2 ring-[var(--ml-primary)]/40'
                    : 'border-[var(--ml-divider)] bg-white hover:border-[var(--ml-primary)]/60'
                }`}
              >
                <div className="relative aspect-[16/9] w-full rounded-lg border border-dashed border-[var(--ml-border-field)]/50 bg-[var(--ml-workspace)]/50 flex flex-col items-center justify-center gap-1 text-[var(--ml-muted)] overflow-hidden">
                  <Plus className="w-5 h-5 text-[var(--ml-primary)]" aria-hidden="true" />
                  <span className="text-[10px] font-semibold">Blank Canvas</span>
                  {newTemplateId === '' && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--ml-primary)] text-white inline-flex items-center justify-center shadow-xs">
                      <Check className="w-3 h-3" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="min-w-0 px-0.5">
                  <div className="text-xs font-bold text-[var(--ml-ink)] truncate">
                    Blank Project
                  </div>
                  <div className="text-[11px] text-[var(--ml-muted)] truncate">
                    เริ่มจากโปรเจกต์ว่าง
                  </div>
                </div>
              </button>

              {/* Real Visual SlideStage Thumbnail Cards for each Template */}
              {PROJECT_TEMPLATES.map((tpl) => {
                const selected = newTemplateId === tpl.id;
                const previewSlide = buildTemplatePreviewSlide(tpl.id);
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setNewTemplateId(tpl.id)}
                    className={`group rounded-xl border p-2 text-left transition-all cursor-pointer flex flex-col gap-2 ${
                      selected
                        ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]/40 ring-2 ring-[var(--ml-primary)]/40'
                        : 'border-[var(--ml-divider)] bg-white hover:border-[var(--ml-primary)]/60'
                    }`}
                  >
                    <div className="relative aspect-[16/9] w-full rounded-lg border border-[var(--ml-divider)]/80 bg-white overflow-hidden pointer-events-none">
                      <SlideStage
                        slide={previewSlide}
                        theme="light"
                        mode="thumbnail"
                        showSample={true}
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-full bg-white/90 text-[9px] font-bold text-[var(--ml-ink-2)] shadow-xs border border-black/5 tabular-nums">
                        {tpl.slideTypes.length} สไลด์
                      </span>
                      {selected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[var(--ml-primary)] text-white inline-flex items-center justify-center shadow-xs">
                          <Check className="w-3 h-3" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 px-0.5 space-y-0.5">
                      <div className="text-xs font-bold text-[var(--ml-ink)] truncate">
                        {tpl.title}
                      </div>
                      <div className="text-[10px] text-[var(--ml-muted)] truncate">
                        {tpl.slideTypes.map((st) => SLIDE_TYPE_LABELS[st]).join(' · ')}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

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

      {/* + New Folder Native Dialog */}
      <NativeDialog
        open={newFolderDialogOpen}
        onClose={() => setNewFolderDialogOpen(false)}
        title="สร้างโฟลเดอร์ใหม่ · New Folder"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <form onSubmit={(e) => void handleCreateFolder(e)} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="new-folder-name"
              className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
            >
              ชื่อโฟลเดอร์
            </label>
            <input
              id="new-folder-name"
              type="text"
              autoFocus
              required
              maxLength={60}
              placeholder="เช่น วิชาทันตกรรมชุมชน 2569"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="ml-field-input w-full text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewFolderDialogOpen(false)}
              className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={creatingFolder || !newFolderName.trim()}
              className="h-10 px-5 rounded-full bg-[#101834] hover:bg-[#1E294D] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {creatingFolder ? 'กำลังสร้าง…' : 'สร้างโฟลเดอร์'}
            </button>
          </div>
        </form>
      </NativeDialog>

      {/* Rename Folder Native Dialog */}
      <NativeDialog
        open={renameFolderTarget !== null}
        onClose={() => setRenameFolderTarget(null)}
        title="เปลี่ยนชื่อโฟลเดอร์"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <form onSubmit={(e) => void handleRenameFolderSubmit(e)} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="rename-folder-input"
              className="block text-sm font-semibold text-[var(--ml-ink)] mb-1.5"
            >
              ชื่อโฟลเดอร์ใหม่
            </label>
            <input
              id="rename-folder-input"
              type="text"
              autoFocus
              required
              maxLength={60}
              value={renameFolderValue}
              onChange={(e) => setRenameFolderValue(e.target.value)}
              className="ml-field-input w-full text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRenameFolderTarget(null)}
              className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={renamingFolder || !renameFolderValue.trim()}
              className="h-10 px-5 rounded-full bg-[var(--ml-primary)] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              {renamingFolder ? 'กำลังบันทึก…' : 'บันทึกชื่อ'}
            </button>
          </div>
        </form>
      </NativeDialog>

      {/* Delete Folder Confirmation */}
      <NativeDialog
        open={deleteFolderTarget !== null}
        onClose={() => setDeleteFolderTarget(null)}
        title="ลบโฟลเดอร์นี้?"
        closedBy="closerequest"
        className="w-[420px]"
        bodyClassName="p-6"
      >
        <p className="mt-3 text-sm text-[var(--ml-ink-2)] leading-[1.6]">
          โฟลเดอร์ <strong>{deleteFolderTarget?.name}</strong> จะถูกลบ โดยโปรเจกต์ทั้งหมดภายในจะถูกย้ายกลับไปที่หน้าหลัก (นอกโฟลเดอร์) อย่างปลอดภัย ไม่ถูกลบ
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setDeleteFolderTarget(null)}
            className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={deletingFolder}
            onClick={() => void handleDeleteFolderConfirm()}
            className="h-10 px-5 rounded-full bg-[var(--ml-danger)] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {deletingFolder ? 'กำลังลบ…' : 'ลบโฟลเดอร์'}
          </button>
        </div>
      </NativeDialog>

      {/* Move / Copy Project Across Folders Dialog */}
      <NativeDialog
        open={transferState !== null}
        onClose={() => setTransferState(null)}
        title={
          transferState?.mode === 'move'
            ? 'ย้ายโปรเจกต์ไปโฟลเดอร์…'
            : 'คัดลอกโปรเจกต์ไปโฟลเดอร์…'
        }
        className="w-[460px]"
        bodyClassName="p-6"
      >
        {transferState && (
          <div className="mt-3 space-y-4">
            <div className="text-xs text-[var(--ml-muted)] truncate">
              โปรเจกต์: <strong className="text-[var(--ml-ink)]">{transferState.deck.title}</strong>
            </div>

            <div
              role="radiogroup"
              aria-label="เลือกปลายทาง"
              className="max-h-64 overflow-y-auto space-y-2 pr-1"
            >
              {/* Root / Outside folders */}
              {(() => {
                const isSelected = transferTargetFolderId === '';
                const isCurrent = !transferState.deck.folderId;
                return (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setTransferTargetFolderId('')}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]'
                        : 'border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Home className="w-4 h-4 text-[var(--ml-ink-2)] shrink-0" aria-hidden="true" />
                      <span className="text-sm font-semibold text-[var(--ml-ink)] truncate">
                        นอกโฟลเดอร์ (หน้าหลัก)
                      </span>
                    </div>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-muted)] text-[11px] font-semibold shrink-0">
                        ตำแหน่งปัจจุบัน
                      </span>
                    )}
                  </button>
                );
              })()}

              {/* User folders */}
              {folders.map((folder) => {
                const isSelected = transferTargetFolderId === folder.id;
                const isCurrent = transferState.deck.folderId === folder.id;
                const count = folderCounts.get(folder.id) ?? folder.projectCount ?? 0;
                return (
                  <button
                    key={folder.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setTransferTargetFolderId(folder.id)}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-[var(--ml-primary)] bg-[var(--ml-primary-soft)]'
                        : 'border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Folder
                        className="w-4 h-4 text-[#F5A623] fill-[#F5A623] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-sm font-semibold text-[var(--ml-ink)] truncate">
                        {folder.name}
                      </span>
                      <span className="text-[11px] text-[var(--ml-muted)] tabular-nums shrink-0">
                        ({count})
                      </span>
                    </div>
                    {isCurrent && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--ml-workspace)] text-[var(--ml-muted)] text-[11px] font-semibold shrink-0">
                        ตำแหน่งปัจจุบัน
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quick inline + สร้างโฟลเดอร์ใหม่ */}
            {inlineFolderCreating ? (
              <form
                onSubmit={(e) => void handleCreateInlineFolder(e)}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--ml-workspace)]"
              >
                <input
                  type="text"
                  autoFocus
                  maxLength={60}
                  placeholder="ชื่อโฟลเดอร์ใหม่…"
                  value={inlineFolderName}
                  onChange={(e) => setInlineFolderName(e.target.value)}
                  className="ml-field-input h-8 px-2.5 text-xs flex-1 min-w-0 bg-white"
                />
                <button
                  type="submit"
                  disabled={savingInlineFolder || !inlineFolderName.trim()}
                  className="h-8 px-3 rounded-full bg-[#101834] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {savingInlineFolder ? 'กำลังสร้าง…' : 'สร้าง'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInlineFolderCreating(false);
                    setInlineFolderName('');
                  }}
                  className="h-8 px-2.5 rounded-full text-xs text-[var(--ml-ink-2)] hover:bg-white cursor-pointer shrink-0"
                >
                  ยกเลิก
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setInlineFolderCreating(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ml-primary)] hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>สร้างโฟลเดอร์ใหม่</span>
              </button>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ml-divider)]">
              <button
                type="button"
                onClick={() => setTransferState(null)}
                className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={
                  transferring ||
                  (transferState.mode === 'move' &&
                    (transferTargetFolderId || null) === (transferState.deck.folderId ?? null))
                }
                onClick={() => void handleTransferConfirm()}
                className="h-10 px-5 rounded-full bg-[#101834] hover:bg-[#1E294D] disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                {transferring
                  ? transferState.mode === 'move'
                    ? 'กำลังย้าย…'
                    : 'กำลังคัดลอก…'
                  : transferState.mode === 'move'
                    ? 'ย้ายโปรเจกต์'
                    : 'คัดลอกโปรเจกต์'}
              </button>
            </div>
          </div>
        )}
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
