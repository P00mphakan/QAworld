import type {
  CsvExportKind,
  Deck,
  DeckResultsSummaryResponse,
  Slide,
  SlideAggregate,
  SubmissionRecord,
} from '../shared/types.js';

const BOM = '\uFEFF';
const CRLF = '\r\n';
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Escapes one cell according to RFC 4180 + formula-injection guard (§13).
 */
export function csvCell(raw: unknown, guardFormula = true): string {
  let s = raw == null ? '' : String(raw);
  if (guardFormula && s.length > 0 && FORMULA_PREFIX_RE.test(s)) {
    s = `'${s}`;
  }
  if (
    s.includes(',') ||
    s.includes('"') ||
    s.includes('\r') ||
    s.includes('\n') ||
    s.startsWith(' ') ||
    s.endsWith(' ')
  ) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function csvRow(cells: Array<{ value: unknown; guard?: boolean }>): string {
  return cells.map((c) => csvCell(c.value, c.guard !== false)).join(',');
}

function getLocalTimeFormatter(): Intl.DateTimeFormat {
  const timeZone = process.env.EXPORT_TZ?.trim() || 'Asia/Bangkok';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      dateStyle: 'short',
      timeStyle: 'medium',
    });
  } catch {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Bangkok',
      dateStyle: 'short',
      timeStyle: 'medium',
    });
  }
}

function formatSubmissionAnswer(sub: SubmissionRecord, slide: Slide | undefined): string {
  if (sub.slideType === 'multiple_choice' || sub.slideType === 'select_answer') {
    const optionLabelById = new Map<string, string>();
    if (slide?.type === 'multiple_choice' || slide?.type === 'select_answer') {
      for (const opt of slide.options) {
        optionLabelById.set(opt.id, opt.label);
      }
    }
    return (sub.choiceIds ?? [])
      .map((id) => optionLabelById.get(id) ?? id)
      .join(' | ');
  }
  if (sub.slideType === 'wordcloud') {
    return (sub.words ?? []).map((w) => w.text).join(', ');
  }
  if (sub.slideType === 'pin_on_image') {
    return (sub.pins ?? [])
      .map((pt) => `(${pt.x.toFixed(1)}%, ${pt.y.toFixed(1)}%)`)
      .join(' | ');
  }
  return sub.text ?? '';
}

function pushLeaderboardSection(
  lines: string[],
  deck: Deck,
  summary: DeckResultsSummaryResponse,
): void {
  const questionHeaders = deck.slides.map((s, idx) => ({
    value: `Q${idx + 1}: ${s.question}`,
  }));

  lines.push(
    csvRow([
      { value: 'Rank', guard: false },
      { value: 'Participant Name', guard: false },
      { value: 'Engagement %', guard: false },
      { value: 'Answered', guard: false },
      { value: 'Total Questions', guard: false },
      { value: 'Correct', guard: false },
      { value: 'Quiz Questions', guard: false },
      { value: 'Total Points', guard: false },
      { value: 'Avg Response (ms)', guard: false },
      { value: 'Fastest Response (ms)', guard: false },
      ...questionHeaders,
    ]),
  );

  for (const entry of summary.leaderboard) {
    const qCells = deck.slides.map((s) => {
      const cell = entry.answersBySlide[s.id];
      if (!cell) return { value: '' };
      const tag =
        cell.isCorrect === true
          ? ' [Correct]'
          : cell.isCorrect === false
            ? ' [Wrong]'
            : '';
      return { value: `${cell.answer}${tag}` };
    });

    lines.push(
      csvRow([
        { value: entry.rank, guard: false },
        { value: entry.name },
        { value: `${entry.engagementPct}%`, guard: false },
        { value: entry.answeredCount, guard: false },
        { value: entry.totalSlides, guard: false },
        { value: entry.correctCount, guard: false },
        { value: entry.quizCount, guard: false },
        { value: entry.totalPoints, guard: false },
        { value: entry.avgResponseMs ?? '', guard: false },
        { value: entry.fastestResponseMs ?? '', guard: false },
        ...qCells,
      ]),
    );
  }
}

