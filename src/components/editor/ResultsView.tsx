import { useCallback, useEffect, useState } from 'react';
import {
  Trophy,
  Users,
  BarChart3,
  Check,
  X,
  Download,
  Clock,
  Sparkles,
  FileDown,
} from 'lucide-react';
import type {
  Deck,
  DeckResultsSummaryResponse,
  MultipleChoiceAggregate,
  MultipleChoiceSlide,
  OpenEndedAggregate,
  PinOnImageAggregate,
  QaAggregate,
  SelectAnswerAggregate,
  SelectAnswerSlide,
  SlideType,
  TypeAnswerAggregate,
  WordCloudAggregate,
} from '../../../shared/types.js';
import { api } from '../../lib/api.js';
import { formatCount, formatPercent } from '../../lib/format.js';
import { getMcBarColor } from '../../wordcloud/palette.js';

interface ResultsViewProps {
  deck: Deck;
  liveVersion: number;
  summary: DeckResultsSummaryResponse | null;
  onSummaryLoaded: (summary: DeckResultsSummaryResponse) => void;
  onOpenExport: () => void;
}

type ResultsSubTab = 'highlight' | 'questions' | 'participants';

const SLIDE_TYPE_LABEL: Record<SlideType, string> = {
  wordcloud: 'Word Cloud',
  multiple_choice: 'Multiple Choice',
  open_ended: 'Open Ended',
  qa: 'Q&A',
  pin_on_image: 'Pin on Image',
  select_answer: 'Select Answer',
  type_answer: 'Type Answer',
  leaderboard: 'Leaderboard',
};

function formatSpeed(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  return `${(ms / 1000).toFixed(2)}s`;
}

function getInitials(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '?';
  return Array.from(trimmed).slice(0, 2).join('').toUpperCase();
}

