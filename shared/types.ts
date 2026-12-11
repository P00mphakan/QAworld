/**
 * MentiLive shared domain types & API DTOs.
 * Isomorphic: imported by src/ (Vite), server/ (tsx / Node ESM) and api/ (@vercel/node).
 * Spec: docs/ARCHITECTURE.md §6 (models), §8 (REST), §19 (Vercel addendum).
 */

// ───────────────────────────── Identifiers ─────────────────────────────
export type DeckId = string;
export type SlideId = string;
export type OptionId = string;
export type SessionId = string;
export type ParticipantId = string;
export type SubmissionId = string;
export type UserId = string;
/** Exactly 6 ASCII digits, e.g. "123456" (displayed "123 456"). */
export type RoomCode = string;

export type SlideType = 'wordcloud' | 'multiple_choice';
export type ThemeId = 'light' | 'warm' | 'dark';
export type UiLanguage = 'th' | 'en';
export type StorageMode = 'redis' | 'memory';

// ───────────────────────────── User Accounts, Collaborators & Logs ─────────────────────────────
export interface UserAccount {
  id: UserId;
  username: string;
  email: string;
  displayName: string;
  createdAt: number;
}

export interface ProjectCollaborator {
  userId: UserId;
  username: string;
  email: string;
  displayName: string;
  role: 'editor';
  addedAt: number;
  addedBy: UserId;
}

export interface ProjectLogEntry {
  id: string;
  deckId: DeckId;
  userId: UserId;
  userName: string;
  action: string;
  detail: string;
  ts: number;
}