function pushQuestionsSection(
  lines: string[],
  deck: Deck,
  summary: DeckResultsSummaryResponse,
  slideId?: string,
): void {
  lines.push(
    csvRow([
      { value: 'Question #', guard: false },
      { value: 'Type', guard: false },
      { value: 'Question Text', guard: false },
      { value: 'Respondents', guard: false },
      { value: 'Total Participants', guard: false },
      { value: '% Correct', guard: false },
      { value: 'Answer / Option', guard: false },
      { value: 'Is Correct Option', guard: false },
      { value: 'Count', guard: false },
      { value: 'Percent', guard: false },
    ]),
  );

  const slidesById = new Map(deck.slides.map((s) => [s.id, s]));
  const questions = slideId
    ? summary.questions.filter((q) => q.slideId === slideId)
    : summary.questions;

  for (const q of questions) {
    const slide = slidesById.get(q.slideId);
    const pctCorrectStr = q.correctRatePct !== null ? `${q.correctRatePct}%` : '';

    if (
      (q.aggregate.type === 'multiple_choice' || q.aggregate.type === 'select_answer') &&
      (slide?.type === 'multiple_choice' || slide?.type === 'select_answer')
    ) {
      const respondents = q.aggregate.respondents;
      const seenIds = new Set<string>();
      for (const opt of slide.options) {
        seenIds.add(opt.id);
        const count = q.aggregate.counts[opt.id] ?? 0;
        const pct = respondents > 0 ? `${((count / respondents) * 100).toFixed(1)}%` : '0.0%';
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: pctCorrectStr, guard: false },
            { value: opt.label },
            { value: opt.isCorrect ? 'Yes' : q.hasCorrectAnswer ? 'No' : '', guard: false },
            { value: count, guard: false },
            { value: pct, guard: false },
          ]),
        );
      }
      for (const [optId, count] of Object.entries(q.aggregate.counts)) {
        if (seenIds.has(optId) || count <= 0) continue;
        const pct = respondents > 0 ? `${((count / respondents) * 100).toFixed(1)}%` : '0.0%';
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: pctCorrectStr, guard: false },
            { value: `(removed: ${optId})` },
            { value: '', guard: false },
            { value: count, guard: false },
            { value: pct, guard: false },
          ]),
        );
      }
    } else if (q.aggregate.type === 'wordcloud') {
      if (q.aggregate.top.length === 0) {
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: '', guard: false },
            { value: '(no responses)', guard: false },
            { value: '', guard: false },
            { value: 0, guard: false },
            { value: '', guard: false },
          ]),
        );
      } else {
        for (const w of q.aggregate.top) {
          lines.push(
            csvRow([
              { value: q.index + 1, guard: false },
              { value: q.type, guard: false },
              { value: q.question },
              { value: q.respondentCount, guard: false },
              { value: q.totalParticipants, guard: false },
              { value: '', guard: false },
              { value: w.text },
              { value: '', guard: false },
              { value: w.count, guard: false },
              { value: '', guard: false },
            ]),
          );
        }
      }
    } else if (q.aggregate.type === 'type_answer') {
      for (const item of q.aggregate.topAnswers) {
        const pct =
          q.aggregate.respondents > 0
            ? `${((item.count / q.aggregate.respondents) * 100).toFixed(1)}%`
            : '0.0%';
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: pctCorrectStr, guard: false },
            { value: item.text },
            { value: item.isCorrect ? 'Yes' : 'No', guard: false },
            { value: item.count, guard: false },
            { value: pct, guard: false },
          ]),
        );
      }
    } else if (q.aggregate.type === 'open_ended') {
      for (const item of q.aggregate.items) {
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: '', guard: false },
            { value: `${item.participantName}: ${item.text}` },
            { value: '', guard: false },
            { value: 1, guard: false },
            { value: '', guard: false },
          ]),
        );
      }
    } else if (q.aggregate.type === 'qa') {
      for (const item of q.aggregate.items) {
        lines.push(
          csvRow([
            { value: q.index + 1, guard: false },
            { value: q.type, guard: false },
            { value: q.question },
            { value: q.respondentCount, guard: false },
            { value: q.totalParticipants, guard: false },
            { value: '', guard: false },
            { value: `${item.participantName}: ${item.text}` },
            { value: item.answered ? 'Answered' : 'Open', guard: false },
            { value: item.upvotes, guard: false },
            { value: '', guard: false },
          ]),
        );
      }
    } else if (q.aggregate.type === 'pin_on_image') {
      lines.push(
        csvRow([
          { value: q.index + 1, guard: false },
          { value: q.type, guard: false },
          { value: q.question },
          { value: q.respondentCount, guard: false },
          { value: q.totalParticipants, guard: false },
          { value: '', guard: false },
          { value: `Total Pins: ${q.aggregate.totalPins} (In Target Zone: ${q.aggregate.inZoneCount})`, guard: false },
          { value: '', guard: false },
          { value: q.aggregate.totalPins, guard: false },
          { value: '', guard: false },
        ]),
      );
    }
  }
}

