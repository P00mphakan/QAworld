import type {
  Deck,
  DeckResultsSummaryResponse,
  Participant,
  ParticipantAnswerCell,
  ParticipantId,
  ParticipantRankingEntry,
  QuestionResultSummary,
  SessionId,
  Slide,
  SlideAggregate,
  SlideId,
  SubmissionRecord,
} from '../shared/types.js';

function isQuizSlide(slide: Slide): boolean {
  if (slide.type === 'multiple_choice') {
    return slide.options.some((o) => o.isCorrect === true);
  }
  if (slide.type === 'select_answer') {
    return slide.options.some((o) => o.isCorrect === true);
  }
  if (slide.type === 'type_answer') {
    return true;
  }
  if (slide.type === 'pin_on_image') {
    return slide.settings.targetZone != null;
  }
  return false;
}

export function buildDeckResultsSummary(params: {
  deck: Deck;
  sessionId: SessionId;
  participants: Participant[];
  submissions: SubmissionRecord[];
  aggregates: Record<SlideId, SlideAggregate>;
}): DeckResultsSummaryResponse {
  const { deck, sessionId, participants, submissions, aggregates } = params;
  const answerableSlides = deck.slides.filter((s) => s.type !== 'leaderboard');
  const totalSlides = answerableSlides.length;
  const slidesById = new Map(answerableSlides.map((s) => [s.id, s]));

  const participantMap = new Map<ParticipantId, { id: ParticipantId; name: string }>();
  for (const p of participants) {
    participantMap.set(p.id, { id: p.id, name: p.name });
  }

  const activeSubs = submissions.filter((s) => !s.deleted && !s.replaced);
  for (const s of activeSubs) {
    if (!participantMap.has(s.participantId)) {
      participantMap.set(s.participantId, {
        id: s.participantId,
        name: s.participantName,
      });
    }
  }

  const totalParticipants = participantMap.size;
  const quizSlides = answerableSlides.filter(isQuizSlide);
  const quizSlideIds = new Set(quizSlides.map((s) => s.id));
  const quizCount = quizSlides.length;

  const byParticipantSlide = new Map<
    ParticipantId,
    Map<SlideId, SubmissionRecord[]>
  >();
  for (const sub of activeSubs) {
    if (!slidesById.has(sub.slideId)) continue;
    let pMap = byParticipantSlide.get(sub.participantId);
    if (!pMap) {
      pMap = new Map();
      byParticipantSlide.set(sub.participantId, pMap);
    }
    let list = pMap.get(sub.slideId);
    if (!list) {
      list = [];
      pMap.set(sub.slideId, list);
    }
    list.push(sub);
  }

  const optionLabelMaps = new Map<SlideId, Map<string, string>>();
  for (const s of answerableSlides) {
    if (s.type === 'multiple_choice' || s.type === 'select_answer') {
      optionLabelMaps.set(s.id, new Map(s.options.map((o) => [o.id, o.label])));
    }
  }

  const correctCountBySlide = new Map<SlideId, number>();

  const leaderboard: ParticipantRankingEntry[] = [];
  for (const p of participantMap.values()) {
    const pSlides = byParticipantSlide.get(p.id);
    const answersBySlide: Record<SlideId, ParticipantAnswerCell> = {};
    let correctCount = 0;
    let totalPoints = 0;
    const responseTimes: number[] = [];

    if (pSlides) {
      for (const [slideId, list] of pSlides.entries()) {
        const slide = slidesById.get(slideId);
        if (!slide) continue;
        const sorted = [...list].sort((a, b) => a.submittedAt - b.submittedAt);
        const latest = sorted[sorted.length - 1]!;
        const first = sorted[0]!;

        let answer = '';
        if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
          const labels = optionLabelMaps.get(slideId);
          answer = (latest.choiceIds ?? [])
            .map((id) => labels?.get(id) ?? id)
            .join(' · ');
        } else if (slide.type === 'wordcloud') {
          answer = sorted
            .flatMap((r) => (r.words ?? []).map((w) => w.text))
            .join(', ');
        } else if (
          slide.type === 'open_ended' ||
          slide.type === 'qa' ||
          slide.type === 'type_answer'
        ) {
          answer = sorted
            .map((r) => r.text ?? '')
            .filter(Boolean)
            .join(' · ');
        } else if (slide.type === 'pin_on_image') {
          answer = (latest.pins ?? [])
            .map((pt) => `(${pt.x.toFixed(0)}%, ${pt.y.toFixed(0)}%)`)
            .join(', ');
        }

        const cell: ParticipantAnswerCell = {
          submissionId: latest.id,
          answer,
          submittedAt: latest.submittedAt,
          ...(first.responseMs !== undefined ? { responseMs: first.responseMs } : {}),
          ...(latest.isCorrect !== undefined ? { isCorrect: latest.isCorrect } : {}),
          ...(latest.points !== undefined ? { points: latest.points } : {}),
        };
        answersBySlide[slideId] = cell;

        if (cell.responseMs !== undefined) {
          responseTimes.push(cell.responseMs);
        }
        if (quizSlideIds.has(slideId) && cell.isCorrect === true) {
          correctCount += 1;
          correctCountBySlide.set(slideId, (correctCountBySlide.get(slideId) ?? 0) + 1);
        }
        if (cell.points !== undefined) {
          totalPoints += cell.points;
        }
      }
    }

    const answeredCount = Object.keys(answersBySlide).length;
    const engagementPct =
      totalSlides > 0 ? Math.round((answeredCount / totalSlides) * 100) : 0;
    const avgResponseMs =
      responseTimes.length > 0
        ? Math.round(responseTimes.reduce((sum, ms) => sum + ms, 0) / responseTimes.length)
        : null;
    const fastestResponseMs =
      responseTimes.length > 0 ? Math.min(...responseTimes) : null;

    leaderboard.push({
      rank: 0,
      participantId: p.id,
      name: p.name,
      engagementPct,
      answeredCount,
      totalSlides,
      correctCount,
      quizCount,
      totalPoints,
      avgResponseMs,
      fastestResponseMs,
      answersBySlide,
    });
  }

  leaderboard.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    if (a.avgResponseMs !== b.avgResponseMs) {
      if (a.avgResponseMs === null) return 1;
      if (b.avgResponseMs === null) return -1;
      return a.avgResponseMs - b.avgResponseMs;
    }
    if (b.answeredCount !== a.answeredCount) return b.answeredCount - a.answeredCount;
    return a.name.localeCompare(b.name);
  });

  leaderboard.forEach((entry, idx) => {
    entry.rank = idx + 1;
  });

  const avgEngagementPct =
    leaderboard.length > 0
      ? Math.round(
          leaderboard.reduce((sum, e) => sum + e.engagementPct, 0) / leaderboard.length,
        )
      : 0;

  const questions: QuestionResultSummary[] = answerableSlides.map((slide, index) => {
    const agg = aggregates[slide.id]!;
    const respondentCount = agg && 'respondents' in agg ? agg.respondents : 0;
    const hasCorrectAnswer = isQuizSlide(slide);
    const correctOnSlide = correctCountBySlide.get(slide.id) ?? 0;
    const correctRatePct = hasCorrectAnswer
      ? respondentCount > 0
        ? Math.round((correctOnSlide / respondentCount) * 100)
        : 0
      : null;

    return {
      slideId: slide.id,
      index,
      type: slide.type,
      question: slide.question,
      respondentCount,
      totalParticipants,
      hasCorrectAnswer,
      correctRatePct,
      aggregate: agg,
    };
  });

  return {
    ok: true,
    sessionId,
    totalParticipants,
    avgEngagementPct,
    questions,
    leaderboard,
  };
}
