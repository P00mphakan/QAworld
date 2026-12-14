/**
 * Isomorphic validation helpers for deck/slide mutations and participant submissions.
 * Spec: docs/ARCHITECTURE.md §8.4, §10.3.
 */

import { LIMITS } from './constants.js';
import { normalizeName, normalizeText, normalizeWordEntry } from './normalize.js';
import type {
  ChoiceOption,
  DeckSettings,
  ErrorCode,
  LeaderboardSettings,
  MultipleChoiceSettings,
  MultipleChoiceSlide,
  OpenEndedSettings,
  OpenEndedSlide,
  OptionId,
  PinOnImageSettings,
  PinOnImageSlide,
  PinPoint,
  PinTargetZone,
  QaSettings,
  QaSlide,
  SelectAnswerSettings,
  SelectAnswerSlide,
  Slide,
  SlideType,
  TypeAnswerSettings,
  TypeAnswerSlide,
  WordCloudSettings,
  WordCloudSlide,
  WordEntry,
} from './types.js';

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; code: ErrorCode; message: string; field?: string };

function fail<T>(code: ErrorCode, message: string, field?: string): ValidationResult<T> {
  return field ? { ok: false, code, message, field } : { ok: false, code, message };
}

export function validateDeckTitle(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Deck title must be a string', 'title');
  }
  const res = normalizeText(raw, LIMITS.deckTitleMax);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Deck title is required'
        : `Deck title must be at most ${LIMITS.deckTitleMax} characters`,
      'title',
    );
  }
  return { ok: true, value: res.text };
}

export function validateDeckSettingsPatch(
  raw: unknown,
): ValidationResult<Partial<DeckSettings>> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const obj = raw as Record<string, unknown>;
  const patch: Partial<DeckSettings> = {};

  if (obj.theme !== undefined) {
    if (obj.theme !== 'light' && obj.theme !== 'warm' && obj.theme !== 'dark') {
      return fail('VALIDATION_FAILED', 'Invalid theme', 'settings.theme');
    }
    patch.theme = obj.theme;
  }
  if (obj.language !== undefined) {
    if (obj.language !== 'th' && obj.language !== 'en') {
      return fail('VALIDATION_FAILED', 'Invalid language', 'settings.language');
    }
    patch.language = obj.language;
  }
  if (obj.showNamesInFeed !== undefined) {
    if (typeof obj.showNamesInFeed !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showNamesInFeed must be boolean', 'settings.showNamesInFeed');
    }
    patch.showNamesInFeed = obj.showNamesInFeed;
  }
  if (obj.showResultsOnPhones !== undefined) {
    if (typeof obj.showResultsOnPhones !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showResultsOnPhones must be boolean', 'settings.showResultsOnPhones');
    }
    patch.showResultsOnPhones = obj.showResultsOnPhones;
  }
  if (obj.showQrOnSlides !== undefined) {
    if (typeof obj.showQrOnSlides !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showQrOnSlides must be boolean', 'settings.showQrOnSlides');
    }
    patch.showQrOnSlides = obj.showQrOnSlides;
  }
  if (obj.bgmTrack !== undefined) {
    if (
      obj.bgmTrack !== 'none' &&
      obj.bgmTrack !== 'sunny_marimba' &&
      obj.bgmTrack !== 'gentle_quiz' &&
      obj.bgmTrack !== 'acoustic_cafe' &&
      obj.bgmTrack !== 'custom'
    ) {
      return fail('VALIDATION_FAILED', 'Invalid bgmTrack', 'settings.bgmTrack');
    }
    patch.bgmTrack = obj.bgmTrack;
  }
  if (obj.bgmVolume !== undefined) {
    if (typeof obj.bgmVolume !== 'number' || !Number.isFinite(obj.bgmVolume) || obj.bgmVolume < 0 || obj.bgmVolume > 1) {
      return fail('VALIDATION_FAILED', 'bgmVolume must be between 0 and 1', 'settings.bgmVolume');
    }
    patch.bgmVolume = Math.round(obj.bgmVolume * 100) / 100;
  }
  if (obj.seasonalTheme !== undefined) {
    if (
      obj.seasonalTheme !== 'none' &&
      obj.seasonalTheme !== 'christmas' &&
      obj.seasonalTheme !== 'new_year'
    ) {
      return fail('VALIDATION_FAILED', 'Invalid seasonalTheme', 'settings.seasonalTheme');
    }
    patch.seasonalTheme = obj.seasonalTheme;
  }

  return { ok: true, value: patch };
}

