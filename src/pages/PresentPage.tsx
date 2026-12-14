import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { POLL_INTERVALS } from '../../shared/constants.js';
import { formatRoomCode, parseRoomCode } from '../../shared/roomCode.js';
import type {
  Deck,
  FeedItem,
  LiveResponse,
  LobbyPlayer,
  ServerInfoResponse,
  SlideAggregate,
  SlideId,
  ThemeId,
} from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { useAuth } from '../lib/auth.js';
import { bgmEngine } from '../lib/bgmEngine.js';
import { formatCount } from '../lib/format.js';
import {
  buildJoinUrl,
  isLoopbackHost,
  resolveJoinBaseUrl,
  stripProtocol,
} from '../lib/serverInfo.js';
import { getShortcutsDisabled, setShortcutsDisabled } from '../lib/storage.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { NativeDialog } from '../components/ui/NativeDialog.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';
import { SlideStage } from '../components/results/SlideStage.js';
import { QrCard } from '../components/present/QrCard.js';
import { QrFullscreenDialog } from '../components/present/QrFullscreenDialog.js';
import { LiveFeed } from '../components/present/LiveFeed.js';
import { ControlBar } from '../components/present/ControlBar.js';
import { LiveLeaderboardDialog } from '../components/present/LiveLeaderboardDialog.js';
import { WaitingForPlayersView } from '../components/present/WaitingForPlayersView.js';

