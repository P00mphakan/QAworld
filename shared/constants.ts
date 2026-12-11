/**
 * MentiLive shared limits, defaults and constants.
 * Isomorphic: no node:* or DOM dependencies.
 */

import type {
  DeckSettings,
  MultipleChoiceSettings,
  SlideRuntimeState,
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

  // Participant & payload bounds
  roomCodeLength: 6,
  nameMin: 1,
  nameMax: 24,
  /** UTF-16 cap evaluated before NFC + grapheme segmentation. */
  rawTextMaxUtf16: 200,
  participantBodyMaxBytes: 2 * 1024,
  adminBodyMaxBytes: 256 * 1024,
  maxParticipantsPerSession: 20_000,
  maxSubmissionsPerSession: 1_000_000,
  idempotencyWindow: 16,
  feedBufferMax: 200,
  feedPageMax: 50,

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
  audienceLocalMs: 1_000,
  audienceEdgeMs: 2_000,
  audienceJitterMs: 500,
  presenterLocalMs: 300,
  presenterEdgeMs: 1_000,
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

export const THAI_DIGITS = '๐๑๒๓๔๕๖๗๘๙';
