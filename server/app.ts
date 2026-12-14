import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  DEFAULT_DECK_SETTINGS,
  DEFAULT_LEADERBOARD_SETTINGS,
  DEFAULT_MC_SETTINGS,
  DEFAULT_OPEN_ENDED_SETTINGS,
  DEFAULT_PIN_ON_IMAGE_SETTINGS,
  DEFAULT_QA_SETTINGS,
  DEFAULT_SELECT_ANSWER_SETTINGS,
  DEFAULT_SLIDE_RUNTIME_STATE,
  DEFAULT_TYPE_ANSWER_SETTINGS,
  DEFAULT_WORDCLOUD_SETTINGS,
  LIMITS,
} from '../shared/constants.js';
import { normalizeText, normalizeWordEntry } from '../shared/normalize.js';
import { generateRoomCode, parseRoomCode } from '../shared/roomCode.js';
import type {
  AdminMeResponse,
  AnalyticsEventKind,
  AuthMeResponse,
  CsvExportKind,
  Deck,
  DeviceKind,
  FolderId,
  FolderListResponse,
  GeoActivityItem,
  HealthResponse,
  LeaderboardSlide,
  LiveChangedResponse,
  LiveResponse,
  LiveUnchangedResponse,
  LobbyPlayer,
  MeResponse,
  MultipleChoiceSlide,
  OpenEndedSlide,
  OwnerAnalyticsResponse,
  Participant,
  PinOnImageSlide,
  ProjectCollaborator,
  ProjectFolder,
  ProjectLogEntry,
  ProjectLogsResponse,
  PublicRoomState,
  PublicSlide,
  QaItem,
  QaSlide,
  ReactResponse,
  SelectAnswerSlide,
  ServerInfoResponse,
  SessionMeta,
  Slide,
  SlideAggregate,
  SlideRuntimeState,
  SlideType,
  TypeAnswerSlide,
  UserAccount,
  UserSearchResponse,
  WordCloudSlide,
  WordEntry,
} from '../shared/types.js';
import {
  validateChoiceOptions,
  validateClientSubmissionId,
  validateDeckSettingsPatch,
  validateDeckTitle,
  validateDescription,
  validateDisplayName,
  validateEmail,
  validateFolderName,
  validateLeaderboardSettings,
  validateMcSettings,
  validateMultipleChoiceSubmission,
  validateOpenEndedSettings,
  validateOpenEndedSubmission,
  validateParticipantName,
  validatePassword,
  validatePinOnImageSettings,
  validatePinOnImageSubmission,
  validateQaSettings,
  validateQaSubmission,
  validateQuestion,
  validateSelectAnswerSettings,
  validateSelectAnswerSubmission,
  validateSlideType,
  validateTypeAnswerSettings,
  validateTypeAnswerSubmission,
  validateUsername,
  validateWordCloudSettings,
  validateWordCloudSubmission,
} from '../shared/validate.js';
import { buildCsvFilename, buildExportCsv } from './csv.js';
import {
  deleteUserCustomAudioAsset,
  isBlobStorageConfigured,
  resolveLocalAudioPath,
  saveUserCustomAudio,
} from './audioBlob.js';
import { AppError } from './errors.js';
import { verifyEmailDomainExists } from './emailVerify.js';
import { detectLanInfo } from './lan.js';
import { buildDeckResultsSummary } from './resultsSummary.js';
import { getReadyStore } from './store/index.js';
import { getTemplateMeta, isTemplateId } from '../shared/templates.js';
import { buildStarterSlides, buildTemplateSlides } from './store/seed.js';
import type { DataStore } from './store/types.js';
import {
  ADMIN_COOKIE_NAME,
  ADMIN_COOKIE_TTL_S,
  USER_COOKIE_NAME,
  USER_COOKIE_TTL_S,
  hashPassword,
  signAdminCookie,
  signParticipantToken,
  signUserCookie,
  verifyAdminCookie,
  verifyAdminPin,
  verifyParticipantToken,
  verifyPassword,
  verifyUserCookie,
} from './tokens.js';

const APP_VERSION = '0.1.0';

const DEMO_NAMES = [
  'น้องมินท์',
  'พี่ต้น',
  'Alice',
  'ข้าวปั้น',
  'สมชาย',
  'Beam',
  'ฟ้าใส',
  'Namo',
  'เจเจ',
  'Ploy',
  'ภูมิ',
  'Mint',
  'ต้นกล้า',
  'Ken',
  'น้ำหวาน',
  'Prae',
  'กาย',
  'Belle',
  'บอส',
  'May',
  'เอิร์ธ',
  'Grace',
  'ปันปัน',
  'Leo',
];

const DEMO_WORDS = [
  'สนุกมาก',
  'อบอุ่น',
  'ได้ความรู้',
  'รุ่นพี่ใจดี',
  'ประทับใจ',
  'ตื่นเต้น',
  'Inspiring',
  'Friendly',
  'Awesome',
  'อยากเรียนที่นี่',
  'ทันตแพทย์สุดปัง',
  'ความรู้แน่น',
  'Creative',
  'รักเลย',
  'ดีต่อใจ',
  '🦷✨',
  'Cool!',
  'ได้ลองทำจริง',
  'น่ารักมาก',
  'Helpful',
];

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<void>;

function ah(fn: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}

function getClientIp(req: Request): string {
  if (process.env.VERCEL || process.env.TRUST_PROXY === 'true') {
    const xReal = req.headers['x-real-ip'];
    if (typeof xReal === 'string' && xReal.trim()) return xReal.trim();
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      return xff.split(',')[0]!.trim();
    }
  }
  return req.socket.remoteAddress || 'unknown';
}

function isLoopbackIp(ip: string): boolean {
  return (
    ip === '127.0.0.1' ||
    ip === '::1' ||
    ip === '::ffff:127.0.0.1' ||
    ip.startsWith('127.') ||
    ip.startsWith('::ffff:127.')
  );
}

function isSecureRequest(req: Request): boolean {
  const xfp = req.headers['x-forwarded-proto'];
  const protoHttps =
    typeof xfp === 'string' && xfp.split(',')[0]?.trim().toLowerCase() === 'https';
  return Boolean(process.env.VERCEL || req.secure || protoHttps);
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function getAdminPin(): string {
  return process.env.ADMIN_PIN?.trim() || '';
}

function checkAdmin(req: Request): {
  isAdmin: boolean;
  pinRequired: boolean;
  via: 'loopback' | 'cookie' | null;
} {
  const pin = getAdminPin();
  if (!pin) {
    return {
      isAdmin: false,
      pinRequired: true,
      via: null,
    };
  }
  const cookies = parseCookies(req);
  const validCookie = verifyAdminCookie(cookies[ADMIN_COOKIE_NAME], pin);
  return {
    isAdmin: validCookie,
    pinRequired: true,
    via: validCookie ? 'cookie' : null,
  };
}

const MAX_AVATAR_DATA_URL_BYTES = 220 * 1024;
const AVATAR_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

async function getAuthUser(req: Request, store: DataStore): Promise<UserAccount | null> {
  const cookies = parseCookies(req);
  const verified = verifyUserCookie(cookies[USER_COOKIE_NAME]);
  if (!verified.valid) return null;
  const stored = await store.getStoredUserById(verified.uid);
  if (!stored) return null;
  if (stored.tokenMinIat && verified.iat < stored.tokenMinIat) {
    return null;
  }
  return {
    id: stored.id,
    username: stored.username,
    email: stored.email,
    displayName: stored.displayName,
    ...(stored.avatarUrl !== undefined ? { avatarUrl: stored.avatarUrl } : {}),
    ...(stored.customAudio !== undefined ? { customAudio: stored.customAudio } : {}),
    ...(stored.emailVerified !== undefined ? { emailVerified: stored.emailVerified } : {}),
    ...(stored.language !== undefined ? { language: stored.language } : {}),
    createdAt: stored.createdAt,
  };
}

async function requireAuth(req: Request, store: DataStore): Promise<UserAccount> {
  const user = await getAuthUser(req, store);
  if (!user) {
    throw new AppError('UNAUTHORIZED', 'Authentication required');
  }
  return user;
}

async function requireDeckAccess(
  store: DataStore,
  deckId: string,
  userId: string,
  ownerOnly = false,
): Promise<{ deck: Deck; isOwner: boolean }> {
  const deck = await store.getDeck(deckId);
  if (!deck) {
    throw new AppError('DECK_NOT_FOUND', 'Deck not found');
  }
  const isOwner = deck.ownerId === userId;
  const isCollab = deck.collaborators.some((c) => c.userId === userId);
  if (!isOwner && !isCollab) {
    throw new AppError('FORBIDDEN', 'You do not have access to this project');
  }
  if (ownerOnly && !isOwner) {
    throw new AppError('FORBIDDEN', 'Only the project owner can perform this action');
  }
  return { deck, isOwner };
}

async function logProjectAction(
  store: DataStore,
  deckId: string,
  user: UserAccount,
  action: string,
  detail: string,
): Promise<void> {
  const entry: ProjectLogEntry = {
    id: crypto.randomUUID(),
    deckId,
    userId: user.id,
    userName: user.displayName,
    action,
    detail,
    ts: Date.now(),
  };
  await store.appendProjectLog(entry);
}

async function deriveUniqueUsername(email: string, store: DataStore): Promise<string> {
  const local = email.split('@')[0] ?? 'user';
  let base = local
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (base.length < 3) {
    base = `${base || 'user'}123`.slice(0, 8);
  }
  base = base.slice(0, 18).replace(/[^a-z0-9]+$/g, '');
  if (base.length < 3) base = 'user01';

  const existing = await store.findUserByIdentifier(base);
  if (!existing) return base;

  for (let i = 0; i < 10; i++) {
    const suffix = crypto.randomBytes(2).toString('hex');
    const candidate = `${base.slice(0, 19)}${suffix}`;
    const hit = await store.findUserByIdentifier(candidate);
    if (!hit) return candidate;
  }
  return `${base.slice(0, 12)}${Date.now().toString(36)}`;
}

function setUserCookie(req: Request, res: Response, userId: string, iat?: number): void {
  const token = signUserCookie(userId, USER_COOKIE_TTL_S, iat);
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${USER_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${USER_COOKIE_TTL_S}${secureFlag}`,
  );
}

function clearUserCookie(req: Request, res: Response): void {
  const secureFlag = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${USER_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`,
  );
}

function parseExpectedVersion(req: Request): number | undefined {
  const ifMatch = req.headers['if-match'];
  if (typeof ifMatch === 'string' && ifMatch.trim()) {
    const cleaned = ifMatch.replace(/"/g, '').trim();
    const n = Number(cleaned);
    if (Number.isInteger(n) && n >= 0) return n;
  }
  const bodyVer = (req.body as { version?: unknown } | undefined)?.version;
  if (typeof bodyVer === 'number' && Number.isInteger(bodyVer)) {
    return bodyVer;
  }
  return undefined;
}

function extractBearerToken(req: Request): string {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== 'string') {
    throw new AppError('TOKEN_INVALID', 'Missing authorization token');
  }
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new AppError('TOKEN_INVALID', 'Invalid authorization header');
  }
  return match[1].trim();
}

function buildPublicSlide(slide: Slide): PublicSlide {
  if (slide.type === 'wordcloud') {
    return {
      id: slide.id,
      type: 'wordcloud',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      settings: slide.settings,
    };
  }
  if (slide.type === 'multiple_choice') {
    return {
      id: slide.id,
      type: 'multiple_choice',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      ...(slide.state.quizPhase ? { quizPhase: slide.state.quizPhase } : {}),
      options: slide.options.map((o) => ({
        id: o.id,
        label: o.label,
        ...(o.color ? { color: o.color } : {}),
      })),
      settings: slide.settings,
    };
  }
  if (slide.type === 'open_ended') {
    return {
      id: slide.id,
      type: 'open_ended',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      settings: slide.settings,
    };
  }
  if (slide.type === 'qa') {
    return {
      id: slide.id,
      type: 'qa',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      settings: slide.settings,
    };
  }
  if (slide.type === 'pin_on_image') {
    const revealed = Boolean(slide.state.answerRevealed);
    return {
      id: slide.id,
      type: 'pin_on_image',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      ...(slide.state.quizPhase ? { quizPhase: slide.state.quizPhase } : {}),
      answerRevealed: revealed,
      settings: {
        imageUrl: slide.settings.imageUrl,
        pinsPerParticipant: slide.settings.pinsPerParticipant,
        allowChangeAnswer: slide.settings.allowChangeAnswer,
        showPinsImmediately: slide.settings.showPinsImmediately,
        ...(revealed ? { targetZone: slide.settings.targetZone ?? null } : {}),
      },
    };
  }
  if (slide.type === 'select_answer') {
    const revealed = Boolean(slide.state.answerRevealed);
    return {
      id: slide.id,
      type: 'select_answer',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      ...(slide.state.quizPhase ? { quizPhase: slide.state.quizPhase } : {}),
      quizStartedAt: slide.state.quizStartedAt ?? null,
      quizEndsAt: slide.state.quizEndsAt ?? null,
      answerRevealed: revealed,
      options: slide.options.map((o) => ({
        id: o.id,
        label: o.label,
        ...(o.color ? { color: o.color } : {}),
        ...(revealed ? { isCorrect: Boolean(o.isCorrect) } : {}),
      })),
      settings: slide.settings,
    };
  }
  if (slide.type === 'type_answer') {
    const revealed = Boolean(slide.state.answerRevealed);
    return {
      id: slide.id,
      type: 'type_answer',
      question: slide.question,
      ...(slide.description ? { description: slide.description } : {}),
      votingLocked: slide.state.votingLocked,
      ...(slide.state.quizPhase ? { quizPhase: slide.state.quizPhase } : {}),
      quizStartedAt: slide.state.quizStartedAt ?? null,
      quizEndsAt: slide.state.quizEndsAt ?? null,
      answerRevealed: revealed,
      ...(revealed ? { acceptedAnswers: slide.settings.acceptedAnswers } : {}),
      settings: {
        caseSensitive: slide.settings.caseSensitive,
        timerSeconds: slide.settings.timerSeconds,
        fasterGetsMorePoints: slide.settings.fasterGetsMorePoints,
        maxLength: slide.settings.maxLength,
        ...(slide.settings.imageUrl ? { imageUrl: slide.settings.imageUrl } : {}),
        ...(slide.settings.imageLayout ? { imageLayout: slide.settings.imageLayout } : {}),
      },
    };
  }
  return {
    id: slide.id,
    type: 'leaderboard',
    question: slide.question,
    ...(slide.description ? { description: slide.description } : {}),
    votingLocked: slide.state.votingLocked,
    settings: slide.settings,
  };
}

