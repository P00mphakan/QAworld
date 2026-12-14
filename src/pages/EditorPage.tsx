import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  Copy,
  Check,
  Play,
  AlertTriangle,
  FileDown,
  Palette,
  Eye,
  Sparkles,
  Loader2,
  SlidersHorizontal,
  Share2,
} from 'lucide-react';
import { POLL_INTERVALS } from '../../shared/constants.js';
import { formatRoomCode } from '../../shared/roomCode.js';
import type {
  ChoiceOption,
  Deck,
  DeckId,
  DeckResultsSummaryResponse,
  DeckSummary,
  ServerInfoResponse,
  Slide,
  SlideAggregate,
  SlideId,
  SlideType,
  ThemeId,
} from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { bgmEngine } from '../lib/bgmEngine.js';
import { copyToClipboard, formatCount } from '../lib/format.js';
import { buildJoinUrl, isLoopbackHost, resolveJoinBaseUrl } from '../lib/serverInfo.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';
import { SlideStage } from '../components/results/SlideStage.js';
import { SlideStrip } from '../components/editor/SlideStrip.js';
import { InspectorPanel } from '../components/editor/InspectorPanel.js';
import { SlideTypePicker } from '../components/editor/SlideTypePicker.js';
import { DeckListDialog } from '../components/editor/DeckListDialog.js';
import { ResultsView } from '../components/editor/ResultsView.js';
import { ExportDialog } from '../components/editor/ExportDialog.js';
import { PrintableReport } from '../components/editor/PrintableReport.js';
import { CollaborateDialog } from '../components/editor/CollaborateDialog.js';

type SaveStatus = 'saved' | 'saving' | 'error';

