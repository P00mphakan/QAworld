import { useState } from 'react';
import { Crown, Sparkles, Trophy, Clock } from 'lucide-react';
import type {
  LeaderboardAggregate,
  LeaderboardSettings,
  ParticipantRankingEntry,
} from '../../../shared/types.js';
import { formatCount } from '../../lib/format.js';
import { ConfettiBurst } from './ConfettiBurst.js';

const SAMPLE_ENTRIES: ParticipantRankingEntry[] = [
  {
    rank: 1,
    participantId: 's1',
    name: 'น้องภูมิ',
    engagementPct: 100,
    answeredCount: 3,
    totalSlides: 3,
    correctCount: 3,
    quizCount: 3,
    totalPoints: 4180,
    avgResponseMs: 1820,
    fastestResponseMs: 1250,
    answersBySlide: {},
  },
  {
    rank: 2,
    participantId: 's2',
    name: 'Mint Smile',
    engagementPct: 100,
    answeredCount: 3,
    totalSlides: 3,
    correctCount: 3,
    quizCount: 3,
    totalPoints: 3920,
    avgResponseMs: 2450,
    fastestResponseMs: 1700,
    answersBySlide: {},
  },
  {
    rank: 3,
    participantId: 's3',
    name: 'ต้นกล้า',
    engagementPct: 100,
    answeredCount: 3,
    totalSlides: 3,
    correctCount: 2,
    quizCount: 3,
    totalPoints: 2840,
    avgResponseMs: 3100,
    fastestResponseMs: 2100,
    answersBySlide: {},
  },
  {
    rank: 4,
    participantId: 's4',
    name: 'Ploy',
    engagementPct: 67,
    answeredCount: 2,
    totalSlides: 3,
    correctCount: 2,
    quizCount: 3,
    totalPoints: 2490,
    avgResponseMs: 3800,
    fastestResponseMs: 2900,
    answersBySlide: {},
  },
  {
    rank: 5,
    participantId: 's5',
    name: 'Jay 07',
    engagementPct: 67,
    answeredCount: 2,
    totalSlides: 3,
    correctCount: 2,
    quizCount: 3,
    totalPoints: 2210,
    avgResponseMs: 4200,
    fastestResponseMs: 3400,
    answersBySlide: {},
  },
];

interface LeaderboardViewProps {
  aggregate?: LeaderboardAggregate;
  settings: LeaderboardSettings;
  mode?: 'stage' | 'modal';
  isPresent?: boolean;
  showSample?: boolean;
}

// Display order for Top 5 podium: 4th | 2nd | 1st (tallest) | 3rd | 5th
const PODIUM_SLOT_ORDER = [3, 1, 0, 2, 4] as const;

function getPodiumPillarHeight(rank: number, isModal: boolean, compactStage: boolean): string {
  if (isModal) {
    switch (rank) {
      case 1:
        return '172px';
      case 2:
        return '136px';
      case 3:
        return '108px';
      case 4:
        return '86px';
      default:
        return '70px';
    }
  }
  const uHeights = compactStage
    ? [285, 225, 180, 145, 118]
    : [400, 315, 250, 200, 160];
  const idx = Math.max(0, Math.min(4, rank - 1));
  return `calc(${uHeights[idx]} * var(--u))`;
}

function getPodiumTheme(rank: number): {
  pillarBg: string;
  badgeBg: string;
  badgeText: string;
  ring: string;
  label: string;
} {
  switch (rank) {
    case 1:
      return {
        pillarBg: 'linear-gradient(180deg, #FBBF24 0%, #D97706 100%)',
        badgeBg: '#FEF3C7',
        badgeText: '#92400E',
        ring: '2px solid #F59E0B',
        label: '1st',
      };
    case 2:
      return {
        pillarBg: 'linear-gradient(180deg, #D1D5DB 0%, #6B7280 100%)',
        badgeBg: '#F3F4F6',
        badgeText: '#1F2937',
        ring: '2px solid #9CA3AF',
        label: '2nd',
      };
    case 3:
      return {
        pillarBg: 'linear-gradient(180deg, #FDBA74 0%, #C2410C 100%)',
        badgeBg: '#FFEDD5',
        badgeText: '#9A3412',
        ring: '2px solid #FB923C',
        label: '3rd',
      };
    case 4:
      return {
        pillarBg: 'linear-gradient(180deg, #818CF8 0%, #4353D6 100%)',
        badgeBg: '#ECEEFE',
        badgeText: '#4353D6',
        ring: '1px solid #818CF8',
        label: '4th',
      };
    default:
      return {
        pillarBg: 'linear-gradient(180deg, #5EEAD4 0%, #0F7F72 100%)',
        badgeBg: '#E6F7F5',
        badgeText: '#0F7F72',
        ring: '1px solid #5EEAD4',
        label: '5th',
      };
  }
}

