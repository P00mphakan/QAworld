import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { User, AlertTriangle, ThumbsUp } from 'lucide-react';
import { POLL_INTERVALS } from '../../shared/constants.js';
import { parseRoomCode } from '../../shared/roomCode.js';
import type {
  OptionId,
  PinPoint,
  PublicRoomState,
  RoomCode,
  SlideId,
} from '../../shared/types.js';
import { api, ApiError } from '../lib/api.js';
import { uuidv4 } from '../lib/id.js';
import { isLoopbackHost } from '../lib/serverInfo.js';
import {
  clearRoomIdentity,
  getLocalSlideSubmission,
  getRoomIdentity,
  getSavedName,
  setLocalSlideSubmission,
  setRoomIdentity,
  type RoomIdentity,
} from '../lib/storage.js';
import { BrandLogo } from '../components/ui/BrandLogo.js';
import { PlayerAvatar } from '../components/ui/PlayerAvatar.js';
import { NativeDialog } from '../components/ui/NativeDialog.js';
import { ToastContainer, type ToastItem } from '../components/ui/Toast.js';
import { CodeForm } from '../components/participant/CodeForm.js';
import { NameForm } from '../components/participant/NameForm.js';
import { WordCloudForm } from '../components/participant/WordCloudForm.js';
import { ChoiceCards } from '../components/participant/ChoiceCards.js';
import { OpenEndedForm } from '../components/participant/OpenEndedForm.js';
import { QaForm } from '../components/participant/QaForm.js';
import { PinOnImageForm } from '../components/participant/PinOnImageForm.js';
import { SelectAnswerForm } from '../components/participant/SelectAnswerForm.js';
import { TypeAnswerForm } from '../components/participant/TypeAnswerForm.js';
import { LockedView, SubmittedView, WaitingView } from '../components/participant/StatusViews.js';