function deckHasLeaderboard(deck: Deck): boolean {
  return deck.slides.some(
    (s) =>
      s.type === 'select_answer' ||
      s.type === 'type_answer' ||
      s.type === 'leaderboard' ||
      (s.type === 'multiple_choice' && s.options.some((o) => o.isCorrect === true)) ||
      (s.type === 'pin_on_image' && s.settings.targetZone != null),
  );
}

function isScoredSlide(slide: Slide): boolean {
  return (
    slide.type === 'select_answer' ||
    slide.type === 'type_answer' ||
    (slide.type === 'multiple_choice' && slide.options.some((o) => o.isCorrect === true)) ||
    (slide.type === 'pin_on_image' && slide.settings.targetZone != null)
  );
}

function maybeEnterQuizLobby(slide: Slide): boolean {
  if (
    isScoredSlide(slide) &&
    !slide.state.quizStartedAt &&
    !slide.state.answerRevealed
  ) {
    if (
      slide.state.quizPhase === 'lobby' &&
      slide.state.votingLocked === true &&
      slide.state.quizEndsAt == null
    ) {
      return false;
    }
    slide.state.quizPhase = 'lobby';
    slide.state.votingLocked = true;
    slide.state.quizStartedAt = null;
    slide.state.quizEndsAt = null;
    slide.state.answerRevealed = false;
    return true;
  }
  return false;
}

async function buildPublicRoomState(
  store: DataStore,
  deck: Deck,
): Promise<PublicRoomState> {
  const activeIdx = deck.live.activeSlideId
    ? deck.slides.findIndex((s) => s.id === deck.live.activeSlideId)
    : -1;
  const activeSlide = activeIdx >= 0 ? deck.slides[activeIdx]! : null;

  let results: SlideAggregate | undefined;
  let qaItems: QaItem[] | undefined;
  const wantsResults =
    deck.settings.showResultsOnPhones &&
    deck.live.isLive &&
    activeSlide &&
    !activeSlide.state.resultsHidden;
  const isQa = deck.live.isLive && activeSlide?.type === 'qa';

  if (wantsResults || isQa) {
    const aggs = await store.getAggregates(deck.id, deck.activeSessionId, [activeSlide!]);
    const agg = aggs[activeSlide!.id];
    if (wantsResults) results = agg;
    if (isQa && agg?.type === 'qa') qaItems = agg.items;
  }

  let v = deck.live.stateVersion;
  if (wantsResults || isQa) {
    v += await store.getVersion(deck.id);
  }

  return {
    v,
    code: deck.roomCode,
    deckTitle: deck.title,
    theme: deck.settings.theme,
    language: deck.settings.language,
    isLive: deck.live.isLive,
    slideIndex: activeIdx >= 0 ? activeIdx : null,
    slideCount: deck.slides.length,
    slide: activeSlide ? buildPublicSlide(activeSlide) : null,
    showResultsOnPhones: deck.settings.showResultsOnPhones,
    hasLeaderboard: deckHasLeaderboard(deck),
    ...(results ? { results } : {}),
    ...(qaItems ? { qaItems } : {}),
  };
}