function formatSpeedSec(ms: number | null): string {
  if (ms === null) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

export function LeaderboardView({
  aggregate,
  settings,
  mode = 'stage',
  isPresent = false,
  showSample = false,
}: LeaderboardViewProps) {
  const [burstKey, setBurstKey] = useState(1);

  const realEntries = aggregate?.entries ?? [];
  const useSample = showSample && realEntries.length === 0;
  const entries = useSample ? SAMPLE_ENTRIES : realEntries;

  const top5 = entries.slice(0, 5);
  const restEntries = entries.slice(5);
  const isModal = mode === 'modal';

  // Build ordered podium slots for however many participants exist (1..5)
  const podiumSlots = PODIUM_SLOT_ORDER.filter((idx) => idx < top5.length).map(
    (idx) => top5[idx]!,
  );

  if (!useSample && entries.length === 0) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center text-center gap-3">
        <Trophy
          className="opacity-40"
          style={{
            width: isModal ? 56 : 'calc(84 * var(--u))',
            height: isModal ? 56 : 'calc(84 * var(--u))',
            color: 'var(--stage-ink-2, var(--ml-muted))',
          }}
          aria-hidden="true"
        />
        <p
          className="m-0 font-medium"
          style={{
            fontSize: isModal ? '16px' : 'calc(34 * var(--u))',
            color: 'var(--stage-ink-2, var(--ml-muted))',
          }}
        >
          ยังไม่มีคะแนนผู้เล่นในเซสชันนี้
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full flex flex-col min-h-0">
      {settings.celebrateConfetti && (isPresent || isModal) && !useSample && (
        <ConfettiBurst triggerKey={burstKey} />
      )}

      {/* Replay confetti button (present or modal) */}
      {settings.celebrateConfetti && (isPresent || isModal) && !useSample && (
        <div className="flex justify-end shrink-0 mb-2 z-30">
          <button
            type="button"
            onClick={() => setBurstKey((k) => k + 1)}
            className="inline-flex items-center gap-1.5 rounded-full font-semibold cursor-pointer transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--ml-primary-soft)',
              color: 'var(--ml-primary)',
              fontSize: isModal ? '12px' : 'calc(20 * var(--u))',
              padding: isModal ? '6px 12px' : 'calc(6 * var(--u)) calc(16 * var(--u))',
            }}
          >
            <Sparkles
              style={{
                width: isModal ? 14 : 'calc(18 * var(--u))',
                height: isModal ? 14 : 'calc(18 * var(--u))',
              }}
              aria-hidden="true"
            />
            <span>ฉลองอีกครั้ง</span>
          </button>
        </div>
      )}

      {/* Top 5 Awards Podium Stage */}
      <div
        className="shrink-0 flex items-end justify-center w-full"
        style={{
          paddingTop: isModal ? '8px' : 'calc(12 * var(--u))',
          gap: isModal ? '10px' : 'calc(20 * var(--u))',
          opacity: useSample ? 0.72 : 1,
        }}
        aria-hidden={useSample ? 'true' : undefined}
      >
        {podiumSlots.map((entry) => {
          const themeStyle = getPodiumTheme(entry.rank);
          const compactStage = settings.showAllParticipants && restEntries.length > 0;
          const pillarHeight = getPodiumPillarHeight(entry.rank, isModal, compactStage);
          const isFirst = entry.rank === 1;

          return (
            <div
              key={entry.participantId}
              className="flex flex-col items-center justify-end min-w-0"
              style={{
                flex: '1 1 0',
                maxWidth: isModal ? '136px' : 'calc(280 * var(--u))',
              }}
            >
              {/* Name + Points Card floating above column */}
              <div
                className="w-full text-center flex flex-col items-center"
                style={{
                  marginBottom: isModal ? '6px' : 'calc(10 * var(--u))',
                  gap: isModal ? '2px' : 'calc(4 * var(--u))',
                }}
              >
                {isFirst && (
                  <Crown
                    style={{
                      width: isModal ? 24 : 'calc(42 * var(--u))',
                      height: isModal ? 24 : 'calc(42 * var(--u))',
                      color: '#F59E0B',
                      fill: '#FDE68A',
                    }}
                    aria-hidden="true"
                  />
                )}
                <div
                  className="font-bold truncate w-full px-1"
                  title={entry.name}
                  style={{
                    fontSize: isModal ? '13px' : isFirst ? 'calc(30 * var(--u))' : 'calc(25 * var(--u))',
                    lineHeight: 1.35,
                    color: isModal ? 'var(--ml-ink)' : 'var(--stage-ink)',
                  }}
                >
                  {entry.name}
                </div>
                <div
                  className="font-extrabold tabular-nums"
                  style={{
                    fontSize: isModal ? '12px' : 'calc(22 * var(--u))',
                    color: isModal ? 'var(--ml-primary)' : 'var(--stage-accent)',
                  }}
                >
                  {formatCount(entry.totalPoints)} pts
                </div>
              </div>

              {/* Rising Podium Pillar */}
              <div
                className="w-full shrink-0 flex flex-col items-center justify-between text-white shadow-[var(--shadow-2)] transition-all duration-500"
                style={{
                  height: pillarHeight,
                  background: themeStyle.pillarBg,
                  border: themeStyle.ring,
                  borderRadius: isModal ? '12px 12px 0 0' : 'calc(18 * var(--u)) calc(18 * var(--u)) 0 0',
                  padding: isModal ? '8px 6px' : 'calc(14 * var(--u)) calc(12 * var(--u))',
                }}
              >
                <span
                  className="rounded-full font-extrabold tabular-nums"
                  style={{
                    backgroundColor: themeStyle.badgeBg,
                    color: themeStyle.badgeText,
                    fontSize: isModal ? '12px' : 'calc(22 * var(--u))',
                    padding: isModal ? '2px 10px' : 'calc(4 * var(--u)) calc(16 * var(--u))',
                  }}
                >
                  {themeStyle.label}
                </span>

                <div
                  className="text-center tabular-nums opacity-95"
                  style={{ fontSize: isModal ? '11px' : 'calc(18 * var(--u))', lineHeight: 1.35 }}
                >
                  {entry.quizCount > 0 && (
                    <div className="font-semibold">
                      ถูก {entry.correctCount}/{entry.quizCount}
                    </div>
                  )}
                  <div className="inline-flex items-center gap-1 opacity-90">
                    <Clock
                      style={{
                        width: isModal ? 11 : 'calc(15 * var(--u))',
                        height: isModal ? 11 : 'calc(15 * var(--u))',
                      }}
                      aria-hidden="true"
                    />
                    {formatSpeedSec(entry.avgResponseMs)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Scrollable Full Roster (#6..#N, or all if modal/list) */}
      {settings.showAllParticipants && restEntries.length > 0 && (
        <div
          className="flex-1 min-h-0 overflow-y-auto rounded-2xl border mt-3"
          style={{
            backgroundColor: isModal ? '#FFFFFF' : 'var(--stage-surface)',
            borderColor: isModal ? 'var(--ml-divider)' : 'var(--stage-border)',
            padding: isModal ? '6px' : 'calc(10 * var(--u))',
          }}
        >
          <div className="divide-y divide-[var(--ml-divider)]/60">
            {restEntries.map((row) => (
              <div
                key={row.participantId}
                className="flex items-center justify-between gap-3"
                style={{
                  padding: isModal ? '8px 10px' : 'calc(10 * var(--u)) calc(16 * var(--u))',
                  fontSize: isModal ? '13px' : 'calc(22 * var(--u))',
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="font-bold tabular-nums shrink-0"
                    style={{
                      width: isModal ? '30px' : 'calc(48 * var(--u))',
                      color: isModal ? 'var(--ml-muted)' : 'var(--stage-ink-2)',
                    }}
                  >
                    #{row.rank}
                  </span>
                  <span
                    className="font-semibold truncate"
                    style={{ color: isModal ? 'var(--ml-ink)' : 'var(--stage-ink)' }}
                  >
                    {row.name}
                  </span>
                </div>

                <div
                  className="flex items-center shrink-0 tabular-nums"
                  style={{ gap: isModal ? '14px' : 'calc(24 * var(--u))' }}
                >
                  {row.quizCount > 0 && (
                    <span style={{ color: isModal ? 'var(--ml-muted)' : 'var(--stage-ink-2)' }}>
                      ถูก {row.correctCount}/{row.quizCount}
                    </span>
                  )}
                  <span style={{ color: isModal ? 'var(--ml-muted)' : 'var(--stage-ink-2)' }}>
                    {formatSpeedSec(row.avgResponseMs)}
                  </span>
                  <span
                    className="font-bold text-right"
                    style={{
                      minWidth: isModal ? '68px' : 'calc(110 * var(--u))',
                      color: isModal ? 'var(--ml-primary)' : 'var(--stage-accent)',
                    }}
                  >
                    {formatCount(row.totalPoints)} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {useSample && (
        <div
          className="absolute right-0 bottom-0 rounded-full font-semibold pointer-events-none"
          style={{
            backgroundColor: 'var(--stage-track)',
            color: 'var(--stage-ink-2)',
            fontSize: 'calc(20 * var(--u))',
            padding: 'calc(6 * var(--u)) calc(18 * var(--u))',
          }}
        >
          ตัวอย่าง · Sample
        </div>
      )}
    </div>
  );
}