export function validateSlideType(raw: unknown): ValidationResult<SlideType> {
  if (
    raw === 'wordcloud' ||
    raw === 'multiple_choice' ||
    raw === 'open_ended' ||
    raw === 'qa' ||
    raw === 'pin_on_image' ||
    raw === 'select_answer' ||
    raw === 'type_answer' ||
    raw === 'leaderboard'
  ) {
    return { ok: true, value: raw };
  }
  return fail(
    'VALIDATION_FAILED',
    'Invalid slide type',
    'type',
  );
}

export function validateQuestion(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Question must be a string', 'question');
  }
  const res = normalizeText(raw, LIMITS.questionMax);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Question is required'
        : `Question must be at most ${LIMITS.questionMax} characters`,
      'question',
    );
  }
  return { ok: true, value: res.text };
}

export function validateDescription(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Description must be a string', 'description');
  }
  if (raw.trim() === '') {
    return { ok: true, value: '' };
  }
  const res = normalizeText(raw, LIMITS.descriptionMax);
  if (!res.ok) {
    return fail(
      res.code,
      `Description must be at most ${LIMITS.descriptionMax} characters`,
      'description',
    );
  }
  return { ok: true, value: res.text };
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function validateChoiceOptions(
  raw: unknown,
  minOptions: number = LIMITS.mcOptionsMin,
  maxOptions: number = LIMITS.mcOptionsMax,
): ValidationResult<ChoiceOption[]> {
  if (!Array.isArray(raw)) {
    return fail('VALIDATION_FAILED', 'options must be an array', 'options');
  }
  if (raw.length < minOptions || raw.length > maxOptions) {
    return fail(
      'VALIDATION_FAILED',
      `Options count must be between ${minOptions} and ${maxOptions}`,
      'options',
    );
  }

  const seenIds = new Set<string>();
  const out: ChoiceOption[] = [];

  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') {
      return fail('VALIDATION_FAILED', 'Invalid option', `options[${i}]`);
    }
    const o = item as Record<string, unknown>;
    if (typeof o.id !== 'string' || o.id.trim().length === 0 || o.id.length > 64) {
      return fail('VALIDATION_FAILED', 'Option id is invalid', `options[${i}].id`);
    }
    if (seenIds.has(o.id)) {
      return fail('VALIDATION_FAILED', 'Duplicate option id', `options[${i}].id`);
    }
    seenIds.add(o.id);

    if (typeof o.label !== 'string') {
      return fail('VALIDATION_FAILED', 'Option label must be a string', `options[${i}].label`);
    }
    const labelRes = normalizeText(o.label, LIMITS.mcOptionLabelMax);
    if (!labelRes.ok) {
      return fail(
        labelRes.code,
        labelRes.code === 'TEXT_EMPTY'
          ? 'Option label cannot be empty'
          : `Option label must be at most ${LIMITS.mcOptionLabelMax} characters`,
        `options[${i}].label`,
      );
    }

    const opt: ChoiceOption = { id: o.id, label: labelRes.text };
    if (o.color !== undefined) {
      if (typeof o.color !== 'string' || !HEX_COLOR_RE.test(o.color)) {
        return fail('VALIDATION_FAILED', 'Option color must be #RRGGBB', `options[${i}].color`);
      }
      opt.color = o.color;
    }
    if (o.isCorrect !== undefined) {
      if (typeof o.isCorrect !== 'boolean') {
        return fail('VALIDATION_FAILED', 'Option isCorrect must be boolean', `options[${i}].isCorrect`);
      }
      opt.isCorrect = o.isCorrect;
    }
    out.push(opt);
  }
  return { ok: true, value: out };
}

