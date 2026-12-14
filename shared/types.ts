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
export type FolderId = string;
/** Exactly 6 ASCII digits, e.g. "123456" (displayed "123 456"). */
export type RoomCode = string;

export type SlideType =
  | 'wordcloud'
  | 'multiple_choice'
  | 'open_ended'
  | 'qa'
  | 'pin_on_image'
  | 'select_answer'
  | 'type_answer'
  | 'leaderboard';
export type ThemeId = 'light' | 'warm' | 'dark';
export type BgmTrackId =
  | 'none'
  | 'sunny_marimba'
  | 'gentle_quiz'
  | 'acoustic_cafe'
  | 'custom';
export type SeasonalThemeId = 'none' | 'christmas' | 'new_year';
export type UiLanguage = 'th' | 'en';
export type StorageMode = 'redis' | 'memory';

export interface UserCustomAudio {
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
}

// ───────────────────────────── User Accounts, Collaborators & Logs ─────────────────────────────
export interface UserAccount {
  id: UserId;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  customAudio?: UserCustomAudio | null;
  emailVerified?: boolean;
  language?: UiLanguage;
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

export interface ProjectFolder {
  id: FolderId;
  name: string;
  ownerId: UserId;
  createdAt: number;
  updatedAt: number;
  projectCount?: number;
}

// ───────────────────────────── Deck & slides ─────────────────────────────
export interface Deck {
  id: DeckId;
  title: string;
  roomCode: RoomCode;
  ownerId: UserId;
  ownerName: string;
  folderId?: FolderId | null;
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
  bgmTrack?: BgmTrackId;
  bgmVolume?: number;
  seasonalTheme?: SeasonalThemeId;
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

export type QuizPhase = 'lobby' | 'running' | 'revealed';

export interface LobbyPlayer {
  id: ParticipantId;
  name: string;
  joinedAt: number;
}

export interface SlideRuntimeState {
  votingLocked: boolean;
  resultsHidden: boolean;
  quizPhase?: QuizPhase;
  quizStartedAt?: number | null;
  quizEndsAt?: number | null;
  answerRevealed?: boolean;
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

export type SlideImageLayout = 'center' | 'left' | 'right';

export interface MultipleChoiceSettings {
  allowMultipleSelection: boolean;
  /** 2..options.length when allowMultipleSelection, otherwise forced to 1. */
  maxSelections: number;
  allowChangeAnswer: boolean;
  /** false → show raw counts. */
  showPercentages: boolean;
  /** Optional question illustration image (compressed WebP/JPEG Data URL or URL). */
  imageUrl?: string | null;
  /** Presentation layout when imageUrl is set: center (top), left, or right. */
  imageLayout?: SlideImageLayout;
}

export interface MultipleChoiceSlide extends BaseSlide {
  type: 'multiple_choice';
  options: ChoiceOption[];
  settings: MultipleChoiceSettings;
}

export interface OpenEndedSettings {
  maxLength: number;
  allowMultipleSubmissions: boolean;
  maxSubmissionsPerParticipant: number;
  layout: 'grid' | 'flow';
}

export interface OpenEndedSlide extends BaseSlide {
  type: 'open_ended';
  settings: OpenEndedSettings;
}

export interface QaSettings {
  allowUpvotes: boolean;
  allowMultipleQuestions: boolean;
  maxQuestionsPerParticipant: number;
  showAnsweredFilter: boolean;
}

export interface QaSlide extends BaseSlide {
  type: 'qa';
  settings: QaSettings;
}

export interface PinPoint {
  x: number;
  y: number;
}

export interface PinTargetZone {
  x: number;
  y: number;
  radius: number;
}

export interface PinOnImageSettings {
  imageUrl: string;
  pinsPerParticipant: 1 | 2 | 3;
  allowChangeAnswer: boolean;
  targetZone?: PinTargetZone | null;
  showPinsImmediately: boolean;
}

export interface PinOnImageSlide extends BaseSlide {
  type: 'pin_on_image';
  settings: PinOnImageSettings;
}

export interface SelectAnswerSettings {
  timerSeconds: number;
  fasterGetsMorePoints: boolean;
  showCorrectAfterClose: boolean;
  allowMultipleSelection: boolean;
  imageUrl?: string | null;
  imageLayout?: SlideImageLayout;
}

export interface SelectAnswerSlide extends BaseSlide {
  type: 'select_answer';
  options: ChoiceOption[];
  settings: SelectAnswerSettings;
}

export interface TypeAnswerSettings {
  acceptedAnswers: string[];
  caseSensitive: boolean;
  timerSeconds: number;
  fasterGetsMorePoints: boolean;
  maxLength: number;
  imageUrl?: string | null;
  imageLayout?: SlideImageLayout;
}

export interface TypeAnswerSlide extends BaseSlide {
  type: 'type_answer';
  settings: TypeAnswerSettings;
}

export interface LeaderboardSettings {
  topCount: number;
  showAllParticipants: boolean;
  celebrateConfetti: boolean;
}

export interface LeaderboardSlide extends BaseSlide {
  type: 'leaderboard';
  settings: LeaderboardSettings;
}

export type Slide =
  | WordCloudSlide
  | MultipleChoiceSlide
  | OpenEndedSlide
  | QaSlide
  | PinOnImageSlide
  | SelectAnswerSlide
  | TypeAnswerSlide
  | LeaderboardSlide;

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
  /** Open Ended / Q&A / Type Answer text entry. */
  text?: string;
  /** Pin on Image normalized 0..100 coordinates. */
  pins?: PinPoint[];
  /** Q&A upvote count. */
  upvotes?: number;
  /** Q&A presenter answered toggle. */
  answered?: boolean;
  /** MC/Pin: id of the earlier answer this record replaced. */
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

export interface OpenEndedItem {
  submissionId: SubmissionId;
  participantName: string;
  text: string;
  submittedAt: number;
}

export interface OpenEndedAggregate {
  type: 'open_ended';
  slideId: SlideId;
  items: OpenEndedItem[];
  totalEntries: number;
  respondents: number;
  updatedAt: number;
}

export interface QaItem {
  submissionId: SubmissionId;
  participantName: string;
  text: string;
  upvotes: number;
  answered: boolean;
  submittedAt: number;
}

export interface QaAggregate {
  type: 'qa';
  slideId: SlideId;
  items: QaItem[];
  totalQuestions: number;
  respondents: number;
  updatedAt: number;
}

export interface PinAggregateItem {
  submissionId: SubmissionId;
  participantName: string;
  x: number;
  y: number;
  inZone?: boolean;
  submittedAt: number;
}

export interface PinOnImageAggregate {
  type: 'pin_on_image';
  slideId: SlideId;
  pins: PinAggregateItem[];
  totalPins: number;
  inZoneCount: number;
  respondents: number;
  updatedAt: number;
}

export interface SelectAnswerAggregate {
  type: 'select_answer';
  slideId: SlideId;
  counts: Record<OptionId, number>;
  totalSelections: number;
  correctCount: number;
  respondents: number;
  updatedAt: number;
}

export interface TypeAnswerCount {
  key: string;
  text: string;
  count: number;
  isCorrect: boolean;
}

export interface TypeAnswerAggregate {
  type: 'type_answer';
  slideId: SlideId;
  topAnswers: TypeAnswerCount[];
  totalEntries: number;
  correctCount: number;
  respondents: number;
  updatedAt: number;
}

export interface LeaderboardAggregate {
  type: 'leaderboard';
  slideId: SlideId;
  totalParticipants: number;
  entries: ParticipantRankingEntry[];
  updatedAt: number;
}

export type SlideAggregate =
  | MultipleChoiceAggregate
  | WordCloudAggregate
  | OpenEndedAggregate
  | QaAggregate
  | PinOnImageAggregate
  | SelectAnswerAggregate
  | TypeAnswerAggregate
  | LeaderboardAggregate;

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
      quizPhase?: QuizPhase;
      options: Pick<ChoiceOption, 'id' | 'label' | 'color'>[];
      settings: MultipleChoiceSettings;
    }
  | {
      id: SlideId;
      type: 'open_ended';
      question: string;
      description?: string;
      votingLocked: boolean;
      settings: OpenEndedSettings;
    }
  | {
      id: SlideId;
      type: 'qa';
      question: string;
      description?: string;
      votingLocked: boolean;
      settings: QaSettings;
    }
  | {
      id: SlideId;
      type: 'pin_on_image';
      question: string;
      description?: string;
      votingLocked: boolean;
      quizPhase?: QuizPhase;
      answerRevealed?: boolean;
      settings: Omit<PinOnImageSettings, 'targetZone'> & {
        /** Included only when answerRevealed is true. */
        targetZone?: PinTargetZone | null;
      };
    }
  | {
      id: SlideId;
      type: 'select_answer';
      question: string;
      description?: string;
      votingLocked: boolean;
      quizPhase?: QuizPhase;
      quizStartedAt?: number | null;
      quizEndsAt?: number | null;
      answerRevealed?: boolean;
      /** isCorrect is omitted until answerRevealed === true. */
      options: (Pick<ChoiceOption, 'id' | 'label' | 'color'> & { isCorrect?: boolean })[];
      settings: SelectAnswerSettings;
    }
  | {
      id: SlideId;
      type: 'type_answer';
      question: string;
      description?: string;
      votingLocked: boolean;
      quizPhase?: QuizPhase;
      quizStartedAt?: number | null;
      quizEndsAt?: number | null;
      answerRevealed?: boolean;
      /** Revealed only when answerRevealed === true. */
      acceptedAnswers?: string[];
      settings: Omit<TypeAnswerSettings, 'acceptedAnswers'>;
    }
  | {
      id: SlideId;
      type: 'leaderboard';
      question: string;
      description?: string;
      votingLocked: boolean;
      settings: LeaderboardSettings;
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
  /** True when the deck has any scored quiz, target-zone pin, or leaderboard slide. */
  hasLeaderboard: boolean;
  /** Present only when showResultsOnPhones && active slide results are not hidden. */
  results?: SlideAggregate;
  /** Live Q&A items for participant upvoting when active slide is 'qa'. */
  qaItems?: QaItem[];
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
  | 'FOLDER_NOT_FOUND'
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

export interface UpdateProfileRequest {
  displayName?: string;
  avatarUrl?: string | null;
  language?: UiLanguage;
}

export interface ChangeEmailRequest {
  email: string;
  password: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface DeleteAccountRequest {
  password: string;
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
  folderId?: FolderId | null;
  collaboratorCount: number;
  myRole: 'owner' | 'collaborator';
  slideCount: number;
  isLive: boolean;
  updatedAt: number;
  responseCount: number;
  theme?: ThemeId;
  previewSlides?: Slide[];
  previewAggregates?: Record<SlideId, SlideAggregate>;
}

export interface CreateDeckRequest {
  title?: string;
  withStarterSlides?: boolean;
  templateId?: string;
  folderId?: FolderId | null;
}

export interface PatchDeckRequest {
  version: number;
  title?: string;
  folderId?: FolderId | null;
  settings?: Partial<DeckSettings>;
}

export interface DuplicateDeckRequest {
  folderId?: FolderId | null;
  title?: string;
}

export interface CreateFolderRequest {
  name: string;
}

export interface PatchFolderRequest {
  name: string;
}

export interface FolderListResponse {
  ok: true;
  folders: ProjectFolder[];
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
  settings?:
    | Partial<WordCloudSettings>
    | Partial<MultipleChoiceSettings>
    | Partial<OpenEndedSettings>
    | Partial<QaSettings>
    | Partial<PinOnImageSettings>
    | Partial<SelectAnswerSettings>
    | Partial<TypeAnswerSettings>
    | Partial<LeaderboardSettings>;
}

export interface ReorderSlidesRequest {
  version: number;
  slideIds: SlideId[];
}

export interface LiveStateRequest {
  activeSlideId?: SlideId;
  /** Target slide for votingLocked/resultsHidden/quiz actions; defaults to the active slide. */
  slideId?: SlideId;
  votingLocked?: boolean;
  resultsHidden?: boolean;
  quizAction?: 'lobby' | 'start' | 'reveal' | 'reset_timer';
  answerRevealed?: boolean;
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

export interface SubmitOpenEndedRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  text: string;
}

export interface SubmitQaRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  text: string;
}

export interface SubmitPinOnImageRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  pins: PinPoint[];
}

export interface SubmitSelectAnswerRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  choiceIds: OptionId[];
}

export interface SubmitTypeAnswerRequest {
  slideId: SlideId;
  clientSubmissionId: string;
  text: string;
}

export type SubmitRequest =
  | SubmitMultipleChoiceRequest
  | SubmitWordCloudRequest
  | SubmitOpenEndedRequest
  | SubmitQaRequest
  | SubmitPinOnImageRequest
  | SubmitSelectAnswerRequest
  | SubmitTypeAnswerRequest;

export interface QaUpvoteRequest {
  slideId: SlideId;
  submissionId: SubmissionId;
}

export interface QaUpvoteResponse {
  ok: true;
  submissionId: SubmissionId;
  upvotes: number;
  upvoted: boolean;
}

export interface QaMarkAnsweredRequest {
  answered: boolean;
}

export interface TypeAnswerApproveRequest {
  answerText: string;
}

export interface SubmitResponse {
  ok: true;
  submissionId: SubmissionId;
  /** WC: accepted display texts. */
  accepted: string[];
  /** WC: words dropped as duplicates of this participant's earlier entries. */
  skipped?: string[];
  /** Submissions still allowed for this participant on this slide. */
  remaining: number;
  /** MC / Select Answer: the participant's current selection. */
  choiceIds?: OptionId[];
  /** Pin on Image: normalized pins saved. */
  pins?: PinPoint[];
  /** Quiz slides (when answer already revealed or scored). */
  isCorrect?: boolean;
  points?: number;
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
  reactionCount?: number;
  lobbyPlayers?: LobbyPlayer[];
}

export interface ReactResponse {
  ok: true;
  reactionCount: number;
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

// ───────────────────────────── Owner Analytics DTOs ─────────────────────────────
export type AnalyticsEventKind = 'visit' | 'join' | 'submit' | 'signup';
export type DeviceKind = 'mobile' | 'tablet' | 'desktop';

export interface GeoActivityItem {
  at: number;
  event: AnalyticsEventKind;
  country: string;
  region: string;
  city: string;
  device: DeviceKind;
  path?: string;
}

export interface AnalyticsSnapshot {
  totals: {
    visits: number;
    joins: number;
    submissions: number;
    signups: number;
  };
  daily: Array<{
    date: string;
    visits: number;
    joins: number;
    submissions: number;
    signups: number;
  }>;
  countries: Record<string, number>;
  cities: Record<string, number>;
  devices: {
    mobile: number;
    tablet: number;
    desktop: number;
  };
  recentEvents: GeoActivityItem[];
}

export interface OwnerAnalyticsResponse {
  ok: true;
  generatedAt: number;
  ownerEmail: string;
  system: {
    storageMode: 'memory' | 'redis';
    persistent: boolean;
    uptimeS: number;
  };
  overview: {
    totalUsers: number;
    newUsersToday: number;
    newUsers7d: number;
    verifiedUsers: number;
    totalDecks: number;
    liveDecksCount: number;
    totalSlides: number;
    totalResponses: number;
    totalVisits: number;
    totalRoomJoins: number;
    totalSubmissionsTracked: number;
  };
  daily: Array<{
    date: string;
    visits: number;
    joins: number;
    submissions: number;
    signups: number;
  }>;
  geo: {
    byCountry: Array<{ country: string; count: number; pct: number }>;
    byCity: Array<{ city: string; region: string; country: string; count: number; pct: number }>;
  };
  devices: {
    mobile: number;
    tablet: number;
    desktop: number;
  };
  slideTypes: Array<{ type: SlideType; count: number }>;
  liveRooms: Array<{
    deckId: DeckId;
    title: string;
    roomCode: RoomCode;
    ownerName: string;
    slideCount: number;
    responseCount: number;
    updatedAt: number;
  }>;
  topProjects: Array<{
    deckId: DeckId;
    title: string;
    roomCode: RoomCode;
    ownerName: string;
    slideCount: number;
    responseCount: number;
    isLive: boolean;
    updatedAt: number;
  }>;
  recentUsers: Array<{
    id: UserId;
    displayName: string;
    email: string;
    username: string;
    emailVerified: boolean;
    deckCount: number;
    createdAt: number;
  }>;
  recentGeoEvents: GeoActivityItem[];
}
