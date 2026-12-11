import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ThumbsUp, Users } from 'lucide-react';
import { formatRoomCode } from '../../../shared/roomCode.js';
import type { LobbyPlayer, RoomCode, ThemeId } from '../../../shared/types.js';
import { formatCount } from '../../lib/format.js';
import { BrandLogo } from '../ui/BrandLogo.js';
import { PlayerAvatar } from '../ui/PlayerAvatar.js';
import { QrSvg } from './QrSvg.js';

interface FloatingBubble {
  id: number;
  leftPct: number;
}

interface WaitingForPlayersViewProps {
  questionIndex: number;
  totalQuestions: number;
  roomCode: RoomCode;
  joinUrl: string;
  joinHostLabel: string;
  theme: ThemeId;
  lobbyPlayers: LobbyPlayer[];
  totalParticipants: number;
  reactionCount: number;
  onStartQuiz: () => void;
  onOpenQrModal: () => void;
}

export function WaitingForPlayersView({
  questionIndex,
  totalQuestions,
  roomCode,
  joinUrl,
  joinHostLabel,
  theme,
  lobbyPlayers,
  totalParticipants,
  reactionCount,
  onStartQuiz,
  onOpenQrModal,
}: WaitingForPlayersViewProps) {
  const [bubbles, setBubbles] = useState<FloatingBubble[]>([]);
  const prevReactionRef = useRef(reactionCount);
  const nextBubbleIdRef = useRef(1);

  useEffect(() => {
    const diff = reactionCount - prevReactionRef.current;
    prevReactionRef.current = reactionCount;
    if (diff <= 0) return;

    const spawnCount = Math.min(8, diff);
    const created: FloatingBubble[] = Array.from({ length: spawnCount }, (_, i) => ({
      id: nextBubbleIdRef.current++,
      leftPct: 18 + Math.round(((i * 17 + Math.random() * 64) % 64)),
    }));
    setBubbles((curr) => [...curr.slice(-24), ...created]);

    const timer = window.setTimeout(() => {
      const ids = new Set(created.map((b) => b.id));
      setBubbles((curr) => curr.filter((b) => !ids.has(b.id)));
    }, 2300);
    return () => window.clearTimeout(timer);
  }, [reactionCount]);

  const playerCount = Math.max(lobbyPlayers.length, totalParticipants);

  return (
    <div
      data-theme={theme}
      className="slide-stage w-full h-full flex flex-col relative"
      style={{
        padding: 'calc(44 * var(--u)) calc(56 * var(--u))',
      }}
    >
      {/* Top Row: Question X of Y + BrandLogo top-right */}
      <div className="shrink-0 flex items-center justify-between relative">
        <div style={{ width: 'calc(180 * var(--u))' }} aria-hidden="true" />
        <div
          className="text-center font-normal"
          style={{
            fontSize: 'calc(44 * var(--u))',
            lineHeight: 1.3,
            color: 'var(--stage-ink)',
            fontFamily: 'var(--font-num)',
          }}
        >
          Question <span className="font-bold">{questionIndex + 1}</span> of{' '}
          <span className="font-bold">{Math.max(1, totalQuestions)}</span>
        </div>
        <div style={{ width: 'calc(180 * var(--u))' }} className="flex justify-end">
          <BrandLogo size="calc(40 * var(--u))" stageThemed />
        </div>
      </div>

      {/* Main Content + Right QR Rail */}
      <div
        className="flex-1 min-h-0 flex items-stretch"
        style={{
          marginTop: 'calc(32 * var(--u))',
          gap: 'calc(48 * var(--u))',
        }}
      >
        {/* Left/Center Lobby Area */}
        <div className="flex-1 min-w-0 flex flex-col items-center justify-center relative">
          {/* Counters bar */}
          <div
            className="flex items-center justify-center flex-wrap"
            style={{ gap: 'calc(16 * var(--u))', marginBottom: 'calc(28 * var(--u))' }}
          >
            <div
              className="inline-flex items-center rounded-full font-bold tabular-nums"
              style={{
                backgroundColor: 'var(--ml-primary-soft)',
                color: 'var(--ml-primary)',
                fontSize: 'calc(24 * var(--u))',
                padding: 'calc(8 * var(--u)) calc(22 * var(--u))',
                gap: 'calc(10 * var(--u))',
              }}
            >
              <Users style={{ width: 'calc(24 * var(--u))', height: 'calc(24 * var(--u))' }} aria-hidden="true" />
              <span>{formatCount(playerCount)} ผู้ร่วมเล่น</span>
            </div>

            {reactionCount > 0 && (
              <div
                className="inline-flex items-center rounded-full font-bold tabular-nums"
                style={{
                  backgroundColor: 'var(--ml-danger-soft)',
                  color: 'var(--ml-accent)',
                  fontSize: 'calc(24 * var(--u))',
                  padding: 'calc(8 * var(--u)) calc(20 * var(--u))',
                  gap: 'calc(8 * var(--u))',
                }}
              >
                <ThumbsUp style={{ width: 'calc(22 * var(--u))', height: 'calc(22 * var(--u))' }} aria-hidden="true" />
                <span>{formatCount(reactionCount)}</span>
              </div>
            )}
          </div>

          {lobbyPlayers.length === 0 ? (
            <div className="text-center space-y-2 animate-ml-pulse-soft">
              <div
                className="font-bold"
                style={{ fontSize: 'calc(36 * var(--u))', color: 'var(--stage-ink)' }}
              >
                Waiting for players…
              </div>
              <div
                style={{ fontSize: 'calc(26 * var(--u))', color: 'var(--stage-ink-2)' }}
              >
                กำลังรอผู้เข้าร่วมสแกน QR และตั้งชื่อ
              </div>
            </div>
          ) : (
            <div
              className="w-full max-h-[calc(580*var(--u))] overflow-y-auto flex flex-wrap items-center justify-center content-center"
              style={{ gap: 'calc(14 * var(--u))', padding: 'calc(8 * var(--u))' }}
            >
              {lobbyPlayers.map((p) => (
                <div
                  key={p.id}
                  className="inline-flex items-center rounded-full animate-ml-feed-in"
                  style={{
                    backgroundColor: 'var(--stage-surface)',
                    border: '1px solid var(--stage-border)',
                    boxShadow: 'var(--stage-shadow-item)',
                    padding: 'calc(8 * var(--u)) calc(18 * var(--u)) calc(8 * var(--u)) calc(10 * var(--u))',
                    gap: 'calc(10 * var(--u))',
                  }}
                >
                  <PlayerAvatar seed={p.name || p.id} size="calc(44 * var(--u))" />
                  <span
                    className="font-semibold truncate"
                    style={{
                      fontSize: 'calc(24 * var(--u))',
                      maxWidth: 'calc(240 * var(--u))',
                      color: 'var(--stage-ink)',
                    }}
                  >
                    {p.name}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Floating 👍 Reaction Bubbles */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {bubbles.map((b) => (
              <div
                key={b.id}
                className="animate-ml-float-like absolute bottom-12 inline-flex items-center justify-center rounded-full bg-white shadow-[var(--shadow-2)] border border-[var(--ml-accent)]/30"
                style={{
                  left: `${b.leftPct}%`,
                  width: 'calc(58 * var(--u))',
                  height: 'calc(58 * var(--u))',
                  color: 'var(--ml-accent)',
                }}
              >
                <ThumbsUp
                  style={{ width: 'calc(28 * var(--u))', height: 'calc(28 * var(--u))' }}
                  className="fill-current"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Right QR Rail (matching Mentimeter Screenshot 1) */}
        <div
          className="shrink-0 flex flex-col justify-center"
          style={{ width: 'calc(380 * var(--u))', gap: 'calc(16 * var(--u))' }}
        >
          <button
            type="button"
            onClick={onOpenQrModal}
            aria-label="ขยาย QR Code เต็มหน้าจอ"
            className="w-full text-center transition-transform duration-150 hover:-translate-y-0.5 cursor-pointer border-0"
            style={{
              backgroundColor: 'var(--stage-track)',
              borderRadius: 'calc(22 * var(--u))',
              padding: 'calc(28 * var(--u))',
              border: '1px solid var(--stage-border)',
            }}
          >
            <div
              className="mx-auto bg-white overflow-hidden"
              style={{
                width: 'calc(290 * var(--u))',
                height: 'calc(290 * var(--u))',
                borderRadius: 'calc(14 * var(--u))',
                padding: 'calc(12 * var(--u))',
              }}
            >
              <QrSvg value={joinUrl} className="w-full h-full" />
            </div>

            <div
              className="font-medium truncate"
              style={{
                fontSize: 'calc(26 * var(--u))',
                color: 'var(--stage-ink-2)',
                marginTop: 'calc(20 * var(--u))',
              }}
            >
              {joinHostLabel}/join
            </div>
            <div
              className="font-extrabold tabular-nums"
              style={{
                fontSize: 'calc(40 * var(--u))',
                lineHeight: 1.25,
                color: 'var(--stage-ink)',
                letterSpacing: '0.06em',
                fontFamily: 'var(--font-num)',
                marginTop: 'calc(4 * var(--u))',
              }}
            >
              {formatRoomCode(roomCode)}
            </div>
          </button>

          <div
            className="w-full text-center font-medium tabular-nums"
            style={{
              backgroundColor: 'var(--stage-track)',
              color: 'var(--stage-ink-2)',
              borderRadius: 'calc(16 * var(--u))',
              padding: 'calc(18 * var(--u)) calc(20 * var(--u))',
              fontSize: 'calc(24 * var(--u))',
            }}
          >
            {playerCount === 0
              ? 'Waiting for participants'
              : `${formatCount(playerCount)} participants ready`}
          </div>
        </div>
      </div>

      {/* Bottom-left prominent Start quiz pill button */}
      <div className="shrink-0 flex items-center justify-between" style={{ marginTop: 'calc(16 * var(--u))' }}>
        <button
          type="button"
          onClick={onStartQuiz}
          className="inline-flex items-center rounded-full font-bold cursor-pointer transition-transform hover:scale-[1.02] active:scale-[0.99] shadow-[var(--shadow-2)]"
          style={{
            backgroundColor: '#101834',
            color: '#FFFFFF',
            fontSize: 'calc(26 * var(--u))',
            padding: 'calc(14 * var(--u)) calc(32 * var(--u))',
            gap: 'calc(12 * var(--u))',
          }}
        >
          <ArrowRight style={{ width: 'calc(26 * var(--u))', height: 'calc(26 * var(--u))' }} aria-hidden="true" />
          <span>Start quiz</span>
          <span className="opacity-75 font-medium" style={{ fontSize: 'calc(22 * var(--u))' }}>
            (เริ่มคำถาม)
          </span>
        </button>
      </div>
    </div>
  );
}