export function validateWordCloudSettings(
  current: WordCloudSettings,
  patch: unknown,
): ValidationResult<WordCloudSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: WordCloudSettings = { ...current };

  if (p.wordsPerSubmission !== undefined) {
    if (p.wordsPerSubmission !== 1 && p.wordsPerSubmission !== 2 && p.wordsPerSubmission !== 3) {
      return fail('VALIDATION_FAILED', 'wordsPerSubmission must be 1, 2, or 3', 'settings.wordsPerSubmission');
    }
    next.wordsPerSubmission = p.wordsPerSubmission;
  }
  if (p.maxWordLength !== undefined) {
    if (
      typeof p.maxWordLength !== 'number' ||
      !Number.isInteger(p.maxWordLength) ||
      p.maxWordLength < 1 ||
      p.maxWordLength > LIMITS.wcMaxWordLength
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxWordLength must be 1..${LIMITS.wcMaxWordLength}`,
        'settings.maxWordLength',
      );
    }
    next.maxWordLength = p.maxWordLength;
  }
  if (p.allowMultipleSubmissions !== undefined) {
    if (typeof p.allowMultipleSubmissions !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowMultipleSubmissions must be boolean', 'settings.allowMultipleSubmissions');
    }
    next.allowMultipleSubmissions = p.allowMultipleSubmissions;
  }
  if (p.maxSubmissionsPerParticipant !== undefined) {
    if (
      typeof p.maxSubmissionsPerParticipant !== 'number' ||
      !Number.isInteger(p.maxSubmissionsPerParticipant) ||
      p.maxSubmissionsPerParticipant < LIMITS.wcMaxSubmissionsMin ||
      p.maxSubmissionsPerParticipant > LIMITS.wcMaxSubmissionsMax
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxSubmissionsPerParticipant must be ${LIMITS.wcMaxSubmissionsMin}..${LIMITS.wcMaxSubmissionsMax}`,
        'settings.maxSubmissionsPerParticipant',
      );
    }
    next.maxSubmissionsPerParticipant = p.maxSubmissionsPerParticipant;
  }

  return { ok: true, value: next };
}