// ───────────────────────────── Deck & slides ─────────────────────────────
export interface Deck {
  id: DeckId;
  title: string;
  roomCode: RoomCode;
  ownerId: UserId;
  ownerName: string;
  collaborators: ProjectCollaborator[];
  slides: Slide[];
  settings: DeckSettings;
  live: LiveState;
  activeSessionId: SessionId;
  sessions: SessionMeta[];
  /** Optimistic concurrency; +1 on every mutation. */
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface DeckSettings {
  theme: ThemeId;
  showNamesInFeed: boolean;
  showResultsOnPhones: boolean;
  showQrOnSlides: boolean;
  language: UiLanguage;
}

export interface LiveState {
  isLive: boolean;
  activeSlideId: SlideId | null;
  /** Bumps on any audience-visible change (= PublicRoomState.v). */
  stateVersion: number;
  startedAt: number | null;
  /** Epoch ms when activeSlideId became active; used to compute responseMs. */
  slideActivatedAt: number | null;
}

export interface SessionMeta {
  id: SessionId;
  label: string;
  createdAt: number;
  archivedAt: number | null;
}

export interface SlideRuntimeState {
  votingLocked: boolean;
  resultsHidden: boolean;
}

interface BaseSlide {
  id: SlideId;
  type: SlideType;
  question: string;
  description?: string;
  state: SlideRuntimeState;
  createdAt: number;
  updatedAt: number;
}

export interface WordCloudSettings {
  /** Number of input boxes per submission. */
  wordsPerSubmission: 1 | 2 | 3;
  /** Max graphemes per word (1..25). */
  maxWordLength: number;
  allowMultipleSubmissions: boolean;
  /** Anti-abuse cap when allowMultipleSubmissions is true (1..20). */
  maxSubmissionsPerParticipant: number;
}

export interface WordCloudSlide extends BaseSlide {
  type: 'wordcloud';
  settings: WordCloudSettings;
}

export interface ChoiceOption {
  id: OptionId;
  label: string;
  /** Optional hex override; otherwise theme palette by index. */
  color?: string;
  /** Optional quiz toggle; when >=1 option has isCorrect: true, slide scores speed + correctness. */
  isCorrect?: boolean;
}

export interface MultipleChoiceSettings {
  allowMultipleSelection: boolean;
  /** 2..options.length when allowMultipleSelection, otherwise forced to 1. */
  maxSelections: number;
  allowChangeAnswer: boolean;
  /** false → show raw counts. */
  showPercentages: boolean;
}

export interface MultipleChoiceSlide extends BaseSlide {
  type: 'multiple_choice';
  options: ChoiceOption[];
  settings: MultipleChoiceSettings;
}

export type Slide = WordCloudSlide | MultipleChoiceSlide;

// ───────────────────────────── Participants & submissions ─────────────────────────────
export interface Participant {
  id: ParticipantId;
  sessionId: SessionId;
  name: string;
  joinedAt: number;
  lastSeenAt: number;
}

export interface WordEntry {
  /** Normalized display text (normalizeText). */
  text: string;
  /** Grouping key (wordKey). */
  key: string;
}

export interface SubmissionRecord {
  id: SubmissionId;
  deckId: DeckId;
  sessionId: SessionId;
  slideId: SlideId;
  slideType: SlideType;
  participantId: ParticipantId;
  participantName: string;
  clientSubmissionId: string;
  submittedAt: number;
  choiceIds?: OptionId[];
  words?: WordEntry[];
  /** MC: id of the earlier answer this record replaced. */
  supersedes?: SubmissionId;
  /** MC: true once a newer answer from the same participant replaced this one. */
  replaced?: boolean;
  deleted?: boolean;
  /** Math.max(0, submittedAt - slideActivatedAt) when available. */
  responseMs?: number;
  /** Defined only for MC slides with >= 1 option marked isCorrect. */
  isCorrect?: boolean;
  /** 1000 base + up to 500 speed bonus over 30s when isCorrect === true; 0 when false. */
  points?: number;
}

// ───────────────────────────── Aggregates ─────────────────────────────
export interface MultipleChoiceAggregate {
  type: 'multiple_choice';
  slideId: SlideId;
  counts: Record<OptionId, number>;
  totalSelections: number;
  respondents: number;
  updatedAt: number;
}

export interface WordCount {
  key: string;
  text: string;
  count: number;
}

export interface WordCloudAggregate {
  type: 'wordcloud';
  slideId: SlideId;
  /** ≤ LIMITS.wcTopN, sorted by count desc. */
  top: WordCount[];
  totalEntries: number;
  distinctWords: number;
  respondents: number;
  overflowed: boolean;
  updatedAt: number;
}

export type SlideAggregate = MultipleChoiceAggregate | WordCloudAggregate;

// ───────────────────────────── Feed & public room state ─────────────────────────────
export interface FeedItem {
  submissionId: SubmissionId;
  slideId: SlideId;
  participantId: ParticipantId;
  /** "" when deck.settings.showNamesInFeed is false. */
  name: string;
  /** MC: option labels joined " · "; WC: words joined ", ". */
  answer: string;
  ts: number;
}

export type PublicSlide =
  | {
      id: SlideId;
      type: 'wordcloud';
      question: string;
      description?: string;
      votingLocked: boolean;
      settings: WordCloudSettings;
    }
  | {
      id: SlideId;
      type: 'multiple_choice';
      question: string;
      description?: string;
      votingLocked: boolean;
      options: Pick<ChoiceOption, 'id' | 'label' | 'color'>[];
      settings: MultipleChoiceSettings;
    };

/** Identical for every caller → edge-cacheable (§19.5). Never contains per-user data. */
export interface PublicRoomState {
  v: number;
  code: RoomCode;
  deckTitle: string;
  theme: ThemeId;
  language: UiLanguage;
  isLive: boolean;
  slideIndex: number | null;
  slideCount: number;
  slide: PublicSlide | null;
  showResultsOnPhones: boolean;
  /** Present only when showResultsOnPhones && active slide results are not hidden. */
  results?: SlideAggregate;
}

// ───────────────────────────── API envelope & errors ─────────────────────────────
export type ErrorCode =
  | 'BAD_REQUEST'
  | 'INVALID_JSON'
  | 'UNAUTHORIZED'
  | 'TOKEN_INVALID'
  | 'SESSION_RESET'
  | 'FORBIDDEN'
  | 'ROOM_NOT_FOUND'
  | 'DECK_NOT_FOUND'
  | 'SLIDE_NOT_FOUND'
  | 'SUBMISSION_NOT_FOUND'
  | 'ROOM_NOT_LIVE'
  | 'SLIDE_NOT_ACTIVE'
  | 'VOTING_LOCKED'
  | 'ALREADY_ANSWERED'
  | 'SUBMISSION_LIMIT_REACHED'
  | 'DUPLICATE_ENTRY'
  | 'VERSION_CONFLICT'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_CHOICE'
  | 'TOO_MANY_CHOICES'
  | 'TEXT_EMPTY'
  | 'TEXT_TOO_LONG'
  | 'NAME_INVALID'
  | 'VALIDATION_FAILED'
  | 'RATE_LIMITED'
  | 'ROOM_FULL'
  | 'SERVER_BUSY'
  | 'ADMIN_PIN_REQUIRED'
  | 'USER_NOT_FOUND'
  | 'EMAIL_TAKEN'
  | 'USERNAME_TAKEN'
  | 'INVALID_CREDENTIALS'
  | 'ALREADY_COLLABORATOR'
  | 'INTERNAL';

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string; field?: string; details?: unknown };
}