function createDefaultSlide(type: SlideType, question?: string): Slide {
  const now = Date.now();
  const id = crypto.randomUUID();
  if (type === 'wordcloud') {
    const slide: WordCloudSlide = {
      id,
      type: 'wordcloud',
      question: question || 'คุณคิดเห็นอย่างไร?',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
      settings: { ...DEFAULT_WORDCLOUD_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'multiple_choice') {
    const slide: MultipleChoiceSlide = {
      id,
      type: 'multiple_choice',
      question: question || 'เลือกคำตอบที่คุณต้องการ',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
      options: [
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 1' },
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 2' },
      ],
      settings: { ...DEFAULT_MC_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'open_ended') {
    const slide: OpenEndedSlide = {
      id,
      type: 'open_ended',
      question: question || 'แสดงความคิดเห็นของคุณได้เลย',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
      settings: { ...DEFAULT_OPEN_ENDED_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'qa') {
    const slide: QaSlide = {
      id,
      type: 'qa',
      question: question || 'มีคำถามอะไรอยากถามไหม?',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
      settings: { ...DEFAULT_QA_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'pin_on_image') {
    const slide: PinOnImageSlide = {
      id,
      type: 'pin_on_image',
      question: question || 'ปักหมุดลงบนตำแหน่งที่ต้องการ',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
      settings: { ...DEFAULT_PIN_ON_IMAGE_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'select_answer') {
    const slide: SelectAnswerSlide = {
      id,
      type: 'select_answer',
      question: question || 'ข้อใดต่อไปนี้ถูกต้อง?',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE, answerRevealed: false },
      options: [
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 1', isCorrect: true },
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 2', isCorrect: false },
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 3', isCorrect: false },
        { id: crypto.randomUUID().slice(0, 8), label: 'ตัวเลือกที่ 4', isCorrect: false },
      ],
      settings: { ...DEFAULT_SELECT_ANSWER_SETTINGS },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  if (type === 'type_answer') {
    const slide: TypeAnswerSlide = {
      id,
      type: 'type_answer',
      question: question || 'พิมพ์คำตอบที่ถูกต้อง',
      state: { ...DEFAULT_SLIDE_RUNTIME_STATE, answerRevealed: false },
      settings: {
        ...DEFAULT_TYPE_ANSWER_SETTINGS,
        acceptedAnswers: ['คำตอบ'],
      },
      createdAt: now,
      updatedAt: now,
    };
    return slide;
  }
  const slide: LeaderboardSlide = {
    id,
    type: 'leaderboard',
    question: question || '🏆 อันดับคะแนน · Leaderboard',
    state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
    settings: { ...DEFAULT_LEADERBOARD_SETTINGS },
    createdAt: now,
    updatedAt: now,
  };
  return slide;
}

async function allocateUniqueRoomCode(store: DataStore): Promise<string> {
  const existing = await store.allRoomCodes();
  return generateRoomCode(existing);
}

const DEFAULT_OWNER_EMAIL = 'poomphakan@gmail.com';

function isOwnerUser(user: UserAccount): boolean {
  const email = user.email.trim().toLowerCase();
  if (email === DEFAULT_OWNER_EMAIL) return true;
  const extra = process.env.OWNER_EMAILS?.split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return Boolean(extra && extra.includes(email));
}

function safeDecodeGeoHeader(val: string | undefined, fallback: string): string {
  if (!val) return fallback;
  try {
    return decodeURIComponent(val).trim() || fallback;
  } catch {
    return val.trim() || fallback;
  }
}

function detectDevice(ua: string | undefined): DeviceKind {
  const s = (ua ?? '').toLowerCase();
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(s)) return 'tablet';
  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(s)) return 'mobile';
  return 'desktop';
}

function extractGeoAndDevice(
  req: Request,
  event: AnalyticsEventKind,
  pathStr?: string,
): GeoActivityItem {
  const country = safeDecodeGeoHeader(
    req.headers['x-vercel-ip-country'] as string | undefined,
    process.env.VERCEL ? 'UNKNOWN' : 'LOCAL',
  ).toUpperCase();
  const region = safeDecodeGeoHeader(
    req.headers['x-vercel-ip-country-region'] as string | undefined,
    '',
  );
  const city = safeDecodeGeoHeader(
    req.headers['x-vercel-ip-city'] as string | undefined,
    country === 'LOCAL' ? 'Localhost' : 'Unknown',
  );
  const device = detectDevice(req.headers['user-agent']);
  return {
    at: Date.now(),
    event,
    country,
    region,
    city,
    device,
    ...(pathStr ? { path: pathStr.slice(0, 120) } : {}),
  };
}

function trackAnalytics(
  store: DataStore,
  req: Request,
  event: AnalyticsEventKind,
  pathStr?: string,
): void {
  const item = extractGeoAndDevice(req, event, pathStr);
  void store.recordAnalyticsEvent(item).catch(() => {});
}

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // Same-origin CSRF check on mutating /api/* requests when Origin header is present
  const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  app.use((req, _res, next) => {
    if (req.path.startsWith('/api/') && MUTATING_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (typeof origin === 'string' && origin.trim()) {
        let originHost = '';
        try {
          originHost = new URL(origin).host.toLowerCase();
        } catch {
          next(new AppError('FORBIDDEN', 'Invalid Origin header'));
          return;
        }
        const allowedHosts = new Set<string>();
        if (typeof req.headers.host === 'string' && req.headers.host.trim()) {
          allowedHosts.add(req.headers.host.trim().toLowerCase());
        }
        if (process.env.VERCEL || process.env.TRUST_PROXY === 'true') {
          const xfh = req.headers['x-forwarded-host'];
          if (typeof xfh === 'string' && xfh.trim()) {
            const first = xfh.split(',')[0]?.trim().toLowerCase();
            if (first) allowedHosts.add(first);
          }
        }
        if (!originHost || !allowedHosts.has(originHost)) {
          next(new AppError('FORBIDDEN', 'Cross-origin request rejected'));
          return;
        }
      }
    }
    next();
  });

  const participantJson = express.json({ limit: '2kb' });
  const adminJson = express.json({ limit: LIMITS.adminBodyMaxBytes });

  app.use((req, res, next) => {
    if (req.path.startsWith('/api/sessions/')) {
      return participantJson(req, res, next);
    }
    return adminJson(req, res, next);
  });

  // ───────────────────────────── System ─────────────────────────────
  app.get(
    '/api/health',
    ah(async (_req, res) => {
      const store = await getReadyStore();
      const body: HealthResponse = {
        ok: true,
        uptimeS: Math.floor(process.uptime()),
        version: APP_VERSION,
        storageMode: store.mode,
        persistent: store.persistent,
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  // Public PDPA-safe visit beacon (records Vercel Geo headers only, zero IP storage)
  app.post(
    '/api/analytics/beacon',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`beacon:${ip}`, 60, 60);
        if (!rate.allowed) {
          res.status(204).end();
          return;
        }
      }
      const pathStr = typeof req.body?.path === 'string' ? req.body.path.trim() : '/';
      if (!pathStr.startsWith('/owner-admin')) {
        trackAnalytics(store, req, 'visit', pathStr);
      }
      res.status(204).end();
    }),
  );

  // Private Owner-Only Analytics Console API (strictly poomphakan@gmail.com; stealth 404 for others)
  app.get(
    '/api/owner/analytics',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      if (!isOwnerUser(user)) {
        res.status(404).json({ ok: false, error: { code: 'ROOM_NOT_FOUND', message: 'Not found' } });
        return;
      }

      const [users, decks, snap] = await Promise.all([
        store.listAllUsers(),
        store.listDecks(),
        store.getAnalyticsSnapshot(14),
      ]);

      const now = Date.now();
      const todayKey = new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
      const sevenDaysAgo = now - 7 * 86_400_000;

      let newUsersToday = 0;
      let newUsers7d = 0;
      let verifiedUsers = 0;
      for (const u of users) {
        if (new Date(u.createdAt + 7 * 3600_000).toISOString().slice(0, 10) === todayKey) {
          newUsersToday += 1;
        }
        if (u.createdAt >= sevenDaysAgo) newUsers7d += 1;
        if (u.emailVerified) verifiedUsers += 1;
      }

      const deckCountByOwner = new Map<string, number>();
      const slideTypeCounts = new Map<SlideType, number>();
      const ALL_TYPES: SlideType[] = [
        'wordcloud',
        'multiple_choice',
        'open_ended',
        'qa',
        'pin_on_image',
        'select_answer',
        'type_answer',
        'leaderboard',
      ];
      for (const t of ALL_TYPES) slideTypeCounts.set(t, 0);

      let liveDecksCount = 0;
      let totalSlides = 0;
      let totalResponses = 0;

      for (const d of decks) {
        deckCountByOwner.set(d.ownerId, (deckCountByOwner.get(d.ownerId) ?? 0) + 1);
        if (d.isLive) liveDecksCount += 1;
        totalSlides += d.slideCount;
        totalResponses += d.responseCount;
        for (const s of d.previewSlides ?? []) {
          slideTypeCounts.set(s.type, (slideTypeCounts.get(s.type) ?? 0) + 1);
        }
      }

      const totalCountryHits = Object.values(snap.countries).reduce((a, b) => a + b, 0) || 1;
      const byCountry = Object.entries(snap.countries)
        .map(([country, count]) => ({
          country,
          count,
          pct: Math.round((count / totalCountryHits) * 1000) / 10,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);

      const totalCityHits = Object.values(snap.cities).reduce((a, b) => a + b, 0) || 1;
      const byCity = Object.entries(snap.cities)
        .map(([key, count]) => {
          const [city = 'Unknown', region = '', country = 'UNKNOWN'] = key.split('|');
          return {
            city,
            region,
            country,
            count,
            pct: Math.round((count / totalCityHits) * 1000) / 10,
          };
        })
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);

      const liveRooms = decks
        .filter((d) => d.isLive)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 20)
        .map((d) => ({
          deckId: d.id,
          title: d.title,
          roomCode: d.roomCode,
          ownerName: d.ownerName,
          slideCount: d.slideCount,
          responseCount: d.responseCount,
          updatedAt: d.updatedAt,
        }));

      const topProjects = [...decks]
        .sort((a, b) => b.responseCount - a.responseCount || b.updatedAt - a.updatedAt)
        .slice(0, 10)
        .map((d) => ({
          deckId: d.id,
          title: d.title,
          roomCode: d.roomCode,
          ownerName: d.ownerName,
          slideCount: d.slideCount,
          responseCount: d.responseCount,
          isLive: d.isLive,
          updatedAt: d.updatedAt,
        }));

      const recentUsers = users.slice(0, 50).map((u) => ({
        id: u.id,
        displayName: u.displayName,
        email: u.email,
        username: u.username,
        emailVerified: Boolean(u.emailVerified),
        deckCount: deckCountByOwner.get(u.id) ?? 0,
        createdAt: u.createdAt,
      }));

      const payload: OwnerAnalyticsResponse = {
        ok: true,
        generatedAt: now,
        ownerEmail: user.email,
        system: {
          storageMode: store.mode,
          persistent: store.persistent,
          uptimeS: Math.floor(process.uptime()),
        },
        overview: {
          totalUsers: users.length,
          newUsersToday,
          newUsers7d,
          verifiedUsers,
          totalDecks: decks.length,
          liveDecksCount,
          totalSlides,
          totalResponses,
          totalVisits: snap.totals.visits,
          totalRoomJoins: snap.totals.joins,
          totalSubmissionsTracked: snap.totals.submissions,
        },
        daily: snap.daily,
        geo: { byCountry, byCity },
        devices: snap.devices,
        slideTypes: ALL_TYPES.map((type) => ({ type, count: slideTypeCounts.get(type) ?? 0 })).sort(
          (a, b) => b.count - a.count,
        ),
        liveRooms,
        topProjects,
        recentUsers,
        recentGeoEvents: snap.recentEvents,
      };

      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    }),
  );

  app.get(
    '/api/server-info',
    ah(async (req, res) => {
      const store = await getReadyStore();
      await requireAuth(req, store);
      const port = Number(process.env.PORT) || 3000;
      const lan = detectLanInfo(port);
      const serverless = Boolean(process.env.VERCEL);
      const storageWarning =
        store.mode === 'memory' && !store.persistent
          ? 'Memory mode on Vercel: results are not shared between instances and will be lost on cold start. Configure UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN for persistent shared storage.'
          : undefined;

      const body: ServerInfoResponse = {
        ok: true,
        version: APP_VERSION,
        port,
        preferredBaseUrl: lan.preferredBaseUrl,
        candidates: lan.candidates,
        storageMode: store.mode,
        persistent: store.persistent,
        serverless,
        ...(storageWarning ? { storageWarning } : {}),
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  // ───────────────────────────── User Auth & Directory ─────────────────────────────
  app.get(
    '/api/auth/me',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await getAuthUser(req, store);
      const body: AuthMeResponse = { ok: true, user };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  app.post(
    '/api/auth/signup',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`signup:${ip}`, 10, 3600);
        if (!rate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many signup attempts', {
            retryAfterS: rate.retryAfterS,
          });
        }
      }
      const body = (req.body ?? {}) as {
        email?: unknown;
        username?: unknown;
        displayName?: unknown;
        password?: unknown;
      };

      const emailCheck = validateEmail(body.email);
      if (!emailCheck.ok) {
        throw new AppError(emailCheck.code, emailCheck.message, { field: emailCheck.field });
      }
      const domainCheck = await verifyEmailDomainExists(emailCheck.value);
      if (!domainCheck.ok) {
        throw new AppError('VALIDATION_FAILED', domainCheck.message, { field: 'email' });
      }
      const nameCheck = validateDisplayName(body.displayName);
      if (!nameCheck.ok) {
        throw new AppError(nameCheck.code, nameCheck.message, { field: nameCheck.field });
      }
      const passCheck = validatePassword(body.password);
      if (!passCheck.ok) {
        throw new AppError(passCheck.code, passCheck.message, { field: passCheck.field });
      }

      let username: string;
      if (typeof body.username === 'string' && body.username.trim() !== '') {
        const uCheck = validateUsername(body.username);
        if (!uCheck.ok) {
          throw new AppError(uCheck.code, uCheck.message, { field: uCheck.field });
        }
        username = uCheck.value;
      } else {
        username = await deriveUniqueUsername(emailCheck.value, store);
      }

      const now = Date.now();
      const user = await store.createUser({
        id: crypto.randomUUID(),
        email: emailCheck.value,
        username,
        displayName: nameCheck.value,
        passwordHash: hashPassword(passCheck.value),
        createdAt: now,
      });

      setUserCookie(req, res, user.id);
      trackAnalytics(store, req, 'signup', '/signup');
      res.status(201).json({ ok: true, user });
    }),
  );

  app.post(
    '/api/auth/login',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`userlogin:${ip}`, 20, 900);
        if (!rate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many login attempts', {
            retryAfterS: rate.retryAfterS,
          });
        }
      }

      const body = (req.body ?? {}) as { identifier?: unknown; password?: unknown };
      if (
        typeof body.identifier !== 'string' ||
        !body.identifier.trim() ||
        typeof body.password !== 'string' ||
        !body.password
      ) {
        throw new AppError('INVALID_CREDENTIALS', 'Invalid email/username or password');
      }

      const stored = await store.findUserByIdentifier(body.identifier);
      if (!stored || !verifyPassword(body.password, stored.passwordHash)) {
        throw new AppError('INVALID_CREDENTIALS', 'Invalid email/username or password');
      }

      const user: UserAccount = {
        id: stored.id,
        username: stored.username,
        email: stored.email,
        displayName: stored.displayName,
        ...(stored.avatarUrl !== undefined ? { avatarUrl: stored.avatarUrl } : {}),
        ...(stored.customAudio !== undefined ? { customAudio: stored.customAudio } : {}),
        ...(stored.emailVerified !== undefined ? { emailVerified: stored.emailVerified } : {}),
        ...(stored.language !== undefined ? { language: stored.language } : {}),
        createdAt: stored.createdAt,
      };
      setUserCookie(req, res, user.id);
      res.json({ ok: true, user });
    }),
  );

  app.post('/api/auth/logout', (req, res) => {
    clearUserCookie(req, res);
    res.json({ ok: true });
  });

  app.patch(
    '/api/auth/me',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as {
        displayName?: unknown;
        avatarUrl?: unknown;
        language?: unknown;
      };

      const patch: {
        displayName?: string;
        avatarUrl?: string | null;
        language?: 'th' | 'en';
      } = {};

      if (body.displayName !== undefined) {
        const nameCheck = validateDisplayName(body.displayName);
        if (!nameCheck.ok) {
          throw new AppError(nameCheck.code, nameCheck.message, { field: nameCheck.field });
        }
        patch.displayName = nameCheck.value;
      }

      if (body.avatarUrl !== undefined) {
        if (body.avatarUrl === null || body.avatarUrl === '') {
          patch.avatarUrl = null;
        } else if (
          typeof body.avatarUrl === 'string' &&
          AVATAR_DATA_URL_RE.test(body.avatarUrl) &&
          Buffer.byteLength(body.avatarUrl, 'utf8') <= MAX_AVATAR_DATA_URL_BYTES
        ) {
          patch.avatarUrl = body.avatarUrl;
        } else {
          throw new AppError(
            'VALIDATION_FAILED',
            'Avatar must be a JPEG, PNG, or WebP data URL under 220 KB',
            { field: 'avatarUrl' },
          );
        }
      }

      if (body.language !== undefined) {
        if (body.language !== 'th' && body.language !== 'en') {
          throw new AppError('VALIDATION_FAILED', 'Language must be "th" or "en"', {
            field: 'language',
          });
        }
        patch.language = body.language;
      }

      const updated = await store.updateUser(user.id, patch);
      if (!updated) throw new AppError('USER_NOT_FOUND', 'User not found');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, user: updated });
    }),
  );

  // ── User Custom Background Audio (1 file per user, <= 4 MB, Vercel Blob + local fallback) ──
  app.get(
    '/api/auth/bgm',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        customAudio: user.customAudio ?? null,
        blobConfigured: isBlobStorageConfigured(),
      });
    }),
  );

  app.post(
    '/api/auth/bgm',
    express.raw({
      type: ['audio/*', 'application/octet-stream'],
      limit: LIMITS.customAudioMaxBytes + 1024,
    }),
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const mimeType =
        (typeof req.headers['content-type'] === 'string' ? req.headers['content-type'] : '') ||
        'audio/mpeg';
      const rawFileNameHeader = req.headers['x-file-name'];
      let fileName = 'custom-bgm.mp3';
      if (typeof rawFileNameHeader === 'string' && rawFileNameHeader.trim()) {
        try {
          fileName = decodeURIComponent(rawFileNameHeader.trim());
        } catch {
          fileName = rawFileNameHeader.trim();
        }
      }

      const customAudio = await saveUserCustomAudio({
        userId: user.id,
        buffer,
        mimeType,
        fileName,
        previousUrl: user.customAudio?.url ?? null,
      });

      const updated = await store.updateUser(user.id, { customAudio });
      if (!updated) throw new AppError('USER_NOT_FOUND', 'User not found');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, customAudio, user: updated });
    }),
  );

  app.delete(
    '/api/auth/bgm',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      if (user.customAudio?.url) {
        await deleteUserCustomAudioAsset(user.customAudio.url);
      }
      const updated = await store.updateUser(user.id, { customAudio: null });
      if (!updated) throw new AppError('USER_NOT_FOUND', 'User not found');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, customAudio: null, user: updated });
    }),
  );

  app.get('/api/audio/local/:fileName', (req, res) => {
    const resolved = resolveLocalAudioPath(String(req.params.fileName ?? ''));
    if (!resolved) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', resolved.mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(resolved.filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(404).end();
      }
    });
  });

  app.patch(
    '/api/auth/email',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as { email?: unknown; password?: unknown };

      if (typeof body.password !== 'string' || !body.password) {
        throw new AppError('INVALID_CREDENTIALS', 'Current password is required', {
          field: 'password',
        });
      }
      const stored = await store.getStoredUserById(user.id);
      if (!stored || !verifyPassword(body.password, stored.passwordHash)) {
        throw new AppError('INVALID_CREDENTIALS', 'รหัสผ่านปัจจุบันไม่ถูกต้อง', {
          field: 'password',
        });
      }

      const emailCheck = validateEmail(body.email);
      if (!emailCheck.ok) {
        throw new AppError(emailCheck.code, emailCheck.message, { field: emailCheck.field });
      }
      const domainCheck = await verifyEmailDomainExists(emailCheck.value);
      if (!domainCheck.ok) {
        throw new AppError('VALIDATION_FAILED', domainCheck.message, { field: 'email' });
      }

      const updated = await store.updateUserEmail(user.id, emailCheck.value);
      if (!updated) throw new AppError('USER_NOT_FOUND', 'User not found');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, user: updated });
    }),
  );

  app.post(
    '/api/auth/verify-email',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const domainCheck = await verifyEmailDomainExists(user.email);
      if (!domainCheck.ok) {
        throw new AppError('VALIDATION_FAILED', domainCheck.message, { field: 'email' });
      }
      const updated = await store.updateUser(user.id, { emailVerified: true });
      if (!updated) throw new AppError('USER_NOT_FOUND', 'User not found');
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, user: updated });
    }),
  );

  app.post(
    '/api/auth/password',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as { currentPassword?: unknown; newPassword?: unknown };

      if (typeof body.currentPassword !== 'string' || !body.currentPassword) {
        throw new AppError('INVALID_CREDENTIALS', 'Current password is required', {
          field: 'currentPassword',
        });
      }
      const stored = await store.getStoredUserById(user.id);
      if (!stored || !verifyPassword(body.currentPassword, stored.passwordHash)) {
        throw new AppError('INVALID_CREDENTIALS', 'รหัสผ่านปัจจุบันไม่ถูกต้อง', {
          field: 'currentPassword',
        });
      }

      const passCheck = validatePassword(body.newPassword);
      if (!passCheck.ok) {
        throw new AppError(passCheck.code, passCheck.message, { field: 'newPassword' });
      }

      const now = Date.now();
      await store.updateUser(user.id, {
        passwordHash: hashPassword(passCheck.value),
        tokenMinIat: now,
      });
      setUserCookie(req, res, user.id, now);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/auth/logout-everywhere',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const now = Date.now();
      await store.updateUser(user.id, { tokenMinIat: now });
      setUserCookie(req, res, user.id, now);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true });
    }),
  );

  app.delete(
    '/api/auth/me',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as { password?: unknown };

      if (typeof body.password !== 'string' || !body.password) {
        throw new AppError('INVALID_CREDENTIALS', 'Password is required to delete account', {
          field: 'password',
        });
      }
      const stored = await store.getStoredUserById(user.id);
      if (!stored || !verifyPassword(body.password, stored.passwordHash)) {
        throw new AppError('INVALID_CREDENTIALS', 'รหัสผ่านไม่ถูกต้อง', {
          field: 'password',
        });
      }

      await store.deleteUser(user.id);
      clearUserCookie(req, res);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/users/search',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const rate = await store.hit(`usearch:${user.id}`, 30, 60);
      if (!rate.allowed) {
        throw new AppError('RATE_LIMITED', 'Too many search requests', {
          retryAfterS: rate.retryAfterS,
        });
      }
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const users = q.length >= 3 ? await store.searchUsers(q, 10) : [];
      const body: UserSearchResponse = { ok: true, users };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  // ───────────────────────────── Admin Auth ─────────────────────────────
  app.get('/api/admin/me', (req, res) => {
    const status = checkAdmin(req);
    const body: AdminMeResponse = {
      ok: true,
      isAdmin: status.isAdmin,
      pinRequired: status.pinRequired,
      via: status.via,
    };
    res.setHeader('Cache-Control', 'no-store');
    res.json(body);
  });

  app.post(
    '/api/admin/login',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`login:${ip}`, LIMITS.adminLoginPerMinPerIp, 60);
        if (!rate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many login attempts', {
            retryAfterS: rate.retryAfterS,
          });
        }
      }

      const expectedPin = getAdminPin();
      if (!expectedPin) {
        throw new AppError('FORBIDDEN', 'Admin PIN is not configured');
      }

      const pin = (req.body as { pin?: unknown } | undefined)?.pin;
      if (typeof pin !== 'string' || !verifyAdminPin(pin, expectedPin)) {
        throw new AppError('UNAUTHORIZED', 'Invalid admin PIN');
      }

      const token = signAdminCookie(expectedPin);
      const secureFlag = isSecureRequest(req) ? '; Secure' : '';
      res.setHeader(
        'Set-Cookie',
        `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ADMIN_COOKIE_TTL_S}${secureFlag}`,
      );
      const body: AdminMeResponse = {
        ok: true,
        isAdmin: true,
        pinRequired: true,
        via: 'cookie',
      };
      res.json(body);
    }),
  );

  app.post('/api/admin/logout', (req, res) => {
    const secureFlag = isSecureRequest(req) ? '; Secure' : '';
    res.setHeader(
      'Set-Cookie',
      `${ADMIN_COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secureFlag}`,
    );
    res.json({ ok: true });
  });

