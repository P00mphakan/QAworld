/**
 * MentiLive shared limits, defaults and constants.
 * Isomorphic: no node:* or DOM dependencies.
 */

import type {
  DeckSettings,
  LeaderboardSettings,
  MultipleChoiceSettings,
  OpenEndedSettings,
  PinOnImageSettings,
  QaSettings,
  SelectAnswerSettings,
  SlideRuntimeState,
  TypeAnswerSettings,
  WordCloudSettings,
} from './types.js';

export const LIMITS = {
  // Deck & slides
  deckTitleMin: 1,
  deckTitleMax: 120,
  maxSlidesPerDeck: 100,
  questionMin: 1,
  questionMax: 200,
  descriptionMax: 300,

  // Multiple Choice
  mcOptionsMin: 2,
  mcOptionsMax: 8,
  mcOptionLabelMin: 1,
  mcOptionLabelMax: 80,

  // Word Cloud
  wcWordsPerSubmissionMin: 1,
  wcWordsPerSubmissionMax: 3,
  wcMaxWordLength: 25,
  wcMaxSubmissionsMin: 1,
  wcMaxSubmissionsMax: 20,
  wcTopN: 300,
  wcMaxDistinctKeys: 20_000,
  wcTooltipNamesMax: 50,

  // Open Ended & Q&A
  openEndedMaxLenMin: 50,
  openEndedMaxLenMax: 500,
  openEndedDefaultMaxLen: 250,
  openEndedMaxSubmissionsMax: 10,
  openEndedItemsMax: 200,
  qaMaxLen: 280,
  qaMaxQuestionsMax: 10,
  qaItemsMax: 200,

  // Pin on Image
  pinMaxImageDataUrlBytes: 380 * 1024,
  pinMaxPerParticipant: 3,
  pinZoneMinRadius: 2,
  pinZoneMaxRadius: 50,

  // Quiz: Select Answer & Type Answer
  selectAnswerOptionsMin: 2,
  selectAnswerOptionsMax: 6,
  quizTimerMinSeconds: 5,
  quizTimerMaxSeconds: 120,
  quizDefaultTimerSeconds: 20,
  typeAnswerMaxLengthMin: 1,
  typeAnswerMaxLengthMax: 80,
  typeAnswerDefaultMaxLen: 50,
  typeAnswerMaxAccepted: 20,

  // Participant & payload bounds
  roomCodeLength: 6,
  nameMin: 1,
  nameMax: 24,
  /** UTF-16 cap evaluated before NFC + grapheme segmentation. */
  rawTextMaxUtf16: 200,
  participantBodyMaxBytes: 2 * 1024,
  adminBodyMaxBytes: 512 * 1024,
  maxParticipantsPerSession: 20_000,
  maxSubmissionsPerSession: 1_000_000,
  idempotencyWindow: 16,
  feedBufferMax: 200,
  feedPageMax: 50,

  // Custom background audio (1 per user, stored via Vercel Blob / local fallback)
  customAudioMaxBytes: 4 * 1024 * 1024,

  // Accounts & auth
  usernameMin: 3,
  usernameMax: 24,
  displayNameMin: 1,
  displayNameMax: 40,
  passwordMin: 6,
  passwordMax: 128,
  emailMax: 120,

  // Rate limits (NAT-friendly for campus / conference Wi-Fi where hundreds share 1 IP)
  joinPerMinPerIp: 2000,
  submitPerParticipantBurst: 5,
  submitPerParticipantPerSec: 1,
  submitPerIpPerSec: 500,
  adminLoginPerMinPerIp: 5,
} as const;

export const POLL_INTERVALS = {
  audienceLocalMs: 450,
  audienceEdgeMs: 600,
  audienceJitterMs: 120,
  presenterLocalMs: 300,
  presenterEdgeMs: 500,
  pingMs: 60_000,
  pingJitterMs: 15_000,
  onlineWindowMs: 150_000,
  autosaveDebounceMs: 600,
} as const;

export const DEFAULT_DECK_SETTINGS: Readonly<DeckSettings> = {
  theme: 'light',
  showNamesInFeed: true,
  showResultsOnPhones: false,
  showQrOnSlides: true,
  language: 'th',
  bgmTrack: 'none',
  bgmVolume: 0.6,
  seasonalTheme: 'none',
};

export const DEFAULT_SLIDE_RUNTIME_STATE: Readonly<SlideRuntimeState> = {
  votingLocked: false,
  resultsHidden: false,
};

export const DEFAULT_WORDCLOUD_SETTINGS: Readonly<WordCloudSettings> = {
  wordsPerSubmission: 1,
  maxWordLength: LIMITS.wcMaxWordLength,
  allowMultipleSubmissions: true,
  maxSubmissionsPerParticipant: 10,
};

export const DEFAULT_MC_SETTINGS: Readonly<MultipleChoiceSettings> = {
  allowMultipleSelection: false,
  maxSelections: 1,
  allowChangeAnswer: true,
  showPercentages: false,
};

export const DEFAULT_OPEN_ENDED_SETTINGS: Readonly<OpenEndedSettings> = {
  maxLength: LIMITS.openEndedDefaultMaxLen,
  allowMultipleSubmissions: true,
  maxSubmissionsPerParticipant: 3,
  layout: 'grid',
};

export const DEFAULT_QA_SETTINGS: Readonly<QaSettings> = {
  allowUpvotes: true,
  allowMultipleQuestions: true,
  maxQuestionsPerParticipant: 5,
  showAnsweredFilter: true,
};

export const DEFAULT_PIN_ON_IMAGE_SETTINGS: Readonly<PinOnImageSettings> = {
  imageUrl: '',
  pinsPerParticipant: 1,
  allowChangeAnswer: true,
  targetZone: null,
  showPinsImmediately: true,
};

export const DEFAULT_SELECT_ANSWER_SETTINGS: Readonly<SelectAnswerSettings> = {
  timerSeconds: LIMITS.quizDefaultTimerSeconds,
  fasterGetsMorePoints: true,
  showCorrectAfterClose: true,
  allowMultipleSelection: false,
};

export const DEFAULT_TYPE_ANSWER_SETTINGS: Readonly<TypeAnswerSettings> = {
  acceptedAnswers: [''],
  caseSensitive: false,
  timerSeconds: LIMITS.quizDefaultTimerSeconds,
  fasterGetsMorePoints: true,
  maxLength: LIMITS.typeAnswerDefaultMaxLen,
};

export const DEFAULT_LEADERBOARD_SETTINGS: Readonly<LeaderboardSettings> = {
  topCount: 5,
  showAllParticipants: true,
  celebrateConfetti: true,
};

export const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
