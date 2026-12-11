import { normalizeText, wordKey } from '../../shared/normalize.js';
import type {
  OptionId,
  PinPoint,
  PinTargetZone,
  Slide,
  TypeAnswerSlide,
} from '../../shared/types.js';

export interface SubmissionScore {
  responseMs?: number;
  isCorrect?: boolean;
  points?: number;
}

export function isPinInTargetZone(
  pin: PinPoint,
  targetZone: PinTargetZone | null | undefined,
): boolean | undefined {
  if (!targetZone) return undefined;
  return Math.hypot(pin.x - targetZone.x, pin.y - targetZone.y) <= targetZone.radius;
}

export function isTypeAnswerMatch(
  slide: TypeAnswerSlide,
  submittedText: string,
): boolean {
  const normSub = normalizeText(submittedText, slide.settings.maxLength);
  if (!normSub.ok) return false;
  const subKey = slide.settings.caseSensitive
    ? normSub.text
    : wordKey(normSub.text);

  for (const candidate of slide.settings.acceptedAnswers) {
    if (!candidate || candidate.trim() === '') continue;
    const normAcc = normalizeText(candidate, slide.settings.maxLength);
    if (!normAcc.ok) continue;
    const accKey = slide.settings.caseSensitive
      ? normAcc.text
      : wordKey(normAcc.text);
    if (accKey === subKey) return true;
  }
  return false;
}

export function computeQuizPoints(params: {
  isCorrect: boolean;
  fasterGetsMorePoints: boolean;
  timerSeconds: number;
  responseMs?: number;
}): number {
  const { isCorrect, fasterGetsMorePoints, timerSeconds, responseMs } = params;
  if (!isCorrect) return 0;
  if (!fasterGetsMorePoints) return 1000;
  const windowMs = Math.max(1000, timerSeconds * 1000);
  const clampedMs = Math.min(responseMs ?? windowMs, windowMs);
  const speedBonus = Math.max(0, Math.round(500 * (1 - clampedMs / windowMs)));
  return 1000 + speedBonus;
}

export function computeSubmissionScore(params: {
  slide: Slide;
  submittedAt: number;
  slideActivatedAt?: number | null;
  explicitResponseMs?: number;
  choiceIds?: OptionId[];
  text?: string;
  pins?: PinPoint[];
}): SubmissionScore {
  const {
    slide,
    submittedAt,
    slideActivatedAt,
    explicitResponseMs,
    choiceIds,
    text,
    pins,
  } = params;

  const anchorTs =
    (slide.type === 'select_answer' || slide.type === 'type_answer') &&
    slide.state.quizStartedAt != null
      ? slide.state.quizStartedAt
      : slideActivatedAt;

  const responseMs =
    explicitResponseMs !== undefined
      ? Math.max(0, Math.round(explicitResponseMs))
      : anchorTs != null
        ? Math.max(0, submittedAt - anchorTs)
        : undefined;

  if (slide.type === 'multiple_choice' && choiceIds) {
    const correctIds = slide.options
      .filter((o) => o.isCorrect === true)
      .map((o) => o.id);
    if (correctIds.length === 0) {
      return responseMs !== undefined ? { responseMs } : {};
    }
    const correctSet = new Set(correctIds);
    const isCorrect =
      choiceIds.length === correctSet.size &&
      choiceIds.every((id) => correctSet.has(id));
    const points = computeQuizPoints({
      isCorrect,
      fasterGetsMorePoints: true,
      timerSeconds: 30,
      responseMs,
    });
    return {
      ...(responseMs !== undefined ? { responseMs } : {}),
      isCorrect,
      points,
    };
  }

  if (slide.type === 'select_answer' && choiceIds) {
    const correctIds = slide.options
      .filter((o) => o.isCorrect === true)
      .map((o) => o.id);
    const correctSet = new Set(correctIds);
    const isCorrect =
      correctIds.length > 0 &&
      choiceIds.length === correctSet.size &&
      choiceIds.every((id) => correctSet.has(id));
    const points = computeQuizPoints({
      isCorrect,
      fasterGetsMorePoints: slide.settings.fasterGetsMorePoints,
      timerSeconds: slide.settings.timerSeconds,
      responseMs,
    });
    return {
      ...(responseMs !== undefined ? { responseMs } : {}),
      isCorrect,
      points,
    };
  }

  if (slide.type === 'type_answer' && typeof text === 'string') {
    const isCorrect = isTypeAnswerMatch(slide, text);
    const points = computeQuizPoints({
      isCorrect,
      fasterGetsMorePoints: slide.settings.fasterGetsMorePoints,
      timerSeconds: slide.settings.timerSeconds,
      responseMs,
    });
    return {
      ...(responseMs !== undefined ? { responseMs } : {}),
      isCorrect,
      points,
    };
  }

  if (slide.type === 'pin_on_image' && slide.settings.targetZone && pins) {
    const inZoneCount = pins.filter(
      (pt) => isPinInTargetZone(pt, slide.settings.targetZone) === true,
    ).length;
    const isCorrect = inZoneCount > 0;
    const points = computeQuizPoints({
      isCorrect,
      fasterGetsMorePoints: true,
      timerSeconds: 30,
      responseMs,
    });
    return {
      ...(responseMs !== undefined ? { responseMs } : {}),
      isCorrect,
      points,
    };
  }

  return responseMs !== undefined ? { responseMs } : {};
}
