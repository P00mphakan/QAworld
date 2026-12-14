import type {
  AddCollaboratorRequest,
  AdminMeResponse,
  ApiErrorBody,
  AuthLoginRequest,
  AuthMeResponse,
  AuthSignupRequest,
  ChoiceOption,
  CreateDeckRequest,
  CreateSlideRequest,
  CsvExportKind,
  Deck,
  DeckId,
  DeckResultsSummaryResponse,
  DeckSummary,
  DuplicateDeckRequest,
  ErrorCode,
  FolderId,
  FolderListResponse,
  HealthResponse,
  JoinRequest,
  JoinResponse,
  LiveResponse,
  LiveStateRequest,
  MeResponse,
  Paginated,
  PatchDeckRequest,
  PatchSlideRequest,
  ProjectFolder,
  ProjectLogsResponse,
  QaMarkAnsweredRequest,
  QaUpvoteRequest,
  QaUpvoteResponse,
  ReactResponse,
  ReorderSlidesRequest,
  ResultsResponse,
  RoomCode,
  RoomStateResponse,
  ServerInfoResponse,
  SessionMeta,
  Slide,
  SlideAggregate,
  SlideId,
  SlideType,
  SubmissionId,
  SubmissionRecord,
  SubmitRequest,
  SubmitResponse,
  TypeAnswerApproveRequest,
  UiLanguage,
  UserAccount,
  UserId,
  UserSearchResponse,
  WordRespondentsResponse,
} from '../../shared/types.js';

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

export interface OwnerAnalyticsResponse {
  ok: true;
  generatedAt: number;
  ownerEmail: string;
  system: { storageMode: 'memory' | 'redis'; persistent: boolean; uptimeS: number };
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
  daily: Array<{ date: string; visits: number; joins: number; submissions: number; signups: number }>;
  geo: {
    byCountry: Array<{ country: string; count: number; pct: number }>;
    byCity: Array<{ city: string; region: string; country: string; count: number; pct: number }>;
  };
  devices: { mobile: number; tablet: number; desktop: number };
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

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly field?: string;
  readonly details?: unknown;
  readonly retryAfterMs?: number;

  constructor(
    status: number,
    code: ErrorCode,
    message: string,
    opts?: { field?: string; details?: unknown; retryAfterMs?: number },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = opts?.field;
    this.details = opts?.details;
    this.retryAfterMs = opts?.retryAfterMs;
  }
}

async function request<T>(
  url: string,
  init?: RequestInit & { token?: string; signal?: AbortSignal },
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (init?.token) {
    headers.set('Authorization', `Bearer ${init.token}`);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers,
      credentials: 'same-origin',
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(0, 'SERVER_BUSY', 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้');
  }

  const retryHeader = res.headers.get('Retry-After');
  const retryAfterMs = retryHeader ? Math.max(1, Number(retryHeader)) * 1000 : undefined;

  if (res.status === 204) {
    return undefined as T;
  }

  let json: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      throw new ApiError(res.status, 'INTERNAL', `HTTP ${res.status}`, { retryAfterMs });
    }
  }

  if (!res.ok) {
    const errBody = json as Partial<ApiErrorBody> | null;
    if (errBody && errBody.ok === false && errBody.error) {
      throw new ApiError(res.status, errBody.error.code, errBody.error.message, {
        field: errBody.error.field,
        details: errBody.error.details,
        retryAfterMs,
      });
    }
    throw new ApiError(res.status, 'INTERNAL', `HTTP ${res.status}`, { retryAfterMs });
  }

  return json as T;
}

