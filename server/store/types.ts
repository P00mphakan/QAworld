import type {
  AnalyticsSnapshot,
  Deck,
  DeckId,
  DeckSummary,
  FeedItem,
  FolderId,
  GeoActivityItem,
  MySlideStatus,
  OptionId,
  Participant,
  ParticipantId,
  PinPoint,
  ProjectFolder,
  ProjectLogEntry,
  QaAggregate,
  QaSlide,
  QaUpvoteResponse,
  RoomCode,
  SessionId,
  Slide,
  SlideAggregate,
  SlideId,
  StorageMode,
  SubmissionId,
  SubmissionRecord,
  SubmitResponse,
  TypeAnswerAggregate,
  TypeAnswerSlide,
  UserAccount,
  UserId,
  WordEntry,
} from '../../shared/types.js';

export type StoredUser = UserAccount & { passwordHash: string; tokenMinIat?: number };

export interface SubmitCommand {
  deckId: DeckId;
  sessionId: SessionId;
  slide: Slide;
  participantId: ParticipantId;
  participantName: string;
  clientSubmissionId: string;
  showNamesInFeed: boolean;
  choiceIds?: OptionId[];
  words?: WordEntry[];
  text?: string;
  pins?: PinPoint[];
  submittedAt?: number;
  slideActivatedAt?: number | null;
  responseMs?: number;
}

export interface SubmitOutcome {
  idempotentReplay: boolean;
  response: SubmitResponse;
  record?: SubmissionRecord;
}

export interface SubmissionQuery {
  deckId: DeckId;
  sessionId: SessionId;
  slideId?: SlideId;
  q?: string;
  cursor?: string;
  limit: number;
  slidesById?: Map<SlideId, Slide>;
}

export interface WordRespondentsResult {
  key: string;
  text: string;
  count: number;
  names: string[];
}

export interface SessionStats {
  responseCount: number;
  participantCount: number;
}

export interface DataStore {
  readonly mode: StorageMode;
  readonly persistent: boolean;

  seedIfEmpty(): Promise<void>;

  // Users
  createUser(user: StoredUser): Promise<UserAccount>;
  getUserById(id: UserId): Promise<UserAccount | null>;
  getStoredUserById(id: UserId): Promise<StoredUser | null>;
  findUserByIdentifier(identifier: string): Promise<StoredUser | null>;
  searchUsers(query: string, limit?: number): Promise<UserAccount[]>;
  listAllUsers(): Promise<UserAccount[]>;
  updateUser(
    userId: UserId,
    patch: Partial<
      Pick<
        StoredUser,
        'displayName' | 'avatarUrl' | 'customAudio' | 'emailVerified' | 'language' | 'passwordHash' | 'tokenMinIat'
      >
    >,
  ): Promise<UserAccount | null>;
  updateUserEmail(userId: UserId, newEmail: string): Promise<UserAccount | null>;
  deleteUser(userId: UserId): Promise<boolean>;

  // Decks
  listDecks(userId?: UserId): Promise<DeckSummary[]>;
  allRoomCodes(): Promise<Set<RoomCode>>;
  getDeck(id: DeckId): Promise<Deck | null>;
  getDeckIdByCode(code: RoomCode): Promise<DeckId | null>;
  saveDeck(deck: Deck, expectedVersion?: number): Promise<Deck>;
  deleteDeck(id: DeckId): Promise<void>;
  bumpVersion(deckId: DeckId): Promise<number>;

  // Folders
  listFolders(ownerId: UserId): Promise<ProjectFolder[]>;
  getFolder(folderId: FolderId): Promise<ProjectFolder | null>;
  saveFolder(folder: ProjectFolder): Promise<ProjectFolder>;
  deleteFolder(folderId: FolderId): Promise<void>;

  // Project activity logs
  appendProjectLog(entry: ProjectLogEntry): Promise<void>;
  getProjectLogs(deckId: DeckId, limit?: number): Promise<ProjectLogEntry[]>;

  // Participants & submissions
  addParticipant(deckId: DeckId, sessionId: SessionId, p: Participant): Promise<void>;
  renameParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
    name: string,
  ): Promise<void>;
  getParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
  ): Promise<Participant | null>;
  listParticipants(deckId: DeckId, sessionId: SessionId): Promise<Participant[]>;
  getMySlideStatus(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
    pid: ParticipantId,
  ): Promise<MySlideStatus>;
  submit(input: SubmitCommand): Promise<SubmitOutcome>;
  deleteSubmission(
    deckId: DeckId,
    sessionId: SessionId,
    id: SubmissionId,
    slidesById?: Map<SlideId, Slide>,
  ): Promise<{ deleted: boolean; aggregate: SlideAggregate | null }>;
  resetSlide(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
  ): Promise<SlideAggregate>;
  toggleQaUpvote(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    submissionId: SubmissionId,
    participantId: ParticipantId,
  ): Promise<QaUpvoteResponse>;
  setQaAnswered(
    deckId: DeckId,
    sessionId: SessionId,
    slide: QaSlide,
    submissionId: SubmissionId,
    answered: boolean,
  ): Promise<QaAggregate>;
  approveTypeAnswer(
    deckId: DeckId,
    sessionId: SessionId,
    slide: TypeAnswerSlide,
    answerText: string,
  ): Promise<TypeAnswerAggregate>;

  // Reads
  getVersion(deckId: DeckId): Promise<number>;
  getVersionAndOnline(
    deckId: DeckId,
    windowMs?: number,
  ): Promise<{ version: number; onlineParticipants: number }>;
  getAggregates(
    deckId: DeckId,
    sessionId: SessionId,
    slides: Slide[],
  ): Promise<Record<SlideId, SlideAggregate>>;
  getFeed(deckId: DeckId, sessionId: SessionId, limit: number): Promise<FeedItem[]>;
  listSubmissions(
    q: SubmissionQuery,
  ): Promise<{ items: SubmissionRecord[]; nextCursor: string | null; total: number }>;
  getAllSubmissions(
    deckId: DeckId,
    sessionId: SessionId,
    slideId?: SlideId,
  ): Promise<SubmissionRecord[]>;
  getWordRespondents(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    key: string,
  ): Promise<WordRespondentsResult>;
  countParticipants(deckId: DeckId, sessionId: SessionId): Promise<number>;
  getSessionStats(
    deckId: DeckId,
    sessionIds: SessionId[],
  ): Promise<Record<SessionId, SessionStats>>;
  touchOnline(deckId: DeckId, pid: ParticipantId): Promise<void>;
  countOnline(deckId: DeckId, windowMs: number): Promise<number>;
  incrementReaction(deckId: DeckId, sessionId: SessionId): Promise<number>;
  getReactionCount(deckId: DeckId, sessionId: SessionId): Promise<number>;

  // Rate limiting
  hit(
    bucketKey: string,
    limit: number,
    windowS: number,
  ): Promise<{ allowed: boolean; retryAfterS: number }>;

  // Owner Analytics (PDPA-safe, no IPs stored)
  recordAnalyticsEvent(item: GeoActivityItem): Promise<void>;
  getAnalyticsSnapshot(days?: number): Promise<AnalyticsSnapshot>;
}