export function validateMcSettings(
  current: MultipleChoiceSettings,
  patch: unknown,
  optionCount: number,
): ValidationResult<MultipleChoiceSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: MultipleChoiceSettings = { ...current };

  if (p.allowMultipleSelection !== undefined) {
    if (typeof p.allowMultipleSelection !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowMultipleSelection must be boolean', 'settings.allowMultipleSelection');
    }
    next.allowMultipleSelection = p.allowMultipleSelection;
  }
  if (p.maxSelections !== undefined) {
    if (
      typeof p.maxSelections !== 'number' ||
      !Number.isInteger(p.maxSelections) ||
      p.maxSelections < 1 ||
      p.maxSelections > optionCount
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxSelections must be 1..${optionCount}`,
        'settings.maxSelections',
      );
    }
    next.maxSelections = p.maxSelections;
  }
  if (p.allowChangeAnswer !== undefined) {
    if (typeof p.allowChangeAnswer !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowChangeAnswer must be boolean', 'settings.allowChangeAnswer');
    }
    next.allowChangeAnswer = p.allowChangeAnswer;
  }
  if (p.showPercentages !== undefined) {
    if (typeof p.showPercentages !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showPercentages must be boolean', 'settings.showPercentages');
    }
    next.showPercentages = p.showPercentages;
  }
  const imgErr = applyOptionalSlideImageFields(p, next);
  if (imgErr) return imgErr;

  // Enforce invariant: single selection => maxSelections = 1; multi => 2..optionCount
  if (!next.allowMultipleSelection) {
    next.maxSelections = 1;
  } else {
    next.maxSelections = Math.max(2, Math.min(next.maxSelections, optionCount));
  }

  return { ok: true, value: next };
}

export function validateParticipantName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('NAME_INVALID', 'Please enter your name (1–24 characters)', 'name');
  }
  const res = normalizeName(raw);
  if (!res.ok) {
    return fail('NAME_INVALID', 'Name must be 1–24 characters', 'name');
  }
  return { ok: true, value: res.name };
}

export function validateClientSubmissionId(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string' || raw.length < 8 || raw.length > 64) {
    return fail('BAD_REQUEST', 'clientSubmissionId is required', 'clientSubmissionId');
  }
  return { ok: true, value: raw };
}

export function validateMultipleChoiceSubmission(
  slide: MultipleChoiceSlide,
  rawChoiceIds: unknown,
): ValidationResult<OptionId[]> {
  if (!Array.isArray(rawChoiceIds) || rawChoiceIds.length === 0) {
    return fail('INVALID_CHOICE', 'Select at least one option', 'choiceIds');
  }
  const maxAllowed = slide.settings.allowMultipleSelection
    ? Math.min(slide.settings.maxSelections, slide.options.length)
    : 1;
  if (rawChoiceIds.length > maxAllowed) {
    return fail('TOO_MANY_CHOICES', `Select at most ${maxAllowed} option(s)`, 'choiceIds');
  }

  const validIds = new Set(slide.options.map((o) => o.id));
  const unique: OptionId[] = [];
  const seen = new Set<string>();
  for (const id of rawChoiceIds) {
    if (typeof id !== 'string' || !validIds.has(id)) {
      return fail('INVALID_CHOICE', 'Selected option does not exist', 'choiceIds');
    }
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return { ok: true, value: unique };
}

export function validateWordCloudSubmission(
  slide: WordCloudSlide,
  rawWords: unknown,
): ValidationResult<WordEntry[]> {
  if (!Array.isArray(rawWords) || rawWords.length === 0) {
    return fail('TEXT_EMPTY', 'Enter at least one word', 'words');
  }
  if (rawWords.length > slide.settings.wordsPerSubmission) {
    return fail(
      'VALIDATION_FAILED',
      `At most ${slide.settings.wordsPerSubmission} word(s) per submission`,
      'words',
    );
  }

  const entries: WordEntry[] = [];
  const seenKeysInSubmission = new Set<string>();

  for (let i = 0; i < rawWords.length; i++) {
    const raw = rawWords[i];
    if (typeof raw !== 'string') {
      return fail('BAD_REQUEST', 'Each word must be a string', `words[${i}]`);
    }
    // Allow empty trailing slots in multi-word UI, as long as at least one word is non-empty
    if (raw.trim() === '') continue;

    const norm = normalizeWordEntry(raw, slide.settings.maxWordLength);
    if (!norm.ok) {
      return fail(
        norm.code,
        norm.code === 'TEXT_EMPTY'
          ? 'Word cannot be empty'
          : `Word must be at most ${slide.settings.maxWordLength} characters`,
        `words[${i}]`,
      );
    }
    if (!seenKeysInSubmission.has(norm.entry.key)) {
      seenKeysInSubmission.add(norm.entry.key);
      entries.push(norm.entry);
    }
  }

  if (entries.length === 0) {
    return fail('TEXT_EMPTY', 'Enter at least one word', 'words');
  }
  return { ok: true, value: entries };
}

export function isSlide(x: unknown): x is Slide {
  return Boolean(x && typeof x === 'object' && ('type' in x));
}

// ───────────────────────────── New Slide Type Settings Validators ─────────────────────────────
export function validateOpenEndedSettings(
  current: OpenEndedSettings,
  patch: unknown,
): ValidationResult<OpenEndedSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: OpenEndedSettings = { ...current };

  if (p.maxLength !== undefined) {
    if (
      typeof p.maxLength !== 'number' ||
      !Number.isInteger(p.maxLength) ||
      p.maxLength < LIMITS.openEndedMaxLenMin ||
      p.maxLength > LIMITS.openEndedMaxLenMax
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxLength must be ${LIMITS.openEndedMaxLenMin}..${LIMITS.openEndedMaxLenMax}`,
        'settings.maxLength',
      );
    }
    next.maxLength = p.maxLength;
  }
  if (p.allowMultipleSubmissions !== undefined) {
    if (typeof p.allowMultipleSubmissions !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowMultipleSubmissions must be boolean', 'settings.allowMultipleSubmissions');
    }
    next.allowMultipleSubmissions = p.allowMultipleSubmissions;
  }
  if (p.maxSubmissionsPerParticipant !== undefined) {
    if (
      typeof p.maxSubmissionsPerParticipant !== 'number' ||
      !Number.isInteger(p.maxSubmissionsPerParticipant) ||
      p.maxSubmissionsPerParticipant < 1 ||
      p.maxSubmissionsPerParticipant > LIMITS.openEndedMaxSubmissionsMax
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxSubmissionsPerParticipant must be 1..${LIMITS.openEndedMaxSubmissionsMax}`,
        'settings.maxSubmissionsPerParticipant',
      );
    }
    next.maxSubmissionsPerParticipant = p.maxSubmissionsPerParticipant;
  }
  if (p.layout !== undefined) {
    if (p.layout !== 'grid' && p.layout !== 'flow') {
      return fail('VALIDATION_FAILED', 'layout must be grid or flow', 'settings.layout');
    }
    next.layout = p.layout;
  }

  return { ok: true, value: next };
}

export function validateQaSettings(
  current: QaSettings,
  patch: unknown,
): ValidationResult<QaSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: QaSettings = { ...current };

  if (p.allowUpvotes !== undefined) {
    if (typeof p.allowUpvotes !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowUpvotes must be boolean', 'settings.allowUpvotes');
    }
    next.allowUpvotes = p.allowUpvotes;
  }
  if (p.allowMultipleQuestions !== undefined) {
    if (typeof p.allowMultipleQuestions !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowMultipleQuestions must be boolean', 'settings.allowMultipleQuestions');
    }
    next.allowMultipleQuestions = p.allowMultipleQuestions;
  }
  if (p.maxQuestionsPerParticipant !== undefined) {
    if (
      typeof p.maxQuestionsPerParticipant !== 'number' ||
      !Number.isInteger(p.maxQuestionsPerParticipant) ||
      p.maxQuestionsPerParticipant < 1 ||
      p.maxQuestionsPerParticipant > LIMITS.qaMaxQuestionsMax
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxQuestionsPerParticipant must be 1..${LIMITS.qaMaxQuestionsMax}`,
        'settings.maxQuestionsPerParticipant',
      );
    }
    next.maxQuestionsPerParticipant = p.maxQuestionsPerParticipant;
  }
  if (p.showAnsweredFilter !== undefined) {
    if (typeof p.showAnsweredFilter !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showAnsweredFilter must be boolean', 'settings.showAnsweredFilter');
    }
    next.showAnsweredFilter = p.showAnsweredFilter;
  }

  return { ok: true, value: next };
}

