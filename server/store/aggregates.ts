import { LIMITS } from '../../shared/constants.js';
import { wordKey } from '../../shared/normalize.js';
import type {
  DeckResultsSummaryResponse,
  LeaderboardAggregate,
  OpenEndedAggregate,
  OpenEndedItem,
  PinAggregateItem,
  PinOnImageAggregate,
  PinOnImageSlide,
  QaAggregate,
  QaItem,
  SlideId,
  SubmissionRecord,
  TypeAnswerAggregate,
  TypeAnswerCount,
  TypeAnswerSlide,
} from '../../shared/types.js';
import { isPinInTargetZone } from './scoring.js';

export function buildOpenEndedAggregate(
  slideId: SlideId,
  records: Iterable<SubmissionRecord>,
): OpenEndedAggregate {
  const matched: SubmissionRecord[] = [];
  const respondents = new Set<string>();
  for (const rec of records) {
    if (rec.deleted || rec.slideId !== slideId || rec.slideType !== 'open_ended') continue;
    matched.push(rec);
    respondents.add(rec.participantId);
  }
  matched.sort((a, b) => b.submittedAt - a.submittedAt);
  const items: OpenEndedItem[] = matched.slice(0, LIMITS.openEndedItemsMax).map((r) => ({
    submissionId: r.id,
    participantName: r.participantName,
    text: r.text ?? '',
    submittedAt: r.submittedAt,
  }));
  return {
    type: 'open_ended',
    slideId,
    items,
    totalEntries: matched.length,
    respondents: respondents.size,
    updatedAt: Date.now(),
  };
}

export function buildQaAggregate(
  slideId: SlideId,
  records: Iterable<SubmissionRecord>,
): QaAggregate {
  const matched: SubmissionRecord[] = [];
  const respondents = new Set<string>();
  for (const rec of records) {
    if (rec.deleted || rec.slideId !== slideId || rec.slideType !== 'qa') continue;
    matched.push(rec);
    respondents.add(rec.participantId);
  }
  matched.sort((a, b) => {
    const aAns = a.answered ? 1 : 0;
    const bAns = b.answered ? 1 : 0;
    if (aAns !== bAns) return aAns - bAns;
    const aUp = a.upvotes ?? 0;
    const bUp = b.upvotes ?? 0;
    if (bUp !== aUp) return bUp - aUp;
    return b.submittedAt - a.submittedAt;
  });
  const items: QaItem[] = matched.slice(0, LIMITS.qaItemsMax).map((r) => ({
    submissionId: r.id,
    participantName: r.participantName,
    text: r.text ?? '',
    upvotes: r.upvotes ?? 0,
    answered: Boolean(r.answered),
    submittedAt: r.submittedAt,
  }));
  return {
    type: 'qa',
    slideId,
    items,
    totalQuestions: matched.length,
    respondents: respondents.size,
    updatedAt: Date.now(),
  };
}

export function buildPinOnImageAggregate(
  slide: PinOnImageSlide,
  records: Iterable<SubmissionRecord>,
): PinOnImageAggregate {
  const matched: SubmissionRecord[] = [];
  const respondents = new Set<string>();
  for (const rec of records) {
    if (
      rec.deleted ||
      rec.replaced ||
      rec.slideId !== slide.id ||
      rec.slideType !== 'pin_on_image'
    ) {
      continue;
    }
    matched.push(rec);
    respondents.add(rec.participantId);
  }
  matched.sort((a, b) => b.submittedAt - a.submittedAt);

  const allPins: PinAggregateItem[] = [];
  let inZoneCount = 0;
  for (const rec of matched) {
    for (const pt of rec.pins ?? []) {
      const inZone = isPinInTargetZone(pt, slide.settings.targetZone);
      if (inZone === true) inZoneCount += 1;
      allPins.push({
        submissionId: rec.id,
        participantName: rec.participantName,
        x: pt.x,
        y: pt.y,
        ...(inZone !== undefined ? { inZone } : {}),
        submittedAt: rec.submittedAt,
      });
    }
  }

  return {
    type: 'pin_on_image',
    slideId: slide.id,
    pins: allPins.slice(0, 500),
    totalPins: allPins.length,
    inZoneCount,
    respondents: respondents.size,
    updatedAt: Date.now(),
  };
}

export function buildTypeAnswerAggregate(
  slide: TypeAnswerSlide,
  records: Iterable<SubmissionRecord>,
): TypeAnswerAggregate {
  const matched: SubmissionRecord[] = [];
  const respondents = new Set<string>();
  let correctCount = 0;
  for (const rec of records) {
    if (
      rec.deleted ||
      rec.replaced ||
      rec.slideId !== slide.id ||
      rec.slideType !== 'type_answer'
    ) {
      continue;
    }
    matched.push(rec);
    respondents.add(rec.participantId);
    if (rec.isCorrect === true) correctCount += 1;
  }

  matched.sort((a, b) => a.submittedAt - b.submittedAt);
  const grouped = new Map<string, TypeAnswerCount>();
  for (const rec of matched) {
    const text = rec.text ?? '';
    const key = slide.settings.caseSensitive ? text : wordKey(text);
    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      if (rec.isCorrect) existing.isCorrect = true;
    } else {
      grouped.set(key, {
        key,
        text,
        count: 1,
        isCorrect: Boolean(rec.isCorrect),
      });
    }
  }

  const topAnswers = Array.from(grouped.values()).sort(
    (a, b) => b.count - a.count || a.text.localeCompare(b.text),
  );

  return {
    type: 'type_answer',
    slideId: slide.id,
    topAnswers: topAnswers.slice(0, 100),
    totalEntries: matched.length,
    correctCount,
    respondents: respondents.size,
    updatedAt: Date.now(),
  };
}

export function buildLeaderboardAggregate(
  slideId: SlideId,
  summary: DeckResultsSummaryResponse,
): LeaderboardAggregate {
  return {
    type: 'leaderboard',
    slideId,
    totalParticipants: summary.totalParticipants,
    entries: summary.leaderboard,
    updatedAt: Date.now(),
  };
}