async function resolveOwnedFolderId(
  store: DataStore,
  userId: string,
  rawFolderId: unknown,
): Promise<{ folderId: FolderId | null; folderName: string | null }> {
  if (rawFolderId === null || rawFolderId === '') {
    return { folderId: null, folderName: null };
  }
  if (typeof rawFolderId !== 'string') {
    throw new AppError('VALIDATION_FAILED', 'folderId must be a string or null', {
      field: 'folderId',
    });
  }
  const folder = await store.getFolder(rawFolderId);
  if (!folder) {
    throw new AppError('FOLDER_NOT_FOUND', 'Folder not found');
  }
  if (folder.ownerId !== userId) {
    throw new AppError('FORBIDDEN', 'You do not own the target folder');
  }
  return { folderId: folder.id, folderName: folder.name };
}

  // ───────────────────────────── Folders ─────────────────────────────
  app.get(
    '/api/folders',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const [folders, decks] = await Promise.all([
        store.listFolders(user.id),
        store.listDecks(user.id),
      ]);
      const counts = new Map<FolderId, number>();
      for (const d of decks) {
        if (d.folderId) {
          counts.set(d.folderId, (counts.get(d.folderId) ?? 0) + 1);
        }
      }
      const enriched: ProjectFolder[] = folders
        .map((f) => ({ ...f, projectCount: counts.get(f.id) ?? 0 }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      const body: FolderListResponse = { ok: true, folders: enriched };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  app.post(
    '/api/folders',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as { name?: unknown };
      const check = validateFolderName(body.name);
      if (!check.ok) {
        throw new AppError(check.code, check.message, { field: check.field });
      }
      const now = Date.now();
      const folder: ProjectFolder = {
        id: crypto.randomUUID(),
        name: check.value,
        ownerId: user.id,
        createdAt: now,
        updatedAt: now,
      };
      const saved = await store.saveFolder(folder);
      res.status(201).json({ ok: true, folder: { ...saved, projectCount: 0 } });
    }),
  );

  app.patch(
    '/api/folders/:folderId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const folder = await store.getFolder(req.params.folderId!);
      if (!folder) {
        throw new AppError('FOLDER_NOT_FOUND', 'Folder not found');
      }
      if (folder.ownerId !== user.id) {
        throw new AppError('FORBIDDEN', 'Only folder owner can modify this folder');
      }
      const body = (req.body ?? {}) as { name?: unknown };
      const check = validateFolderName(body.name);
      if (!check.ok) {
        throw new AppError(check.code, check.message, { field: check.field });
      }
      folder.name = check.value;
      folder.updatedAt = Date.now();
      const saved = await store.saveFolder(folder);
      res.json({ ok: true, folder: saved });
    }),
  );

  app.delete(
    '/api/folders/:folderId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const folder = await store.getFolder(req.params.folderId!);
      if (!folder) {
        throw new AppError('FOLDER_NOT_FOUND', 'Folder not found');
      }
      if (folder.ownerId !== user.id) {
        throw new AppError('FORBIDDEN', 'Only folder owner can delete this folder');
      }
      const userDecks = await store.listDecks(user.id);
      const now = Date.now();
      for (const summary of userDecks) {
        if (summary.folderId === folder.id) {
          const deck = await store.getDeck(summary.id);
          if (deck && deck.folderId === folder.id) {
            deck.folderId = null;
            deck.version += 1;
            deck.updatedAt = now;
            await store.saveDeck(deck);
          }
        }
      }
      await store.deleteFolder(folder.id);
      res.json({ ok: true });
    }),
  );

  // ───────────────────────────── Decks & Slides ─────────────────────────────
  app.get(
    '/api/decks',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const decks = await store.listDecks(user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, decks });
    }),
  );

  app.post(
    '/api/decks',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const body = (req.body ?? {}) as {
        title?: unknown;
        withStarterSlides?: unknown;
        templateId?: unknown;
        folderId?: unknown;
      };
      const templateId = isTemplateId(body.templateId) ? body.templateId : null;
      const templateMeta = templateId ? getTemplateMeta(templateId) : undefined;
      const rawTitle = body.title;
      let title = templateMeta?.title ?? 'Untitled Presentation';
      if (rawTitle !== undefined && String(rawTitle).trim() !== '') {
        const check = validateDeckTitle(rawTitle);
        if (!check.ok) throw new AppError(check.code, check.message, { field: check.field });
        title = check.value;
      }

      let folderId: FolderId | null = null;
      if (body.folderId !== undefined) {
        folderId = (await resolveOwnedFolderId(store, user.id, body.folderId)).folderId;
      }

      const now = Date.now();
      const sessionId = crypto.randomUUID();
      const roomCode = await allocateUniqueRoomCode(store);
      const withStarterSlides = body.withStarterSlides === true;
      const slides = templateId
        ? buildTemplateSlides(templateId, now)
        : withStarterSlides
          ? buildStarterSlides(now)
          : [];

      const deck: Deck = {
        id: crypto.randomUUID(),
        title,
        roomCode,
        ownerId: user.id,
        ownerName: user.displayName,
        folderId,
        collaborators: [],
        slides,
        settings: { ...DEFAULT_DECK_SETTINGS },
        live: {
          isLive: false,
          activeSlideId: slides[0]?.id ?? null,
          stateVersion: 1,
          startedAt: null,
          slideActivatedAt: null,
        },
        activeSessionId: sessionId,
        sessions: [
          {
            id: sessionId,
            label: 'Session 1',
            createdAt: now,
            archivedAt: null,
          },
        ],
        version: 1,
        createdAt: now,
        updatedAt: now,
      };
      const saved = await store.saveDeck(deck);
      await logProjectAction(store, saved.id, user, 'project_created', saved.title);
      res.status(201).json({ ok: true, deck: saved });
    }),
  );

  app.get(
    '/api/decks/by-code/:code',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const { deck } = await requireDeckAccess(store, deckId, user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, deck });
    }),
  );

  app.get(
    '/api/decks/:deckId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, deck });
    }),
  );

  app.patch(
    '/api/decks/:deckId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck, isOwner } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const expectedVersion = parseExpectedVersion(req);
      const body = (req.body ?? {}) as {
        title?: unknown;
        folderId?: unknown;
        settings?: unknown;
      };

      if (body.title !== undefined) {
        const titleCheck = validateDeckTitle(body.title);
        if (!titleCheck.ok) {
          throw new AppError(titleCheck.code, titleCheck.message, { field: titleCheck.field });
        }
        deck.title = titleCheck.value;
      }

      let movedDetail: string | null = null;
      if (body.folderId !== undefined) {
        if (!isOwner) {
          throw new AppError('FORBIDDEN', 'Only the project owner can change project folder');
        }
        const prevFolderId = deck.folderId ?? null;
        const resolved = await resolveOwnedFolderId(store, user.id, body.folderId);
        if (resolved.folderId !== prevFolderId) {
          deck.folderId = resolved.folderId;
          movedDetail = resolved.folderName ?? 'หน้าหลัก (Root)';
        }
      }

      let audienceVisibleChanged = body.title !== undefined;
      if (body.settings !== undefined) {
        const settingsCheck = validateDeckSettingsPatch(body.settings);
        if (!settingsCheck.ok) {
          throw new AppError(settingsCheck.code, settingsCheck.message, {
            field: settingsCheck.field,
          });
        }
        const patch = settingsCheck.value;
        if (
          patch.theme !== undefined ||
          patch.language !== undefined ||
          patch.showResultsOnPhones !== undefined
        ) {
          audienceVisibleChanged = true;
        }
        deck.settings = { ...deck.settings, ...patch };
      }

      deck.version += 1;
      deck.updatedAt = Date.now();
      if (audienceVisibleChanged) {
        deck.live.stateVersion += 1;
      }

      const saved = await store.saveDeck(deck, expectedVersion);
      if (movedDetail !== null) {
        await logProjectAction(store, saved.id, user, 'project_moved', movedDetail);
      }
      if (body.title !== undefined || body.settings !== undefined || movedDetail === null) {
        await logProjectAction(
          store,
          saved.id,
          user,
          'project_updated',
          body.title !== undefined ? saved.title : 'Updated settings',
        );
      }
      res.json({ ok: true, deck: saved });
    }),
  );

  app.delete(
    '/api/decks/:deckId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id, true);
      await store.deleteDeck(deck.id);
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/decks/:deckId/duplicate',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck: source } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const body = (req.body ?? {}) as { folderId?: unknown; title?: unknown };
      let title = `${source.title} (Copy)`.slice(0, LIMITS.deckTitleMax);
      if (body.title !== undefined && String(body.title).trim() !== '') {
        const titleCheck = validateDeckTitle(body.title);
        if (!titleCheck.ok) {
          throw new AppError(titleCheck.code, titleCheck.message, { field: titleCheck.field });
        }
        title = titleCheck.value;
      }

      let targetFolderId: FolderId | null = null;
      if (body.folderId !== undefined) {
        targetFolderId = (await resolveOwnedFolderId(store, user.id, body.folderId)).folderId;
      } else if (source.folderId) {
        const existingFolder = await store.getFolder(source.folderId);
        targetFolderId =
          existingFolder && existingFolder.ownerId === user.id ? existingFolder.id : null;
      }

      const now = Date.now();
      const newSessionId = crypto.randomUUID();
      const roomCode = await allocateUniqueRoomCode(store);

      const clonedSlides: Slide[] = source.slides.map((s) => {
        if (s.type === 'multiple_choice' || s.type === 'select_answer') {
          return {
            ...structuredClone(s),
            id: crypto.randomUUID(),
            state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
            options: s.options.map((o) => ({
              ...o,
              id: crypto.randomUUID().slice(0, 8),
            })),
            createdAt: now,
            updatedAt: now,
          };
        }
        return {
          ...structuredClone(s),
          id: crypto.randomUUID(),
          state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
          createdAt: now,
          updatedAt: now,
        };
      });

      const copy: Deck = {
        id: crypto.randomUUID(),
        title,
        roomCode,
        ownerId: user.id,
        ownerName: user.displayName,
        folderId: targetFolderId,
        collaborators: [],
        slides: clonedSlides,
        settings: { ...source.settings },
        live: {
          isLive: false,
          activeSlideId: clonedSlides[0]?.id ?? null,
          stateVersion: 1,
          startedAt: null,
          slideActivatedAt: null,
        },
        activeSessionId: newSessionId,
        sessions: [
          {
            id: newSessionId,
            label: 'Session 1',
            createdAt: now,
            archivedAt: null,
          },
        ],
        version: 1,
        createdAt: now,
        updatedAt: now,
      };

      const saved = await store.saveDeck(copy);
      await logProjectAction(store, saved.id, user, 'project_created', saved.title);
      res.status(201).json({ ok: true, deck: saved });
    }),
  );

  // ───────────────────────────── Collaborators & Logs ─────────────────────────────
  app.post(
    '/api/decks/:deckId/collaborators',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id, true);

      const identifier = (req.body as { identifier?: unknown } | undefined)?.identifier;
      if (typeof identifier !== 'string' || !identifier.trim()) {
        throw new AppError('VALIDATION_FAILED', 'Email or username is required', {
          field: 'identifier',
        });
      }

      const target = await store.findUserByIdentifier(identifier);
      if (!target) {
        throw new AppError(
          'USER_NOT_FOUND',
          'ไม่พบบัญชีสมาชิกนี้ในระบบ กรุณาสมัครสมาชิกก่อน',
          { field: 'identifier' },
        );
      }

      if (
        target.id === deck.ownerId ||
        deck.collaborators.some((c) => c.userId === target.id)
      ) {
        throw new AppError('ALREADY_COLLABORATOR', 'ผู้ใช้นี้เป็นสมาชิกในโปรเจกต์นี้แล้ว', {
          field: 'identifier',
        });
      }

      const collab: ProjectCollaborator = {
        userId: target.id,
        username: target.username,
        email: target.email,
        displayName: target.displayName,
        role: 'editor',
        addedAt: Date.now(),
        addedBy: user.id,
      };
      deck.collaborators.push(collab);
      deck.version += 1;
      deck.updatedAt = Date.now();

      const saved = await store.saveDeck(deck);
      await logProjectAction(
        store,
        saved.id,
        user,
        'collaborator_added',
        `${target.displayName} (@${target.username})`,
      );
      res.json({ ok: true, deck: saved });
    }),
  );

  app.delete(
    '/api/decks/:deckId/collaborators/:userId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck, isOwner } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const targetUserId = req.params.userId!;
      if (!isOwner && targetUserId !== user.id) {
        throw new AppError('FORBIDDEN', 'Only the owner can remove other collaborators');
      }

      const idx = deck.collaborators.findIndex((c) => c.userId === targetUserId);
      if (idx < 0) {
        throw new AppError('USER_NOT_FOUND', 'Collaborator not found in this project');
      }

      const [removed] = deck.collaborators.splice(idx, 1);
      deck.version += 1;
      deck.updatedAt = Date.now();

      const saved = await store.saveDeck(deck);
      await logProjectAction(
        store,
        saved.id,
        user,
        'collaborator_removed',
        `${removed!.displayName} (@${removed!.username})`,
      );
      res.json({ ok: true, deck: saved });
    }),
  );

  app.get(
    '/api/decks/:deckId/logs',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);
      const logs = await store.getProjectLogs(deck.id, 200);
      const body: ProjectLogsResponse = { ok: true, logs };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  app.post(
    '/api/decks/:deckId/slides',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);
      if (deck.slides.length >= LIMITS.maxSlidesPerDeck) {
        throw new AppError(
          'VALIDATION_FAILED',
          `Maximum ${LIMITS.maxSlidesPerDeck} slides per deck`,
        );
      }

      const expectedVersion = parseExpectedVersion(req);
      const body = (req.body ?? {}) as {
        type?: unknown;
        afterSlideId?: unknown;
        question?: unknown;
      };

      const typeCheck = validateSlideType(body.type);
      if (!typeCheck.ok) {
        throw new AppError(typeCheck.code, typeCheck.message, { field: typeCheck.field });
      }

      let question: string | undefined;
      if (body.question !== undefined && String(body.question).trim() !== '') {
        const qCheck = validateQuestion(body.question);
        if (!qCheck.ok) {
          throw new AppError(qCheck.code, qCheck.message, { field: qCheck.field });
        }
        question = qCheck.value;
      }

      const slide = createDefaultSlide(typeCheck.value, question);
      if (typeof body.afterSlideId === 'string') {
        const idx = deck.slides.findIndex((s) => s.id === body.afterSlideId);
        if (idx >= 0) {
          deck.slides.splice(idx + 1, 0, slide);
        } else {
          deck.slides.push(slide);
        }
      } else {
        deck.slides.push(slide);
      }

      if (!deck.live.activeSlideId) {
        deck.live.activeSlideId = slide.id;
        if (deck.live.isLive) {
          deck.live.slideActivatedAt = Date.now();
        }
      }
      deck.version += 1;
      deck.updatedAt = Date.now();
      deck.live.stateVersion += 1;

      const saved = await store.saveDeck(deck, expectedVersion);
      await logProjectAction(store, saved.id, user, 'slide_added', slide.question);
      res.status(201).json({ ok: true, deck: saved, slideId: slide.id });
    }),
  );

  app.patch(
    '/api/decks/:deckId/slides/:slideId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slideIdx = deck.slides.findIndex((s) => s.id === req.params.slideId);
      if (slideIdx < 0) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const expectedVersion = parseExpectedVersion(req);
      const body = (req.body ?? {}) as {
        question?: unknown;
        description?: unknown;
        options?: unknown;
        settings?: unknown;
      };

      const slide = deck.slides[slideIdx]!;
      if (body.question !== undefined) {
        const qCheck = validateQuestion(body.question);
        if (!qCheck.ok) throw new AppError(qCheck.code, qCheck.message, { field: qCheck.field });
        slide.question = qCheck.value;
      }
      if (body.description !== undefined) {
        const dCheck = validateDescription(body.description);
        if (!dCheck.ok) throw new AppError(dCheck.code, dCheck.message, { field: dCheck.field });
        if (dCheck.value === '') {
          delete slide.description;
        } else {
          slide.description = dCheck.value;
        }
      }

      if (slide.type === 'multiple_choice') {
        if (body.options !== undefined) {
          const optCheck = validateChoiceOptions(body.options);
          if (!optCheck.ok) {
            throw new AppError(optCheck.code, optCheck.message, { field: optCheck.field });
          }
          slide.options = optCheck.value;
          if (slide.settings.allowMultipleSelection) {
            slide.settings.maxSelections = Math.max(
              2,
              Math.min(slide.settings.maxSelections, slide.options.length),
            );
          }
        }
        if (body.settings !== undefined) {
          const sCheck = validateMcSettings(
            slide.settings,
            body.settings,
            slide.options.length,
          );
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      } else if (slide.type === 'wordcloud') {
        if (body.settings !== undefined) {
          const sCheck = validateWordCloudSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      } else if (slide.type === 'open_ended') {
        if (body.settings !== undefined) {
          const sCheck = validateOpenEndedSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      } else if (slide.type === 'qa') {
        if (body.settings !== undefined) {
          const sCheck = validateQaSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      } else if (slide.type === 'pin_on_image') {
        if (body.settings !== undefined) {
          const sCheck = validatePinOnImageSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      } else if (slide.type === 'select_answer') {
        if (body.options !== undefined) {
          const optCheck = validateChoiceOptions(
            body.options,
            LIMITS.selectAnswerOptionsMin,
            LIMITS.selectAnswerOptionsMax,
          );
          if (!optCheck.ok) {
            throw new AppError(optCheck.code, optCheck.message, { field: optCheck.field });
          }
          slide.options = optCheck.value;
        }
        if (body.settings !== undefined) {
          const prevTimer = slide.settings.timerSeconds;
          const sCheck = validateSelectAnswerSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
          if (slide.settings.timerSeconds !== prevTimer) {
            slide.state.quizPhase = undefined;
            slide.state.quizStartedAt = null;
            slide.state.quizEndsAt = null;
            slide.state.answerRevealed = false;
            slide.state.votingLocked = false;
          }
        }
      } else if (slide.type === 'type_answer') {
        if (body.settings !== undefined) {
          const prevTimer = slide.settings.timerSeconds;
          const sCheck = validateTypeAnswerSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
          if (slide.settings.timerSeconds !== prevTimer) {
            slide.state.quizPhase = undefined;
            slide.state.quizStartedAt = null;
            slide.state.quizEndsAt = null;
            slide.state.answerRevealed = false;
            slide.state.votingLocked = false;
          }
        }
      } else if (slide.type === 'leaderboard') {
        if (body.settings !== undefined) {
          const sCheck = validateLeaderboardSettings(slide.settings, body.settings);
          if (!sCheck.ok) {
            throw new AppError(sCheck.code, sCheck.message, { field: sCheck.field });
          }
          slide.settings = sCheck.value;
        }
      }

      const now = Date.now();
      slide.updatedAt = now;
      deck.version += 1;
      deck.updatedAt = now;
      if (deck.live.activeSlideId === slide.id && deck.live.isLive) {
        deck.live.stateVersion += 1;
      }

      const saved = await store.saveDeck(deck, expectedVersion);
      await logProjectAction(store, saved.id, user, 'slide_updated', slide.question);
      res.json({ ok: true, deck: saved });
    }),
  );

  app.delete(
    '/api/decks/:deckId/slides/:slideId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const idx = deck.slides.findIndex((s) => s.id === req.params.slideId);
      if (idx < 0) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const expectedVersion = parseExpectedVersion(req);
      const removed = deck.slides[idx]!;
      const removedId = removed.id;
      deck.slides.splice(idx, 1);

      if (deck.live.activeSlideId === removedId) {
        const nextSlide = deck.slides[idx] ?? deck.slides[idx - 1] ?? null;
        deck.live.activeSlideId = nextSlide?.id ?? null;
        deck.live.slideActivatedAt = deck.live.isLive && nextSlide ? Date.now() : null;
      }

      deck.version += 1;
      deck.updatedAt = Date.now();
      deck.live.stateVersion += 1;

      const saved = await store.saveDeck(deck, expectedVersion);
      await logProjectAction(store, saved.id, user, 'slide_deleted', removed.question);
      res.json({ ok: true, deck: saved });
    }),
  );

  app.post(
    '/api/decks/:deckId/slides/:slideId/duplicate',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);
      if (deck.slides.length >= LIMITS.maxSlidesPerDeck) {
        throw new AppError(
          'VALIDATION_FAILED',
          `Maximum ${LIMITS.maxSlidesPerDeck} slides per deck`,
        );
      }

      const idx = deck.slides.findIndex((s) => s.id === req.params.slideId);
      if (idx < 0) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const expectedVersion = parseExpectedVersion(req);
      const src = deck.slides[idx]!;
      const now = Date.now();
      const clone: Slide =
        src.type === 'multiple_choice' || src.type === 'select_answer'
          ? {
              ...structuredClone(src),
              id: crypto.randomUUID(),
              state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
              options: src.options.map((o) => ({
                ...o,
                id: crypto.randomUUID().slice(0, 8),
              })),
              createdAt: now,
              updatedAt: now,
            }
          : {
              ...structuredClone(src),
              id: crypto.randomUUID(),
              state: { ...DEFAULT_SLIDE_RUNTIME_STATE },
              createdAt: now,
              updatedAt: now,
            };

      deck.slides.splice(idx + 1, 0, clone);
      deck.version += 1;
      deck.updatedAt = now;
      deck.live.stateVersion += 1;

      const saved = await store.saveDeck(deck, expectedVersion);
      await logProjectAction(store, saved.id, user, 'slide_added', clone.question);
      res.status(201).json({ ok: true, deck: saved, slideId: clone.id });
    }),
  );

  app.post(
    '/api/decks/:deckId/slides/reorder',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const expectedVersion = parseExpectedVersion(req);
      const slideIds = (req.body as { slideIds?: unknown } | undefined)?.slideIds;
      if (!Array.isArray(slideIds) || slideIds.length !== deck.slides.length) {
        throw new AppError('VALIDATION_FAILED', 'slideIds must match current slides', {
          field: 'slideIds',
        });
      }

      const byId = new Map(deck.slides.map((s) => [s.id, s]));
      const nextSlides: Slide[] = [];
      const seen = new Set<string>();
      for (const id of slideIds) {
        if (typeof id !== 'string' || seen.has(id) || !byId.has(id)) {
          throw new AppError(
            'VALIDATION_FAILED',
            'slideIds must be a permutation of slide IDs',
            { field: 'slideIds' },
          );
        }
        seen.add(id);
        nextSlides.push(byId.get(id)!);
      }

      deck.slides = nextSlides;
      deck.version += 1;
      deck.updatedAt = Date.now();
      deck.live.stateVersion += 1;

      const saved = await store.saveDeck(deck, expectedVersion);
      res.json({ ok: true, deck: saved });
    }),
  );

  // ───────────────────────────── Live Control & Polling ─────────────────────────────
  app.post(
    '/api/decks/:deckId/live/start',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const startBody = (req.body ?? {}) as { slideId?: unknown; activeSlideId?: unknown };
      const slideId = startBody.slideId ?? startBody.activeSlideId;
      let targetSlideId = deck.live.activeSlideId ?? deck.slides[0]?.id ?? null;
      if (typeof slideId === 'string') {
        const exists = deck.slides.some((s) => s.id === slideId);
        if (!exists) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');
        targetSlideId = slideId;
      }

      const now = Date.now();
      const wasLive = deck.live.isLive;
      let changed = !deck.live.isLive || deck.live.activeSlideId !== targetSlideId;
      deck.live.isLive = true;
      deck.live.activeSlideId = targetSlideId;
      deck.live.startedAt = deck.live.startedAt ?? now;
      if (changed || deck.live.slideActivatedAt == null) {
        deck.live.slideActivatedAt = targetSlideId ? now : null;
      }
      // On a fresh presentation start, clear any expired quiz timers from previous runs
      if (!wasLive) {
        for (const s of deck.slides) {
          if (isScoredSlide(s) && s.state.quizEndsAt && s.state.quizEndsAt < now) {
            s.state.quizPhase = undefined;
            s.state.quizStartedAt = null;
            s.state.quizEndsAt = null;
            s.state.answerRevealed = false;
            s.state.votingLocked = false;
            changed = true;
          }
        }
      }
      const targetSlide = targetSlideId
        ? deck.slides.find((s) => s.id === targetSlideId) ?? null
        : null;
      if (targetSlide && maybeEnterQuizLobby(targetSlide)) {
        changed = true;
      }
      if (changed) {
        deck.live.stateVersion += 1;
        deck.version += 1;
        deck.updatedAt = now;
      }

      const saved = await store.saveDeck(deck);
      if (!wasLive) {
        await logProjectAction(store, saved.id, user, 'live_started', saved.roomCode);
      }
      res.json({ ok: true, deck: saved, live: saved.live });
    }),
  );

  app.post(
    '/api/decks/:deckId/live/stop',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const wasLive = deck.live.isLive;
      if (deck.live.isLive) {
        deck.live.isLive = false;
        deck.live.stateVersion += 1;
        deck.version += 1;
        deck.updatedAt = Date.now();
      }
      const saved = await store.saveDeck(deck);
      if (wasLive) {
        await logProjectAction(store, saved.id, user, 'live_stopped', saved.roomCode);
      }
      res.json({ ok: true, deck: saved, live: saved.live });
    }),
  );

  app.post(
    '/api/decks/:deckId/live/state',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const body = (req.body ?? {}) as {
        activeSlideId?: unknown;
        slideId?: unknown;
        votingLocked?: unknown;
        resultsHidden?: unknown;
        quizAction?: unknown;
        answerRevealed?: unknown;
      };

      const now = Date.now();
      let changed = false;
      let activeSwitched = false;
      if (body.activeSlideId !== undefined) {
        if (typeof body.activeSlideId !== 'string') {
          throw new AppError('VALIDATION_FAILED', 'activeSlideId must be string');
        }
        const exists = deck.slides.some((s) => s.id === body.activeSlideId);
        if (!exists) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');
        if (deck.live.activeSlideId !== body.activeSlideId) {
          deck.live.activeSlideId = body.activeSlideId;
          deck.live.slideActivatedAt = now;
          changed = true;
          activeSwitched = true;
        }
      }

      const targetId =
        typeof body.slideId === 'string' ? body.slideId : deck.live.activeSlideId;
      const targetSlide = targetId
        ? deck.slides.find((s) => s.id === targetId) ?? null
        : null;

      if (typeof body.slideId === 'string' && !targetSlide) {
        throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');
      }

      if (targetSlide) {
        if (
          activeSwitched &&
          body.quizAction !== 'start' &&
          body.quizAction !== 'lobby' &&
          body.quizAction !== 'reset_timer' &&
          body.quizAction !== 'reveal' &&
          isScoredSlide(targetSlide) &&
          !targetSlide.state.quizStartedAt &&
          !targetSlide.state.answerRevealed
        ) {
          // Presenter navigated to a scored/quiz slide during presentation:
          // Immediately show the question on all clients & start THIS slide's exact timerSeconds!
          targetSlide.state.quizPhase = 'running';
          targetSlide.state.votingLocked = false;
          targetSlide.state.answerRevealed = false;
          targetSlide.state.quizStartedAt = now;
          targetSlide.state.quizEndsAt =
            targetSlide.type === 'select_answer' || targetSlide.type === 'type_answer'
              ? now + targetSlide.settings.timerSeconds * 1000
              : null;
          deck.live.slideActivatedAt = now;
          changed = true;
        }
        if (typeof body.votingLocked === 'boolean') {
          if (targetSlide.state.votingLocked !== body.votingLocked) {
            targetSlide.state.votingLocked = body.votingLocked;
            changed = true;
          }
        }
        if (typeof body.resultsHidden === 'boolean') {
          if (targetSlide.state.resultsHidden !== body.resultsHidden) {
            targetSlide.state.resultsHidden = body.resultsHidden;
            changed = true;
          }
        }
        if (typeof body.answerRevealed === 'boolean') {
          if (targetSlide.state.answerRevealed !== body.answerRevealed) {
            targetSlide.state.answerRevealed = body.answerRevealed;
            changed = true;
          }
        }
        if (body.quizAction === 'start') {
          targetSlide.state.quizPhase = 'running';
          targetSlide.state.votingLocked = false;
          targetSlide.state.answerRevealed = false;
          targetSlide.state.quizStartedAt = now;
          targetSlide.state.quizEndsAt =
            targetSlide.type === 'select_answer' || targetSlide.type === 'type_answer'
              ? now + targetSlide.settings.timerSeconds * 1000
              : null;
          deck.live.slideActivatedAt = now;
          changed = true;
        } else if (body.quizAction === 'reveal') {
          targetSlide.state.quizPhase = 'revealed';
          targetSlide.state.answerRevealed = true;
          if (targetSlide.type === 'select_answer' || targetSlide.type === 'type_answer') {
            targetSlide.state.votingLocked = true;
          }
          changed = true;
        } else if (body.quizAction === 'lobby' || body.quizAction === 'reset_timer') {
          targetSlide.state.quizPhase = 'lobby';
          targetSlide.state.votingLocked = true;
          targetSlide.state.quizStartedAt = null;
          targetSlide.state.quizEndsAt = null;
          targetSlide.state.answerRevealed = false;
          changed = true;
        }
      }

      if (changed) {
        deck.live.stateVersion += 1;
        deck.version += 1;
        deck.updatedAt = now;
      }

      const saved = await store.saveDeck(deck);
      const savedTarget = targetSlide
        ? saved.slides.find((s) => s.id === targetSlide.id) ?? null
        : null;

      res.json({
        ok: true,
        deck: saved,
        live: saved.live,
        slide: savedTarget ? { id: savedTarget.id, state: savedTarget.state } : null,
      });
    }),
  );

  app.get(
    '/api/decks/:deckId/live',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const deckId = req.params.deckId!;
      const { deck: checkedDeck } = await requireDeckAccess(store, deckId, user.id);

      const lastVParam = req.query.v;
      const lastV =
        typeof lastVParam === 'string' && /^\d+$/.test(lastVParam)
          ? Number(lastVParam)
          : null;

      const { version: currentVersion, onlineParticipants } =
        await store.getVersionAndOnline(deckId, 150_000);
      res.setHeader('Cache-Control', 'no-store');

      if (lastV !== null && currentVersion === lastV) {
        const body: LiveUnchangedResponse = {
          ok: true,
          changed: false,
          version: currentVersion,
          onlineParticipants,
        };
        res.json(body);
        return;
      }

      const deck = checkedDeck;

      const includeAllSlides = req.query.slides === 'all';
      const targetSlides = includeAllSlides
        ? deck.slides
        : deck.slides.filter((s) => s.id === deck.live.activeSlideId);

      const [aggregates, feed, allParticipants, reactionCount] = await Promise.all([
        store.getAggregates(deck.id, deck.activeSessionId, targetSlides),
        store.getFeed(deck.id, deck.activeSessionId, LIMITS.feedPageMax),
        store.listParticipants(deck.id, deck.activeSessionId),
        store.getReactionCount(deck.id, deck.activeSessionId),
      ]);
      const participants = allParticipants.length;
      const lobbyPlayers: LobbyPlayer[] = allParticipants
        .slice()
        .sort((a, b) => b.joinedAt - a.joinedAt || b.lastSeenAt - a.lastSeenAt)
        .slice(0, 60)
        .map((p) => ({ id: p.id, name: p.name, joinedAt: p.joinedAt }));

      const slideStates: Record<string, SlideRuntimeState> = {};
      for (const s of deck.slides) {
        slideStates[s.id] = s.state;
      }

      const body: LiveChangedResponse = {
        ok: true,
        changed: true,
        version: currentVersion,
        onlineParticipants,
        participants,
        deckVersion: deck.version,
        live: deck.live,
        sessionId: deck.activeSessionId,
        slideStates,
        aggregates,
        feed,
        storageMode: store.mode,
        ...(participants > 0 || reactionCount > 0 ? { reactionCount, lobbyPlayers } : {}),
      };
      const typed: LiveResponse = body;
      res.json(typed);
    }),
  );

  // ───────────────────────────── Results & Management ─────────────────────────────
  app.get(
    '/api/decks/:deckId/results',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId
          ? req.query.sessionId
          : deck.activeSessionId;

      const [aggregates, participants] = await Promise.all([
        store.getAggregates(deck.id, sessionId, deck.slides),
        store.countParticipants(deck.id, sessionId),
      ]);

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, sessionId, aggregates, participants });
    }),
  );

  app.get(
    '/api/decks/:deckId/results/summary',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId
          ? req.query.sessionId
          : deck.activeSessionId;

      const [participants, submissions, aggregates] = await Promise.all([
        store.listParticipants(deck.id, sessionId),
        store.getAllSubmissions(deck.id, sessionId),
        store.getAggregates(deck.id, sessionId, deck.slides),
      ]);

      const summary = buildDeckResultsSummary({
        deck,
        sessionId,
        participants,
        submissions,
        aggregates,
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json(summary);
    }),
  );

  app.get(
    '/api/decks/:deckId/responses',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId
          ? req.query.sessionId
          : deck.activeSessionId;
      const slideId =
        typeof req.query.slideId === 'string' && req.query.slideId
          ? req.query.slideId
          : undefined;
      const cursor =
        typeof req.query.cursor === 'string' && req.query.cursor
          ? req.query.cursor
          : undefined;
      const q = typeof req.query.q === 'string' ? req.query.q : undefined;
      const limitRaw = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(200, limitRaw)) : 50;

      const result = await store.listSubmissions({
        deckId: deck.id,
        sessionId,
        slideId,
        q,
        cursor,
        limit,
        slidesById: new Map(deck.slides.map((s) => [s.id, s])),
      });

      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...result });
    }),
  );

  app.delete(
    '/api/decks/:deckId/responses/:submissionId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId
          ? req.query.sessionId
          : deck.activeSessionId;

      const out = await store.deleteSubmission(
        deck.id,
        sessionId,
        req.params.submissionId!,
        new Map(deck.slides.map((s) => [s.id, s])),
      );
      if (!out.deleted) {
        throw new AppError('SUBMISSION_NOT_FOUND', 'Submission not found');
      }
      res.json({ ok: true, aggregate: out.aggregate });
    }),
  );

  app.post(
    '/api/decks/:deckId/slides/:slideId/reset',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slide = deck.slides.find((s) => s.id === req.params.slideId);
      if (!slide) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const aggregate = await store.resetSlide(deck.id, deck.activeSessionId, slide);
      await logProjectAction(store, deck.id, user, 'results_reset', slide.question);
      res.json({ ok: true, aggregate });
    }),
  );

  app.get(
    '/api/decks/:deckId/slides/:slideId/words/:key/respondents',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slide = deck.slides.find((s) => s.id === req.params.slideId);
      if (!slide) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const sessionId =
        typeof req.query.sessionId === 'string' && req.query.sessionId
          ? req.query.sessionId
          : deck.activeSessionId;

      const result = await store.getWordRespondents(
        deck.id,
        sessionId,
        slide.id,
        req.params.key!,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, ...result });
    }),
  );

  app.patch(
    '/api/decks/:deckId/slides/:slideId/qa/:submissionId',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slide = deck.slides.find((s) => s.id === req.params.slideId);
      if (!slide || slide.type !== 'qa') {
        throw new AppError('SLIDE_NOT_FOUND', 'Q&A slide not found');
      }
      const answered = (req.body as { answered?: unknown } | undefined)?.answered;
      if (typeof answered !== 'boolean') {
        throw new AppError('VALIDATION_FAILED', 'answered must be boolean', {
          field: 'answered',
        });
      }
      const aggregate = await store.setQaAnswered(
        deck.id,
        deck.activeSessionId,
        slide,
        req.params.submissionId!,
        answered,
      );
      res.json({ ok: true, aggregate });
    }),
  );

  app.post(
    '/api/decks/:deckId/slides/:slideId/type-answer/approve',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slide = deck.slides.find((s) => s.id === req.params.slideId);
      if (!slide || slide.type !== 'type_answer') {
        throw new AppError('SLIDE_NOT_FOUND', 'Type Answer slide not found');
      }
      const rawText = (req.body as { answerText?: unknown } | undefined)?.answerText;
      if (typeof rawText !== 'string') {
        throw new AppError('VALIDATION_FAILED', 'answerText is required', {
          field: 'answerText',
        });
      }
      const norm = normalizeText(rawText, slide.settings.maxLength);
      if (!norm.ok) {
        throw new AppError(norm.code, 'Invalid answerText', { field: 'answerText' });
      }
      if (!slide.settings.acceptedAnswers.includes(norm.text)) {
        if (slide.settings.acceptedAnswers.length >= LIMITS.typeAnswerMaxAccepted) {
          throw new AppError(
            'VALIDATION_FAILED',
            `Maximum ${LIMITS.typeAnswerMaxAccepted} accepted answers`,
          );
        }
        slide.settings.acceptedAnswers = [
          ...slide.settings.acceptedAnswers.filter((a) => a.trim() !== ''),
          norm.text,
        ];
        slide.updatedAt = Date.now();
        deck.version += 1;
        deck.updatedAt = slide.updatedAt;
        if (deck.live.activeSlideId === slide.id && deck.live.isLive) {
          deck.live.stateVersion += 1;
        }
      }
      const saved = await store.saveDeck(deck);
      const savedSlide = saved.slides.find((s) => s.id === slide.id) as TypeAnswerSlide;
      const aggregate = await store.approveTypeAnswer(
        saved.id,
        saved.activeSessionId,
        savedSlide,
        norm.text,
      );
      await logProjectAction(store, saved.id, user, 'slide_updated', `Approved: ${norm.text}`);
      res.json({ ok: true, deck: saved, aggregate });
    }),
  );

  app.post(
    '/api/decks/:deckId/slides/:slideId/demo',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const rate = await store.hit(`demo:${user.id}`, 5, 60);
      if (!rate.allowed) {
        throw new AppError('RATE_LIMITED', 'Too many demo generation requests', {
          retryAfterS: rate.retryAfterS,
        });
      }
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const slide = deck.slides.find((s) => s.id === req.params.slideId);
      if (!slide) throw new AppError('SLIDE_NOT_FOUND', 'Slide not found');

      const rawCount = Number((req.body as { count?: unknown } | undefined)?.count ?? 20);
      const count = Number.isFinite(rawCount)
        ? Math.max(1, Math.min(100, Math.round(rawCount)))
        : 20;

      const demoOpenEnded = [
        'กิจกรรมสนุกมาก ได้ลงมือทำจริงและเข้าใจงานทันตกรรมมากขึ้นค่ะ',
        'รุ่นพี่ใจดีและให้คำปรึกษาเรื่องการเตรียมพอร์ตดีมากครับ',
        'ชอบโซนห้องปฏิบัติการมาก อยากลองทำหัตถการเพิ่มอีก',
        'The hands-on simulation lab was super inspiring and memorable!',
        'Friendly atmosphere, clear explanations, and great campus tour.',
        'ได้เห็นภาพชีวิตนักศึกษาทันตแพทย์ชัดเจนขึ้นเยอะเลยครับ',
      ];
      const demoQa = [
        'ปี 1 เรียนวิชาอะไรบ้างคะ และหนักมากไหม?',
        'TCAS รอบ Portfolio ต้องเตรียมผลงานแบบไหนบ้างครับ?',
        'How are clinical rotations structured in Years 4–6?',
        'มีทุนการศึกษาหรือกิจกรรมชมรมอะไรให้เข้าร่วมบ้างคะ?',
        'การสอบสัมภาษณ์เน้นถามเรื่องอะไรเป็นหลักครับ?',
        'What is the ratio of lab practice to lectures in the first two years?',
      ];

      const baseTs = Date.now();
      for (let i = 0; i < count; i++) {
        const pid = crypto.randomUUID();
        const name = DEMO_NAMES[i % DEMO_NAMES.length]!;
        const responseMs = 1200 + ((i * 1739) % 16800);
        const participant: Participant = {
          id: pid,
          sessionId: deck.activeSessionId,
          name,
          joinedAt: baseTs + i,
          lastSeenAt: baseTs + i,
        };
        await store.addParticipant(deck.id, deck.activeSessionId, participant);

        if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
          const opt = slide.options[Math.floor(Math.random() * slide.options.length)]!;
          const choiceIds = [opt.id];
          if (slide.settings.allowMultipleSelection && slide.options.length > 1 && Math.random() > 0.5) {
            const opt2 = slide.options[Math.floor(Math.random() * slide.options.length)]!;
            if (opt2.id !== opt.id) choiceIds.push(opt2.id);
          }
          await store.submit({
            deckId: deck.id,
            sessionId: deck.activeSessionId,
            slide,
            participantId: pid,
            participantName: name,
            clientSubmissionId: `demo-${pid}`,
            showNamesInFeed: deck.settings.showNamesInFeed,
            choiceIds,
            submittedAt: baseTs + i,
            responseMs,
          });
        } else if (slide.type === 'wordcloud') {
          const picked: WordEntry[] = [];
          const wordCount = Math.min(
            slide.settings.wordsPerSubmission,
            1 + (i % slide.settings.wordsPerSubmission),
          );
          const usedKeys = new Set<string>();
          for (let w = 0; w < wordCount; w++) {
            const rawWord = DEMO_WORDS[(i * 3 + w * 5) % DEMO_WORDS.length]!;
            const norm = normalizeWordEntry(rawWord, slide.settings.maxWordLength);
            if (norm.ok && !usedKeys.has(norm.entry.key)) {
              usedKeys.add(norm.entry.key);
              picked.push(norm.entry);
            }
          }
          if (picked.length > 0) {
            await store.submit({
              deckId: deck.id,
              sessionId: deck.activeSessionId,
              slide,
              participantId: pid,
              participantName: name,
              clientSubmissionId: `demo-${pid}`,
              showNamesInFeed: deck.settings.showNamesInFeed,
              words: picked,
              submittedAt: baseTs + i,
              responseMs,
            });
          }
        } else if (slide.type === 'open_ended') {
          const text = demoOpenEnded[i % demoOpenEnded.length]!.slice(0, slide.settings.maxLength);
          await store.submit({
            deckId: deck.id,
            sessionId: deck.activeSessionId,
            slide,
            participantId: pid,
            participantName: name,
            clientSubmissionId: `demo-${pid}`,
            showNamesInFeed: deck.settings.showNamesInFeed,
            text,
            submittedAt: baseTs + i,
            responseMs,
          });
        } else if (slide.type === 'qa') {
          const text = demoQa[i % demoQa.length]!;
          const out = await store.submit({
            deckId: deck.id,
            sessionId: deck.activeSessionId,
            slide,
            participantId: pid,
            participantName: name,
            clientSubmissionId: `demo-${pid}`,
            showNamesInFeed: deck.settings.showNamesInFeed,
            text,
            submittedAt: baseTs + i,
            responseMs,
          });
          // Add a couple upvotes on early questions
          const upCount = i < 4 ? (4 - i) * 2 : 0;
          for (let u = 0; u < upCount; u++) {
            await store.toggleQaUpvote(
              deck.id,
              deck.activeSessionId,
              slide.id,
              out.response.submissionId,
              `demo-voter-${u}`,
            );
          }
        } else if (slide.type === 'pin_on_image') {
          const tz = slide.settings.targetZone;
          const pins = Array.from({ length: slide.settings.pinsPerParticipant }, (_, pi) => {
            if (tz && (i + pi) % 2 === 0) {
              const angle = ((i * 73 + pi * 120) % 360) * (Math.PI / 180);
              const dist = Math.min(tz.radius * 0.75, 1 + ((i * 3) % Math.max(2, Math.floor(tz.radius))));
              return {
                x: Math.max(2, Math.min(98, Math.round((tz.x + Math.cos(angle) * dist) * 10) / 10)),
                y: Math.max(2, Math.min(98, Math.round((tz.y + Math.sin(angle) * dist) * 10) / 10)),
              };
            }
            return {
              x: Math.round((12 + ((i * 19 + pi * 27) % 76)) * 10) / 10,
              y: Math.round((14 + ((i * 23 + pi * 31) % 72)) * 10) / 10,
            };
          });
          await store.submit({
            deckId: deck.id,
            sessionId: deck.activeSessionId,
            slide,
            participantId: pid,
            participantName: name,
            clientSubmissionId: `demo-${pid}`,
            showNamesInFeed: deck.settings.showNamesInFeed,
            pins,
            submittedAt: baseTs + i,
            responseMs,
          });
        } else if (slide.type === 'type_answer') {
          const acc = slide.settings.acceptedAnswers.filter((a) => a.trim() !== '');
          const right = acc[0] || 'คำตอบ';
          const wrongChoices = ['ไม่แน่ใจ', 'ตัวเลือกอื่น', 'Test', 'CMU'];
          const text =
            i % 2 === 0
              ? right
              : wrongChoices[i % wrongChoices.length]!.slice(0, slide.settings.maxLength);
          await store.submit({
            deckId: deck.id,
            sessionId: deck.activeSessionId,
            slide,
            participantId: pid,
            participantName: name,
            clientSubmissionId: `demo-${pid}`,
            showNamesInFeed: deck.settings.showNamesInFeed,
            text,
            submittedAt: baseTs + i,
            responseMs,
          });
        }
      }

      const aggs = await store.getAggregates(deck.id, deck.activeSessionId, [slide]);
      res.json({ ok: true, added: count, aggregate: aggs[slide.id] });
    }),
  );

  app.get(
    '/api/decks/:deckId/sessions',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const stats = await store.getSessionStats(
        deck.id,
        deck.sessions.map((s) => s.id),
      );
      const sessions = deck.sessions.map((s) => ({
        ...s,
        responseCount: stats[s.id]?.responseCount ?? 0,
        participantCount: stats[s.id]?.participantCount ?? 0,
      }));
      res.setHeader('Cache-Control', 'no-store');
      res.json({ ok: true, activeSessionId: deck.activeSessionId, sessions });
    }),
  );

  app.post(
    '/api/decks/:deckId/sessions',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const now = Date.now();
      for (const s of deck.sessions) {
        if (s.id === deck.activeSessionId && s.archivedAt == null) {
          s.archivedAt = now;
        }
      }

      const rawLabel = (req.body as { label?: unknown } | undefined)?.label;
      const label =
        typeof rawLabel === 'string' && rawLabel.trim()
          ? rawLabel.trim().slice(0, 80)
          : `Session ${deck.sessions.length + 1}`;

      const session: SessionMeta = {
        id: crypto.randomUUID(),
        label,
        createdAt: now,
        archivedAt: null,
      };
      deck.sessions.push(session);
      deck.activeSessionId = session.id;
      deck.version += 1;
      deck.updatedAt = now;
      deck.live.stateVersion += 1;
      if (deck.live.isLive && deck.live.activeSlideId) {
        deck.live.slideActivatedAt = now;
      }

      const saved = await store.saveDeck(deck);
      await logProjectAction(store, saved.id, user, 'results_reset', `New ${session.label}`);
      res.status(201).json({ ok: true, session, deck: saved });
    }),
  );

  app.get(
    '/api/decks/:deckId/export.csv',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const user = await requireAuth(req, store);
      const { deck } = await requireDeckAccess(store, req.params.deckId!, user.id);

      const sessionId =
        typeof req.query.sessionId === 'string' &&
        req.query.sessionId &&
        req.query.sessionId !== 'active'
          ? req.query.sessionId
          : deck.activeSessionId;
      const slideId =
        typeof req.query.slideId === 'string' && req.query.slideId
          ? req.query.slideId
          : undefined;
      const rawKind = typeof req.query.kind === 'string' ? req.query.kind : '';
      const validKinds: readonly CsvExportKind[] = [
        'full_report',
        'questions',
        'leaderboard',
        'summary',
        'responses',
      ];
      const kind: CsvExportKind = (validKinds as readonly string[]).includes(rawKind)
        ? (rawKind as CsvExportKind)
        : 'full_report';
      const includeDeleted = req.query.includeDeleted === '1';

      const needsSummary =
        kind === 'full_report' || kind === 'questions' || kind === 'leaderboard';
      const needsSubmissions = kind === 'full_report' || kind === 'responses' || needsSummary;
      const needsAggregates = kind === 'summary' || needsSummary;

      const [participants, submissions, aggregates] = await Promise.all([
        needsSummary
          ? store.listParticipants(deck.id, sessionId)
          : Promise.resolve([]),
        needsSubmissions
          ? store.getAllSubmissions(
              deck.id,
              sessionId,
              kind === 'responses' ? slideId : undefined,
            )
          : Promise.resolve([]),
        needsAggregates
          ? store.getAggregates(deck.id, sessionId, deck.slides)
          : Promise.resolve({}),
      ]);

      const summary = needsSummary
        ? buildDeckResultsSummary({
            deck,
            sessionId,
            participants,
            submissions,
            aggregates,
          })
        : undefined;

      const sessionLabel =
        deck.sessions.find((s) => s.id === sessionId)?.label ?? sessionId;

      const csv = buildExportCsv({
        deck,
        sessionLabel,
        kind,
        slideId,
        includeDeleted,
        submissions,
        aggregates,
        summary,
      });

      const filename = buildCsvFilename(deck.title);
      await logProjectAction(store, deck.id, user, 'results_exported', `CSV (${kind})`);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="dentlive-export.csv"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    }),
  );

  // ───────────────────────────── Public Participant Routes (§19.4) ─────────────────────────────
  app.get(
    '/api/sessions/:code/state',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const room = await buildPublicRoomState(store, deck);
      const etag = `"v${room.v}"`;

      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('CDN-Cache-Control', 'no-store');
      res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
      res.setHeader('ETag', etag);

      if (req.headers['if-none-match'] === etag) {
        res.status(304).end();
        return;
      }

      res.json({ ok: true, room });
    }),
  );

  app.post(
    '/api/sessions/:code/join',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`join:${ip}`, LIMITS.joinPerMinPerIp, 60);
        if (!rate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many join requests', {
            retryAfterS: rate.retryAfterS,
          });
        }
      }

      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const body = (req.body ?? {}) as {
        name?: unknown;
        participantId?: unknown;
        token?: unknown;
      };
      const nameCheck = validateParticipantName(body.name);
      if (!nameCheck.ok) {
        throw new AppError(nameCheck.code, nameCheck.message, { field: nameCheck.field });
      }

      const now = Date.now();
      let pid: string | null = null;
      let token: string | null = null;

      if (typeof body.token === 'string' && body.token) {
        const verified = verifyParticipantToken(body.token, deck.id, deck.activeSessionId);
        if (verified.valid) {
          pid = verified.pid;
          token = body.token;
        }
      }

      const prevParticipant = pid
        ? await store.getParticipant(deck.id, deck.activeSessionId, pid)
        : null;

      if (!pid || !token) {
        pid = crypto.randomUUID();
        token = signParticipantToken(pid, deck.id, deck.activeSessionId, now);
      }

      await store.addParticipant(deck.id, deck.activeSessionId, {
        id: pid,
        sessionId: deck.activeSessionId,
        name: nameCheck.value,
        joinedAt: now,
        lastSeenAt: now,
      });

      if (!prevParticipant || prevParticipant.name !== nameCheck.value) {
        await store.bumpVersion(deck.id);
      }

      const room = await buildPublicRoomState(store, deck);
      trackAnalytics(store, req, 'join', `/join/${deck.roomCode}`);
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json({
        ok: true,
        participantId: pid,
        token,
        name: nameCheck.value,
        room,
      });
    }),
  );

  app.post(
    '/api/sessions/:code/responses',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const ipRate = await store.hit(`subip:${ip}`, LIMITS.submitPerIpPerSec, 1);
        if (!ipRate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many submissions from IP', {
            retryAfterS: ipRate.retryAfterS,
          });
        }
      }

      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const token = extractBearerToken(req);
      const verified = verifyParticipantToken(
        token,
        deck.id,
        deck.activeSessionId,
        deck.sessions.map((s) => s.id),
      );
      if (!verified.valid) {
        throw new AppError(
          verified.reason,
          verified.reason === 'SESSION_RESET'
            ? 'Session was reset; please rejoin'
            : 'Invalid participant token',
        );
      }

      if (!isLoopbackIp(ip)) {
        const pRate = await store.hit(
          `subp:${deck.id}:${verified.pid}`,
          LIMITS.submitPerParticipantBurst,
          1,
        );
        if (!pRate.allowed) {
          throw new AppError('RATE_LIMITED', 'Please slow down before submitting again', {
            retryAfterS: pRate.retryAfterS,
          });
        }
      }

      if (!deck.live.isLive) {
        throw new AppError('ROOM_NOT_LIVE', 'Presentation is not live');
      }

      const body = (req.body ?? {}) as {
        slideId?: unknown;
        clientSubmissionId?: unknown;
        choiceIds?: unknown;
        words?: unknown;
        text?: unknown;
        pins?: unknown;
      };

      const activeSlide = deck.live.activeSlideId
        ? deck.slides.find((s) => s.id === deck.live.activeSlideId) ?? null
        : null;
      if (!activeSlide || body.slideId !== activeSlide.id) {
        throw new AppError('SLIDE_NOT_ACTIVE', 'This slide is no longer active');
      }
      if (activeSlide.type === 'leaderboard') {
        throw new AppError('VOTING_LOCKED', 'Leaderboard slide does not accept submissions');
      }
      if (activeSlide.state.votingLocked) {
        throw new AppError('VOTING_LOCKED', 'Voting is currently locked');
      }
      if (
        (activeSlide.type === 'select_answer' || activeSlide.type === 'type_answer') &&
        activeSlide.state.quizEndsAt &&
        Date.now() > activeSlide.state.quizEndsAt
      ) {
        throw new AppError('VOTING_LOCKED', 'หมดเวลาตอบคำถามสำหรับสไลด์นี้แล้ว');
      }

      const cidCheck = validateClientSubmissionId(body.clientSubmissionId);
      if (!cidCheck.ok) {
        throw new AppError(cidCheck.code, cidCheck.message, { field: cidCheck.field });
      }

      const participant = await store.getParticipant(
        deck.id,
        deck.activeSessionId,
        verified.pid,
      );
      const participantName = participant?.name ?? 'Anonymous';

      if (activeSlide.type === 'multiple_choice') {
        const mcCheck = validateMultipleChoiceSubmission(activeSlide, body.choiceIds);
        if (!mcCheck.ok) {
          throw new AppError(mcCheck.code, mcCheck.message, { field: mcCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          choiceIds: mcCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      if (activeSlide.type === 'select_answer') {
        const saCheck = validateSelectAnswerSubmission(activeSlide, body.choiceIds);
        if (!saCheck.ok) {
          throw new AppError(saCheck.code, saCheck.message, { field: saCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          choiceIds: saCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      if (activeSlide.type === 'open_ended') {
        const oeCheck = validateOpenEndedSubmission(activeSlide, body.text);
        if (!oeCheck.ok) {
          throw new AppError(oeCheck.code, oeCheck.message, { field: oeCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          text: oeCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      if (activeSlide.type === 'qa') {
        const qaCheck = validateQaSubmission(activeSlide, body.text);
        if (!qaCheck.ok) {
          throw new AppError(qaCheck.code, qaCheck.message, { field: qaCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          text: qaCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      if (activeSlide.type === 'pin_on_image') {
        const pinCheck = validatePinOnImageSubmission(activeSlide, body.pins);
        if (!pinCheck.ok) {
          throw new AppError(pinCheck.code, pinCheck.message, { field: pinCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          pins: pinCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      if (activeSlide.type === 'type_answer') {
        const taCheck = validateTypeAnswerSubmission(activeSlide, body.text);
        if (!taCheck.ok) {
          throw new AppError(taCheck.code, taCheck.message, { field: taCheck.field });
        }
        const outcome = await store.submit({
          deckId: deck.id,
          sessionId: deck.activeSessionId,
          slide: activeSlide,
          participantId: verified.pid,
          participantName,
          clientSubmissionId: cidCheck.value,
          showNamesInFeed: deck.settings.showNamesInFeed,
          text: taCheck.value,
          slideActivatedAt: deck.live.slideActivatedAt,
        });
        res.setHeader('Cache-Control', 'no-store');
        res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
        return;
      }

      const wcCheck = validateWordCloudSubmission(activeSlide, body.words);
      if (!wcCheck.ok) {
        throw new AppError(wcCheck.code, wcCheck.message, { field: wcCheck.field });
      }
      const outcome = await store.submit({
        deckId: deck.id,
        sessionId: deck.activeSessionId,
        slide: activeSlide,
        participantId: verified.pid,
        participantName,
        clientSubmissionId: cidCheck.value,
        showNamesInFeed: deck.settings.showNamesInFeed,
        words: wcCheck.value,
        slideActivatedAt: deck.live.slideActivatedAt,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(outcome.idempotentReplay ? 200 : 201).json(outcome.response);
    }),
  );

  app.post(
    '/api/sessions/:code/qa/upvote',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const token = extractBearerToken(req);
      const verified = verifyParticipantToken(
        token,
        deck.id,
        deck.activeSessionId,
        deck.sessions.map((s) => s.id),
      );
      if (!verified.valid) {
        throw new AppError(
          verified.reason,
          verified.reason === 'SESSION_RESET'
            ? 'Session was reset; please rejoin'
            : 'Invalid participant token',
        );
      }

      if (!deck.live.isLive) {
        throw new AppError('ROOM_NOT_LIVE', 'Presentation is not live');
      }

      const body = (req.body ?? {}) as { slideId?: unknown; submissionId?: unknown };
      const activeSlide = deck.live.activeSlideId
        ? deck.slides.find((s) => s.id === deck.live.activeSlideId) ?? null
        : null;
      if (!activeSlide || body.slideId !== activeSlide.id || activeSlide.type !== 'qa') {
        throw new AppError('SLIDE_NOT_ACTIVE', 'Q&A slide is not active');
      }
      if (!activeSlide.settings.allowUpvotes) {
        throw new AppError('FORBIDDEN', 'Upvoting is disabled for this Q&A');
      }
      if (typeof body.submissionId !== 'string' || !body.submissionId) {
        throw new AppError('BAD_REQUEST', 'submissionId is required', {
          field: 'submissionId',
        });
      }

      const result = await store.toggleQaUpvote(
        deck.id,
        deck.activeSessionId,
        activeSlide.id,
        body.submissionId,
        verified.pid,
      );
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    }),
  );

  app.get(
    '/api/sessions/:code/me',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const token = extractBearerToken(req);
      const verified = verifyParticipantToken(
        token,
        deck.id,
        deck.activeSessionId,
        deck.sessions.map((s) => s.id),
      );
      if (!verified.valid) {
        throw new AppError(
          verified.reason,
          verified.reason === 'SESSION_RESET'
            ? 'Session was reset; please rejoin'
            : 'Invalid participant token',
        );
      }

      const participant = await store.getParticipant(
        deck.id,
        deck.activeSessionId,
        verified.pid,
      );
      const targetSlideId =
        typeof req.query.slideId === 'string' && req.query.slideId
          ? req.query.slideId
          : deck.live.activeSlideId;
      const slide = targetSlideId
        ? deck.slides.find((s) => s.id === targetSlideId) ?? null
        : null;

      const slideStatus = slide
        ? await store.getMySlideStatus(deck.id, deck.activeSessionId, slide, verified.pid)
        : undefined;

      const body: MeResponse = {
        ok: true,
        participantId: verified.pid,
        name: participant?.name ?? 'Anonymous',
        ...(slideStatus ? { slideStatus } : {}),
      };
      res.setHeader('Cache-Control', 'private, no-store');
      res.json(body);
    }),
  );

  app.post(
    '/api/sessions/:code/ping',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const token = extractBearerToken(req);
      const verified = verifyParticipantToken(
        token,
        deck.id,
        deck.activeSessionId,
        deck.sessions.map((s) => s.id),
      );
      if (!verified.valid) {
        throw new AppError(
          verified.reason,
          verified.reason === 'SESSION_RESET'
            ? 'Session was reset; please rejoin'
            : 'Invalid participant token',
        );
      }

      await store.touchOnline(deck.id, verified.pid);
      res.setHeader('Cache-Control', 'no-store');
      res.status(204).end();
    }),
  );

  app.post(
    '/api/sessions/:code/react',
    ah(async (req, res) => {
      const store = await getReadyStore();
      const ip = getClientIp(req);
      if (!isLoopbackIp(ip)) {
        const rate = await store.hit(`react:${ip}`, 60, 60);
        if (!rate.allowed) {
          throw new AppError('RATE_LIMITED', 'Too many reaction requests', {
            retryAfterS: rate.retryAfterS,
          });
        }
      }
      const code = parseRoomCode(req.params.code ?? '');
      if (!code) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deckId = await store.getDeckIdByCode(code);
      if (!deckId) throw new AppError('ROOM_NOT_FOUND', 'Room not found');
      const deck = await store.getDeck(deckId);
      if (!deck) throw new AppError('ROOM_NOT_FOUND', 'Room not found');

      const auth = req.headers.authorization;
      const match = typeof auth === 'string' ? auth.match(/^Bearer\s+(.+)$/i) : null;
      const token = match?.[1]?.trim() ?? null;
      if (token) {
        const verified = verifyParticipantToken(
          token,
          deck.id,
          deck.activeSessionId,
          deck.sessions.map((s) => s.id),
        );
        if (verified.valid) {
          await store.touchOnline(deck.id, verified.pid);
        }
      }

      const reactionCount = await store.incrementReaction(deck.id, deck.activeSessionId);
      const body: ReactResponse = { ok: true, reactionCount };
      res.setHeader('Cache-Control', 'no-store');
      res.json(body);
    }),
  );

  // Unknown API routes -> 404 JSON
  app.use('/api', (_req, _res, next) => {
    next(new AppError('BAD_REQUEST', 'API endpoint not found', { status: 404 }));
  });

  // Error middleware mapping all errors to ApiErrorBody
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      if (err.retryAfterS !== undefined) {
        res.setHeader('Retry-After', String(err.retryAfterS));
      }
      res.status(err.status).json(err.toBody());
      return;
    }

    const e = err as { type?: string; status?: number; message?: string };
    if (e?.type === 'entity.too.large' || e?.status === 413) {
      const body = new AppError('PAYLOAD_TOO_LARGE', 'Request payload too large').toBody();
      res.status(413).json(body);
      return;
    }
    if (err instanceof SyntaxError || e?.type === 'entity.parse.failed') {
      const body = new AppError('INVALID_JSON', 'Invalid JSON body').toBody();
      res.status(400).json(body);
      return;
    }

    console.error('[server] unhandled error:', err);
    const body = new AppError('INTERNAL', 'Internal server error').toBody();
    res.status(500).json(body);
  });

  return app;
}