function pushDetailedSubmissionsSection(
  lines: string[],
  deck: Deck,
  submissions: SubmissionRecord[],
  slideId?: string,
): void {
  const localFmt = getLocalTimeFormatter();
  const tzName = process.env.EXPORT_TZ?.trim() || 'Asia/Bangkok';
  const slideIndexById = new Map<string, { no: number; slide: Slide }>();
  deck.slides.forEach((s, idx) => slideIndexById.set(s.id, { no: idx + 1, slide: s }));

  lines.push(
    csvRow([
      { value: `Submitted At (${tzName})`, guard: false },
      { value: 'Submitted At (ISO 8601 UTC)', guard: false },
      { value: 'Question #', guard: false },
      { value: 'Question', guard: false },
      { value: 'Participant Name', guard: false },
      { value: 'Answer', guard: false },
      { value: 'Correct', guard: false },
      { value: 'Response Ms', guard: false },
      { value: 'Points', guard: false },
      { value: 'Status', guard: false },
    ]),
  );

  const ordered = [...submissions]
    .filter((s) => (!slideId || s.slideId === slideId) && !s.deleted)
    .sort((a, b) => a.submittedAt - b.submittedAt);

  for (const sub of ordered) {
    const slideInfo = slideIndexById.get(sub.slideId);
    const slideNo = slideInfo?.no ?? '';
    const question = slideInfo?.slide.question ?? '(deleted slide)';
    const status = sub.replaced ? 'replaced' : 'current';
    const dt = new Date(sub.submittedAt);
    const isoUtc = dt.toISOString();
    const localStr = localFmt.format(dt);
    const correctStr =
      sub.isCorrect === true ? 'Yes' : sub.isCorrect === false ? 'No' : '';
    const answer = formatSubmissionAnswer(sub, slideInfo?.slide);

    lines.push(
      csvRow([
        { value: localStr, guard: false },
        { value: isoUtc, guard: false },
        { value: slideNo, guard: false },
        { value: question },
        { value: sub.participantName },
        { value: answer },
        { value: correctStr, guard: false },
        { value: sub.responseMs ?? '', guard: false },
        { value: sub.points ?? '', guard: false },
        { value: status, guard: false },
      ]),
    );
  }
}