export default function EditorPage() {
  const { deckId: paramDeckId } = useParams<{ deckId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { clearUser } = useAuth();

  const [deck, setDeck] = useState<Deck | null>(null);
  const [decksList, setDecksList] = useState<DeckSummary[]>([]);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [aggregates, setAggregates] = useState<Record<SlideId, SlideAggregate>>({});
  const [onlineParticipants, setOnlineParticipants] = useState(0);
  const [totalParticipants, setTotalParticipants] = useState(0);
  const [liveVersion, setLiveVersion] = useState(0);
  const [selectedSlideId, setSelectedSlideId] = useState<SlideId | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');

  const [editorMode, setEditorMode] = useState<'create' | 'results'>(() =>
    searchParams.get('tab') === 'results' ? 'results' : 'create',
  );
  const [collabOpen, setCollabOpen] = useState(false);
  const [gridOpen, setGridOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [deckListOpen, setDeckListOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [previewSampleOverride, setPreviewSampleOverride] = useState<boolean | null>(null);
  const [previewAsPresented, setPreviewAsPresented] = useState(false);
  const [singleColorMc, setSingleColorMc] = useState(false);
  const [showPinHeatmap, setShowPinHeatmap] = useState(false);
  const [resultsSummary, setResultsSummary] = useState<DeckResultsSummaryResponse | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const deckRef = useRef<Deck | null>(null);
  deckRef.current = deck;
  const liveVersionRef = useRef(0);
  liveVersionRef.current = liveVersion;
  const titleInputRef = useRef<HTMLTextAreaElement>(null);

  // Autosave timers
  const deckPatchTimerRef = useRef<number | null>(null);
  const slidePatchTimerRef = useRef<Map<SlideId, number>>(new Map());
  const pendingSlidePatchRef = useRef<
    Map<SlideId, { question?: string; description?: string; options?: ChoiceOption[]; settings?: Record<string, unknown> }>
  >(new Map());
  const pendingDeckPatchRef = useRef<{ title?: string; settings?: Partial<Deck['settings']> }>({});
  const lastDeletedRef = useRef<{ slide: Slide; index: number } | null>(null);

  const showToast = useCallback(
    (
      message: string,
      opts?: { tone?: ToastItem['tone']; actionLabel?: string; onAction?: () => void; durationMs?: number },
    ) => {
      setToast({
        id: String(Date.now()),
        message,
        tone: opts?.tone ?? 'info',
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction,
        durationMs: opts?.durationMs,
      });
    },
    [],
  );

  const refreshDecksList = useCallback(async () => {
    try {
      const res = await api.listDecks();
      setDecksList(res.decks);
      return res.decks;
    } catch {
      return [];
    }
  }, []);

  // Sync tab query param (?tab=results)
  useEffect(() => {
    setEditorMode(searchParams.get('tab') === 'results' ? 'results' : 'create');
  }, [searchParams]);

  const switchEditorMode = useCallback(
    (mode: 'create' | 'results') => {
      setEditorMode(mode);
      if (mode === 'results') {
        setSearchParams({ tab: 'results' }, { replace: true });
      } else {
        setSearchParams({}, { replace: true });
      }
    },
    [setSearchParams],
  );

  // Bootstrap deck on /edit/:deckId
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setLoading(true);
      try {
        const [listRes, infoRes] = await Promise.all([
          api.listDecks(),
          api.serverInfo().catch(() => null),
        ]);
        if (cancelled) return;
        if (infoRes) setServerInfo(infoRes);
        setDecksList(listRes.decks);

        let targetId = paramDeckId;
        if (!targetId) {
          navigate('/', { replace: true });
          return;
        }

        const deckRes = await api.getDeck(targetId);
        if (cancelled) return;
        const loaded = deckRes.deck;
        setDeck(loaded);
        setSelectedSlideId(loaded.live.activeSlideId ?? loaded.slides[0]?.id ?? null);
        if (loaded.slides.length === 0) {
          setPickerOpen(true);
        }

        const resultsRes = await api.getResults(loaded.id).catch(() => null);
        if (!cancelled && resultsRes) {
          setAggregates(resultsRes.aggregates);
          setTotalParticipants(resultsRes.participants);
        }
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          clearUser();
          return;
        }
        if (err instanceof ApiError && (err.code === 'DECK_NOT_FOUND' || err.status === 403) && paramDeckId) {
          navigate('/', { replace: true });
          return;
        }
        setLoading(false);
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [paramDeckId, navigate, clearUser]);

  // Presenter polling (all slides)
  useEffect(() => {
    if (!deck?.id) return;
    const deckId = deck.id;
    let disposed = false;
    let timerId: number | null = null;
    let errorCount = 0;
    let abortCtrl: AbortController | null = null;

    const tick = async () => {
      if (disposed) return;
      abortCtrl = new AbortController();
      try {
        const res = await api.livePoll(deckId, liveVersionRef.current, true, abortCtrl.signal);
        if (disposed) return;
        errorCount = 0;
        setOnlineParticipants(res.onlineParticipants);
        if (res.changed) {
          setLiveVersion(res.version);
          setTotalParticipants(res.participants);
          setAggregates((prev) => ({ ...prev, ...res.aggregates }));
          setDeck((curr) => {
            if (!curr) return curr;
            return {
              ...curr,
              live: res.live,
              slides: curr.slides.map((s) => ({
                ...s,
                state: res.slideStates[s.id] ?? s.state,
              })),
            };
          });
        }
      } catch (err) {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
        errorCount += 1;
      }

      if (disposed) return;
      const base = isLoopbackHost()
        ? POLL_INTERVALS.presenterLocalMs
        : POLL_INTERVALS.presenterEdgeMs;
      const delay =
        errorCount > 0 ? Math.min(8000, 1000 * 2 ** (errorCount - 1)) : base;
      timerId = window.setTimeout(() => void tick(), delay);
    };

    void tick();

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      abortCtrl?.abort();
    };
  }, [deck?.id]);

  // Flush pending deck patch
  const flushDeckPatch = useCallback(async () => {
    const curr = deckRef.current;
    const patch = pendingDeckPatchRef.current;
    if (!curr || (!patch.title && !patch.settings)) return;
    pendingDeckPatchRef.current = {};
    setSaveStatus('saving');
    try {
      const res = await api.patchDeck(curr.id, {
        version: curr.version,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.settings !== undefined ? { settings: patch.settings } : {}),
      });
      setDeck((prev) => (prev ? { ...res.deck, slides: prev.slides } : res.deck));
      setSaveStatus('saved');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        const fresh = await api.getDeck(curr.id).catch(() => null);
        if (fresh) {
          setDeck(fresh.deck);
        }
      }
      setSaveStatus('error');
    }
  }, []);

  const scheduleDeckPatch = useCallback(
    (patch: { title?: string; settings?: Partial<Deck['settings']> }) => {
      setDeck((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.settings ? { settings: { ...prev.settings, ...patch.settings } } : {}),
        };
      });
      pendingDeckPatchRef.current = {
        ...pendingDeckPatchRef.current,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.settings
          ? { settings: { ...pendingDeckPatchRef.current.settings, ...patch.settings } }
          : {}),
      };
      setSaveStatus('saving');
      if (deckPatchTimerRef.current !== null) window.clearTimeout(deckPatchTimerRef.current);
      deckPatchTimerRef.current = window.setTimeout(() => {
        void flushDeckPatch();
      }, POLL_INTERVALS.autosaveDebounceMs);
    },
    [flushDeckPatch],
  );

  // Flush pending slide patch
  const flushSlidePatch = useCallback(async (slideId: SlideId) => {
    const curr = deckRef.current;
    const patch = pendingSlidePatchRef.current.get(slideId);
    if (!curr || !patch) return;
    pendingSlidePatchRef.current.delete(slideId);
    setSaveStatus('saving');
    try {
      const res = await api.patchSlide(curr.id, slideId, {
        version: curr.version,
        ...patch,
      });
      setDeck((prev) =>
        prev
          ? {
              ...prev,
              version: res.deck.version,
              updatedAt: res.deck.updatedAt,
            }
          : res.deck,
      );
      setSaveStatus('saved');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') {
        const fresh = await api.getDeck(curr.id).catch(() => null);
        if (fresh) {
          const retry = await api
            .patchSlide(curr.id, slideId, { version: fresh.deck.version, ...patch })
            .catch(() => null);
          if (retry) {
            setDeck(retry.deck);
            setSaveStatus('saved');
            return;
          }
          setDeck(fresh.deck);
        }
      }
      setSaveStatus('error');
    }
  }, []);

  const scheduleSlidePatch = useCallback(
    (
      slideId: SlideId,
      patch: {
        question?: string;
        description?: string;
        options?: ChoiceOption[];
        settings?: Record<string, unknown>;
      },
    ) => {
      setDeck((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          slides: prev.slides.map((s) => {
            if (s.id !== slideId) return s;
            const baseUpdate = {
              ...(patch.question !== undefined ? { question: patch.question } : {}),
              ...(patch.description !== undefined ? { description: patch.description } : {}),
            };
            if (s.type === 'multiple_choice' || s.type === 'select_answer') {
              return {
                ...s,
                ...baseUpdate,
                ...(patch.options !== undefined ? { options: patch.options } : {}),
                settings: patch.settings
                  ? ({ ...s.settings, ...patch.settings } as typeof s.settings)
                  : s.settings,
              } as Slide;
            }
            return {
              ...s,
              ...baseUpdate,
              settings: patch.settings
                ? ({ ...s.settings, ...patch.settings } as typeof s.settings)
                : s.settings,
            } as Slide;
          }),
        };
      });

      const prevPending = pendingSlidePatchRef.current.get(slideId) ?? {};
      pendingSlidePatchRef.current.set(slideId, {
        ...prevPending,
        ...patch,
        settings: patch.settings
          ? { ...prevPending.settings, ...patch.settings }
          : prevPending.settings,
      });

      setSaveStatus('saving');
      const existingTimer = slidePatchTimerRef.current.get(slideId);
      if (existingTimer !== undefined) window.clearTimeout(existingTimer);
      const nextTimer = window.setTimeout(() => {
        void flushSlidePatch(slideId);
      }, POLL_INTERVALS.autosaveDebounceMs);
      slidePatchTimerRef.current.set(slideId, nextTimer);
    },
    [flushSlidePatch],
  );

  const selectedSlide =
    deck?.slides.find((s) => s.id === selectedSlideId) ?? deck?.slides[0] ?? null;
  const selectedIndex = deck && selectedSlide
    ? deck.slides.findIndex((s) => s.id === selectedSlide.id)
    : 0;

  const handleCreateSlide = useCallback(
    async (type: SlideType) => {
      if (!deck) return;
      setSaveStatus('saving');
      try {
        const res = await api.createSlide(deck.id, {
          version: deck.version,
          type,
          afterSlideId: selectedSlide?.id,
        });
        setDeck(res.deck);
        const createdId =
          res.slideId ?? res.slide?.id ?? res.deck.slides[res.deck.slides.length - 1]?.id ?? null;
        if (createdId) setSelectedSlideId(createdId);
        setGridOpen(false);
        setEditorMode('create');
        setSaveStatus('saved');
        window.setTimeout(() => {
          titleInputRef.current?.focus();
          titleInputRef.current?.select();
        }, 40);
      } catch {
        setSaveStatus('error');
        showToast('สร้างสไลด์ไม่สำเร็จ', { tone: 'danger' });
      }
    },
    [deck, selectedSlide?.id, showToast],
  );

  const handleDuplicateSlide = useCallback(
    async (slideId: SlideId) => {
      if (!deck) return;
      try {
        const res = await api.duplicateSlide(deck.id, slideId, deck.version);
        setDeck(res.deck);
        const dupId =
          res.slideId ?? res.slide?.id ?? res.deck.slides[res.deck.slides.length - 1]?.id ?? null;
        if (dupId) setSelectedSlideId(dupId);
        showToast('ทำสำเนาสไลด์แล้ว', { tone: 'success' });
      } catch {
        showToast('ทำสำเนาสไลด์ไม่สำเร็จ', { tone: 'danger' });
      }
    },
    [deck, showToast],
  );

  const handleDeleteSlide = useCallback(
    async (slideId: SlideId) => {
      if (!deck) return;
      const idx = deck.slides.findIndex((s) => s.id === slideId);
      const target = deck.slides[idx];
      if (!target) return;
      lastDeletedRef.current = { slide: target, index: idx };

      try {
        const res = await api.deleteSlide(deck.id, slideId, deck.version);
        setDeck(res.deck);
        if (selectedSlideId === slideId) {
          const fallback = res.deck.slides[Math.max(0, idx - 1)] ?? res.deck.slides[0];
          setSelectedSlideId(fallback?.id ?? null);
        }
        showToast('ลบสไลด์แล้ว', {
          tone: 'info',
          actionLabel: 'เลิกทำ',
          durationMs: 6000,
          onAction: async () => {
            const deleted = lastDeletedRef.current;
            const currentDeck = deckRef.current;
            if (!deleted || !currentDeck) return;
            try {
              const recreated = await api.createSlide(currentDeck.id, {
                version: currentDeck.version,
                type: deleted.slide.type,
                question: deleted.slide.question,
              });
              const recreatedId = recreated.slideId ?? recreated.slide?.id ?? '';
              const patched = await api.patchSlide(currentDeck.id, recreatedId, {
                version: recreated.deck.version,
                question: deleted.slide.question,
                ...(deleted.slide.type === 'multiple_choice'
                  ? { options: deleted.slide.options }
                  : {}),
                settings: deleted.slide.settings,
              });
              setDeck(patched.deck);
              if (recreatedId) setSelectedSlideId(recreatedId);
              lastDeletedRef.current = null;
            } catch {
              showToast('กู้คืนสไลด์ไม่สำเร็จ', { tone: 'danger' });
            }
          },
        });
      } catch {
        showToast('ลบสไลด์ไม่สำเร็จ', { tone: 'danger' });
      }
    },
    [deck, selectedSlideId, showToast],
  );

  const handleReorderSlides = useCallback(
    async (nextIds: SlideId[]) => {
      if (!deck) return;
      const map = new Map(deck.slides.map((s) => [s.id, s]));
      const reordered = nextIds.map((id) => map.get(id)).filter((s): s is Slide => Boolean(s));
      setDeck({ ...deck, slides: reordered });
      try {
        const res = await api.reorderSlides(deck.id, {
          version: deck.version,
          slideIds: nextIds,
        });
        setDeck(res.deck);
      } catch {
        const fresh = await api.getDeck(deck.id).catch(() => null);
        if (fresh) setDeck(fresh.deck);
      }
    },
    [deck],
  );

  const handleChangeSlideType = useCallback(
    async (nextType: SlideType) => {
      if (!deck || !selectedSlide) return;
      const idx = deck.slides.findIndex((s) => s.id === selectedSlide.id);
      try {
        // Create replacement slide with same question after current, then delete old slide and reorder
        const created = await api.createSlide(deck.id, {
          version: deck.version,
          type: nextType,
          afterSlideId: selectedSlide.id,
          question: selectedSlide.question,
        });
        const deleted = await api.deleteSlide(
          deck.id,
          selectedSlide.id,
          created.deck.version,
        );
        const createdId = created.slideId ?? created.slide?.id ?? null;
        setDeck(deleted.deck);
        if (createdId) setSelectedSlideId(createdId);
        setAggregates((prev) => {
          const copy = { ...prev };
          delete copy[selectedSlide.id];
          return copy;
        });
        void idx;
      } catch {
        showToast('เปลี่ยนประเภทสไลด์ไม่สำเร็จ', { tone: 'danger' });
      }
    },
    [deck, selectedSlide, showToast],
  );

  const handlePresent = useCallback(() => {
    if (!deck) return;
    bgmEngine.stop();
    const url = `/present/${deck.roomCode}?slide=${Math.max(0, selectedIndex)}`;
    window.open(url, 'dentlive-present');
  }, [deck, selectedIndex]);

  // Global Editor Shortcuts (⌘/Ctrl+M, ⌘/Ctrl+Enter, ⌘/Ctrl+D, F6)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        setPickerOpen(true);
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        handlePresent();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedSlide) void handleDuplicateSlide(selectedSlide.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlePresent, handleDuplicateSlide, selectedSlide]);

  if (loading || !deck) {
    return (
      <div className="min-h-dvh bg-[var(--ml-workspace)] flex items-center justify-center text-sm text-[var(--ml-muted)]">
        กำลังโหลดงานนำเสนอ…
      </div>
    );
  }

  const baseUrl = resolveJoinBaseUrl(serverInfo);
  const joinUrl = buildJoinUrl(baseUrl, deck.roomCode);
  const getAggCount = (agg?: SlideAggregate): number => {
    if (!agg) return 0;
    switch (agg.type) {
      case 'wordcloud':
      case 'open_ended':
      case 'type_answer':
        return agg.totalEntries;
      case 'multiple_choice':
      case 'select_answer':
        return agg.respondents;
      case 'qa':
        return agg.totalQuestions;
      case 'pin_on_image':
        return agg.totalPins;
      case 'leaderboard':
        return agg.totalParticipants;
    }
  };

  const selectedAgg = selectedSlide ? aggregates[selectedSlide.id] : undefined;
  const selectedCount = getAggCount(selectedAgg);
  const showSample =
    previewSampleOverride !== null ? previewSampleOverride : selectedCount === 0;

  const totalResponsesAcrossDeck = Object.values(aggregates).reduce(
    (acc, agg) => acc + getAggCount(agg),
    0,
  );

  return (
    <>
      <div className="no-print h-dvh flex flex-col bg-[var(--ml-workspace)] overflow-hidden">
        <a
          href="#editor-main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-4 focus:py-2 focus:rounded-full focus:bg-[var(--ml-primary)] focus:text-white focus:text-sm focus:font-semibold"
        >
          ข้ามไปที่เนื้อหา
        </a>

        {/* Memory-mode warning on Vercel */}
        {serverInfo && serverInfo.storageMode === 'memory' && !serverInfo.persistent && (
          <div
            role="status"
            className="shrink-0 px-4 py-1.5 bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-xs font-medium flex items-center justify-center gap-2 border-b border-[var(--ml-warning)]/20"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {serverInfo.storageWarning ??
                'โหมดหน่วยความจำชั่วคราว (ไม่มี Redis): ข้อมูลอาจไม่แชร์ข้ามอินสแตนซ์บน Vercel'}
            </span>
          </div>
        )}

        {/* Top Header (56px) */}
        <header className="h-14 shrink-0 bg-[var(--ml-canvas)] border-b border-[var(--ml-divider)] px-2 sm:px-3 md:px-4 flex items-center justify-between gap-1.5 sm:gap-2 z-[var(--z-header)]">
          {/* Left: Back to Home + Logo + Deck Title + Deck Switcher + Save indicator */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 overflow-hidden">
            <Link
              to="/"
              title="กลับหน้าโปรเจกต์ทั้งหมด"
              aria-label="โปรเจกต์ทั้งหมด"
              className="h-8 px-1.5 sm:px-2.5 rounded-full hover:bg-[var(--ml-surface-hover)] text-xs font-semibold text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)] inline-flex items-center gap-1 no-underline shrink-0"
            >
              <ArrowLeft className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">โปรเจกต์ทั้งหมด</span>
            </Link>

            <Link
              to="/"
              aria-label="หน้าแรก DENT QA LIVE"
              className="hidden sm:inline-flex shrink-0 mr-0.5"
            >
              <BrandLogo size={26} showWordmark={false} />
            </Link>

            <div className="flex items-center gap-0.5 min-w-0 flex-1 max-w-[260px]">
              <input
                type="text"
                value={deck.title}
                aria-label="ชื่องานนำเสนอ"
                onChange={(e) => scheduleDeckPatch({ title: e.target.value })}
                className="w-full min-w-0 px-1.5 sm:px-2 py-1 rounded-lg text-sm md:text-base font-semibold text-[var(--ml-ink)] bg-transparent hover:bg-[var(--ml-surface-hover)] focus:bg-white focus:outline-2 focus:outline-[var(--ml-primary)] truncate"
              />
              <button
                type="button"
                aria-label="เปลี่ยนงานนำเสนอ"
                onClick={() => {
                  void refreshDecksList();
                  setDeckListOpen(true);
                }}
                className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)] cursor-pointer shrink-0"
              >
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="hidden xl:flex items-center gap-1 text-xs ml-1 shrink-0">
              {saveStatus === 'saving' && (
                <span className="inline-flex items-center gap-1 text-[var(--ml-muted)]">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  กำลังบันทึก…
                </span>
              )}
              {saveStatus === 'saved' && (
                <span className="inline-flex items-center gap-1 text-[var(--ml-success)]">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  บันทึกแล้ว
                </span>
              )}
              {saveStatus === 'error' && (
                <button
                  type="button"
                  onClick={() => {
                    void flushDeckPatch();
                    if (selectedSlide) void flushSlidePatch(selectedSlide.id);
                  }}
                  className="text-[var(--ml-danger)] font-semibold hover:underline cursor-pointer"
                >
                  ⚠ บันทึกไม่สำเร็จ · ลองอีกครั้ง
                </button>
              )}
            </div>
          </div>

          {/* Center: Create | Results (N) */}
          <div
            role="tablist"
            aria-label="โหมดการทำงาน"
            className="hidden md:inline-flex items-center gap-1 p-1 rounded-full bg-[var(--ml-workspace)] shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === 'create'}
              onClick={() => switchEditorMode('create')}
              className={`h-8 px-4 rounded-full text-xs md:text-sm font-semibold transition-all cursor-pointer ${
                editorMode === 'create'
                  ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
                  : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
              }`}
            >
              Create
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorMode === 'results'}
              onClick={() => switchEditorMode('results')}
              className={`h-8 px-4 rounded-full text-xs md:text-sm font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                editorMode === 'results'
                  ? 'bg-white text-[var(--ml-ink)] shadow-[var(--shadow-1)]'
                  : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)]'
              }`}
            >
              <span>Results</span>
              <span className="px-1.5 py-0.2 rounded-full text-[11px] tabular-nums bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]">
                {formatCount(Math.max(totalResponsesAcrossDeck, totalParticipants))}
              </span>
            </button>
          </div>

          {/* Right: Room code + Theme + Export + Present */}
          <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                const ok = await copyToClipboard(joinUrl);
                if (ok) {
                  setCopiedCode(true);
                  showToast('คัดลอกลิงก์เข้าร่วมแล้ว', { tone: 'success' });
                  window.setTimeout(() => setCopiedCode(false), 2000);
                }
              }}
              title={`คัดลอกลิงก์ ${joinUrl}`}
              className="hidden xl:inline-flex h-9 px-3 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] hover:bg-[var(--ml-primary-ring)]/60 text-xs font-bold tabular-nums items-center gap-1.5 cursor-pointer"
            >
              <span>รหัส {formatRoomCode(deck.roomCode)}</span>
              {copiedCode ? (
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {/* Theme picker popover */}
            <div className="relative">
              <button
                type="button"
                aria-label="เลือกธีม"
                aria-expanded={themeMenuOpen}
                onClick={() => setThemeMenuOpen((v) => !v)}
                className="h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 rounded-full hover:bg-[var(--ml-surface-hover)] text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Palette className="w-4 h-4 text-[var(--ml-ink-2)]" aria-hidden="true" />
                <span className="hidden lg:inline">ธีม</span>
              </button>

              {themeMenuOpen && (
                <div
                  role="radiogroup"
                  aria-label="ธีมของสไลด์"
                  onMouseLeave={() => setThemeMenuOpen(false)}
                  className="absolute right-0 top-full mt-1.5 w-52 rounded-2xl bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-2)] p-2 z-[var(--z-popover)] space-y-1"
                >
                  {(
                    [
                      { id: 'light', name: 'Light · Clean', bg: '#FFFFFF', dot: '#4353D6' },
                      { id: 'warm', name: 'Warm · Open House', bg: '#FFF8EF', dot: '#B4462B' },
                      { id: 'dark', name: 'Dark · Auditorium', bg: '#0E1124', dot: '#8C9BFF' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={deck.settings.theme === t.id}
                      onClick={() => {
                        scheduleDeckPatch({ settings: { theme: t.id as ThemeId } });
                        setThemeMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2 rounded-xl text-left text-xs font-semibold flex items-center gap-2.5 cursor-pointer ${
                        deck.settings.theme === t.id
                          ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]'
                          : 'hover:bg-[var(--ml-surface-hover)] text-[var(--ml-ink)]'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-md border border-black/15 flex items-center justify-center shrink-0"
                        style={{ backgroundColor: t.bg }}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: t.dot }}
                        />
                      </span>
                      <span>{t.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setCollabOpen(true)}
              title="แชร์และดูประวัติโปรเจกต์"
              aria-label="แชร์และดูประวัติโปรเจกต์"
              className="h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 lg:px-3 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-4 h-4 text-[var(--ml-ink-2)]" aria-hidden="true" />
              <span className="hidden lg:inline">แชร์ ({1 + deck.collaborators.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setExportOpen(true)}
              aria-label="Export results"
              className="h-8 w-8 sm:h-9 sm:w-auto sm:px-2.5 lg:px-3 rounded-full border border-[var(--ml-divider)] bg-white hover:bg-[var(--ml-surface-hover)] text-xs font-semibold text-[var(--ml-ink)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileDown className="w-4 h-4 text-[var(--ml-primary)]" aria-hidden="true" />
              <span className="hidden lg:inline">Export results</span>
            </button>

            {editorMode === 'create' && selectedSlide && (
              <button
                type="button"
                onClick={() => setMobileInspectorOpen((v) => !v)}
                aria-label="ตั้งค่าสไลด์"
                className="lg:hidden h-8 w-8 sm:h-9 sm:w-9 rounded-full border border-[var(--ml-divider)] bg-white inline-flex items-center justify-center text-[var(--ml-ink)] cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={handlePresent}
              title="นำเสนอ (Ctrl/⌘ + Enter)"
              className="h-8 sm:h-9 md:h-10 px-3 sm:px-4 md:px-5 rounded-full bg-[var(--ml-primary)] hover:bg-[var(--ml-primary-hover)] active:bg-[var(--ml-primary-pressed)] text-white text-xs md:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>นำเสนอ</span>
            </button>
          </div>
        </header>

        {/* Mobile & Tablet Create | Results bar */}
        <div className="md:hidden shrink-0 bg-white border-b border-[var(--ml-divider)] px-3 py-1.5 flex items-center justify-center gap-2">
          <div className="inline-flex items-center gap-1 p-0.5 rounded-full bg-[var(--ml-workspace)]">
            <button
              type="button"
              onClick={() => switchEditorMode('create')}
              className={`h-7 px-4 rounded-full text-xs font-semibold ${
                editorMode === 'create' ? 'bg-white text-[var(--ml-ink)] shadow-xs' : 'text-[var(--ml-ink-2)]'
              }`}
            >
              Create
            </button>
            <button
              type="button"
              onClick={() => switchEditorMode('results')}
              className={`h-7 px-4 rounded-full text-xs font-semibold ${
                editorMode === 'results' ? 'bg-white text-[var(--ml-ink)] shadow-xs' : 'text-[var(--ml-ink-2)]'
              }`}
            >
              Results ({formatCount(Math.max(totalResponsesAcrossDeck, totalParticipants))})
            </button>
          </div>
        </div>

        {/* Main Body */}
        {editorMode === 'results' ? (
          <ResultsView
            deck={deck}
            liveVersion={liveVersion}
            summary={resultsSummary}
            onSummaryLoaded={setResultsSummary}
            onOpenExport={() => setExportOpen(true)}
          />
        ) : (
          <div className="flex-1 min-h-0 flex flex-col-reverse lg:flex-row relative">
            {/* Left Slide Strip */}
            <SlideStrip
              slides={deck.slides}
              selectedSlideId={selectedSlide?.id ?? null}
              activeLiveSlideId={deck.live.activeSlideId}
              isLive={deck.live.isLive}
              theme={deck.settings.theme}
              aggregates={aggregates}
              gridOpen={gridOpen}
              onToggleGrid={() => setGridOpen((v) => !v)}
              onSelectSlide={(id) => {
                setSelectedSlideId(id);
                setGridOpen(false);
              }}
              onNewSlide={() => setPickerOpen(true)}
              onDuplicateSlide={(id) => void handleDuplicateSlide(id)}
              onDeleteSlide={(id) => void handleDeleteSlide(id)}
              onReorderSlides={(ids) => void handleReorderSlides(ids)}
              onFocusCanvasTitle={() => titleInputRef.current?.focus()}
            />

            {/* Center Canvas Workspace */}
            <main
              id="editor-main"
              className="flex-1 min-w-0 min-h-0 bg-[var(--ml-workspace)] p-4 md:p-6 flex flex-col items-center justify-center relative overflow-auto"
            >
              {gridOpen ? (
                <div className="w-full h-full overflow-y-auto">
                  <div className="max-w-5xl mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 pb-8">
                    {deck.slides.map((s, idx) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSelectedSlideId(s.id);
                          setGridOpen(false);
                        }}
                        className={`text-left rounded-xl overflow-hidden bg-white shadow-[var(--shadow-1)] transition-all cursor-pointer ${
                          s.id === selectedSlide?.id ? 'ring-2 ring-[var(--ml-primary)]' : ''
                        }`}
                      >
                        <div className="aspect-[16/9] pointer-events-none">
                          <SlideStage
                            slide={s}
                            aggregate={aggregates[s.id]}
                            theme={deck.settings.theme}
                            seasonalTheme={deck.settings.seasonalTheme}
                            mode="thumbnail"
                            showSample
                          />
                        </div>
                        <div className="px-3 py-2 text-xs font-semibold text-[var(--ml-ink)] truncate border-t border-[var(--ml-divider)]">
                          {idx + 1}. {s.question || 'ไม่มีคำถาม'}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : selectedSlide ? (
                <>
                  <div
                    className="w-full max-w-full rounded-xl overflow-hidden shadow-[var(--shadow-0)]"
                    style={{
                      maxWidth: 'min(100%, calc((100dvh - 150px) * 16 / 9))',
                      aspectRatio: '16 / 9',
                    }}
                  >
                    <SlideStage
                      deckId={deck.id}
                      slide={selectedSlide}
                      aggregate={selectedAgg}
                      theme={deck.settings.theme}
                      seasonalTheme={deck.settings.seasonalTheme}
                      mode="editor"
                      showSample={showSample}
                      showNamesInFeed={deck.settings.showNamesInFeed}
                      singleColorMc={singleColorMc}
                      showPinHeatmap={showPinHeatmap}
                      titleInputRef={titleInputRef}
                      onQuestionChange={(q) =>
                        scheduleSlidePatch(selectedSlide.id, { question: q })
                      }
                      onAggregateUpdated={(agg) =>
                        setAggregates((prev) => ({ ...prev, [agg.slideId]: agg }))
                      }
                      joinBar={
                        previewAsPresented ? (
                          <div
                            className="w-full flex items-center justify-between opacity-65 pointer-events-none"
                            style={{
                              height: 'calc(64 * var(--u))',
                              backgroundColor: 'var(--stage-joinbar-bg)',
                              paddingInline: 'calc(48 * var(--u))',
                              fontSize: 'calc(26 * var(--u))',
                            }}
                          >
                            <span>
                              เข้าร่วมที่ /join · รหัส {formatRoomCode(deck.roomCode)}
                            </span>
                            <span>{onlineParticipants} ออนไลน์</span>
                          </div>
                        ) : undefined
                      }
                    />
                  </div>

                  {/* Floating canvas toolbar */}
                  <div className="mt-3 h-9 px-2 rounded-full bg-white shadow-[var(--shadow-2)] border border-[var(--ml-divider)] inline-flex items-center gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewAsPresented((v) => !v)}
                      aria-pressed={previewAsPresented}
                      className={`h-7 px-3 rounded-full font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        previewAsPresented
                          ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]'
                          : 'text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)]'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      ดูแบบหน้าจอนำเสนอ
                    </button>
                    <span className="w-px h-4 bg-[var(--ml-divider)]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => setPreviewSampleOverride(showSample ? false : true)}
                      aria-pressed={showSample}
                      className={`h-7 px-3 rounded-full font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                        showSample
                          ? 'bg-[var(--ml-primary-soft)] text-[var(--ml-primary)]'
                          : 'text-[var(--ml-ink-2)] hover:bg-[var(--ml-surface-hover)]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                      {showSample ? 'แสดงผลตัวอย่าง' : 'แสดงผลจริง'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="text-center space-y-3">
                  <p className="text-sm text-[var(--ml-muted)]">ยังไม่มีสไลด์ในงานนำเสนอนี้</p>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="h-10 px-5 rounded-full bg-[var(--ml-primary)] text-white text-sm font-semibold cursor-pointer"
                  >
                    ＋ เพิ่มสไลด์แรก
                  </button>
                </div>
              )}
            </main>

            {/* Right Inspector */}
            {selectedSlide && (
              <div
                className={`${
                  mobileInspectorOpen
                    ? 'fixed inset-y-14 right-0 z-30 flex shadow-[var(--shadow-3)]'
                    : 'hidden lg:flex'
                }`}
              >
                <InspectorPanel
                  deck={deck}
                  slide={selectedSlide}
                  aggregate={selectedAgg}
                  onlineParticipants={onlineParticipants}
                  singleColorMc={singleColorMc}
                  onToggleSingleColorMc={setSingleColorMc}
                  showPinHeatmap={showPinHeatmap}
                  onTogglePinHeatmap={setShowPinHeatmap}
                  onAddLeaderboardSlide={() => void handleCreateSlide('leaderboard')}
                  onUpdateSlide={(patch) => scheduleSlidePatch(selectedSlide.id, patch)}
                  onChangeSlideType={(t) => void handleChangeSlideType(t)}
                  onUpdateDeckSettings={(patch) => scheduleDeckPatch({ settings: patch })}
                  onToggleLock={async () => {
                    const res = await api.liveState(deck.id, {
                      slideId: selectedSlide.id,
                      votingLocked: !selectedSlide.state.votingLocked,
                    });
                    setDeck(res.deck);
                  }}
                  onToggleHideResults={async () => {
                    const res = await api.liveState(deck.id, {
                      slideId: selectedSlide.id,
                      resultsHidden: !selectedSlide.state.resultsHidden,
                    });
                    setDeck(res.deck);
                  }}
                  onResetSlide={async () => {
                    await api.resetSlide(deck.id, selectedSlide.id);
                    setAggregates((prev) => {
                      const copy = { ...prev };
                      delete copy[selectedSlide.id];
                      return copy;
                    });
                    setRefreshToken((n) => n + 1);
                    showToast('ล้างผลลัพธ์ของสไลด์แล้ว', { tone: 'success' });
                  }}
                  onInjectDemo={async () => {
                    await api.injectDemo(deck.id, selectedSlide.id, 20);
                    const resultsRes = await api.getResults(deck.id).catch(() => null);
                    if (resultsRes) {
                      setAggregates(resultsRes.aggregates);
                      setTotalParticipants(resultsRes.participants);
                    }
                    setRefreshToken((n) => n + 1);
                    showToast('เพิ่มคำตอบตัวอย่าง +20 รายการแล้ว', { tone: 'success' });
                  }}
                  onNotify={(msg, tone) => showToast(msg, { tone })}
                  refreshToken={refreshToken}
                />
              </div>
            )}
          </div>
        )}

        {/* Dialogs */}
        <SlideTypePicker
          open={pickerOpen}
          isDeckEmpty={deck.slides.length === 0}
          onClose={() => setPickerOpen(false)}
          onSelect={(type) => void handleCreateSlide(type)}
        />

        <DeckListDialog
          open={deckListOpen}
          decks={decksList}
          currentDeckId={deck.id}
          onClose={() => setDeckListOpen(false)}
          onSelectDeck={(id: DeckId) => navigate(`/edit/${id}`)}
          onCreateDeck={async () => {
            const res = await api.createDeck({ title: 'งานนำเสนอใหม่ · Untitled' });
            navigate(`/edit/${res.deck.id}`);
          }}
          onDuplicateDeck={async (id: DeckId) => {
            const res = await api.duplicateDeck(id);
            await refreshDecksList();
            navigate(`/edit/${res.deck.id}`);
            showToast('ทำสำเนางานนำเสนอแล้ว', { tone: 'success' });
          }}
          onDeleteDeck={async (id: DeckId) => {
            await api.deleteDeck(id);
            const nextList = await refreshDecksList();
            if (id === deck.id && nextList[0]) {
              navigate(`/edit/${nextList[0].id}`, { replace: true });
            }
            showToast('ลบงานนำเสนอแล้ว');
          }}
        />

        <ExportDialog
          open={exportOpen}
          deckId={deck.id}
          onClose={() => setExportOpen(false)}
          onPreparePrint={async () => {
            const res = await api.getResultsSummary(deck.id).catch(() => null);
            if (res) setResultsSummary(res);
          }}
        />

        <CollaborateDialog
          open={collabOpen}
          deck={deck}
          onClose={() => setCollabOpen(false)}
          onDeckUpdated={(updated) => setDeck(updated)}
          onNotify={(msg, tone) => showToast(msg, { tone })}
        />

        <ToastContainer toast={toast} onDismiss={() => setToast(null)} position="bottom" />
      </div>

      {/* Print-only Thai-safe PDF report */}
      <PrintableReport deck={deck} summary={resultsSummary} />
    </>
  );
}