function isValidImageUrl(url: string): boolean {
  if (url === '') return true;
  if (url.length > LIMITS.pinMaxImageDataUrlBytes) return false;
  return (
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(url) ||
    /^https?:\/\/\S+$/i.test(url) ||
    /^\/(?!\/)/.test(url)
  );
}

function applyOptionalSlideImageFields(
  p: Record<string, unknown>,
  next: { imageUrl?: string | null; imageLayout?: 'center' | 'left' | 'right' },
): ValidationResult<never> | null {
  if (p.imageUrl !== undefined) {
    if (p.imageUrl === null || p.imageUrl === '') {
      next.imageUrl = null;
    } else if (typeof p.imageUrl === 'string' && isValidImageUrl(p.imageUrl)) {
      next.imageUrl = p.imageUrl;
    } else {
      return fail(
        'VALIDATION_FAILED',
        'Image must be a valid URL or compressed image under 380 KB',
        'settings.imageUrl',
      );
    }
  }
  if (p.imageLayout !== undefined) {
    if (p.imageLayout !== 'center' && p.imageLayout !== 'left' && p.imageLayout !== 'right') {
      return fail(
        'VALIDATION_FAILED',
        'imageLayout must be center, left, or right',
        'settings.imageLayout',
      );
    }
    next.imageLayout = p.imageLayout;
  }
  return null;
}

export function validatePinTargetZone(raw: unknown): ValidationResult<PinTargetZone | null> {
  if (raw === null) return { ok: true, value: null };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fail('VALIDATION_FAILED', 'targetZone must be an object or null', 'settings.targetZone');
  }
  const z = raw as Record<string, unknown>;
  if (
    typeof z.x !== 'number' || !Number.isFinite(z.x) || z.x < 0 || z.x > 100 ||
    typeof z.y !== 'number' || !Number.isFinite(z.y) || z.y < 0 || z.y > 100 ||
    typeof z.radius !== 'number' ||
    !Number.isFinite(z.radius) ||
    z.radius < LIMITS.pinZoneMinRadius ||
    z.radius > LIMITS.pinZoneMaxRadius
  ) {
    return fail('VALIDATION_FAILED', 'Invalid targetZone coordinates or radius', 'settings.targetZone');
  }
  return {
    ok: true,
    value: {
      x: Math.round(z.x * 100) / 100,
      y: Math.round(z.y * 100) / 100,
      radius: Math.round(z.radius * 100) / 100,
    },
  };
}

export function validatePinOnImageSettings(
  current: PinOnImageSettings,
  patch: unknown,
): ValidationResult<PinOnImageSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: PinOnImageSettings = { ...current };

  if (p.imageUrl !== undefined) {
    if (typeof p.imageUrl !== 'string' || !isValidImageUrl(p.imageUrl)) {
      return fail(
        'VALIDATION_FAILED',
        'Image must be a valid URL or compressed image under 380 KB',
        'settings.imageUrl',
      );
    }
    next.imageUrl = p.imageUrl;
  }
  if (p.pinsPerParticipant !== undefined) {
    if (p.pinsPerParticipant !== 1 && p.pinsPerParticipant !== 2 && p.pinsPerParticipant !== 3) {
      return fail('VALIDATION_FAILED', 'pinsPerParticipant must be 1, 2, or 3', 'settings.pinsPerParticipant');
    }
    next.pinsPerParticipant = p.pinsPerParticipant;
  }
  if (p.allowChangeAnswer !== undefined) {
    if (typeof p.allowChangeAnswer !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowChangeAnswer must be boolean', 'settings.allowChangeAnswer');
    }
    next.allowChangeAnswer = p.allowChangeAnswer;
  }
  if (p.targetZone !== undefined) {
    const zRes = validatePinTargetZone(p.targetZone);
    if (!zRes.ok) return zRes;
    next.targetZone = zRes.value;
  }
  if (p.showPinsImmediately !== undefined) {
    if (typeof p.showPinsImmediately !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showPinsImmediately must be boolean', 'settings.showPinsImmediately');
    }
    next.showPinsImmediately = p.showPinsImmediately;
  }

  return { ok: true, value: next };
}