export const api = {
  // System
  health(): Promise<HealthResponse> {
    return request('/api/health');
  },
  serverInfo(): Promise<ServerInfoResponse> {
    return request('/api/server-info');
  },
  getOwnerAnalytics(): Promise<OwnerAnalyticsResponse> {
    return request('/api/owner/analytics', { cache: 'no-store' });
  },
  sendVisitBeacon(path: string): void {
    try {
      void fetch('/api/analytics/beacon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path }),
        keepalive: true,
        credentials: 'same-origin',
      }).catch(() => {});
    } catch {
      // ignore beacon errors
    }
  },

  // User Account Auth
  authMe(): Promise<AuthMeResponse> {
    return request('/api/auth/me');
  },
  authSignup(body: AuthSignupRequest): Promise<{ ok: true; user: UserAccount }> {
    return request('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  authLogin(body: AuthLoginRequest): Promise<{ ok: true; user: UserAccount }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  authLogout(): Promise<{ ok: true }> {
    return request('/api/auth/logout', { method: 'POST' });
  },
  updateProfile(body: {
    displayName?: string;
    avatarUrl?: string | null;
    language?: UiLanguage;
  }): Promise<{ ok: true; user: UserAccount }> {
    return request('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  changeEmail(body: { email: string; password: string }): Promise<{ ok: true; user: UserAccount }> {
    return request('/api/auth/email', {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  verifyEmail(): Promise<{ ok: true; user: UserAccount }> {
    return request('/api/auth/verify-email', {
      method: 'POST',
    });
  },
  changePassword(body: { currentPassword: string; newPassword: string }): Promise<{ ok: true }> {
    return request('/api/auth/password', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  logoutEverywhereElse(): Promise<{ ok: true }> {
    return request('/api/auth/logout-everywhere', {
      method: 'POST',
    });
  },
  deleteAccount(body: { password: string }): Promise<{ ok: true }> {
    return request('/api/auth/me', {
      method: 'DELETE',
      body: JSON.stringify(body),
    });
  },
  async uploadCustomBgm(file: File): Promise<{
    ok: true;
    customAudio: NonNullable<UserAccount['customAudio']>;
    user: UserAccount;
  }> {
    const res = await fetch('/api/auth/bgm', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': file.type || 'audio/mpeg',
        'X-File-Name': encodeURIComponent(file.name || 'custom-bgm.mp3'),
      },
      body: file,
    });
    const text = await res.text();
    let payload: unknown = null;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    if (!res.ok) {
      const errObj =
        payload && typeof payload === 'object' && 'error' in payload
          ? (payload as { error?: { code?: ErrorCode; message?: string; field?: string } }).error
          : undefined;
      throw new ApiError(
        res.status,
        errObj?.code ?? 'BAD_REQUEST',
        errObj?.message ?? `Upload failed (${res.status})`,
        errObj?.field ? { field: errObj.field } : undefined,
      );
    }
    return payload as {
      ok: true;
      customAudio: NonNullable<UserAccount['customAudio']>;
      user: UserAccount;
    };
  },
  deleteCustomBgm(): Promise<{ ok: true; customAudio: null; user: UserAccount }> {
    return request('/api/auth/bgm', {
      method: 'DELETE',
    });
  },
  searchUsers(q: string): Promise<UserSearchResponse> {
    return request(`/api/users/search?q=${encodeURIComponent(q)}`);
  },

  // Admin auth
  adminMe(): Promise<AdminMeResponse> {
    return request('/api/admin/me');
  },
  adminLogin(pin: string): Promise<{ ok: true }> {
    return request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ pin }),
    });
  },
  adminLogout(): Promise<{ ok: true }> {
    return request('/api/admin/logout', { method: 'POST' });
  },

  // Decks
  listDecks(): Promise<{ ok: true; decks: DeckSummary[] }> {
    return request('/api/decks');
  },
  createDeck(body?: CreateDeckRequest): Promise<{ ok: true; deck: Deck }> {
    return request('/api/decks', {
      method: 'POST',
      body: JSON.stringify(body ?? {}),
    });
  },
  getDeck(deckId: DeckId): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}`);
  },
  getDeckByCode(code: RoomCode): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/by-code/${encodeURIComponent(code)}`);
  },
  patchDeck(deckId: DeckId, body: PatchDeckRequest): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deleteDeck(deckId: DeckId): Promise<{ ok: true }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}`, {
      method: 'DELETE',
    });
  },
  duplicateDeck(deckId: DeckId, body?: DuplicateDeckRequest): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/duplicate`, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  },

  // Folders
  listFolders(): Promise<FolderListResponse> {
    return request('/api/folders');
  },
  createFolder(name: string): Promise<{ ok: true; folder: ProjectFolder }> {
    return request('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },
  renameFolder(folderId: FolderId, name: string): Promise<{ ok: true; folder: ProjectFolder }> {
    return request(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
  },
  deleteFolder(folderId: FolderId): Promise<{ ok: true }> {
    return request(`/api/folders/${encodeURIComponent(folderId)}`, {
      method: 'DELETE',
    });
  },

  // Collaborators & Project Logs
  addCollaborator(deckId: DeckId, body: AddCollaboratorRequest): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/collaborators`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  removeCollaborator(deckId: DeckId, userId: UserId): Promise<{ ok: true; deck: Deck }> {
    return request(
      `/api/decks/${encodeURIComponent(deckId)}/collaborators/${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );
  },
  getProjectLogs(deckId: DeckId): Promise<ProjectLogsResponse> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/logs`);
  },

  // Slides
  createSlide(
    deckId: DeckId,
    body: CreateSlideRequest,
  ): Promise<{ ok: true; deck: Deck; slideId: SlideId; slide?: Slide }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  patchSlide(
    deckId: DeckId,
    slideId: SlideId,
    body: PatchSlideRequest & { options?: ChoiceOption[] },
  ): Promise<{ ok: true; deck: Deck; slide: Slide }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  deleteSlide(deckId: DeckId, slideId: SlideId, version: number): Promise<{ ok: true; deck: Deck }> {
    return request(
      `/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}?version=${encodeURIComponent(String(version))}`,
      {
        method: 'DELETE',
        body: JSON.stringify({ version }),
      },
    );
  },
  duplicateSlide(
    deckId: DeckId,
    slideId: SlideId,
    version: number,
  ): Promise<{ ok: true; deck: Deck; slideId: SlideId; slide?: Slide }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ version }),
    });
  },
  reorderSlides(deckId: DeckId, body: ReorderSlidesRequest): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides/reorder`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  // Live & Results
  liveStart(deckId: DeckId, activeSlideId?: SlideId): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/live/start`, {
      method: 'POST',
      body: JSON.stringify(activeSlideId ? { activeSlideId } : {}),
    });
  },
  liveStop(deckId: DeckId): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/live/stop`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  liveState(deckId: DeckId, body: LiveStateRequest): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/live/state`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  livePoll(deckId: DeckId, version: number, slidesAll = false, signal?: AbortSignal): Promise<LiveResponse> {
    const qs = new URLSearchParams({ v: String(version) });
    if (slidesAll) qs.set('slides', 'all');
    return request(`/api/decks/${encodeURIComponent(deckId)}/live?${qs.toString()}`, { signal });
  },
  getResults(deckId: DeckId): Promise<ResultsResponse> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/results`);
  },
  getResultsSummary(deckId: DeckId, sessionId?: string): Promise<DeckResultsSummaryResponse> {
    const qs = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : '';
    return request(`/api/decks/${encodeURIComponent(deckId)}/results/summary${qs}`);
  },
  getResponses(
    deckId: DeckId,
    params: { slideId?: SlideId; q?: string; cursor?: string | null; limit?: number },
  ): Promise<Paginated<SubmissionRecord>> {
    const qs = new URLSearchParams();
    if (params.slideId) qs.set('slideId', params.slideId);
    if (params.q) qs.set('q', params.q);
    if (params.cursor) qs.set('cursor', params.cursor);
    if (params.limit) qs.set('limit', String(params.limit));
    return request(`/api/decks/${encodeURIComponent(deckId)}/responses?${qs.toString()}`);
  },
  deleteResponse(deckId: DeckId, submissionId: SubmissionId): Promise<{ ok: true }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/responses/${encodeURIComponent(submissionId)}`, {
      method: 'DELETE',
    });
  },
  resetSlide(deckId: DeckId, slideId: SlideId): Promise<{ ok: true }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/reset`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },
  getWordRespondents(
    deckId: DeckId,
    slideId: SlideId,
    key: string,
  ): Promise<WordRespondentsResponse> {
    return request(
      `/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/words/${encodeURIComponent(key)}/respondents`,
    );
  },
  injectDemo(deckId: DeckId, slideId: SlideId, count = 20): Promise<{ ok: true; added?: number }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/demo`, {
      method: 'POST',
      body: JSON.stringify({ count }),
    });
  },
  qaMarkAnswered(
    deckId: DeckId,
    slideId: SlideId,
    submissionId: SubmissionId,
    body: QaMarkAnsweredRequest,
  ): Promise<{ ok: true; aggregate: SlideAggregate }> {
    return request(
      `/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/qa/${encodeURIComponent(submissionId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
  },
  approveTypeAnswer(
    deckId: DeckId,
    slideId: SlideId,
    body: TypeAnswerApproveRequest,
  ): Promise<{ ok: true; deck: Deck; aggregate: SlideAggregate }> {
    return request(
      `/api/decks/${encodeURIComponent(deckId)}/slides/${encodeURIComponent(slideId)}/type-answer/approve`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },
  listSessions(deckId: DeckId): Promise<{ ok: true; sessions: SessionMeta[]; activeSessionId: string }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/sessions`);
  },
  createSession(deckId: DeckId, label?: string): Promise<{ ok: true; deck: Deck }> {
    return request(`/api/decks/${encodeURIComponent(deckId)}/sessions`, {
      method: 'POST',
      body: JSON.stringify(label ? { label } : {}),
    });
  },
  exportCsvUrl(deckId: DeckId, kind: CsvExportKind = 'full_report', slideId?: SlideId): string {
    const qs = new URLSearchParams({ kind });
    if (slideId) qs.set('slideId', slideId);
    return `/api/decks/${encodeURIComponent(deckId)}/export.csv?${qs.toString()}`;
  },

  // Participant (public)
  getRoomState(code: RoomCode, signal?: AbortSignal): Promise<RoomStateResponse> {
    return request(`/api/sessions/${encodeURIComponent(code)}/state`, {
      signal,
      cache: 'no-store',
    });
  },
  joinRoom(code: RoomCode, body: JoinRequest): Promise<JoinResponse> {
    return request(`/api/sessions/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  submitResponse(code: RoomCode, token: string, body: SubmitRequest): Promise<SubmitResponse> {
    return request(`/api/sessions/${encodeURIComponent(code)}/responses`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  },
  qaUpvote(code: RoomCode, token: string, body: QaUpvoteRequest): Promise<QaUpvoteResponse> {
    return request(`/api/sessions/:code/qa/upvote`.replace(':code', encodeURIComponent(code)), {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    });
  },
  getMe(code: RoomCode, token: string, slideId?: SlideId): Promise<MeResponse> {
    const qs = slideId ? `?slideId=${encodeURIComponent(slideId)}` : '';
    return request(`/api/sessions/${encodeURIComponent(code)}/me${qs}`, { token });
  },
  ping(code: RoomCode, token: string): Promise<void> {
    return request(`/api/sessions/${encodeURIComponent(code)}/ping`, {
      method: 'POST',
      token,
      body: '{}',
    });
  },
  sendReaction(code: RoomCode, token?: string): Promise<ReactResponse> {
    return request(`/api/sessions/${encodeURIComponent(code)}/react`, {
      method: 'POST',
      token,
      body: '{}',
    });
  },
};