export function buildExportCsv(params: {
  deck: Deck;
  sessionLabel: string;
  kind: CsvExportKind;
  slideId?: string;
  includeDeleted?: boolean;
  submissions: SubmissionRecord[];
  aggregates: Record<string, SlideAggregate>;
  summary?: DeckResultsSummaryResponse;
}): string {
  const {
    deck,
    sessionLabel,
    kind,
    slideId,
    includeDeleted,
    submissions,
    aggregates,
    summary,
  } = params;
  const lines: string[] = [];

  const slideIndexById = new Map<string, { no: number; slide: Slide }>();
  deck.slides.forEach((s, idx) => slideIndexById.set(s.id, { no: idx + 1, slide: s }));

  if (kind === 'full_report' && summary) {
    lines.push(csvRow([{ value: `DEN TLIVE Report: ${deck.title}` }]));
    lines.push(
      csvRow([
        { value: `Session: ${sessionLabel}` },
        { value: `Total Participants: ${summary.totalParticipants}`, guard: false },
        { value: `Avg Engagement: ${summary.avgEngagementPct}%`, guard: false },
      ]),
    );
    lines.push('');
    lines.push(csvRow([{ value: 'SECTION 1: Ranking & Participants', guard: false }]));
    pushLeaderboardSection(lines, deck, summary);
    lines.push('');
    lines.push(csvRow([{ value: 'SECTION 2: By Question Summary', guard: false }]));
    pushQuestionsSection(lines, deck, summary, slideId);
    lines.push('');
    lines.push(csvRow([{ value: 'SECTION 3: Detailed Submissions', guard: false }]));
    pushDetailedSubmissionsSection(lines, deck, submissions, slideId);
  } else if (kind === 'leaderboard' && summary) {
    pushLeaderboardSection(lines, deck, summary);
  } else if (kind === 'questions' && summary) {
    pushQuestionsSection(lines, deck, summary, slideId);
  } else if (kind === 'summary') {
    lines.push(
      csvRow([
        { value: 'Slide No.', guard: false },
        { value: 'Question', guard: false },
        { value: 'Type', guard: false },
        { value: 'Answer', guard: false },
        { value: 'Count', guard: false },
        { value: 'Percent', guard: false },
      ]),
    );

    const slidesToExport = slideId
      ? deck.slides.filter((s) => s.id === slideId)
      : deck.slides;

    for (const slide of slidesToExport) {
      const no = slideIndexById.get(slide.id)?.no ?? 0;
      const agg = aggregates[slide.id];
      if (
        (slide.type === 'multiple_choice' || slide.type === 'select_answer') &&
        (agg?.type === 'multiple_choice' || agg?.type === 'select_answer')
      ) {
        const respondents = agg.respondents;
        const seenOptionIds = new Set<string>();
        for (const opt of slide.options) {
          seenOptionIds.add(opt.id);
          const count = agg.counts[opt.id] ?? 0;
          const pct = respondents > 0 ? `${((count / respondents) * 100).toFixed(1)}%` : '0.0%';
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: opt.label },
              { value: count, guard: false },
              { value: pct, guard: false },
            ]),
          );
        }
        for (const [optId, count] of Object.entries(agg.counts)) {
          if (seenOptionIds.has(optId) || count <= 0) continue;
          const pct = respondents > 0 ? `${((count / respondents) * 100).toFixed(1)}%` : '0.0%';
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: `(removed: ${optId})` },
              { value: count, guard: false },
              { value: pct, guard: false },
            ]),
          );
        }
      } else if (agg?.type === 'wordcloud') {
        for (const w of agg.top) {
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: w.text },
              { value: w.count, guard: false },
              { value: '', guard: false },
            ]),
          );
        }
      } else if (agg?.type === 'type_answer') {
        for (const item of agg.topAnswers) {
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: item.text },
              { value: item.count, guard: false },
              { value: '', guard: false },
            ]),
          );
        }
      } else if (agg?.type === 'open_ended') {
        for (const item of agg.items) {
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: item.text },
              { value: 1, guard: false },
              { value: '', guard: false },
            ]),
          );
        }
      } else if (agg?.type === 'qa') {
        for (const item of agg.items) {
          lines.push(
            csvRow([
              { value: no, guard: false },
              { value: slide.question },
              { value: slide.type, guard: false },
              { value: item.text },
              { value: item.upvotes, guard: false },
              { value: '', guard: false },
            ]),
          );
        }
      }
    }
  } else {
    const localFmt = getLocalTimeFormatter();
    const tzName = process.env.EXPORT_TZ?.trim() || 'Asia/Bangkok';
    lines.push(
      csvRow([
        { value: 'Session', guard: false },
        { value: 'Slide No.', guard: false },
        { value: 'Question', guard: false },
        { value: 'Type', guard: false },
        { value: 'Participant Name', guard: false },
        { value: 'Participant ID', guard: false },
        { value: 'Answer', guard: false },
        { value: 'Grouping Key', guard: false },
        { value: 'Submitted At (ISO 8601 UTC)', guard: false },
        { value: `Submitted At (${tzName})`, guard: false },
        { value: 'Correct', guard: false },
        { value: 'Response Ms', guard: false },
        { value: 'Points', guard: false },
        { value: 'Status', guard: false },
      ]),
    );

    const ordered = [...submissions]
      .filter((s) => (!slideId || s.slideId === slideId) && (includeDeleted || !s.deleted))
      .sort((a, b) => a.submittedAt - b.submittedAt);

    for (const sub of ordered) {
      const slideInfo = slideIndexById.get(sub.slideId);
      const slideNo = slideInfo?.no ?? '';
      const question = slideInfo?.slide.question ?? '(deleted slide)';
      const status = sub.deleted ? 'deleted' : sub.replaced ? 'replaced' : 'current';
      const dt = new Date(sub.submittedAt);
      const isoUtc = dt.toISOString();
      const localStr = localFmt.format(dt);
      const correctStr =
        sub.isCorrect === true ? 'Yes' : sub.isCorrect === false ? 'No' : '';

      if (sub.slideType === 'wordcloud') {
        for (const w of sub.words ?? []) {
          lines.push(
            csvRow([
              { value: sessionLabel },
              { value: slideNo, guard: false },
              { value: question },
              { value: sub.slideType, guard: false },
              { value: sub.participantName },
              { value: sub.participantId, guard: false },
              { value: w.text },
              { value: w.key },
              { value: isoUtc, guard: false },
              { value: localStr, guard: false },
              { value: '', guard: false },
              { value: sub.responseMs ?? '', guard: false },
              { value: '', guard: false },
              { value: status, guard: false },
            ]),
          );
        }
      } else {
        const answer = formatSubmissionAnswer(sub, slideInfo?.slide);
        lines.push(
          csvRow([
            { value: sessionLabel },
            { value: slideNo, guard: false },
            { value: question },
            { value: sub.slideType, guard: false },
            { value: sub.participantName },
            { value: sub.participantId, guard: false },
            { value: answer },
            { value: '', guard: false },
            { value: isoUtc, guard: false },
            { value: localStr, guard: false },
            { value: correctStr, guard: false },
            { value: sub.responseMs ?? '', guard: false },
            { value: sub.points ?? '', guard: false },
            { value: status, guard: false },
          ]),
        );
      }
    }
  }

  return BOM + lines.join(CRLF) + CRLF;
}

export function buildCsvFilename(deckTitle: string): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  const safeTitle =
    deckTitle
      .trim()
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, '-')
      .slice(0, 60) || 'deck';
  return `dentlive-${safeTitle}-${stamp}.csv`;
}