export function validateSelectAnswerSettings(
  current: SelectAnswerSettings,
  patch: unknown,
): ValidationResult<SelectAnswerSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: SelectAnswerSettings = { ...current };

  if (p.timerSeconds !== undefined) {
    if (
      typeof p.timerSeconds !== 'number' ||
      !Number.isInteger(p.timerSeconds) ||
      p.timerSeconds < LIMITS.quizTimerMinSeconds ||
      p.timerSeconds > LIMITS.quizTimerMaxSeconds
    ) {
      return fail(
        'VALIDATION_FAILED',
        `timerSeconds must be ${LIMITS.quizTimerMinSeconds}..${LIMITS.quizTimerMaxSeconds}`,
        'settings.timerSeconds',
      );
    }
    next.timerSeconds = p.timerSeconds;
  }
  if (p.fasterGetsMorePoints !== undefined) {
    if (typeof p.fasterGetsMorePoints !== 'boolean') {
      return fail('VALIDATION_FAILED', 'fasterGetsMorePoints must be boolean', 'settings.fasterGetsMorePoints');
    }
    next.fasterGetsMorePoints = p.fasterGetsMorePoints;
  }
  if (p.showCorrectAfterClose !== undefined) {
    if (typeof p.showCorrectAfterClose !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showCorrectAfterClose must be boolean', 'settings.showCorrectAfterClose');
    }
    next.showCorrectAfterClose = p.showCorrectAfterClose;
  }
  if (p.allowMultipleSelection !== undefined) {
    if (typeof p.allowMultipleSelection !== 'boolean') {
      return fail('VALIDATION_FAILED', 'allowMultipleSelection must be boolean', 'settings.allowMultipleSelection');
    }
    next.allowMultipleSelection = p.allowMultipleSelection;
  }
  const imgErr = applyOptionalSlideImageFields(p, next);
  if (imgErr) return imgErr;

  return { ok: true, value: next };
}

export function validateTypeAnswerSettings(
  current: TypeAnswerSettings,
  patch: unknown,
): ValidationResult<TypeAnswerSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: TypeAnswerSettings = { ...current };

  if (p.maxLength !== undefined) {
    if (
      typeof p.maxLength !== 'number' ||
      !Number.isInteger(p.maxLength) ||
      p.maxLength < LIMITS.typeAnswerMaxLengthMin ||
      p.maxLength > LIMITS.typeAnswerMaxLengthMax
    ) {
      return fail(
        'VALIDATION_FAILED',
        `maxLength must be ${LIMITS.typeAnswerMaxLengthMin}..${LIMITS.typeAnswerMaxLengthMax}`,
        'settings.maxLength',
      );
    }
    next.maxLength = p.maxLength;
  }
  if (p.timerSeconds !== undefined) {
    if (
      typeof p.timerSeconds !== 'number' ||
      !Number.isInteger(p.timerSeconds) ||
      p.timerSeconds < LIMITS.quizTimerMinSeconds ||
      p.timerSeconds > LIMITS.quizTimerMaxSeconds
    ) {
      return fail(
        'VALIDATION_FAILED',
        `timerSeconds must be ${LIMITS.quizTimerMinSeconds}..${LIMITS.quizTimerMaxSeconds}`,
        'settings.timerSeconds',
      );
    }
    next.timerSeconds = p.timerSeconds;
  }
  if (p.fasterGetsMorePoints !== undefined) {
    if (typeof p.fasterGetsMorePoints !== 'boolean') {
      return fail('VALIDATION_FAILED', 'fasterGetsMorePoints must be boolean', 'settings.fasterGetsMorePoints');
    }
    next.fasterGetsMorePoints = p.fasterGetsMorePoints;
  }
  if (p.caseSensitive !== undefined) {
    if (typeof p.caseSensitive !== 'boolean') {
      return fail('VALIDATION_FAILED', 'caseSensitive must be boolean', 'settings.caseSensitive');
    }
    next.caseSensitive = p.caseSensitive;
  }
  const imgErr = applyOptionalSlideImageFields(p, next);
  if (imgErr) return imgErr;
  if (p.acceptedAnswers !== undefined) {
    if (!Array.isArray(p.acceptedAnswers) || p.acceptedAnswers.length > LIMITS.typeAnswerMaxAccepted) {
      return fail(
        'VALIDATION_FAILED',
        `acceptedAnswers must be an array of at most ${LIMITS.typeAnswerMaxAccepted} items`,
        'settings.acceptedAnswers',
      );
    }
    const cleaned: string[] = [];
    for (let i = 0; i < p.acceptedAnswers.length; i++) {
      const raw = p.acceptedAnswers[i];
      if (typeof raw !== 'string') {
        return fail('VALIDATION_FAILED', 'Each accepted answer must be a string', `settings.acceptedAnswers[${i}]`);
      }
      if (raw.trim() === '') {
        cleaned.push('');
        continue;
      }
      const norm = normalizeText(raw, next.maxLength);
      if (!norm.ok) {
        return fail(
          norm.code,
          `Accepted answer must be at most ${next.maxLength} characters`,
          `settings.acceptedAnswers[${i}]`,
        );
      }
      cleaned.push(norm.text);
    }
    next.acceptedAnswers = cleaned.length > 0 ? cleaned : [''];
  }

  return { ok: true, value: next };
}