export default function PresentPage() {
  const { code: rawCode } = useParams<{ code: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, clearUser } = useAuth();

  const code = rawCode ? parseRoomCode(rawCode) : null;
  const requestedSlideIdx = searchParams.get('slide');

  const [deck, setDeck] = useState<Deck | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfoResponse | null>(null);
  const [aggregates, setAggregates] = useState<Record<SlideId, SlideAggregate>>({});
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [onlineParticipants, setOnlineParticipants] = useState(0);
  const [totalParticipants, setTotalParticipants] = useState(0);
  const [reactionCount, setReactionCount] = useState(0);
  const [lobbyPlayers, setLobbyPlayers] = useState<LobbyPlayer[]>([]);
  const [liveVersion, setLiveVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);

  const [showQr, setShowQr] = useState(true);
  const [showFeed, setShowFeed] = useState(true);
  const [showPinHeatmap, setShowPinHeatmap] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [helpDialogOpen, setHelpDialogOpen] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bgmPlaying, setBgmPlaying] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [baseUrlRev, setBaseUrlRev] = useState(0);
  const [shortcutsDisabled, setShortcutsDisabledState] = useState(() => getShortcutsDisabled());
  const [toast, setToast] = useState<ToastItem | null>(null);

  const deckRef = useRef<Deck | null>(null);
  deckRef.current = deck;
  const liveVersionRef = useRef(0);
  liveVersionRef.current = liveVersion;
  const idleTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'info', durationMs = 1800) => {
      setToast({ id: String(Date.now()), message, tone, durationMs });
    },
    [],
  );

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2500);
  }, []);

  useEffect(() => {
    wakeControls();
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [wakeControls]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Load deck + serverInfo + ensure live started
  useEffect(() => {
    if (!code) {
      setError('รหัสห้องไม่ถูกต้อง');
      setLoading(false);
      return;
    }

    let cancelled = false;
    async function init() {
      try {
        const [deckRes, infoRes] = await Promise.all([
          api.getDeckByCode(code!),
          api.serverInfo().catch(() => null),
        ]);
        if (cancelled) return;
        let loadedDeck = deckRes.deck;
        if (infoRes) setServerInfo(infoRes);

        // Determine target active slide
        const idxNum = requestedSlideIdx !== null ? Number(requestedSlideIdx) : NaN;
        const targetSlideId =
          Number.isInteger(idxNum) && loadedDeck.slides[idxNum]
            ? loadedDeck.slides[idxNum]!.id
            : loadedDeck.live.activeSlideId ?? loadedDeck.slides[0]?.id;

        if (!loadedDeck.live.isLive || (Number.isInteger(idxNum) && targetSlideId)) {
          const started = await api.liveStart(loadedDeck.id, targetSlideId);
          if (cancelled) return;
          loadedDeck = started.deck;
        }

        setDeck(loadedDeck);
        const resultsRes = await api.getResults(loadedDeck.id).catch(() => null);
        if (!cancelled && resultsRes) {
          setAggregates(resultsRes.aggregates);
        }
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          clearUser();
          return;
        }
        setError(err instanceof ApiError ? err.message : 'ไม่พบงานนำเสนอนี้');
        setLoading(false);
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [code, requestedSlideIdx, clearUser]);

  // Presenter polling (§19.6): 300ms locally / 1000ms non-local, non-overlapping, exponential backoff
  useEffect(() => {
    if (!deck?.id) return;
    const deckId = deck.id;
    let disposed = false;
    let timerId: number | null = null;
    let errorCount = 0;
    let abortCtrl: AbortController | null = null;

    const applyPoll = (res: LiveResponse) => {
      setReconnecting(false);
      errorCount = 0;
      setOnlineParticipants(res.onlineParticipants);
      if (res.changed) {
        setLiveVersion(res.version);
        setTotalParticipants(res.participants);
        if (typeof res.reactionCount === 'number') {
          setReactionCount(res.reactionCount);
        }
        if (Array.isArray(res.lobbyPlayers)) {
          setLobbyPlayers(res.lobbyPlayers);
        }
        setAggregates((prev) => ({ ...prev, ...res.aggregates }));
        setFeed((prev) => {
          const map = new Map<string, FeedItem>();
          for (const item of res.feed) map.set(item.submissionId, item);
          for (const item of prev) {
            if (!map.has(item.submissionId)) map.set(item.submissionId, item);
          }
          return Array.from(map.values())
            .sort((a, b) => b.ts - a.ts)
            .slice(0, 60);
        });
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

        // Multi-window sync: if deckVersion changed, re-fetch deck
        if (deckRef.current && res.deckVersion !== deckRef.current.version) {
          void api
            .getDeck(deckId)
            .then((d) => {
              if (!disposed) setDeck(d.deck);
            })
            .catch(() => {});
        }
      }
    };

    const tick = async () => {
      if (disposed) return;
      abortCtrl = new AbortController();
      try {
        const res = await api.livePoll(deckId, liveVersionRef.current, false, abortCtrl.signal);
        if (!disposed) applyPoll(res);
      } catch (err) {
        if (disposed || (err instanceof DOMException && err.name === 'AbortError')) return;
        errorCount += 1;
        setReconnecting(true);
      }

      if (disposed) return;
      const baseMs = isLoopbackHost()
        ? POLL_INTERVALS.presenterLocalMs
        : POLL_INTERVALS.presenterEdgeMs;
      const delay =
        errorCount > 0
          ? Math.min(8000, 1000 * 2 ** (errorCount - 1))
          : Math.round(baseMs * (0.9 + Math.random() * 0.2));
      timerId = window.setTimeout(() => void tick(), delay);
    };

    void tick();

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      abortCtrl?.abort();
    };
  }, [deck?.id]);

  const activeSlideIndex = deck
    ? Math.max(
        0,
        deck.slides.findIndex((s) => s.id === deck.live.activeSlideId),
      )
    : 0;
  const activeSlide = deck?.slides[activeSlideIndex] ?? null;

  const selectSlide = useCallback(
    async (slideId: SlideId) => {
      if (!deck) return;
      const prevDeck = deck;
      const now = Date.now();
      // Optimistic 0ms UI switch; if scored slide has not started/revealed yet, enter Lobby
      setDeck((curr) => {
        if (!curr) return curr;
        return {
          ...curr,
          live: {
            ...curr.live,
            activeSlideId: slideId,
            slideActivatedAt: now,
          },
          slides: curr.slides.map((s) => {
            if (s.id !== slideId) return s;
            const isScored =
              s.type === 'select_answer' ||
              s.type === 'type_answer' ||
              (s.type === 'multiple_choice' && s.options.some((o) => o.isCorrect)) ||
              (s.type === 'pin_on_image' && Boolean(s.settings.targetZone));
            if (isScored && !s.state.quizStartedAt && !s.state.answerRevealed) {
              const isTimerQuiz = s.type === 'select_answer' || s.type === 'type_answer';
              return {
                ...s,
                state: {
                  ...s.state,
                  quizPhase: 'running',
                  votingLocked: false,
                  quizStartedAt: now,
                  quizEndsAt: isTimerQuiz ? now + s.settings.timerSeconds * 1000 : null,
                  answerRevealed: false,
                },
              };
            }
            return s;
          }),
        };
      });

      try {
        const res = await api.liveState(deck.id, { activeSlideId: slideId });
        setDeck(res.deck);
      } catch {
        setDeck(prevDeck);
        showToast('เปลี่ยนสไลด์ไม่สำเร็จ', 'danger');
      }
    },
    [deck, showToast],
  );

  const toggleLock = useCallback(async () => {
    if (!deck || !activeSlide) return;
    const prevDeck = deck;
    const next = !activeSlide.state.votingLocked;
    // Optimistic 0ms lock toggle
    setDeck((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        slides: curr.slides.map((s) =>
          s.id === activeSlide.id
            ? { ...s, state: { ...s.state, votingLocked: next } }
            : s,
        ),
      };
    });
    showToast(next ? '🔒 ปิดรับคำตอบแล้ว' : '🔓 เปิดรับคำตอบแล้ว');
    try {
      const res = await api.liveState(deck.id, {
        slideId: activeSlide.id,
        votingLocked: next,
      });
      setDeck(res.deck);
    } catch {
      setDeck(prevDeck);
      showToast('เปลี่ยนสถานะไม่สำเร็จ', 'danger');
    }
  }, [deck, activeSlide, showToast]);

  const toggleHide = useCallback(async () => {
    if (!deck || !activeSlide) return;
    const prevDeck = deck;
    const next = !activeSlide.state.resultsHidden;
    // Optimistic 0ms hide toggle
    setDeck((curr) => {
      if (!curr) return curr;
      return {
        ...curr,
        slides: curr.slides.map((s) =>
          s.id === activeSlide.id
            ? { ...s, state: { ...s.state, resultsHidden: next } }
            : s,
        ),
      };
    });
    showToast(next ? '👁 ซ่อนผลลัพธ์แล้ว' : '👁 แสดงผลลัพธ์แล้ว');
    try {
      const res = await api.liveState(deck.id, {
        slideId: activeSlide.id,
        resultsHidden: next,
      });
      setDeck(res.deck);
    } catch {
      setDeck(prevDeck);
      showToast('เปลี่ยนสถานะไม่สำเร็จ', 'danger');
    }
  }, [deck, activeSlide, showToast]);

  const handleQuizAction = useCallback(
    async (action: 'start' | 'reveal' | 'reset_timer') => {
      if (!deck || !activeSlide) return;
      const prevDeck = deck;
      const now = Date.now();
      // Optimistic 0ms quiz action
      setDeck((curr) => {
        if (!curr) return curr;
        return {
          ...curr,
          slides: curr.slides.map((s) => {
            if (s.id !== activeSlide.id) return s;
            if (action === 'start') {
              const isTimerQuiz = s.type === 'select_answer' || s.type === 'type_answer';
              return {
                ...s,
                state: {
                  ...s.state,
                  quizPhase: 'running',
                  quizStartedAt: now,
                  quizEndsAt: isTimerQuiz ? now + s.settings.timerSeconds * 1000 : null,
                  answerRevealed: false,
                  votingLocked: false,
                },
              };
            }
            if (action === 'reveal') {
              return {
                ...s,
                state: {
                  ...s.state,
                  quizPhase: 'revealed',
                  answerRevealed: true,
                  votingLocked: s.type === 'select_answer' || s.type === 'type_answer' ? true : s.state.votingLocked,
                },
              };
            }
            return {
              ...s,
              state: {
                ...s.state,
                quizPhase: 'lobby',
                quizStartedAt: null,
                quizEndsAt: null,
                answerRevealed: false,
                votingLocked: true,
              },
            };
          }),
        };
      });
      if (action === 'start') showToast('⏱ เริ่มจับเวลาแล้ว!');
      else if (action === 'reveal') showToast('✓ เฉลยคำตอบแล้ว', 'success');

      try {
        const res = await api.liveState(deck.id, {
          slideId: activeSlide.id,
          quizAction: action,
        });
        setDeck(res.deck);
      } catch {
        setDeck(prevDeck);
        showToast('ดำเนินการไม่สำเร็จ', 'danger');
      }
    },
    [deck, activeSlide, showToast],
  );

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // ignore
    }
  }, []);

  const changeTheme = useCallback(
    async (theme: ThemeId) => {
      if (!deck) return;
      try {
        const res = await api.patchDeck(deck.id, {
          version: deck.version,
          settings: { theme },
        });
        setDeck(res.deck);
      } catch {
        showToast('เปลี่ยนธีมไม่สำเร็จ', 'danger');
      }
    },
    [deck, showToast],
  );

  const bgmTrack = deck?.settings.bgmTrack ?? 'none';
  const bgmVolume = deck?.settings.bgmVolume ?? 0.6;
  const customAudioUrl = user?.customAudio?.url ?? null;
  const hasBgm =
    bgmTrack !== 'none' && (bgmTrack !== 'custom' || Boolean(customAudioUrl));

  useEffect(() => {
    return bgmEngine.subscribe((state) => {
      setBgmPlaying(state.playing && !state.muted);
    });
  }, []);

  useEffect(() => {
    if (!hasBgm) {
      bgmEngine.stop();
      setBgmPlaying(false);
      return;
    }
    let cancelled = false;
    void bgmEngine
      .play(bgmTrack, {
        customUrl: customAudioUrl,
        volume: bgmVolume,
        muted: false,
      })
      .then((started) => {
        if (!cancelled) setBgmPlaying(started);
      });
    return () => {
      cancelled = true;
      bgmEngine.stop();
    };
  }, [hasBgm, bgmTrack, customAudioUrl, bgmVolume]);

  const toggleBgm = useCallback(async () => {
    if (!hasBgm) return;
    const state = bgmEngine.getState();
    if (!state.playing) {
      const started = await bgmEngine.play(bgmTrack, {
        customUrl: customAudioUrl,
        volume: bgmVolume,
        muted: false,
      });
      setBgmPlaying(started);
      return;
    }
    const nextMuted = !state.muted;
    bgmEngine.setMuted(nextMuted);
    setBgmPlaying(!nextMuted);
  }, [hasBgm, bgmTrack, customAudioUrl, bgmVolume]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      wakeControls();
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (qrModalOpen || helpDialogOpen || resetDialogOpen) {
        if (e.key === 'Q' && e.shiftKey && qrModalOpen) {
          e.preventDefault();
          setQrModalOpen(false);
        }
        return;
      }

      if (e.key === 'Enter' && activeSlide?.state.quizPhase === 'lobby') {
        e.preventDefault();
        void handleQuizAction('start');
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
        e.preventDefault();
        if (activeSlide?.state.quizPhase === 'lobby') {
          void handleQuizAction('start');
          return;
        }
        if (deck && activeSlideIndex + 1 < deck.slides.length) {
          void selectSlide(deck.slides[activeSlideIndex + 1]!.id);
        }
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
        e.preventDefault();
        if (deck && activeSlideIndex > 0) {
          void selectSlide(deck.slides[activeSlideIndex - 1]!.id);
        }
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        if (deck && deck.slides[0]) void selectSlide(deck.slides[0].id);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        if (deck && deck.slides.length > 0) {
          void selectSlide(deck.slides[deck.slides.length - 1]!.id);
        }
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setHelpDialogOpen(true);
        return;
      }

      if (shortcutsDisabled) return;

      const lower = e.key.toLowerCase();
      if (lower === 'l') {
        e.preventDefault();
        void toggleLock();
      } else if (lower === 'h') {
        e.preventDefault();
        void toggleHide();
      } else if (e.key === 'Q' && e.shiftKey) {
        e.preventDefault();
        setQrModalOpen(true);
      } else if (lower === 'q') {
        e.preventDefault();
        setShowQr((v) => !v);
      } else if (lower === 'n') {
        e.preventDefault();
        setShowFeed((v) => !v);
      } else if (lower === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (lower === 'm') {
        e.preventDefault();
        void toggleBgm();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deck,
    activeSlide,
    activeSlideIndex,
    qrModalOpen,
    helpDialogOpen,
    resetDialogOpen,
    shortcutsDisabled,
    selectSlide,
    toggleLock,
    toggleHide,
    handleQuizAction,
    toggleFullscreen,
    toggleBgm,
    wakeControls,
  ]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-[var(--ml-workspace)] flex items-center justify-center text-sm text-[var(--ml-muted)]">
        กำลังเตรียมหน้าจอนำเสนอ…
      </div>
    );
  }

  if (error || !deck || !code) {
    return (
      <div className="min-h-dvh bg-[var(--ml-workspace)] flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="text-lg font-bold text-[var(--ml-ink)]">
          {error ?? 'ไม่พบงานนำเสนอ'}
        </div>
        <button
          type="button"
          onClick={() => navigate('/')}
          className="h-10 px-6 rounded-full bg-[var(--ml-primary)] text-white text-sm font-semibold cursor-pointer"
        >
          กลับหน้าหลัก
        </button>
      </div>
    );
  }

  void baseUrlRev;
  const baseUrl = resolveJoinBaseUrl(serverInfo);
  const joinUrl = buildJoinUrl(baseUrl, code);
  const theme = deck.settings.theme;
  const hasRightRail = showQr || showFeed;

  const joinBar = (
    <div
      className="w-full flex items-center justify-between"
      style={{
        height: 'calc(58 * var(--u))',
        backgroundColor: 'var(--stage-joinbar-bg)',
        paddingInline: 'calc(44 * var(--u))',
        borderBottom: '1px solid var(--stage-border)',
      }}
    >
      <div
        className="flex items-baseline truncate"
        style={{ fontSize: 'calc(21 * var(--u))', lineHeight: 1.4, gap: 'calc(10 * var(--u))' }}
      >
        <span style={{ color: 'var(--stage-ink-2)' }}>เข้าร่วมที่</span>
        <span className="font-semibold" style={{ color: 'var(--stage-ink)' }}>
          {stripProtocol(baseUrl)}/join
        </span>
        <span style={{ color: 'var(--stage-ink-2)' }} aria-hidden="true">
          ·
        </span>
        <span style={{ color: 'var(--stage-ink-2)' }}>ใช้รหัส</span>
        <span
          className="font-extrabold tabular-nums"
          style={{
            color: 'var(--stage-accent)',
            fontSize: 'calc(30 * var(--u))',
            lineHeight: 1.15,
            letterSpacing: '0.06em',
            fontFamily: 'var(--font-num)',
          }}
        >
          {formatRoomCode(code)}
        </span>
      </div>

      <div className="flex items-center shrink-0" style={{ gap: 'calc(18 * var(--u))' }}>
        <div
          className="inline-flex items-center rounded-full font-semibold tabular-nums"
          style={{
            backgroundColor: 'var(--stage-surface)',
            border: '1px solid var(--stage-border)',
            color: 'var(--stage-ink)',
            fontSize: 'calc(17 * var(--u))',
            padding: 'calc(4 * var(--u)) calc(14 * var(--u))',
            gap: 'calc(8 * var(--u))',
          }}
        >
          <span
            className="rounded-full bg-[var(--ml-success)] animate-ml-pulse-soft"
            style={{ width: 'calc(8 * var(--u))', height: 'calc(8 * var(--u))' }}
            aria-hidden="true"
          />
          <span>{formatCount(onlineParticipants)} ออนไลน์</span>
        </div>

        <BrandLogo size="calc(30 * var(--u))" stageThemed />
      </div>
    </div>
  );

  const rightRail = hasRightRail ? (
    <>
      {showQr && (
        <QrCard
          joinUrl={joinUrl}
          roomCode={code}
          onExpand={() => setQrModalOpen(true)}
        />
      )}
      {showFeed && (
        <LiveFeed
          items={feed}
          activeSlide={activeSlide}
          theme={theme}
          showNames={deck.settings.showNamesInFeed}
        />
      )}
    </>
  ) : undefined;

  return (
    <div
      data-theme={theme}
      onMouseMove={wakeControls}
      className={`w-screen h-dvh overflow-hidden flex items-center justify-center relative ${
        controlsVisible ? 'cursor-auto' : 'cursor-none'
      }`}
      style={{ backgroundColor: 'var(--stage-bg)' }}
    >
      {/* Reconnecting Banner */}
      {reconnecting && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[var(--z-toast)] px-4 py-1.5 rounded-full bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-xs font-semibold flex items-center gap-2 shadow-[var(--shadow-2)]"
        >
          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
          กำลังเชื่อมต่อใหม่…
        </div>
      )}

      {/* Letterboxed 16:9 Stage */}
      <div
        className={`transition-opacity duration-200 ${reconnecting ? 'opacity-60' : 'opacity-100'}`}
        style={{
          width: 'min(100vw, 177.7778dvh)',
          height: 'min(100dvh, 56.25vw)',
        }}
      >
        {activeSlide ? (
          activeSlide.state.quizPhase === 'lobby' ? (
            <WaitingForPlayersView
              questionIndex={activeSlideIndex}
              totalQuestions={deck.slides.length}
              roomCode={code}
              joinUrl={joinUrl}
              joinHostLabel={stripProtocol(baseUrl)}
              theme={theme}
              lobbyPlayers={lobbyPlayers}
              totalParticipants={totalParticipants}
              reactionCount={reactionCount}
              onStartQuiz={() => void handleQuizAction('start')}
              onOpenQrModal={() => setQrModalOpen(true)}
            />
          ) : (
            <SlideStage
              deckId={deck.id}
              slide={activeSlide}
              aggregate={aggregates[activeSlide.id]}
              theme={theme}
              seasonalTheme={deck.settings.seasonalTheme}
              mode="present"
              showNamesInFeed={deck.settings.showNamesInFeed}
              showPinHeatmap={showPinHeatmap}
              onAggregateUpdated={(agg) =>
                setAggregates((prev) => ({ ...prev, [agg.slideId]: agg }))
              }
              joinHintText={`สแกน QR หรือไปที่ ${stripProtocol(baseUrl)}/join รหัส ${formatRoomCode(code)}`}
              joinBar={joinBar}
              hasRightRail={hasRightRail}
              rightRail={rightRail}
            />
          )
        ) : (
          <div className="w-full h-full flex items-center justify-center text-lg">
            งานนำเสนอนี้ยังไม่มีสไลด์
          </div>
        )}
      </div>

      {/* Floating Control Bar */}
      <ControlBar
        visible={controlsVisible}
        slides={deck.slides}
        activeSlideIndex={activeSlideIndex}
        activeSlide={activeSlide}
        votingLocked={Boolean(activeSlide?.state.votingLocked)}
        resultsHidden={Boolean(activeSlide?.state.resultsHidden)}
        showQr={showQr}
        showFeed={showFeed}
        showPinHeatmap={showPinHeatmap}
        isFullscreen={isFullscreen}
        hasBgm={hasBgm}
        bgmPlaying={bgmPlaying}
        theme={theme}
        shortcutsDisabled={shortcutsDisabled}
        onPrev={() => {
          if (activeSlideIndex > 0) void selectSlide(deck.slides[activeSlideIndex - 1]!.id);
        }}
        onNext={() => {
          if (activeSlide?.state.quizPhase === 'lobby') {
            void handleQuizAction('start');
            return;
          }
          if (activeSlideIndex + 1 < deck.slides.length) {
            void selectSlide(deck.slides[activeSlideIndex + 1]!.id);
          }
        }}
        onSelectSlide={(id) => void selectSlide(id)}
        onToggleLock={() => void toggleLock()}
        onToggleHide={() => void toggleHide()}
        onToggleQr={() => setShowQr((v) => !v)}
        onOpenFullscreenQr={() => setQrModalOpen(true)}
        onToggleFeed={() => setShowFeed((v) => !v)}
        onTogglePinHeatmap={() => setShowPinHeatmap((v) => !v)}
        onQuizAction={(action) => void handleQuizAction(action)}
        onOpenLeaderboard={() => setLeaderboardOpen(true)}
        onToggleFullscreen={() => void toggleFullscreen()}
        onToggleBgm={() => void toggleBgm()}
        onChangeTheme={(t) => void changeTheme(t)}
        onResetCurrentSlide={() => setResetDialogOpen(true)}
        onBackToEditor={() => navigate(`/edit/${deck.id}`)}
        onEndPresentation={() => {
          void (async () => {
            try {
              await api.liveStop(deck.id);
            } catch {
              // ignore network errors so presenter can always exit
            }
            if (document.fullscreenElement) {
              await document.exitFullscreen().catch(() => {});
            }
            navigate('/');
          })();
        }}
        onToggleShortcutsDisabled={() => {
          const next = !shortcutsDisabled;
          setShortcutsDisabled(next);
          setShortcutsDisabledState(next);
        }}
        onOpenHelp={() => setHelpDialogOpen(true)}
        onInteract={wakeControls}
      />

      {/* Fullscreen QR Dialog */}
      <QrFullscreenDialog
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        joinUrl={joinUrl}
        baseUrl={baseUrl}
        roomCode={code}
        serverInfo={serverInfo}
        onBaseUrlChange={() => setBaseUrlRev((r) => r + 1)}
        onCopied={() => showToast('คัดลอกลิงก์แล้ว', 'success')}
      />

      {/* Live Leaderboard Dialog */}
      <LiveLeaderboardDialog
        open={leaderboardOpen}
        deckId={deck.id}
        onClose={() => setLeaderboardOpen(false)}
      />

      {/* Reset current slide confirm dialog */}
      <NativeDialog
        open={resetDialogOpen}
        onClose={() => setResetDialogOpen(false)}
        title="ล้างผลลัพธ์ของสไลด์นี้?"
        closedBy="closerequest"
        className="w-[400px]"
        bodyClassName="p-6"
      >
        <p className="mt-3 text-sm text-[var(--ml-ink-2)]">
          คำตอบทั้งหมดในสไลด์ปัจจุบันจะถูกลบถาวร
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => setResetDialogOpen(false)}
            className="h-10 px-5 rounded-full border border-[var(--ml-divider)] bg-white text-sm font-semibold cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={async () => {
              if (!activeSlide) return;
              await api.resetSlide(deck.id, activeSlide.id);
              setAggregates((prev) => {
                const copy = { ...prev };
                delete copy[activeSlide.id];
                return copy;
              });
              setFeed((prev) => prev.filter((f) => f.slideId !== activeSlide.id));
              setResetDialogOpen(false);
              showToast('ล้างผลลัพธ์แล้ว', 'success');
            }}
            className="h-10 px-5 rounded-full bg-[var(--ml-danger)] text-white text-sm font-semibold cursor-pointer"
          >
            ล้างผลลัพธ์
          </button>
        </div>
      </NativeDialog>

      {/* Keyboard Shortcuts Help Dialog */}
      <NativeDialog
        open={helpDialogOpen}
        onClose={() => setHelpDialogOpen(false)}
        title="คีย์ลัดการนำเสนอ · Shortcuts"
        className="w-[440px]"
        bodyClassName="p-6"
      >
        <dl className="mt-4 space-y-2 text-sm">
          {(
            [
              ['← / → หรือ Space', 'ย้อนกลับ / สไลด์ถัดไป'],
              ['Home / End', 'ไปสไลด์แรก / สไลด์สุดท้าย'],
              ['L', 'ปิดหรือเปิดรับคำตอบ'],
              ['H', 'ซ่อนหรือแสดงผลลัพธ์'],
              ['Q', 'ซ่อน/แสดง QR การ์ดมุมขวา'],
              ['Shift + Q', 'เปิด QR เต็มจอ + ตั้งค่า LAN'],
              ['N', 'ซ่อน/แสดงฟีดชื่อผู้ตอบ'],
              ['F', 'โหมดเต็มจอ (Fullscreen)'],
              ['?', 'เปิดหน้าต่างคีย์ลัดนี้'],
            ] as const
          ).map(([keys, desc]) => (
            <div key={keys} className="flex items-center justify-between py-1.5 border-b border-[var(--ml-divider)] last:border-0">
              <dt className="text-[var(--ml-ink-2)]">{desc}</dt>
              <dd className="m-0 font-mono text-xs font-semibold px-2 py-0.5 rounded bg-[var(--ml-workspace)]">
                {keys}
              </dd>
            </div>
          ))}
        </dl>
      </NativeDialog>

      <ToastContainer toast={toast} onDismiss={() => setToast(null)} position="top" />
    </div>
  );
}