export type ApiOk<T extends object = object> = { ok: true } & T;
export type ApiResult<T extends object = object> = ApiOk<T> | ApiErrorBody;

// ───────────────────────────── System DTOs ─────────────────────────────
export interface HealthResponse {
  ok: true;
  uptimeS: number;
  version: string;
  storageMode: StorageMode;
  persistent: boolean;
}

export interface JoinUrlCandidate {
  iface: string;
  address: string;
  url: string;
}

export interface ServerInfoResponse {
  ok: true;
  version: string;
  port: number;
  preferredBaseUrl: string | null;
  candidates: JoinUrlCandidate[];
  storageMode: StorageMode;
  persistent: boolean;
  storageWarning?: string;
  /** true when running on Vercel (process.env.VERCEL). */
  serverless: boolean;
}

export interface AdminMeResponse {
  ok: true;
  isAdmin: boolean;
  pinRequired: boolean;
  via: 'loopback' | 'cookie' | null;
}

// ───────────────────────────── Auth, Collaborator & Log DTOs ─────────────────────────────
export interface AuthSignupRequest {
  email: string;
  username?: string;
  displayName: string;
  password: string;
}

export interface AuthLoginRequest {
  identifier: string;
  password: string;
}

export interface AuthMeResponse {
  ok: true;
  user: UserAccount | null;
}

export interface UserSearchResponse {
  ok: true;
  users: UserAccount[];
}

export interface AddCollaboratorRequest {
  /** Email or username of registered member. */
  identifier: string;
}

export interface ProjectLogsResponse {
  ok: true;
  logs: ProjectLogEntry[];
}

// ───────────────────────────── Deck DTOs ─────────────────────────────
export interface DeckSummary {
  id: DeckId;
  title: string;
  roomCode: RoomCode;
  ownerId: UserId;
  ownerName: string;
  collaboratorCount: number;
  myRole: 'owner' | 'collaborator';
  slideCount: number;
  isLive: boolean;
  updatedAt: number;
  responseCount: number;
}

export interface CreateDeckRequest {
  title?: string;
  withStarterSlides?: boolean;
}

export interface PatchDeckRequest {
  version: number;
  title?: string;
  settings?: Partial<DeckSettings>;
}

export interface CreateSlideRequest {
  version: number;
  type: SlideType;
  afterSlideId?: SlideId;
  question?: string;
}

export interface PatchSlideRequest {
  version: number;
  question?: string;
  description?: string;
  options?: ChoiceOption[];
  settings?: Partial<WordCloudSettings> | Partial<MultipleChoiceSettings>;
}

export interface ReorderSlidesRequest {
  version: number;
  slideIds: SlideId[];
}