function isLocalNetworkHost(): boolean {
  const h = window.location.hostname;
  return (
    isLoopbackHost(h) ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

export default function JoinPage() {
  const { code: rawParamCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const parsedParamCode = rawParamCode ? parseRoomCode(rawParamCode) : null;

  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [identity, setIdentity] = useState<RoomIdentity | null>(() =>
    parsedParamCode ? getRoomIdentity(parsedParamCode) : null,
  );
  const [roomError, setRoomError] = useState<string | null>(null);
  const [loadingRoom, setLoadingRoom] = useState<boolean>(Boolean(parsedParamCode));
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [connStatus, setConnStatus] = useState<'online' | 'reconnecting' | 'offline'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  );
  const [editingAnswer, setEditingAnswer] = useState(true);
  const [submittedState, setSubmittedState] = useState<{
    count: number;
    preview: string;
    choiceIds?: OptionId[];
    pins?: PinPoint[];
    quizFeedback?: { isCorrect?: boolean; points?: number } | null;
  } | null>(null);
  const [renameDialogOpen, setRenameDialogOpen] = useState(false);
  const [lobbyLikePop, setLobbyLikePop] = useState(false);
  const [lobbyLikeCount, setLobbyLikeCount] = useState(0);
  const [toast, setToast] = useState<ToastItem | null>(null);

  const prevSlideIdRef = useRef<SlideId | null>(null);
  const roomVersionRef = useRef<number>(-1);
  const pollAbortRef = useRef<AbortController | null>(null);
  const autoJoinedRef = useRef<string | null>(null);

  const activeCode: RoomCode | null = parsedParamCode;

  const expireClientSession = useCallback(
    (showNotice = true) => {
      if (activeCode) {
        clearRoomIdentity(activeCode);
      }
      autoJoinedRef.current = null;
      setIdentity(null);
      setSubmittedState(null);
      setEditingAnswer(true);
      setSubmitError(null);
      setRenameDialogOpen(false);
      if (showNotice) {
        setToast({
          id: String(Date.now()),
          message: 'เซสชันหมดอายุ (ครบ 30 นาที) กรุณาใส่ชื่อใหม่อีกครั้ง',
          tone: 'info',
          durationMs: 5000,
        });
      }
    },
    [activeCode],
  );

  const applyRoomUpdate = useCallback(
    (nextRoom: PublicRoomState) => {
      if (nextRoom.v < roomVersionRef.current) {
        return;
      }
      roomVersionRef.current = nextRoom.v;
      setRoom(nextRoom);
      setRoomError(null);
      setConnStatus(navigator.onLine ? 'online' : 'offline');

      const nextSlideId = nextRoom.slide?.id ?? null;
      if (prevSlideIdRef.current !== null && prevSlideIdRef.current !== nextSlideId && nextSlideId !== null) {
        setToast({
          id: String(Date.now()),
          message: 'ผู้นำเสนอเปลี่ยนคำถามแล้ว',
          tone: 'info',
          durationMs: 3000,
        });
      }

      if (prevSlideIdRef.current !== nextSlideId) {
        prevSlideIdRef.current = nextSlideId;
        setSubmitError(null);
        if (nextSlideId && activeCode) {
          const local = getLocalSlideSubmission(activeCode, nextSlideId);
          if (local && local.count > 0) {
            setSubmittedState({
              count: local.count,
              preview: local.lastAnswerText ?? '',
              choiceIds: local.choiceIds,
            });
            setEditingAnswer(false);
          } else {
            setSubmittedState(null);
            setEditingAnswer(true);
          }
        } else {
          setSubmittedState(null);
          setEditingAnswer(true);
        }
      }
    },
    [activeCode],
  );

  const fetchRoomStateOnce = useCallback(
    async (code: RoomCode) => {
      pollAbortRef.current?.abort();
      const ctrl = new AbortController();
      pollAbortRef.current = ctrl;
      try {
        const res = await api.getRoomState(code, ctrl.signal);
        applyRoomUpdate(res.room);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (err instanceof ApiError && err.code === 'ROOM_NOT_FOUND') {
          setRoom(null);
          setRoomError('ไม่พบห้องรหัสนี้ ลองตรวจสอบอีกครั้ง');
          return;
        }
        setConnStatus(navigator.onLine ? 'reconnecting' : 'offline');
      } finally {
        setLoadingRoom(false);
      }
    },
    [applyRoomUpdate],
  );

  // Sync identity + auto-join when saved name exists
  useEffect(() => {
    roomVersionRef.current = -1;
    prevSlideIdRef.current = null;
    setRoom(null);
    setRoomError(null);
    setSubmitError(null);
    setJoinError(null);

    if (!activeCode) {
      setLoadingRoom(false);
      setIdentity(null);
      if (rawParamCode) {
        setRoomError('รหัสต้องเป็นตัวเลข 6 หลัก');
      }
      return;
    }

    setLoadingRoom(true);
    const stored = getRoomIdentity(activeCode);
    setIdentity(stored);
    void fetchRoomStateOnce(activeCode);
  }, [activeCode, rawParamCode, fetchRoomStateOnce]);

  // Auto-join if device already has a saved name (skip only for non-leaderboard decks;
  // for leaderboard decks, show NameForm pre-filled so the participant sees the scoring notice)
  useEffect(() => {
    if (!activeCode || !room) return;
    if (identity) return;
    if (room.hasLeaderboard) return;
    const savedName = getSavedName().trim();
    if (!savedName) return;
    if (autoJoinedRef.current === activeCode) return;

    autoJoinedRef.current = activeCode;
    void api
      .joinRoom(activeCode, { name: savedName })
      .then((res) => {
        const nextId = setRoomIdentity(activeCode, {
          participantId: res.participantId,
          token: res.token,
          name: res.name,
        });
        setIdentity(nextId);
        applyRoomUpdate(res.room);
      })
      .catch(() => {
        // Fall back to NameForm silently
      });
  }, [activeCode, room, identity, applyRoomUpdate]);

  // Audience polling (§19.5): 1s locally, 2s ± 500ms jitter on Vercel; pause when hidden; immediate on focus/online
  useEffect(() => {
    if (!activeCode) return;

    let timerId: number | null = null;
    let disposed = false;

    const scheduleNext = () => {
      if (disposed || document.hidden) return;
      const isLocal = isLocalNetworkHost();
      const base = isLocal ? POLL_INTERVALS.audienceLocalMs : POLL_INTERVALS.audienceEdgeMs;
      const jitter = isLocal
        ? 0
        : Math.round((Math.random() * 2 - 1) * POLL_INTERVALS.audienceJitterMs);
      timerId = window.setTimeout(async () => {
        await fetchRoomStateOnce(activeCode);
        scheduleNext();
      }, Math.max(400, base + jitter));
    };

    const onWake = () => {
      if (disposed) return;
      setConnStatus(navigator.onLine ? 'online' : 'offline');
      if (!document.hidden) {
        if (timerId !== null) window.clearTimeout(timerId);
        void fetchRoomStateOnce(activeCode).then(scheduleNext);
      }
    };

    const onOffline = () => setConnStatus('offline');

    if (!document.hidden) {
      scheduleNext();
    }

    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('online', onWake);
    window.addEventListener('offline', onOffline);

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      pollAbortRef.current?.abort();
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('offline', onOffline);
    };
  }, [activeCode, fetchRoomStateOnce]);

  // Enforce 30-minute client session TTL even while tab stays open or resumes from background
  useEffect(() => {
    if (!activeCode || !identity) return;

    const checkExpired = () => {
      const fresh = getRoomIdentity(activeCode);
      if (!fresh) {
        expireClientSession(true);
        return true;
      }
      return false;
    };

    if (checkExpired()) return;

    const remainingMs =
      typeof identity.expiresAt === 'number' ? Math.max(0, identity.expiresAt - Date.now()) : 0;
    const timerId = window.setTimeout(() => {
      checkExpired();
    }, remainingMs + 250);

    const onWakeCheck = () => {
      if (!document.hidden) {
        checkExpired();
      }
    };

    document.addEventListener('visibilitychange', onWakeCheck);
    window.addEventListener('focus', onWakeCheck);

    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onWakeCheck);
      window.removeEventListener('focus', onWakeCheck);
    };
  }, [activeCode, identity, expireClientSession]);

  // Presence ping every 60s ± 15s jitter while visible and joined
  useEffect(() => {
    if (!activeCode || !identity) return;
    let timerId: number | null = null;
    let disposed = false;

    const pingNow = () => {
      if (disposed || document.hidden || !navigator.onLine) return;
      void api.ping(activeCode, identity.token).catch((err) => {
        if (disposed) return;
        if (err instanceof ApiError && err.code === 'TOKEN_INVALID') {
          expireClientSession(true);
        }
      });
    };

    const schedulePing = () => {
      if (disposed) return;
      const jitter = Math.round((Math.random() * 2 - 1) * POLL_INTERVALS.pingJitterMs);
      timerId = window.setTimeout(() => {
        pingNow();
        schedulePing();
      }, POLL_INTERVALS.pingMs + jitter);
    };

    pingNow();
    schedulePing();

    const onVisibility = () => {
      if (!document.hidden) pingNow();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [activeCode, identity, expireClientSession]);

  // Sync personal status on initial load / slide change when joined
  useEffect(() => {
    if (!activeCode || !identity || !room?.slide) return;
    const slideId = room.slide.id;
    let cancelled = false;

    void api
      .getMe(activeCode, identity.token, slideId)
      .then((me) => {
        if (cancelled) return;
        if (me.slideStatus && me.slideStatus.submitted > 0) {
          const local = getLocalSlideSubmission(activeCode, slideId);
          setSubmittedState((curr) => ({
            count: me.slideStatus!.submitted,
            preview: curr?.preview || local?.lastAnswerText || 'ส่งคำตอบแล้ว',
            choiceIds: me.slideStatus!.choiceIds ?? curr?.choiceIds,
          }));
          setEditingAnswer(false);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.code === 'TOKEN_INVALID') {
          expireClientSession(true);
          return;
        }
        if (err instanceof ApiError && err.code === 'SESSION_RESET') {
          // Only re-join if local 30-min session is still valid
          if (!getRoomIdentity(activeCode)) {
            expireClientSession(true);
            return;
          }
          void api
            .joinRoom(activeCode, { name: identity.name })
            .then((res) => {
              const nextId = setRoomIdentity(activeCode, {
                participantId: res.participantId,
                token: res.token,
                name: res.name,
              });
              setIdentity(nextId);
              applyRoomUpdate(res.room);
            })
            .catch(() => {
              expireClientSession(false);
            });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCode, identity, room?.slide?.id, applyRoomUpdate, expireClientSession]);

  const handleJoinWithName = async (name: string) => {
    if (!activeCode) return;
    setJoining(true);
    setJoinError(null);
    try {
      const res = await api.joinRoom(activeCode, {
        name,
        participantId: identity?.participantId,
        token: identity?.token,
      });
      const nextId = setRoomIdentity(activeCode, {
        participantId: res.participantId,
        token: res.token,
        name: res.name,
        expiresAt: identity?.token === res.token ? identity.expiresAt : undefined,
      });
      setIdentity(nextId);
      applyRoomUpdate(res.room);
      setRenameDialogOpen(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setJoinError(err.message);
      } else {
        setJoinError('ไม่สามารถเข้าร่วมได้ กรุณาลองใหม่');
      }
    } finally {
      setJoining(false);
    }
  };

  const handleSubmitAnswer = async (
    payload:
      | { words: string[] }
      | { choiceIds: OptionId[] }
      | { text: string }
      | { pins: PinPoint[] },
  ): Promise<boolean> => {
    if (!activeCode || !identity || !room?.slide) return false;
    const slide = room.slide;
    const clientSubmissionId = uuidv4();
    setSubmitting(true);
    setSubmitError(null);

    const attemptSubmit = async (token: string) => {
      if ('words' in payload) {
        return api.submitResponse(activeCode, token, {
          slideId: slide.id,
          clientSubmissionId,
          words: payload.words,
        });
      }
      if ('choiceIds' in payload) {
        return api.submitResponse(activeCode, token, {
          slideId: slide.id,
          clientSubmissionId,
          choiceIds: payload.choiceIds,
        });
      }
      if ('pins' in payload) {
        return api.submitResponse(activeCode, token, {
          slideId: slide.id,
          clientSubmissionId,
          pins: payload.pins,
        });
      }
      return api.submitResponse(activeCode, token, {
        slideId: slide.id,
        clientSubmissionId,
        text: payload.text,
      });
    };

    try {
      let res;
      try {
        res = await attemptSubmit(identity.token);
      } catch (err) {
        if (err instanceof ApiError && err.code === 'TOKEN_INVALID') {
          expireClientSession(true);
          return false;
        }
        if (err instanceof ApiError && err.code === 'SESSION_RESET') {
          if (!getRoomIdentity(activeCode)) {
            expireClientSession(true);
            return false;
          }
          const rejoined = await api.joinRoom(activeCode, { name: identity.name });
          const nextId = setRoomIdentity(activeCode, {
            participantId: rejoined.participantId,
            token: rejoined.token,
            name: rejoined.name,
          });
          setIdentity(nextId);
          res = await attemptSubmit(nextId.token);
        } else {
          throw err;
        }
      }

      let preview = '';
      if ('words' in payload) {
        preview = (res.accepted.length > 0 ? res.accepted : payload.words).join(' · ');
      } else if ('choiceIds' in payload && (slide.type === 'multiple_choice' || slide.type === 'select_answer')) {
        const labelMap = new Map(slide.options.map((o) => [o.id, o.label]));
        preview = (res.choiceIds ?? payload.choiceIds)
          .map((id) => labelMap.get(id) ?? '')
          .filter(Boolean)
          .join(' · ');
      } else if ('pins' in payload) {
        preview = `ปักหมุด ${payload.pins.length} จุด`;
      } else if ('text' in payload) {
        preview = payload.text;
      }

      const nextCount = (submittedState?.count ?? 0) + 1;
      setLocalSlideSubmission(activeCode, slide.id, {
        count: nextCount,
        lastAnswerText: preview,
        choiceIds: res.choiceIds,
      });

      if (slide.type === 'qa') {
        setToast({
          id: String(Date.now()),
          message: 'ส่งคำถามแล้ว! คุณสามารถกดโหวตคำถามอื่นๆ ด้านล่างได้',
          tone: 'success',
          durationMs: 3000,
        });
        void fetchRoomStateOnce(activeCode);
        return true;
      }

      setSubmittedState({
        count: nextCount,
        preview,
        choiceIds: res.choiceIds,
        pins: res.pins ?? ('pins' in payload ? payload.pins : undefined),
        quizFeedback:
          res.isCorrect !== undefined || res.points !== undefined
            ? { isCorrect: res.isCorrect, points: res.points }
            : null,
      });
      setEditingAnswer(false);
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'SLIDE_NOT_ACTIVE' || err.code === 'VOTING_LOCKED') {
          void fetchRoomStateOnce(activeCode);
        }
        if (err.code === 'RATE_LIMITED') {
          setSubmitError('มีผู้ใช้ส่งคำตอบพร้อมกันจำนวนมาก กรุณารอสักครู่แล้วกดส่งอีกครั้ง');
        } else if (err.code === 'DUPLICATE_ENTRY') {
          setSubmitError('คุณส่งคำนี้ไปแล้ว ลองพิมพ์คำอื่นนะ');
        } else if (err.code === 'ALREADY_ANSWERED') {
          setSubmitError('คุณส่งคำตอบในข้อนี้แล้ว');
        } else if (err.code === 'SUBMISSION_LIMIT_REACHED') {
          setSubmitError('คุณส่งครบจำนวนครั้งที่กำหนดในสไลด์นี้แล้ว');
          setEditingAnswer(false);
        } else {
          setSubmitError(err.message || 'ส่งไม่สำเร็จ ลองอีกครั้ง');
        }
      } else {
        setSubmitError('ส่งไม่สำเร็จ กรุณาลองอีกครั้ง');
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  // Screen 1: Code Entry (/join or invalid room code)
  if (!activeCode || roomError) {
    return (
      <div className="min-h-dvh bg-[var(--ml-workspace)] flex flex-col items-center justify-center p-4">
        <main className="w-full max-w-[440px] rounded-2xl bg-[var(--ml-canvas)] p-6 sm:p-8 shadow-[var(--shadow-1)] space-y-6 animate-mobile-enter">
          <div className="flex justify-center">
            <BrandLogo size={30} />
          </div>
          <CodeForm
            initialCode={rawParamCode ?? ''}
            externalError={roomError}
            submitting={loadingRoom}
            onSubmitCode={(code) => {
              setRoomError(null);
              navigate(`/join/${code}`);
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[var(--ml-workspace)] flex flex-col items-center">
      <div className="w-full max-w-[480px] min-h-dvh flex flex-col bg-[var(--ml-workspace)]">
        {/* Shared Mobile Header */}
        <header className="h-14 shrink-0 px-4 bg-[var(--ml-canvas)] border-b border-[var(--ml-divider)] flex items-center justify-between gap-3">
          <BrandLogo size={24} />
          <div className="flex items-center gap-2 min-w-0">
            {room && (
              <span className="text-sm font-medium text-[var(--ml-muted)] truncate">
                {room.deckTitle}
              </span>
            )}
            <span
              title={
                connStatus === 'online'
                  ? 'เชื่อมต่อแล้ว'
                  : connStatus === 'reconnecting'
                    ? 'กำลังเชื่อมต่อใหม่…'
                    : 'ออฟไลน์'
              }
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                connStatus === 'online'
                  ? 'bg-[var(--ml-success)]'
                  : connStatus === 'reconnecting'
                    ? 'bg-[var(--ml-warning)] animate-ml-pulse-soft'
                    : 'bg-[var(--ml-danger)]'
              }`}
              aria-label={
                connStatus === 'online'
                  ? 'เชื่อมต่อแล้ว'
                  : connStatus === 'reconnecting'
                    ? 'กำลังเชื่อมต่อใหม่'
                    : 'ออฟไลน์'
              }
            />
          </div>
        </header>

        {/* Connection banner */}
        {connStatus !== 'online' && (
          <div
            role="status"
            className="px-4 py-2 bg-[var(--ml-warning-soft)] text-[var(--ml-warning)] text-xs font-semibold flex items-center gap-2"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {connStatus === 'offline'
                ? 'ออฟไลน์ — ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต'
                : 'กำลังเชื่อมต่อใหม่…'}
            </span>
          </div>
        )}

        {/* Name chip row */}
        {identity && (
          <div className="h-10 shrink-0 px-4 flex items-center justify-between border-b border-[var(--ml-divider)]/60 bg-[var(--ml-canvas)]/60">
            <button
              type="button"
              onClick={() => setRenameDialogOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ml-ink-2)] hover:text-[var(--ml-primary)] cursor-pointer py-1"
            >
              <User className="w-3.5 h-3.5 text-[var(--ml-primary)]" aria-hidden="true" />
              <span className="truncate max-w-[200px] text-[var(--ml-ink)]">{identity.name}</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--ml-primary)]">เปลี่ยนชื่อ</span>
            </button>
          </div>
        )}

        {/* Main Screen Content */}
        <main className="flex-1 flex flex-col p-4 sm:p-5">
          {loadingRoom && !room ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--ml-muted)]">
              กำลังเข้าสู่ห้อง {activeCode}…
            </div>
          ) : !identity ? (
            <div className="rounded-2xl bg-[var(--ml-canvas)] p-6 shadow-[var(--shadow-1)] animate-mobile-enter my-auto">
              <NameForm
                initialName={getSavedName()}
                submitting={joining}
                externalError={joinError}
                requireLeaderboardNotice={Boolean(room?.hasLeaderboard)}
                roomCode={activeCode}
                onSubmitName={(name) => void handleJoinWithName(name)}
              />
            </div>
          ) : !room || !room.isLive || !room.slide ? (
            <WaitingView />
          ) : 'quizPhase' in room.slide && room.slide.quizPhase === 'lobby' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 space-y-6 animate-mobile-enter">
              <PlayerAvatar
                seed={identity.name || identity.participantId}
                size={104}
                className="shadow-[var(--shadow-2)]"
              />
              <div className="space-y-1.5">
                <h1 className="m-0 text-2xl font-bold text-[var(--ml-ink)]">
                  พร้อมแล้ว, {identity.name}!
                </h1>
                <p className="m-0 text-base text-[var(--ml-ink-2)]">
                  กำลังรอผู้บรรยายกด Start quiz…
                </p>
              </div>

              <div className="pt-2 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLobbyLikePop(true);
                    setLobbyLikeCount((c) => c + 1);
                    window.setTimeout(() => setLobbyLikePop(false), 180);
                    void api.sendReaction(activeCode, identity.token).catch(() => {});
                  }}
                  aria-label="ส่งกำลังใจ กดถูกใจ"
                  className={`w-16 h-16 rounded-full border-2 border-[var(--ml-accent)] bg-white text-[var(--ml-accent)] hover:bg-[var(--ml-danger-soft)] inline-flex items-center justify-center shadow-[var(--shadow-2)] cursor-pointer transition-transform ${
                    lobbyLikePop ? 'scale-115' : 'scale-100'
                  }`}
                >
                  <ThumbsUp className="w-7 h-7 fill-current" aria-hidden="true" />
                </button>
                <span className="text-xs text-[var(--ml-muted)] tabular-nums">
                  {lobbyLikeCount > 0 ? `ส่งถูกใจแล้ว ${lobbyLikeCount} ครั้ง 👍` : 'แตะเพื่อให้กำลังใจระหว่างรอ'}
                </span>
              </div>
            </div>
          ) : room.slide.type === 'leaderboard' ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 space-y-5">
              <div className="w-20 h-20 rounded-full bg-[#FEF3C7] text-[#D97706] flex items-center justify-center text-4xl shadow-[var(--shadow-1)]">
                🏆
              </div>
              <div className="space-y-1.5">
                <h1 className="m-0 text-2xl font-bold text-[var(--ml-ink)]">
                  กำลังประกาศผลอันดับ Leaderboard บนหน้าจอหลัก!
                </h1>
                <p className="m-0 text-sm text-[var(--ml-ink-2)]">
                  ลุ้นอันดับของคุณ ({identity.name}) บนหน้าจอใหญ่ได้เลย 🎉
                </p>
              </div>
            </div>
          ) : room.slide.votingLocked ? (
            <LockedView
              question={room.slide.question}
              participantName={identity.name}
              answerPreview={submittedState?.preview}
            />
          ) : room.slide.type === 'qa' ? (
            <QaForm
              key={room.slide.id}
              roomCode={activeCode}
              token={identity.token}
              slide={room.slide}
              qaItems={room.qaItems ?? []}
              submitting={submitting}
              error={submitError}
              onSubmitQuestion={(text) => handleSubmitAnswer({ text })}
            />
          ) : submittedState && !editingAnswer ? (
            <SubmittedView
              participantName={identity.name}
              answerPreview={submittedState.preview}
              submittedCount={submittedState.count}
              quizFeedback={submittedState.quizFeedback}
              canSubmitMore={
                (room.slide.type === 'wordcloud' &&
                  room.slide.settings.allowMultipleSubmissions &&
                  submittedState.count < room.slide.settings.maxSubmissionsPerParticipant) ||
                (room.slide.type === 'open_ended' &&
                  room.slide.settings.allowMultipleSubmissions &&
                  submittedState.count < room.slide.settings.maxSubmissionsPerParticipant)
              }
              canChangeAnswer={
                (room.slide.type === 'multiple_choice' &&
                  room.slide.settings.allowChangeAnswer) ||
                (room.slide.type === 'pin_on_image' &&
                  room.slide.settings.allowChangeAnswer)
              }
              onAction={() => {
                setSubmitError(null);
                setEditingAnswer(true);
              }}
            />
          ) : room.slide.type === 'wordcloud' ? (
            <WordCloudForm
              key={room.slide.id}
              roomCode={activeCode}
              slide={room.slide}
              submitting={submitting}
              error={submitError}
              onSubmitWords={(words) => handleSubmitAnswer({ words })}
            />
          ) : room.slide.type === 'multiple_choice' ? (
            <div className="space-y-4">
              {room.slide.settings.imageUrl && (
                <div className="rounded-2xl overflow-hidden border border-[var(--ml-divider)] bg-white p-2 shadow-[var(--shadow-1)]">
                  <img
                    src={room.slide.settings.imageUrl}
                    alt={room.slide.question || 'ภาพประกอบคำถาม'}
                    className="w-full max-h-60 object-contain rounded-xl"
                  />
                </div>
              )}
              <ChoiceCards
                key={room.slide.id}
                slide={room.slide}
                theme={room.theme}
                initialSelection={submittedState?.choiceIds}
                submitting={submitting}
                error={submitError}
                onSubmitChoices={(choiceIds) => handleSubmitAnswer({ choiceIds })}
              />
            </div>
          ) : room.slide.type === 'open_ended' ? (
            <OpenEndedForm
              key={room.slide.id}
              slide={room.slide}
              submitting={submitting}
              error={submitError}
              onSubmitText={(text) => handleSubmitAnswer({ text })}
            />
          ) : room.slide.type === 'pin_on_image' ? (
            <PinOnImageForm
              key={room.slide.id}
              slide={room.slide}
              initialPins={submittedState?.pins}
              submitting={submitting}
              error={submitError}
              onSubmitPins={(pins) => handleSubmitAnswer({ pins })}
            />
          ) : room.slide.type === 'select_answer' ? (
            <div className="space-y-4">
              {room.slide.settings.imageUrl && (
                <div className="rounded-2xl overflow-hidden border border-[var(--ml-divider)] bg-white p-2 shadow-[var(--shadow-1)]">
                  <img
                    src={room.slide.settings.imageUrl}
                    alt={room.slide.question || 'ภาพประกอบคำถาม'}
                    className="w-full max-h-60 object-contain rounded-xl"
                  />
                </div>
              )}
              <SelectAnswerForm
                key={room.slide.id}
                slide={room.slide}
                theme={room.theme}
                submitting={submitting}
                error={submitError}
                onSubmitChoices={(choiceIds) => handleSubmitAnswer({ choiceIds })}
              />
            </div>
          ) : (
            <div className="space-y-4">
              {room.slide.settings.imageUrl && (
                <div className="rounded-2xl overflow-hidden border border-[var(--ml-divider)] bg-white p-2 shadow-[var(--shadow-1)]">
                  <img
                    src={room.slide.settings.imageUrl}
                    alt={room.slide.question || 'ภาพประกอบคำถาม'}
                    className="w-full max-h-60 object-contain rounded-xl"
                  />
                </div>
              )}
              <TypeAnswerForm
                key={room.slide.id}
                slide={room.slide}
                submitting={submitting}
                error={submitError}
                onSubmitText={(text) => handleSubmitAnswer({ text })}
              />
            </div>
          )}
        </main>
      </div>

      {/* Change-name bottom sheet */}
      <NativeDialog
        open={renameDialogOpen}
        onClose={() => setRenameDialogOpen(false)}
        title="เปลี่ยนชื่อที่แสดง"
        className="sheet-dialog w-[420px]"
        bodyClassName="p-6"
      >
        <div className="mt-3">
          <NameForm
            initialName={identity?.name ?? ''}
            submitting={joining}
            submitLabel="บันทึกชื่อ"
            externalError={joinError}
            onSubmitName={(name) => void handleJoinWithName(name)}
          />
        </div>
      </NativeDialog>

      <ToastContainer toast={toast} onDismiss={() => setToast(null)} position="top" />
    </div>
  );
}
