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
import { formatRoomCode } from '../../../shared/roomCode.js';
import { formatCount, formatPercent } from '../../lib/format.js';

const TYPE_NAMES: Record<SlideType, string> = {
  wordcloud: 'Word Cloud',
  multiple_choice: 'Multiple Choice',
  open_ended: 'Open Ended',
  qa: 'Q&A',
  pin_on_image: 'Pin on Image',
  select_answer: 'Select Answer',
  type_answer: 'Type Answer',
  leaderboard: 'Leaderboard',
};

interface PrintableReportProps {
  deck: Deck;
  summary: DeckResultsSummaryResponse | null;
}

export function PrintableReport({ deck, summary }: PrintableReportProps) {
  if (!summary) return null;

  return (
    <div className="print-only-report p-2 text-[var(--ml-ink)]">
      <div className="border-b border-[var(--ml-divider)] pb-4 mb-6">
        <div className="text-xs text-[var(--ml-muted)]">DENT QA LIVE Results Report</div>
        <h1 className="text-2xl font-bold m-0 mt-1">{deck.title}</h1>
        <div className="text-xs text-[var(--ml-ink-2)] mt-1 tabular-nums">
          รหัสห้อง {formatRoomCode(deck.roomCode)} · ผู้เข้าร่วม {formatCount(summary.totalParticipants)}{' '}
          คน · การมีส่วนร่วมเฉลี่ย {Math.round(summary.avgEngagementPct)}%
        </div>
      </div>

      {/* Leaderboard */}
      {summary.leaderboard.length > 0 && (
        <section className="mb-8 print-break-inside-avoid">
          <h2 className="text-base font-bold mb-2">
            อันดับคะแนนและความเร็ว (Speed &amp; Correctness Leaderboard)
          </h2>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--ml-ink)]/30 text-left">
                <th className="py-1.5 pr-2">#</th>
                <th className="py-1.5 pr-2">ชื่อผู้เข้าร่วม</th>
                <th className="py-1.5 pr-2 text-right">คะแนน</th>
                <th className="py-1.5 pr-2 text-right">ตอบถูก</th>
                <th className="py-1.5 pr-2 text-right">ความเร็วเฉลี่ย</th>
                <th className="py-1.5 text-right">มีส่วนร่วม</th>
              </tr>
            </thead>
            <tbody>
              {summary.leaderboard.map((row) => (
                <tr key={row.participantId} className="border-b border-[var(--ml-divider)]">
                  <td className="py-1.5 pr-2 font-bold tabular-nums">{row.rank}</td>
                  <td className="py-1.5 pr-2 font-medium">{row.name}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {formatCount(row.totalPoints)}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {row.quizCount > 0 ? `${row.correctCount}/${row.quizCount}` : '—'}
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {row.avgResponseMs !== null ? `${(row.avgResponseMs / 1000).toFixed(2)}s` : '—'}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {Math.round(row.engagementPct)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* By Question */}
      <section className="space-y-4">
        <h2 className="text-base font-bold m-0">สรุปผลรายคำถาม (By Question)</h2>
        {summary.questions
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
            q.aggregate.type === 'open_ended' ? (q.aggregate as OpenEndedAggregate) : null;
          const qaAgg = q.aggregate.type === 'qa' ? (q.aggregate as QaAggregate) : null;
          const pinAgg =
            q.aggregate.type === 'pin_on_image' ? (q.aggregate as PinOnImageAggregate) : null;
          const taAgg =
            q.aggregate.type === 'type_answer' ? (q.aggregate as TypeAnswerAggregate) : null;

          return (
            <div
              key={q.slideId}
              className="border border-[var(--ml-divider)] rounded-lg p-3 print-break-inside-avoid"
            >
              <div className="text-xs text-[var(--ml-muted)]">
                Q{q.index + 1} · {TYPE_NAMES[q.type]} ·
                ผู้ตอบ {q.respondentCount}/{q.totalParticipants}
                {q.hasCorrectAnswer && q.correctRatePct !== null
                  ? ` · ถูก ${Math.round(q.correctRatePct)}%`
                  : ''}
              </div>
              <div className="font-bold text-sm mt-0.5 mb-2">{q.question}</div>

              {mcAgg && (slide?.type === 'multiple_choice' || slide?.type === 'select_answer') && (
                <div className="space-y-1 text-xs">
                  {(slide as MultipleChoiceSlide | SelectAnswerSlide).options.map((opt) => {
                    const count = mcAgg.counts[opt.id] ?? 0;
                    const denom = Math.max(1, mcAgg.respondents || mcAgg.totalSelections);
                    return (
                      <div key={opt.id} className="flex justify-between">
                        <span>
                          {opt.isCorrect ? '✓ ' : ''}
                          {opt.label}
                        </span>
                        <span className="tabular-nums">
                          {count} ({formatPercent(count, denom)})
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {wcAgg && (
                <div className="text-xs text-[var(--ml-ink-2)]">
                  {wcAgg.top.length === 0
                    ? 'ไม่มีคำตอบ'
                    : wcAgg.top
                        .slice(0, 25)
                        .map((w) => `${w.text} (${w.count})`)
                        .join(' · ')}
                </div>
              )}

              {oeAgg && (
                <div className="space-y-1 text-xs text-[var(--ml-ink-2)]">
                  {oeAgg.items.length === 0
                    ? 'ไม่มีคำตอบ'
                    : oeAgg.items
                        .slice(0, 15)
                        .map((i) => (
                          <div key={i.submissionId}>
                            • {i.text} ({i.participantName})
                          </div>
                        ))}
                </div>
              )}

              {qaAgg && (
                <div className="space-y-1 text-xs text-[var(--ml-ink-2)]">
                  {qaAgg.items.length === 0
                    ? 'ไม่มีคำถาม'
                    : qaAgg.items
                        .slice(0, 15)
                        .map((i) => (
                          <div key={i.submissionId}>
                            • [{i.upvotes} โหวต{i.answered ? ' · ตอบแล้ว' : ''}] {i.text} ({i.participantName})
                          </div>
                        ))}
                </div>
              )}

              {pinAgg && (
                <div className="text-xs text-[var(--ml-ink-2)]">
                  ปักหมุดทั้งหมด {pinAgg.totalPins} จุด ({pinAgg.respondents} คน)
                  {pinAgg.inZoneCount > 0 ? ` · ถูกโซน ${pinAgg.inZoneCount} จุด` : ''}
                </div>
              )}

              {taAgg && (
                <div className="text-xs text-[var(--ml-ink-2)]">
                  {taAgg.topAnswers.length === 0
                    ? 'ไม่มีคำตอบ'
                    : taAgg.topAnswers
                        .slice(0, 25)
                        .map((a) => `${a.isCorrect ? '✓ ' : ''}${a.text} (${a.count})`)
                        .join(' · ')}
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