export function ResultsView({
  deck,
  liveVersion,
  summary,
  onSummaryLoaded,
  onOpenExport,
}: ResultsViewProps) {
  const [subTab, setSubTab] = useState<ResultsSubTab>('highlight');
  const [loading, setLoading] = useState(false);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getResultsSummary(deck.id);
      onSummaryLoaded(res);
    } catch {
      // keep previous summary
    } finally {
      setLoading(false);
    }
  }, [deck.id, onSummaryLoaded]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, liveVersion, deck.version]);

  const data = summary;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[var(--ml-workspace)] p-4 md:p-6 lg:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Sub-navigation header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="มุมมองผลลัพธ์"
            className="inline-flex items-center gap-1 p-1 rounded-full bg-white shadow-[var(--shadow-1)]"
          >
            {(
              [
                { id: 'highlight', label: 'Highlight & Ranking' },
                { id: 'questions', label: 'Questions' },
                { id: 'participants', label: 'Participants' },
              ] as const
            ).map((t) => {
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSubTab(t.id)}
                  className={`h-9 px-4 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--ml-primary)] text-white'
                      : 'text-[var(--ml-ink-2)] hover:text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenExport}
            className="h-9 px-4 rounded-full bg-white border border-[var(--ml-divider)] shadow-[var(--shadow-1)] text-sm font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] inline-flex items-center gap-2 cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-[var(--ml-primary)]" aria-hidden="true" />
            Export results (PDF / CSV)
          </button>
        </div>

        {loading && !data ? (
          <div className="rounded-2xl bg-white p-12 text-center text-sm text-[var(--ml-muted)] shadow-[var(--shadow-1)]">
            กำลังสรุปผลลัพธ์…
          </div>
        ) : !data ? (
          <div className="rounded-2xl bg-white p-12 text-center text-sm text-[var(--ml-muted)] shadow-[var(--shadow-1)]">
            ยังไม่มีข้อมูลผลลัพธ์
          </div>
        ) : subTab === 'highlight' ? (
          <div className="space-y-6">
            {/* KPI cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-white p-5 shadow-[var(--shadow-1)]">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ml-muted)]">
                  <span>ผู้เข้าร่วม · Participants</span>
                  <Users className="w-4 h-4 text-[var(--ml-primary)]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-bold tabular-nums text-[var(--ml-ink)]">
                  {formatCount(data.totalParticipants)}
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-[var(--shadow-1)]">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ml-muted)]">
                  <span>การมีส่วนร่วมเฉลี่ย · Avg Engagement</span>
                  <Sparkles className="w-4 h-4 text-[var(--ml-success)]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-bold tabular-nums text-[var(--ml-ink)]">
                  {Math.round(data.avgEngagementPct)}%
                </div>
              </div>

              <div className="rounded-2xl bg-white p-5 shadow-[var(--shadow-1)]">
                <div className="flex items-center justify-between text-xs font-semibold text-[var(--ml-muted)]">
                  <span>คำถามทั้งหมด · Questions</span>
                  <BarChart3 className="w-4 h-4 text-[var(--ml-accent)]" aria-hidden="true" />
                </div>
                <div className="mt-2 text-3xl font-bold tabular-nums text-[var(--ml-ink)]">
                  {formatCount(data.questions.length)}
                </div>
              </div>
            </div>

            {/* Speed & Correctness Leaderboard */}
            <section className="rounded-2xl bg-white p-6 shadow-[var(--shadow-1)] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="m-0 text-lg font-bold text-[var(--ml-ink)] flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#D97706]" aria-hidden="true" />
                    Speed &amp; Correctness Leaderboard
                  </h2>
                  <p className="m-0 text-xs text-[var(--ml-muted)] mt-0.5">
                    เรียงตามคะแนนรวม ความถูกต้อง และความเร็วในการตอบ
                  </p>
                </div>
              </div>

              {data.leaderboard.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--ml-muted)]">
                  ยังไม่มีผู้เข้าร่วมตอบคำถามในเซสชันนี้
                </div>
              ) : (
                <>
                  {/* Top 3 Podium */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {data.leaderboard.slice(0, 3).map((entry) => {
                      const medal =
                        entry.rank === 1
                          ? { bg: 'bg-[#FEF3C7]', border: 'border-[#F59E0B]', badge: 'bg-[#D97706] text-white', label: '#1' }
                          : entry.rank === 2
                            ? { bg: 'bg-[#F3F4F6]', border: 'border-[#9CA3AF]', badge: 'bg-[#6B7280] text-white', label: '#2' }
                            : { bg: 'bg-[#FFEDD5]', border: 'border-[#FB923C]', badge: 'bg-[#C2410C] text-white', label: '#3' };
                      return (
                        <div
                          key={entry.participantId}
                          className={`rounded-xl border ${medal.border} ${medal.bg}/50 p-4 flex flex-col justify-between gap-3`}
                        >
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-8 h-8 rounded-full font-bold text-sm inline-flex items-center justify-center shrink-0 tabular-nums ${medal.badge}`}
                            >
                              {medal.label}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-base text-[var(--ml-ink)] truncate">
                                {entry.name}
                              </div>
                              <div className="text-xs text-[var(--ml-ink-2)] tabular-nums">
                                ถูก {entry.correctCount}/{entry.quizCount} ข้อ · มีส่วนร่วม{' '}
                                {Math.round(entry.engagementPct)}%
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center justify-between pt-2 border-t border-black/10 text-xs tabular-nums">
                            <span className="font-bold text-base text-[var(--ml-primary)]">
                              {formatCount(entry.totalPoints)} pts
                            </span>
                            <span className="inline-flex items-center gap-1 text-[var(--ml-ink-2)]">
                              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                              เฉลี่ย {formatSpeed(entry.avgResponseMs)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Full Ranking Table */}
                  <div className="overflow-x-auto border border-[var(--ml-divider)] rounded-xl">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-[var(--ml-workspace)] text-left text-xs font-semibold text-[var(--ml-ink-2)]">
                          <th className="py-2.5 px-3">อันดับ</th>
                          <th className="py-2.5 px-3">ชื่อผู้เข้าร่วม</th>
                          <th className="py-2.5 px-3 text-right">คะแนน</th>
                          <th className="py-2.5 px-3 text-right">ตอบถูก</th>
                          <th className="py-2.5 px-3 text-right">ความเร็วเฉลี่ย</th>
                          <th className="py-2.5 px-3 text-right">เร็วสุด</th>
                          <th className="py-2.5 px-3 text-right">การมีส่วนร่วม</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--ml-divider)]">
                        {data.leaderboard.map((row) => (
                          <tr key={row.participantId} className="hover:bg-[var(--ml-surface-hover)]/45">
                            <td className="py-2.5 px-3 font-bold tabular-nums text-[var(--ml-ink)]">
                              #{row.rank}
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-[var(--ml-ink)]">
                              {row.name}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold tabular-nums text-[var(--ml-primary)]">
                              {formatCount(row.totalPoints)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[var(--ml-ink-2)]">
                              {row.quizCount > 0 ? `${row.correctCount}/${row.quizCount}` : '—'}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[var(--ml-ink-2)]">
                              {formatSpeed(row.avgResponseMs)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[var(--ml-ink-2)]">
                              {formatSpeed(row.fastestResponseMs)}
                            </td>
                            <td className="py-2.5 px-3 text-right tabular-nums text-[var(--ml-ink-2)]">
                              {Math.round(row.engagementPct)}% ({row.answeredCount}/{row.totalSlides})
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </div>
        ) : subTab === 'questions' ? (
          <div className="space-y-4">
            {data.questions
              .filter((q) => q.type !== 'leaderboard')
              .map((q) => {
              const slide = deck.slides.find((s) => s.id === q.slideId);
              const mcAgg =
                q.aggregate.type === 'multiple_choice' || q.aggregate.type === 'select_answer'
                  ? (q.aggregate as MultipleChoiceAggregate | SelectAnswerAggregate)
                  : null;
              const wcAgg =
                q.aggregate.type === 'wordcloud'
                  ? (q.aggregate as WordCloudAggregate)
                  : null;
              const oeAgg =
                q.aggregate.type === 'open_ended'
                  ? (q.aggregate as OpenEndedAggregate)
                  : null;
              const qaAgg =
                q.aggregate.type === 'qa' ? (q.aggregate as QaAggregate) : null;
              const pinAgg =
                q.aggregate.type === 'pin_on_image'
                  ? (q.aggregate as PinOnImageAggregate)
                  : null;
              const taAgg =
                q.aggregate.type === 'type_answer'
                  ? (q.aggregate as TypeAnswerAggregate)
                  : null;

              return (
                <article
                  key={q.slideId}
                  className="rounded-2xl bg-white p-5 md:p-6 shadow-[var(--shadow-1)] space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2 py-0.5 rounded-full bg-[var(--ml-workspace)] font-semibold text-[var(--ml-ink-2)]">
                          คำถาม {q.index + 1} · {SLIDE_TYPE_LABEL[q.type]}
                        </span>
                        <span className="text-[var(--ml-muted)] tabular-nums">
                          ผู้ตอบ {formatCount(q.respondentCount)} / {formatCount(q.totalParticipants)} คน
                        </span>
                        {q.hasCorrectAnswer && q.correctRatePct !== null && (
                          <span className="px-2 py-0.5 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] font-semibold tabular-nums">
                            ตอบถูก {Math.round(q.correctRatePct)}%
                          </span>
                        )}
                      </div>
                      <h3 className="m-0 text-base md:text-lg font-bold text-[var(--ml-ink)] leading-[1.4]">
                        {q.question}
                      </h3>
                    </div>

                    <a
                      href={api.exportCsvUrl(deck.id, 'responses', q.slideId)}
                      download
                      className="h-8 px-3 rounded-full border border-[var(--ml-divider)] text-xs font-semibold text-[var(--ml-ink)] hover:bg-[var(--ml-surface-hover)] inline-flex items-center gap-1.5 no-underline shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      CSV คำถามนี้
                    </a>
                  </div>

                  {(q.type === 'multiple_choice' || q.type === 'select_answer') &&
                    (slide?.type === 'multiple_choice' || slide?.type === 'select_answer') &&
                    mcAgg && (
                    <div className="space-y-2.5">
                      {(slide as MultipleChoiceSlide | SelectAnswerSlide).options.map((opt, idx) => {
                        const count = mcAgg.counts[opt.id] ?? 0;
                        const denom = Math.max(1, mcAgg.respondents || mcAgg.totalSelections);
                        const pct = mcAgg.totalSelections > 0 ? (count / denom) * 100 : 0;
                        const barColor = getMcBarColor('light', idx, { customColor: opt.color });
                        return (
                          <div key={opt.id} className="space-y-1">
                            <div className="flex items-center justify-between text-sm gap-2">
                              <span className="flex items-center gap-1.5 font-medium text-[var(--ml-ink)] min-w-0">
                                {opt.isCorrect && (
                                  <span
                                    title="เฉลย"
                                    className="w-5 h-5 rounded-full bg-[var(--ml-success-soft)] text-[var(--ml-success)] inline-flex items-center justify-center shrink-0"
                                  >
                                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  </span>
                                )}
                                <span className="truncate">{opt.label}</span>
                              </span>
                              <span className="tabular-nums text-xs font-semibold text-[var(--ml-ink-2)] shrink-0">
                                {formatCount(count)} ({formatPercent(count, denom)})
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-[var(--ml-workspace)] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all duration-500"
                                style={{
                                  width: `${Math.min(100, pct)}%`,
                                  backgroundColor: opt.isCorrect ? 'var(--ml-success)' : barColor,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {q.type === 'wordcloud' && wcAgg && (
                    <div>
                      {wcAgg.top.length === 0 ? (
                        <p className="m-0 text-xs text-[var(--ml-muted)]">ยังไม่มีคำตอบ</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {wcAgg.top.slice(0, 30).map((w) => (
                            <span
                              key={w.key}
                              className="px-3 py-1 rounded-full bg-[var(--ml-workspace)] text-xs font-medium text-[var(--ml-ink)]"
                            >
                              {w.text}{' '}
                              <span className="font-bold text-[var(--ml-primary)] tabular-nums">
                                {w.count}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {q.type === 'open_ended' && oeAgg && (
                    <div className="space-y-2">
                      {oeAgg.items.length === 0 ? (
                        <p className="m-0 text-xs text-[var(--ml-muted)]">ยังไม่มีคำตอบ</p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {oeAgg.items.slice(0, 12).map((item) => (
                            <div
                              key={item.submissionId}
                              className="rounded-xl bg-[var(--ml-workspace)] px-3 py-2 text-xs"
                            >
                              <div className="text-[var(--ml-ink)] break-words">{item.text}</div>
                              <div className="text-[var(--ml-muted)] mt-0.5">— {item.participantName}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {q.type === 'qa' && qaAgg && (
                    <div className="space-y-2">
                      {qaAgg.items.length === 0 ? (
                        <p className="m-0 text-xs text-[var(--ml-muted)]">ยังไม่มีคำถาม</p>
                      ) : (
                        qaAgg.items.slice(0, 12).map((item) => (
                          <div
                            key={item.submissionId}
                            className="rounded-xl bg-[var(--ml-workspace)] px-3 py-2 text-xs flex items-center justify-between gap-2"
                          >
                            <span className="text-[var(--ml-ink)] break-words">
                              {item.text}{' '}
                              <span className="text-[var(--ml-muted)]">— {item.participantName}</span>
                            </span>
                            <span className="font-bold text-[var(--ml-primary)] tabular-nums shrink-0">
                              👍 {item.upvotes} {item.answered ? '· ✓ ตอบแล้ว' : ''}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {q.type === 'pin_on_image' && pinAgg && (
                    <div className="text-xs text-[var(--ml-ink-2)] tabular-nums">
                      ปักหมุดทั้งหมด {formatCount(pinAgg.totalPins)} จุด จากผู้ตอบ{' '}
                      {formatCount(pinAgg.respondents)} คน
                      {pinAgg.inZoneCount > 0 ? ` · ถูกโซน ${formatCount(pinAgg.inZoneCount)} จุด` : ''}
                    </div>
                  )}

                  {q.type === 'type_answer' && taAgg && (
                    <div>
                      {taAgg.topAnswers.length === 0 ? (
                        <p className="m-0 text-xs text-[var(--ml-muted)]">ยังไม่มีคำตอบ</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {taAgg.topAnswers.slice(0, 24).map((ans) => (
                            <span
                              key={ans.key}
                              className={`px-3 py-1 rounded-full text-xs font-medium ${
                                ans.isCorrect
                                  ? 'bg-[var(--ml-success-soft)] text-[var(--ml-success)]'
                                  : 'bg-[var(--ml-workspace)] text-[var(--ml-ink)]'
                              }`}
                            >
                              {ans.isCorrect ? '✓ ' : ''}
                              {ans.text}{' '}
                              <span className="font-bold tabular-nums">{ans.count}</span>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          /* Participants Matrix */
          <section className="rounded-2xl bg-white shadow-[var(--shadow-1)] overflow-hidden">
            {data.leaderboard.length === 0 ? (
              <div className="p-10 text-center text-sm text-[var(--ml-muted)]">
                ยังไม่มีผู้เข้าร่วมในเซสชันนี้
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-[var(--ml-workspace)] text-left text-xs font-semibold text-[var(--ml-ink-2)] border-b border-[var(--ml-divider)]">
                      <th className="py-3 px-4 sticky left-0 bg-[var(--ml-workspace)] z-10 min-w-[180px]">
                        ผู้เข้าร่วม · Participant
                      </th>
                      <th className="py-3 px-3 min-w-[140px]">Engagement</th>
                      <th className="py-3 px-3 text-right min-w-[100px]">คะแนน / ความเร็ว</th>
                      {data.questions
                        .filter((q) => q.type !== 'leaderboard')
                        .map((q) => (
                        <th key={q.slideId} className="py-3 px-3 min-w-[170px] max-w-[240px]">
                          <div className="truncate" title={q.question}>
                            Q{q.index + 1}: {q.question}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--ml-divider)]">
                    {data.leaderboard.map((p) => (
                      <tr key={p.participantId} className="hover:bg-[var(--ml-surface-hover)]/40">
                        <td className="py-3 px-4 sticky left-0 bg-white z-10 border-r border-[var(--ml-divider)]/60">
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-full bg-[var(--ml-primary-soft)] text-[var(--ml-primary)] text-xs font-bold inline-flex items-center justify-center shrink-0">
                              {getInitials(p.name)}
                            </span>
                            <span className="font-semibold text-[var(--ml-ink)] truncate max-w-[140px]">
                              {p.name}
                            </span>
                          </div>
                        </td>

                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold tabular-nums text-[var(--ml-ink)] w-9">
                              {Math.round(p.engagementPct)}%
                            </span>
                            <div className="flex items-center gap-0.5" aria-hidden="true">
                              {data.questions
                                .filter((q) => q.type !== 'leaderboard')
                                .map((q) => {
                                const answered = Boolean(p.answersBySlide[q.slideId]);
                                return (
                                  <span
                                    key={q.slideId}
                                    className={`w-2.5 h-2.5 rounded-[2px] ${
                                      answered
                                        ? 'bg-[var(--ml-primary)]'
                                        : 'bg-[var(--ml-divider)]'
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-3 text-right tabular-nums text-xs">
                          <div className="font-bold text-[var(--ml-primary)]">
                            {formatCount(p.totalPoints)} pts
                          </div>
                          <div className="text-[var(--ml-muted)]">
                            {formatSpeed(p.avgResponseMs)}
                          </div>
                        </td>

                        {data.questions
                          .filter((q) => q.type !== 'leaderboard')
                          .map((q) => {
                          const cell = p.answersBySlide[q.slideId];
                          if (!cell) {
                            return (
                              <td key={q.slideId} className="py-3 px-3 text-xs text-[var(--ml-muted)]">
                                —
                              </td>
                            );
                          }
                          return (
                            <td key={q.slideId} className="py-3 px-3">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium max-w-[220px] ${
                                  cell.isCorrect === true
                                    ? 'bg-[var(--ml-success-soft)] text-[var(--ml-success)]'
                                    : cell.isCorrect === false
                                      ? 'bg-[var(--ml-danger-soft)] text-[var(--ml-danger)]'
                                      : 'bg-[var(--ml-workspace)] text-[var(--ml-ink)]'
                                }`}
                                title={cell.answer}
                              >
                                {cell.isCorrect === true && (
                                  <Check className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                {cell.isCorrect === false && (
                                  <X className="w-3 h-3 shrink-0" aria-hidden="true" />
                                )}
                                <span className="truncate">{cell.answer}</span>
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