export function validateLeaderboardSettings(
  current: LeaderboardSettings,
  patch: unknown,
): ValidationResult<LeaderboardSettings> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return fail('VALIDATION_FAILED', 'settings must be an object', 'settings');
  }
  const p = patch as Record<string, unknown>;
  const next: LeaderboardSettings = { ...current };

  if (p.topCount !== undefined) {
    if (
      typeof p.topCount !== 'number' ||
      !Number.isInteger(p.topCount) ||
      p.topCount < 1 ||
      p.topCount > 50
    ) {
      return fail('VALIDATION_FAILED', 'topCount must be 1..50', 'settings.topCount');
    }
    next.topCount = p.topCount;
  }
  if (p.showAllParticipants !== undefined) {
    if (typeof p.showAllParticipants !== 'boolean') {
      return fail('VALIDATION_FAILED', 'showAllParticipants must be boolean', 'settings.showAllParticipants');
    }
    next.showAllParticipants = p.showAllParticipants;
  }
  if (p.celebrateConfetti !== undefined) {
    if (typeof p.celebrateConfetti !== 'boolean') {
      return fail('VALIDATION_FAILED', 'celebrateConfetti must be boolean', 'settings.celebrateConfetti');
    }
    next.celebrateConfetti = p.celebrateConfetti;
  }

  return { ok: true, value: next };
}

// ───────────────────────────── New Slide Type Submission Validators ─────────────────────────────
export function validateOpenEndedSubmission(
  slide: OpenEndedSlide,
  rawText: unknown,
): ValidationResult<string> {
  if (typeof rawText !== 'string') {
    return fail('TEXT_EMPTY', 'Enter your answer', 'text');
  }
  const res = normalizeText(rawText, slide.settings.maxLength);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Answer cannot be empty'
        : `Answer must be at most ${slide.settings.maxLength} characters`,
      'text',
    );
  }
  return { ok: true, value: res.text };
}

export function validateQaSubmission(
  _slide: QaSlide,
  rawText: unknown,
): ValidationResult<string> {
  if (typeof rawText !== 'string') {
    return fail('TEXT_EMPTY', 'Enter your question', 'text');
  }
  const res = normalizeText(rawText, LIMITS.qaMaxLen);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Question cannot be empty'
        : `Question must be at most ${LIMITS.qaMaxLen} characters`,
      'text',
    );
  }
  return { ok: true, value: res.text };
}

