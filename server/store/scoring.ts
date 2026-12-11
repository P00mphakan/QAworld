import type { OptionId, Slide } from '../../shared/types.js';

export interface SubmissionScore {
  responseMs?: number;
  isCorrect?: boolean;
  points?: number;
}

export function computeSubmissionScore(params: {
  slide: Slide;
  submittedAt: number;
  slideActivatedAt?: number | null;
  explicitResponseMs?: number;
  choiceIds?: OptionId[];
}): SubmissionScore {
  const { slide, submittedAt, slideActivatedAt, explicitResponseMs, choiceIds } = params;

  const responseMs =
    explicitResponseMs !== undefined
      ? Math.max(0, Math.round(explicitResponseMs))
      : slideActivatedAt != null
        ? Math.max(0, submittedAt - slideActivatedAt)
        : undefined;

  if (slide.type !== 'multiple_choice' || !choiceIds) {
    return responseMs !== undefined ? { responseMs } : {};
  }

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

  const clampedMs = Math.min(responseMs ?? 30_000, 30_000);
  const speedBonus = Math.max(0, Math.round(500 * (1 - clampedMs / 30_000)));
  const points = isCorrect ? 1000 + speedBonus : 0;

  return {
    ...(responseMs !== undefined ? { responseMs } : {}),
    isCorrect,
    points,
  };
}