export interface LiveStateRequest {
  activeSlideId?: SlideId;
  /** Target slide for votingLocked/resultsHidden; defaults to the active slide. */
  slideId?: SlideId;
  votingLocked?: boolean;
  resultsHidden?: boolean;
}

// ───────────────────────────── Participant DTOs ─────────────────────────────
export interface JoinRequest {
  name: string;
  participantId?: ParticipantId;
  token?: string;
}

export interface JoinResponse {
  ok: true;
  participantId: ParticipantId;
  token: string;
  name: string;
  room: PublicRoomState;
}

export interface SubmitMultipleChoiceRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  choiceIds: OptionId[];
}

export interface SubmitWordCloudRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  words: string[];
}

export type SubmitRequest = SubmitMultipleChoiceRequest | SubmitWordCloudRequest;

export interface SubmitResponse {
  ok: true;
  submissionId: SubmissionId;
  /** WC: accepted display texts. */
  accepted: string[];
  /** WC: words dropped as duplicates of this participant's earlier entries. */
  skipped?: string[];
  /** Submissions still allowed for this participant on this slide. */
  remaining: number;
  /** MC: the participant's current selection. */
  choiceIds?: OptionId[];
}

export interface MySlideStatus {
  submitted: number;
  remaining: number;
  choiceIds?: OptionId[];
}

export interface MeResponse {
  ok: true;
  participantId: ParticipantId;
  name: string;
  slideStatus?: MySlideStatus;
}

export interface RoomStateResponse {
  ok: true;
  room: PublicRoomState;
}

// ───────────────────────────── Presenter live polling (§19.6) ─────────────────────────────
export interface LiveUnchangedResponse {
  ok: true;
  changed: false;
  version: number;
  onlineParticipants: number;
}

export interface LiveChangedResponse {
  ok: true;
  changed: true;
  version: number;
  onlineParticipants: number;
  participants: number;
  deckVersion: number;
  live: LiveState;
  sessionId: SessionId;
  slideStates: Record<SlideId, SlideRuntimeState>;
  aggregates: Record<SlideId, SlideAggregate>;
  feed: FeedItem[];
  storageMode: StorageMode;
}

export type LiveResponse = LiveUnchangedResponse | LiveChangedResponse;

// ───────────────────────────── Results management DTOs ─────────────────────────────
export interface ResultsResponse {
  ok: true;
  sessionId: SessionId;
  aggregates: Record<SlideId, SlideAggregate>;
  participants: number;
}

export interface Paginated<T> {
  ok: true;
  items: T[];
  nextCursor: string | null;
  total: number;
}

export interface WordRespondentsResponse {
  ok: true;
  key: string;
  text: string;
  count: number;
  names: string[];
}

export type CsvExportKind = 'responses' | 'summary' | 'full_report' | 'questions' | 'leaderboard';

export interface ParticipantAnswerCell {
  submissionId: SubmissionId;
  answer: string;
  isCorrect?: boolean;
  responseMs?: number;
  points?: number;
  submittedAt: number;
}

export interface ParticipantRankingEntry {
  rank: number;
  participantId: ParticipantId;
  name: string;
  engagementPct: number;
  answeredCount: number;
  totalSlides: number;
  correctCount: number;
  quizCount: number;
  totalPoints: number;
  avgResponseMs: number | null;
  fastestResponseMs: number | null;
  answersBySlide: Record<SlideId, ParticipantAnswerCell>;
}

export interface QuestionResultSummary {
  slideId: SlideId;
  index: number;
  type: SlideType;
  question: string;
  respondentCount: number;
  totalParticipants: number;
  hasCorrectAnswer: boolean;
  correctRatePct: number | null;
  aggregate: SlideAggregate;
}

export interface DeckResultsSummaryResponse {
  ok: true;
  sessionId: SessionId;
  totalParticipants: number;
  avgEngagementPct: number;
  questions: QuestionResultSummary[];
  leaderboard: ParticipantRankingEntry[];
}