export function validatePinOnImageSubmission(
  slide: PinOnImageSlide,
  rawPins: unknown,
): ValidationResult<PinPoint[]> {
  if (!Array.isArray(rawPins) || rawPins.length === 0) {
    return fail('VALIDATION_FAILED', 'Place at least one pin on the image', 'pins');
  }
  if (rawPins.length > slide.settings.pinsPerParticipant) {
    return fail(
      'VALIDATION_FAILED',
      `Place at most ${slide.settings.pinsPerParticipant} pin(s)`,
      'pins',
    );
  }
  const out: PinPoint[] = [];
  for (let i = 0; i < rawPins.length; i++) {
    const item = rawPins[i];
    if (!item || typeof item !== 'object') {
      return fail('VALIDATION_FAILED', 'Invalid pin coordinate', `pins[${i}]`);
    }
    const pt = item as Record<string, unknown>;
    if (
      typeof pt.x !== 'number' || !Number.isFinite(pt.x) || pt.x < 0 || pt.x > 100 ||
      typeof pt.y !== 'number' || !Number.isFinite(pt.y) || pt.y < 0 || pt.y > 100
    ) {
      return fail('VALIDATION_FAILED', 'Pin coordinates must be between 0 and 100', `pins[${i}]`);
    }
    out.push({
      x: Math.round(pt.x * 100) / 100,
      y: Math.round(pt.y * 100) / 100,
    });
  }
  return { ok: true, value: out };
}

export function validateSelectAnswerSubmission(
  slide: SelectAnswerSlide,
  rawChoiceIds: unknown,
): ValidationResult<OptionId[]> {
  if (!Array.isArray(rawChoiceIds) || rawChoiceIds.length === 0) {
    return fail('INVALID_CHOICE', 'Select at least one option', 'choiceIds');
  }
  const maxAllowed = slide.settings.allowMultipleSelection ? slide.options.length : 1;
  if (rawChoiceIds.length > maxAllowed) {
    return fail('TOO_MANY_CHOICES', `Select at most ${maxAllowed} option(s)`, 'choiceIds');
  }
  const validIds = new Set(slide.options.map((o) => o.id));
  const unique: OptionId[] = [];
  const seen = new Set<string>();
  for (const id of rawChoiceIds) {
    if (typeof id !== 'string' || !validIds.has(id)) {
      return fail('INVALID_CHOICE', 'Selected option does not exist', 'choiceIds');
    }
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return { ok: true, value: unique };
}

export function validateTypeAnswerSubmission(
  slide: TypeAnswerSlide,
  rawText: unknown,
): ValidationResult<string> {
  if (typeof rawText !== 'string') {
    return fail('TEXT_EMPTY', 'Enter your answer', 'text');
  }
  const res = normalizeText(rawText, slide.settings.maxLength);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Answer cannot be empty'
        : `Answer must be at most ${slide.settings.maxLength} characters`,
      'text',
    );
  }
  return { ok: true, value: res.text };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{1,22}[a-z0-9]$/;

export function validateEmail(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Email is required', 'email');
  }
  const email = raw.trim().toLowerCase();
  if (email.length === 0 || email.length > LIMITS.emailMax || !EMAIL_RE.test(email)) {
    return fail('VALIDATION_FAILED', 'Enter a valid email address', 'email');
  }
  return { ok: true, value: email };
}

export function validateUsername(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Username is required', 'username');
  }
  const username = raw.trim().toLowerCase();
  if (
    username.length < LIMITS.usernameMin ||
    username.length > LIMITS.usernameMax ||
    !USERNAME_RE.test(username)
  ) {
    return fail(
      'VALIDATION_FAILED',
      `Username must be ${LIMITS.usernameMin}–${LIMITS.usernameMax} characters (a-z, 0-9, ., _, -)`,
      'username',
    );
  }
  return { ok: true, value: username };
}

export function validateDisplayName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Display name is required', 'displayName');
  }
  const res = normalizeText(raw, LIMITS.displayNameMax);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Display name is required'
        : `Display name must be at most ${LIMITS.displayNameMax} characters`,
      'displayName',
    );
  }
  return { ok: true, value: res.text };
}

export function validatePassword(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Password is required', 'password');
  }
  if (raw.length < LIMITS.passwordMin) {
    return fail(
      'VALIDATION_FAILED',
      `Password must be at least ${LIMITS.passwordMin} characters`,
      'password',
    );
  }
  if (raw.length > LIMITS.passwordMax) {
    return fail(
      'VALIDATION_FAILED',
      `Password must be at most ${LIMITS.passwordMax} characters`,
      'password',
    );
  }
  return { ok: true, value: raw };
}

export function validateFolderName(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return fail('VALIDATION_FAILED', 'Folder name must be a string', 'name');
  }
  const res = normalizeText(raw, 60);
  if (!res.ok) {
    return fail(
      res.code,
      res.code === 'TEXT_EMPTY'
        ? 'Folder name is required'
        : 'Folder name must be at most 60 characters',
      'name',
    );
  }
  return { ok: true, value: res.text };
}
