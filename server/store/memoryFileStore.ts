import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { LIMITS, POLL_INTERVALS } from '../../shared/constants.js';
import { wordKey } from '../../shared/normalize.js';
import type {
  AnalyticsSnapshot,
  Deck,
  DeckId,
  DeckSummary,
  FeedItem,
  FolderId,
  GeoActivityItem,
  MultipleChoiceAggregate,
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
  SlideType,
  SubmissionId,
  SubmissionRecord,
  SubmitResponse,
  TypeAnswerAggregate,
  TypeAnswerSlide,
  UserAccount,
  UserId,
  WordCloudAggregate,
  WordCount,
  WordEntry,
} from '../../shared/types.js';
import { AppError } from '../errors.js';
import { buildDeckResultsSummary } from '../resultsSummary.js';
import {
  buildLeaderboardAggregate,
  buildOpenEndedAggregate,
  buildPinOnImageAggregate,
  buildQaAggregate,
  buildTypeAnswerAggregate,
} from './aggregates.js';
import { computeQuizPoints, computeSubmissionScore, isTypeAnswerMatch } from './scoring.js';
import type {
  DataStore,
  SessionStats,
  StoredUser,
  SubmissionQuery,
  SubmitCommand,
  SubmitOutcome,
  WordRespondentsResult,
} from './types.js';

interface McState {
  counts: Map<OptionId, number>;
  current: Map<ParticipantId, { submissionId: SubmissionId; choiceIds: OptionId[] }>;
  totalSelections: number;
}

interface WcWord {
  key: string;
  text: string;
  count: number;
  firstSeq: number;
  names: string[];
}

interface WcState {
  words: Map<string, WcWord>;
  perParticipant: Map<ParticipantId, { submissions: number; keys: Set<string> }>;
  totalEntries: number;
  overflowed: boolean;
  seq: number;
}

interface IdempotencyEntry {
  cid: string;
  response: SubmitResponse;
}

interface ParticipantRuntime extends Participant {
  recentCids: IdempotencyEntry[];
}

interface SessionRuntime {
  participants: Map<ParticipantId, ParticipantRuntime>;
  submissions: Map<SubmissionId, SubmissionRecord>;
  submissionOrder: SubmissionId[]; // oldest -> newest
  mc: Map<SlideId, McState>;
  wc: Map<SlideId, WcState>;
  qaUpvoters: Map<SubmissionId, Set<ParticipantId>>;
  feed: FeedItem[]; // newest first, capped at LIMITS.feedBufferMax
  reactionCount: number;
}

type NdjsonEvent =
  | { k: 'join'; t: number; pid: string; name: string }
  | { k: 'rename'; t: number; pid: string; name: string }
  | {
      k: 'sub';
      t: number;
      id: string;
      pid: string;
      pname: string;
      sid: string;
      st: SlideType;
      cid: string;
      ch?: string[];
      w?: [string, string][];
      txt?: string;
      pins?: PinPoint[];
      sup?: string;
      rms?: number;
      ic?: boolean;
      pts?: number;
    }
  | { k: 'del'; t: number; id: string }
  | { k: 'reset'; t: number; sid: string }
  | { k: 'qa_up'; t: number; id: string; pid: string }
  | { k: 'qa_ans'; t: number; id: string; ans: boolean }
  | { k: 'ta_app'; t: number; sid: string; txt: string }
  | { k: 'react'; t: number };

function createSessionRuntime(): SessionRuntime {
  return {
    participants: new Map(),
    submissions: new Map(),
    submissionOrder: [],
    mc: new Map(),
    wc: new Map(),
    qaUpvoters: new Map(),
    feed: [],
    reactionCount: 0,
  };
}

function getOrCreateMc(rt: SessionRuntime, slideId: SlideId): McState {
  let state = rt.mc.get(slideId);
  if (!state) {
    state = { counts: new Map(), current: new Map(), totalSelections: 0 };
    rt.mc.set(slideId, state);
  }
  return state;
}

function getOrCreateWc(rt: SessionRuntime, slideId: SlideId): WcState {
  let state = rt.wc.get(slideId);
  if (!state) {
    state = {
      words: new Map(),
      perParticipant: new Map(),
      totalEntries: 0,
      overflowed: false,
      seq: 0,
    };
    rt.wc.set(slideId, state);
  }
  return state;
}

export class MemoryFileStore implements DataStore {
  readonly mode = 'memory' as const;
  readonly persistent: boolean;

  private readonly dataDir: string;
  private readonly decksDir: string;
  private readonly sessionsDir: string;
  private readonly logsDir: string;
  private readonly trashDir: string;
  private readonly usersFile: string;
  private readonly foldersFile: string;

  private readonly usersById = new Map<UserId, StoredUser>();
  private readonly userIdByEmail = new Map<string, UserId>();
  private readonly userIdByUsername = new Map<string, UserId>();
  private readonly folders = new Map<FolderId, ProjectFolder>();
  private readonly projectLogs = new Map<DeckId, ProjectLogEntry[]>(); // newest first

  private readonly decks = new Map<DeckId, Deck>();
  private readonly codeIndex = new Map<RoomCode, DeckId>();
  private readonly liveVersions = new Map<DeckId, number>();
  private readonly sessions = new Map<string, SessionRuntime>(); // `${deckId}:${sessionId}`
  private readonly online = new Map<DeckId, Map<ParticipantId, number>>();
  private readonly rateBuckets = new Map<string, { count: number; expiresAt: number }>();
  private readonly analyticsTotals = { visits: 0, joins: 0, submissions: 0, signups: 0 };
  private readonly analyticsDaily = new Map<
    string,
    { visits: number; joins: number; submissions: number; signups: number }
  >();
  private readonly analyticsCountries = new Map<string, number>();
  private readonly analyticsCities = new Map<string, number>();
  private readonly analyticsDevices = { mobile: 0, tablet: 0, desktop: 0 };
  private readonly analyticsRecent: GeoActivityItem[] = [];

  // Persistence queues
  private readonly deckWriteTimers = new Map<DeckId, NodeJS.Timeout>();
  private readonly deckWriteChains = new Map<DeckId, Promise<void>>();
  private usersWriteChain: Promise<void> = Promise.resolve();
  private foldersWriteChain: Promise<void> = Promise.resolve();
  private readonly logWriteChains = new Map<DeckId, Promise<void>>();
  private readonly ndjsonBuffers = new Map<string, string[]>(); // `${deckId}:${sessionId}`
  private readonly ndjsonFlushTimers = new Map<string, NodeJS.Timeout>();
  private readonly ndjsonWriteChains = new Map<string, Promise<void>>();

  private initialized = false;
  private initPromise: Promise<void> | null = null;

  constructor(dataDir?: string) {
    this.dataDir = dataDir?.trim() || process.env.DATA_DIR?.trim() || path.resolve(process.cwd(), 'data');
    this.decksDir = path.join(this.dataDir, 'decks');
    this.sessionsDir = path.join(this.dataDir, 'sessions');
    this.logsDir = path.join(this.dataDir, 'logs');
    this.trashDir = path.join(this.dataDir, 'trash');
    this.usersFile = path.join(this.dataDir, 'users.json');
    this.foldersFile = path.join(this.dataDir, 'folders.json');

    let canWrite = false;
    if (!process.env.VERCEL) {
      try {
        fs.mkdirSync(this.decksDir, { recursive: true });
        fs.mkdirSync(this.sessionsDir, { recursive: true });
        fs.mkdirSync(this.logsDir, { recursive: true });
        canWrite = true;
      } catch {
        canWrite = false;
      }
    }
    this.persistent = canWrite;
  }

  private sessionKey(deckId: DeckId, sessionId: SessionId): string {
    return `${deckId}:${sessionId}`;
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    if (!this.initPromise) {
      this.initPromise = this.loadFromDisk();
    }
    await this.initPromise;
  }

  private async loadFromDisk(): Promise<void> {
    if (this.initialized) return;
    if (this.persistent) {
      try {
        const usersRaw = await fsp.readFile(this.usersFile, 'utf8');
        const parsedUsers = JSON.parse(usersRaw) as StoredUser[];
        if (Array.isArray(parsedUsers)) {
          for (const u of parsedUsers) {
            if (u && typeof u.id === 'string' && typeof u.email === 'string') {
              this.usersById.set(u.id, u);
              this.userIdByEmail.set(u.email.toLowerCase(), u.id);
              this.userIdByUsername.set(u.username.toLowerCase(), u.id);
            }
          }
        }
      } catch {
        // No users.json yet
      }

      try {
        const foldersRaw = await fsp.readFile(this.foldersFile, 'utf8');
        const parsedFolders = JSON.parse(foldersRaw) as ProjectFolder[];
        if (Array.isArray(parsedFolders)) {
          for (const f of parsedFolders) {
            if (f && typeof f.id === 'string' && typeof f.ownerId === 'string') {
              this.folders.set(f.id, f);
            }
          }
        }
      } catch {
        // No folders.json yet
      }

      try {
        const files = await fsp.readdir(this.decksDir);
        for (const file of files) {
          if (!file.endsWith('.json')) continue;
          const fullPath = path.join(this.decksDir, file);
          const deck = await this.readDeckFileWithBackup(fullPath);
          if (!deck) continue;
          deck.ownerId = deck.ownerId ?? '';
          deck.ownerName = deck.ownerName ?? 'Owner';
          deck.collaborators = Array.isArray(deck.collaborators) ? deck.collaborators : [];
          this.decks.set(deck.id, deck);
          this.codeIndex.set(deck.roomCode, deck.id);
          this.liveVersions.set(deck.id, deck.live.stateVersion || 1);
          await this.replaySessionFromDisk(deck.id, deck.activeSessionId, deck.slides);
        }
      } catch {
        // Ignore read error on empty or non-existent dir
      }
    }
    this.initialized = true;
  }

  private async readDeckFileWithBackup(filePath: string): Promise<Deck | null> {
    for (const candidate of [filePath, `${filePath}.bak`]) {
      try {
        const raw = await fsp.readFile(candidate, 'utf8');
        const parsed = JSON.parse(raw) as Deck;
        if (parsed && typeof parsed.id === 'string' && typeof parsed.roomCode === 'string') {
          return parsed;
        }
      } catch {
        // Try backup
      }
    }
    return null;
  }

  private ndjsonPath(deckId: DeckId, sessionId: SessionId): string {
    return path.join(this.sessionsDir, deckId, `${sessionId}.ndjson`);
  }

  private async getOrReplaySession(
    deckId: DeckId,
    sessionId: SessionId,
    slides: Slide[] = [],
  ): Promise<SessionRuntime> {
    const key = this.sessionKey(deckId, sessionId);
    const existing = this.sessions.get(key);
    if (existing) return existing;
    if (this.persistent) {
      return this.replaySessionFromDisk(deckId, sessionId, slides);
    }
    const created = createSessionRuntime();
    this.sessions.set(key, created);
    return created;
  }

  private async replaySessionFromDisk(
    deckId: DeckId,
    sessionId: SessionId,
    slides: Slide[],
  ): Promise<SessionRuntime> {
    const key = this.sessionKey(deckId, sessionId);
    const rt = createSessionRuntime();
    this.sessions.set(key, rt);

    const filePath = this.ndjsonPath(deckId, sessionId);
    let raw: string;
    try {
      raw = await fsp.readFile(filePath, 'utf8');
    } catch {
      return rt;
    }

    const slidesById = new Map(slides.map((s) => [s.id, s]));
    const lines = raw.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]?.trim();
      if (!line) continue;
      let ev: NdjsonEvent;
      try {
        ev = JSON.parse(line) as NdjsonEvent;
      } catch {
        // Tolerate torn last line
        continue;
      }
      this.applyReplayEvent(deckId, sessionId, rt, ev, slidesById);
    }
    return rt;
  }

  private applyReplayEvent(
    deckId: DeckId,
    sessionId: SessionId,
    rt: SessionRuntime,
    ev: NdjsonEvent,
    slidesById: Map<SlideId, Slide>,
  ): void {
    if (ev.k === 'join') {
      if (!rt.participants.has(ev.pid)) {
        rt.participants.set(ev.pid, {
          id: ev.pid,
          sessionId,
          name: ev.name,
          joinedAt: ev.t,
          lastSeenAt: ev.t,
          recentCids: [],
        });
      }
      return;
    }
    if (ev.k === 'rename') {
      const p = rt.participants.get(ev.pid);
      if (p) {
        p.name = ev.name;
        p.lastSeenAt = ev.t;
      }
      return;
    }
    if (ev.k === 'react') {
      rt.reactionCount += 1;
      return;
    }
    if (ev.k === 'del') {
      this.applyDeleteInMemory(rt, ev.id);
      return;
    }
    if (ev.k === 'reset') {
      this.applyResetInMemory(rt, ev.sid);
      return;
    }
    if (ev.k === 'qa_up') {
      const rec = rt.submissions.get(ev.id);
      if (rec && !rec.deleted && rec.slideType === 'qa') {
        let voters = rt.qaUpvoters.get(ev.id);
        if (!voters) {
          voters = new Set();
          rt.qaUpvoters.set(ev.id, voters);
        }
        if (voters.has(ev.pid)) voters.delete(ev.pid);
        else voters.add(ev.pid);
        rec.upvotes = voters.size;
      }
      return;
    }
    if (ev.k === 'qa_ans') {
      const rec = rt.submissions.get(ev.id);
      if (rec && !rec.deleted && rec.slideType === 'qa') {
        rec.answered = ev.ans;
      }
      return;
    }
    if (ev.k === 'ta_app') {
      const slide = slidesById.get(ev.sid);
      if (slide?.type === 'type_answer') {
        const tempSlide: TypeAnswerSlide = {
          ...slide,
          settings: {
            ...slide.settings,
            acceptedAnswers: [...slide.settings.acceptedAnswers, ev.txt],
          },
        };
        for (const rec of rt.submissions.values()) {
          if (rec.deleted || rec.slideId !== ev.sid || rec.slideType !== 'type_answer') continue;
          if (!rec.isCorrect && rec.text && isTypeAnswerMatch(tempSlide, rec.text)) {
            rec.isCorrect = true;
            rec.points = computeQuizPoints({
              isCorrect: true,
              fasterGetsMorePoints: tempSlide.settings.fasterGetsMorePoints,
              timerSeconds: tempSlide.settings.timerSeconds,
              responseMs: rec.responseMs,
            });
          }
        }
      }
      return;
    }
    if (ev.k === 'sub') {
      const pName = ev.pname || rt.participants.get(ev.pid)?.name || 'Anonymous';
      if ((ev.st === 'multiple_choice' || ev.st === 'select_answer') && ev.ch) {
        const mc = getOrCreateMc(rt, ev.sid);
        const prev = mc.current.get(ev.pid);
        if (prev) {
          const prevRec = rt.submissions.get(prev.submissionId);
          if (prevRec) prevRec.replaced = true;
          for (const oid of prev.choiceIds) {
            mc.counts.set(oid, Math.max(0, (mc.counts.get(oid) ?? 0) - 1));
            mc.totalSelections = Math.max(0, mc.totalSelections - 1);
          }
        }
        for (const oid of ev.ch) {
          mc.counts.set(oid, (mc.counts.get(oid) ?? 0) + 1);
          mc.totalSelections += 1;
        }
        mc.current.set(ev.pid, { submissionId: ev.id, choiceIds: ev.ch });

        const record: SubmissionRecord = {
          id: ev.id,
          deckId,
          sessionId,
          slideId: ev.sid,
          slideType: ev.st,
          participantId: ev.pid,
          participantName: pName,
          clientSubmissionId: ev.cid,
          submittedAt: ev.t,
          choiceIds: ev.ch,
          ...(ev.sup ? { supersedes: ev.sup } : {}),
          ...(ev.rms !== undefined ? { responseMs: ev.rms } : {}),
          ...(ev.ic !== undefined ? { isCorrect: ev.ic } : {}),
          ...(ev.pts !== undefined ? { points: ev.pts } : {}),
        };
        rt.submissions.set(record.id, record);
        rt.submissionOrder.push(record.id);

        const slide = slidesById.get(ev.sid);
        const labelMap =
          slide?.type === 'multiple_choice' || slide?.type === 'select_answer'
            ? new Map(slide.options.map((o) => [o.id, o.label]))
            : new Map<string, string>();
        this.pushFeedItem(rt, {
          submissionId: record.id,
          slideId: ev.sid,
          participantId: ev.pid,
          name: pName,
          answer: ev.ch.map((id) => labelMap.get(id) ?? id).join(' · '),
          ts: ev.t,
        });
      } else if (ev.st === 'wordcloud' && ev.w) {
        const wc = getOrCreateWc(rt, ev.sid);
        const words: WordEntry[] = ev.w.map(([text, key]) => ({ text, key }));
        let pp = wc.perParticipant.get(ev.pid);
        if (!pp) {
          pp = { submissions: 0, keys: new Set() };
          wc.perParticipant.set(ev.pid, pp);
        }
        pp.submissions += 1;
        for (const entry of words) {
          pp.keys.add(entry.key);
          wc.totalEntries += 1;
          const existingWord = wc.words.get(entry.key);
          if (existingWord) {
            existingWord.count += 1;
            existingWord.names.unshift(pName);
            if (existingWord.names.length > LIMITS.wcTooltipNamesMax) {
              existingWord.names.length = LIMITS.wcTooltipNamesMax;
            }
          } else if (wc.words.size >= LIMITS.wcMaxDistinctKeys) {
            wc.overflowed = true;
          } else {
            wc.seq += 1;
            wc.words.set(entry.key, {
              key: entry.key,
              text: entry.text,
              count: 1,
              firstSeq: wc.seq,
              names: [pName],
            });
          }
        }
        const record: SubmissionRecord = {
          id: ev.id,
          deckId,
          sessionId,
          slideId: ev.sid,
          slideType: 'wordcloud',
          participantId: ev.pid,
          participantName: pName,
          clientSubmissionId: ev.cid,
          submittedAt: ev.t,
          words,
          ...(ev.rms !== undefined ? { responseMs: ev.rms } : {}),
        };
        rt.submissions.set(record.id, record);
        rt.submissionOrder.push(record.id);
        this.pushFeedItem(rt, {
          submissionId: record.id,
          slideId: ev.sid,
          participantId: ev.pid,
          name: pName,
          answer: words.map((w) => w.text).join(', '),
          ts: ev.t,
        });
      } else if (
        (ev.st === 'open_ended' || ev.st === 'qa' || ev.st === 'type_answer') &&
        ev.txt !== undefined
      ) {
        const record: SubmissionRecord = {
          id: ev.id,
          deckId,
          sessionId,
          slideId: ev.sid,
          slideType: ev.st,
          participantId: ev.pid,
          participantName: pName,
          clientSubmissionId: ev.cid,
          submittedAt: ev.t,
          text: ev.txt,
          ...(ev.st === 'qa' ? { upvotes: 0, answered: false } : {}),
          ...(ev.rms !== undefined ? { responseMs: ev.rms } : {}),
          ...(ev.ic !== undefined ? { isCorrect: ev.ic } : {}),
          ...(ev.pts !== undefined ? { points: ev.pts } : {}),
        };
        if (ev.st === 'qa') rt.qaUpvoters.set(record.id, new Set());
        rt.submissions.set(record.id, record);
        rt.submissionOrder.push(record.id);
        this.pushFeedItem(rt, {
          submissionId: record.id,
          slideId: ev.sid,
          participantId: ev.pid,
          name: pName,
          answer: ev.txt,
          ts: ev.t,
        });
      } else if (ev.st === 'pin_on_image' && ev.pins) {
        if (ev.sup) {
          const prev = rt.submissions.get(ev.sup);
          if (prev) prev.replaced = true;
        }
        const record: SubmissionRecord = {
          id: ev.id,
          deckId,
          sessionId,
          slideId: ev.sid,
          slideType: 'pin_on_image',
          participantId: ev.pid,
          participantName: pName,
          clientSubmissionId: ev.cid,
          submittedAt: ev.t,
          pins: ev.pins,
          ...(ev.sup ? { supersedes: ev.sup } : {}),
          ...(ev.rms !== undefined ? { responseMs: ev.rms } : {}),
          ...(ev.ic !== undefined ? { isCorrect: ev.ic } : {}),
          ...(ev.pts !== undefined ? { points: ev.pts } : {}),
        };
        rt.submissions.set(record.id, record);
        rt.submissionOrder.push(record.id);
        this.pushFeedItem(rt, {
          submissionId: record.id,
          slideId: ev.sid,
          participantId: ev.pid,
          name: pName,
          answer: ev.pins.map((p) => `(${p.x.toFixed(0)}%, ${p.y.toFixed(0)}%)`).join(', '),
          ts: ev.t,
        });
      }
    }
  }

  private pushFeedItem(rt: SessionRuntime, item: FeedItem): void {
    rt.feed.unshift(item);
    if (rt.feed.length > LIMITS.feedBufferMax) {
      rt.feed.length = LIMITS.feedBufferMax;
    }
  }

  private scheduleDeckWrite(deck: Deck): void {
    if (!this.persistent) return;
    const existing = this.deckWriteTimers.get(deck.id);
    if (existing) clearTimeout(existing);
    const snapshot = structuredClone(deck);
    const timer = setTimeout(() => {
      this.deckWriteTimers.delete(deck.id);
      this.enqueueDeckWrite(snapshot);
    }, 250);
    timer.unref?.();
    this.deckWriteTimers.set(deck.id, timer);
  }

  private enqueueDeckWrite(deck: Deck): void {
    const prev = this.deckWriteChains.get(deck.id) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        const target = path.join(this.decksDir, `${deck.id}.json`);
        const tmp = `${target}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
        const json = JSON.stringify(deck, null, 2);
        await fsp.mkdir(this.decksDir, { recursive: true });
        await fsp.writeFile(tmp, json, 'utf8');
        try {
          await fsp.copyFile(target, `${target}.bak`);
        } catch {
          // No previous file yet
        }
        await fsp.rename(tmp, target);
      });
    this.deckWriteChains.set(deck.id, next);
  }

  private enqueueNdjson(deckId: DeckId, sessionId: SessionId, event: NdjsonEvent): void {
    if (!this.persistent) return;
    const key = this.sessionKey(deckId, sessionId);
    let buf = this.ndjsonBuffers.get(key);
    if (!buf) {
      buf = [];
      this.ndjsonBuffers.set(key, buf);
    }
    buf.push(JSON.stringify(event));

    if (buf.length >= 1000) {
      const existing = this.ndjsonFlushTimers.get(key);
      if (existing) {
        clearTimeout(existing);
        this.ndjsonFlushTimers.delete(key);
      }
      this.flushNdjsonKey(deckId, sessionId);
      return;
    }

    if (!this.ndjsonFlushTimers.has(key)) {
      const timer = setTimeout(() => {
        this.ndjsonFlushTimers.delete(key);
        this.flushNdjsonKey(deckId, sessionId);
      }, 250);
      timer.unref?.();
      this.ndjsonFlushTimers.set(key, timer);
    }
  }

  private flushNdjsonKey(deckId: DeckId, sessionId: SessionId): void {
    const key = this.sessionKey(deckId, sessionId);
    const buf = this.ndjsonBuffers.get(key);
    if (!buf || buf.length === 0) return;
    const lines = buf.splice(0, buf.length).join('\n') + '\n';
    const filePath = this.ndjsonPath(deckId, sessionId);

    const prev = this.ndjsonWriteChains.get(key) ?? Promise.resolve();
    const next = prev
      .catch(() => undefined)
      .then(async () => {
        await fsp.mkdir(path.dirname(filePath), { recursive: true });
        await fsp.appendFile(filePath, lines, 'utf8');
      });
    this.ndjsonWriteChains.set(key, next);
  }

  async flush(): Promise<void> {
    if (!this.persistent) return;
    for (const [deckId, timer] of this.deckWriteTimers.entries()) {
      clearTimeout(timer);
      this.deckWriteTimers.delete(deckId);
      const deck = this.decks.get(deckId);
      if (deck) this.enqueueDeckWrite(structuredClone(deck));
    }
    for (const [key, timer] of this.ndjsonFlushTimers.entries()) {
      clearTimeout(timer);
      this.ndjsonFlushTimers.delete(key);
      const [deckId, sessionId] = key.split(':');
      if (deckId && sessionId) this.flushNdjsonKey(deckId, sessionId);
    }
    await Promise.all([
      this.usersWriteChain,
      this.foldersWriteChain,
      ...Array.from(this.logWriteChains.values()),
      ...Array.from(this.deckWriteChains.values()),
      ...Array.from(this.ndjsonWriteChains.values()),
    ]);
  }

  private persistUsers(): void {
    if (!this.persistent) return;
    const snapshot = Array.from(this.usersById.values());
    this.usersWriteChain = this.usersWriteChain
      .catch(() => undefined)
      .then(async () => {
        const tmp = `${this.usersFile}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
        await fsp.mkdir(this.dataDir, { recursive: true });
        await fsp.writeFile(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
        await fsp.rename(tmp, this.usersFile);
      });
  }

  private persistFolders(): void {
    if (!this.persistent) return;
    const snapshot = Array.from(this.folders.values());
    this.foldersWriteChain = this.foldersWriteChain
      .catch(() => undefined)
      .then(async () => {
        const tmp = `${this.foldersFile}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
        await fsp.mkdir(this.dataDir, { recursive: true });
        await fsp.writeFile(tmp, JSON.stringify(snapshot, null, 2), 'utf8');
        await fsp.rename(tmp, this.foldersFile);
      });
  }

  async listFolders(ownerId: UserId): Promise<ProjectFolder[]> {
    await this.ensureInitialized();
    const list: ProjectFolder[] = [];
    for (const f of this.folders.values()) {
      if (f.ownerId === ownerId) {
        list.push(structuredClone(f));
      }
    }
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return list;
  }

  async getFolder(folderId: FolderId): Promise<ProjectFolder | null> {
    await this.ensureInitialized();
    const f = this.folders.get(folderId);
    return f ? structuredClone(f) : null;
  }

  async saveFolder(folder: ProjectFolder): Promise<ProjectFolder> {
    await this.ensureInitialized();
    const copy = structuredClone(folder);
    this.folders.set(copy.id, copy);
    this.persistFolders();
    return structuredClone(copy);
  }

  async deleteFolder(folderId: FolderId): Promise<void> {
    await this.ensureInitialized();
    this.folders.delete(folderId);
    this.persistFolders();
  }

  private toPublicUser(u: StoredUser): UserAccount {
    return {
      id: u.id,
      username: u.username,
      email: u.email,
      displayName: u.displayName,
      ...(u.avatarUrl !== undefined ? { avatarUrl: u.avatarUrl } : {}),
      ...(u.customAudio !== undefined ? { customAudio: u.customAudio } : {}),
      ...(u.emailVerified !== undefined ? { emailVerified: u.emailVerified } : {}),
      ...(u.language !== undefined ? { language: u.language } : {}),
      createdAt: u.createdAt,
    };
  }

  async seedIfEmpty(): Promise<void> {
    await this.ensureInitialized();
  }

  async createUser(user: StoredUser): Promise<UserAccount> {
    await this.ensureInitialized();
    const emailKey = user.email.trim().toLowerCase();
    const unameKey = user.username.trim().toLowerCase();
    if (this.userIdByEmail.has(emailKey)) {
      throw new AppError('EMAIL_TAKEN', 'This email is already registered', { field: 'email' });
    }
    if (this.userIdByUsername.has(unameKey)) {
      throw new AppError('USERNAME_TAKEN', 'This username is already taken', {
        field: 'username',
      });
    }
    const stored: StoredUser = {
      ...user,
      email: emailKey,
      username: unameKey,
    };
    this.usersById.set(stored.id, stored);
    this.userIdByEmail.set(emailKey, stored.id);
    this.userIdByUsername.set(unameKey, stored.id);
    this.persistUsers();
    return this.toPublicUser(stored);
  }

  async getUserById(id: UserId): Promise<UserAccount | null> {
    await this.ensureInitialized();
    const u = this.usersById.get(id);
    return u ? this.toPublicUser(u) : null;
  }

  async getStoredUserById(id: UserId): Promise<StoredUser | null> {
    await this.ensureInitialized();
    const u = this.usersById.get(id);
    return u ? { ...u } : null;
  }

  async updateUser(
    userId: UserId,
    patch: Partial<
      Pick<
        StoredUser,
        'displayName' | 'avatarUrl' | 'customAudio' | 'emailVerified' | 'language' | 'passwordHash' | 'tokenMinIat'
      >
    >,
  ): Promise<UserAccount | null> {
    await this.ensureInitialized();
    const u = this.usersById.get(userId);
    if (!u) return null;
    if (patch.displayName !== undefined) u.displayName = patch.displayName;
    if (patch.avatarUrl !== undefined) u.avatarUrl = patch.avatarUrl;
    if (patch.customAudio !== undefined) u.customAudio = patch.customAudio;
    if (patch.emailVerified !== undefined) u.emailVerified = patch.emailVerified;
    if (patch.language !== undefined) u.language = patch.language;
    if (patch.passwordHash !== undefined) u.passwordHash = patch.passwordHash;
    if (patch.tokenMinIat !== undefined) u.tokenMinIat = patch.tokenMinIat;
    this.persistUsers();
    return this.toPublicUser(u);
  }

  async updateUserEmail(userId: UserId, newEmail: string): Promise<UserAccount | null> {
    await this.ensureInitialized();
    const u = this.usersById.get(userId);
    if (!u) return null;
    const nextEmail = newEmail.trim().toLowerCase();
    const prevEmail = u.email.trim().toLowerCase();
    if (nextEmail !== prevEmail) {
      const existingUid = this.userIdByEmail.get(nextEmail);
      if (existingUid && existingUid !== userId) {
        throw new AppError('EMAIL_TAKEN', 'This email is already registered', { field: 'email' });
      }
      this.userIdByEmail.delete(prevEmail);
      this.userIdByEmail.set(nextEmail, userId);
    }
    u.email = nextEmail;
    u.emailVerified = false;
    this.persistUsers();
    return this.toPublicUser(u);
  }

  async deleteUser(userId: UserId): Promise<boolean> {
    await this.ensureInitialized();
    const u = this.usersById.get(userId);
    if (!u) return false;

    const ownedDeckIds: DeckId[] = [];
    for (const d of this.decks.values()) {
      if (d.ownerId === userId) ownedDeckIds.push(d.id);
    }
    for (const did of ownedDeckIds) {
      await this.deleteDeck(did);
    }

    const ownedFolderIds: FolderId[] = [];
    for (const f of this.folders.values()) {
      if (f.ownerId === userId) ownedFolderIds.push(f.id);
    }
    for (const fid of ownedFolderIds) {
      this.folders.delete(fid);
    }
    if (ownedFolderIds.length > 0) {
      this.persistFolders();
    }

    this.usersById.delete(userId);
    this.userIdByEmail.delete(u.email.trim().toLowerCase());
    this.userIdByUsername.delete(u.username.trim().toLowerCase());
    this.persistUsers();
    return true;
  }

  async findUserByIdentifier(identifier: string): Promise<StoredUser | null> {
    await this.ensureInitialized();
    const key = identifier.trim().toLowerCase();
    if (!key) return null;
    const uid = this.userIdByEmail.get(key) ?? this.userIdByUsername.get(key);
    if (!uid) return null;
    const u = this.usersById.get(uid);
    return u ? { ...u } : null;
  }

  async searchUsers(query: string, _limit = 10): Promise<UserAccount[]> {
    await this.ensureInitialized();
    const q = query.trim().toLowerCase();
    if (q.length < 3) return [];
    const uid = this.userIdByEmail.get(q) ?? this.userIdByUsername.get(q);
    if (!uid) return [];
    const u = this.usersById.get(uid);
    return u ? [this.toPublicUser(u)] : [];
  }

  async allRoomCodes(): Promise<Set<RoomCode>> {
    await this.ensureInitialized();
    return new Set(this.codeIndex.keys());
  }

  async listDecks(userId?: UserId): Promise<DeckSummary[]> {
    await this.ensureInitialized();
    const summaries: DeckSummary[] = [];
    for (const deck of this.decks.values()) {
      const isOwner = userId ? deck.ownerId === userId : true;
      const isCollab = userId
        ? deck.collaborators.some((c) => c.userId === userId)
        : false;
      if (userId && !isOwner && !isCollab) continue;

      const rt = await this.getOrReplaySession(deck.id, deck.activeSessionId, deck.slides);
      let responseCount = 0;
      for (const rec of rt.submissions.values()) {
        if (!rec.deleted && !rec.replaced) responseCount += 1;
      }
      const previewSlides = deck.slides.slice(0, 6);
      const previewAggregates =
        responseCount > 0 && previewSlides.length > 0
          ? await this.getAggregates(deck.id, deck.activeSessionId, previewSlides)
          : undefined;
      summaries.push({
        id: deck.id,
        title: deck.title,
        roomCode: deck.roomCode,
        ownerId: deck.ownerId,
        ownerName: deck.ownerName,
        folderId: deck.folderId ?? null,
        collaboratorCount: deck.collaborators.length,
        myRole: isOwner ? 'owner' : 'collaborator',
        slideCount: deck.slides.length,
        isLive: deck.live.isLive,
        updatedAt: deck.updatedAt,
        responseCount,
        theme: deck.settings?.theme ?? 'light',
        previewSlides,
        previewAggregates,
      });
    }
    summaries.sort((a, b) => b.updatedAt - a.updatedAt);
    return summaries;
  }

  async appendProjectLog(entry: ProjectLogEntry): Promise<void> {
    await this.ensureInitialized();
    let list = this.projectLogs.get(entry.deckId);
    if (!list) {
      list = await this.readProjectLogsFromDisk(entry.deckId);
      this.projectLogs.set(entry.deckId, list);
    }
    list.unshift(entry);
    if (list.length > 200) list.length = 200;

    if (this.persistent) {
      const filePath = path.join(this.logsDir, `${entry.deckId}.ndjson`);
      const line = JSON.stringify(entry) + '\n';
      const prev = this.logWriteChains.get(entry.deckId) ?? Promise.resolve();
      const next = prev
        .catch(() => undefined)
        .then(async () => {
          await fsp.mkdir(this.logsDir, { recursive: true });
          await fsp.appendFile(filePath, line, 'utf8');
        });
      this.logWriteChains.set(entry.deckId, next);
    }
  }

  private async readProjectLogsFromDisk(deckId: DeckId): Promise<ProjectLogEntry[]> {
    if (!this.persistent) return [];
    const filePath = path.join(this.logsDir, `${deckId}.ndjson`);
    try {
      const raw = await fsp.readFile(filePath, 'utf8');
      const out: ProjectLogEntry[] = [];
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          out.push(JSON.parse(trimmed) as ProjectLogEntry);
        } catch {
          // Ignore malformed line
        }
      }
      out.reverse();
      return out.slice(0, 200);
    } catch {
      return [];
    }
  }

  async getProjectLogs(deckId: DeckId, limit = 200): Promise<ProjectLogEntry[]> {
    await this.ensureInitialized();
    let list = this.projectLogs.get(deckId);
    if (!list) {
      list = await this.readProjectLogsFromDisk(deckId);
      this.projectLogs.set(deckId, list);
    }
    return list.slice(0, Math.max(1, Math.min(200, limit)));
  }

  async getDeck(id: DeckId): Promise<Deck | null> {
    await this.ensureInitialized();
    const deck = this.decks.get(id);
    return deck ? structuredClone(deck) : null;
  }

  async getDeckIdByCode(code: RoomCode): Promise<DeckId | null> {
    await this.ensureInitialized();
    return this.codeIndex.get(code) ?? null;
  }

  async saveDeck(deck: Deck, expectedVersion?: number): Promise<Deck> {
    await this.ensureInitialized();
    const existing = this.decks.get(deck.id);
    if (expectedVersion !== undefined) {
      if (!existing) {
        throw new AppError('DECK_NOT_FOUND', 'Deck not found');
      }
      if (existing.version !== expectedVersion) {
        throw new AppError('VERSION_CONFLICT', 'Deck was modified elsewhere', {
          details: structuredClone(existing),
        });
      }
    }

    if (existing && existing.roomCode !== deck.roomCode) {
      this.codeIndex.delete(existing.roomCode);
    }

    const stored = structuredClone(deck);
    this.decks.set(stored.id, stored);
    this.codeIndex.set(stored.roomCode, stored.id);
    this.liveVersions.set(stored.id, (this.liveVersions.get(stored.id) ?? 0) + 1);
    this.scheduleDeckWrite(stored);
    return structuredClone(stored);
  }

  async deleteDeck(id: DeckId): Promise<void> {
    await this.ensureInitialized();
    const existing = this.decks.get(id);
    if (!existing) return;

    const timer = this.deckWriteTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.deckWriteTimers.delete(id);
    }

    this.decks.delete(id);
    this.codeIndex.delete(existing.roomCode);
    this.liveVersions.delete(id);
    this.online.delete(id);
    this.projectLogs.delete(id);

    for (const sess of existing.sessions) {
      const skey = this.sessionKey(id, sess.id);
      const t = this.ndjsonFlushTimers.get(skey);
      if (t) {
        clearTimeout(t);
        this.ndjsonFlushTimers.delete(skey);
      }
      this.ndjsonBuffers.delete(skey);
      this.sessions.delete(skey);
    }

    if (this.persistent) {
      try {
        await fsp.mkdir(this.trashDir, { recursive: true });
        const src = path.join(this.decksDir, `${id}.json`);
        const dst = path.join(this.trashDir, `${id}-${Date.now()}.json`);
        await fsp.rename(src, dst).catch(async () => {
          await fsp.unlink(src).catch(() => undefined);
        });
        await fsp.unlink(`${src}.bak`).catch(() => undefined);
        await fsp.unlink(path.join(this.logsDir, `${id}.ndjson`)).catch(() => undefined);
      } catch {
        // Best-effort cleanup
      }
    }
  }

  async bumpVersion(deckId: DeckId): Promise<number> {
    const next = (this.liveVersions.get(deckId) ?? 0) + 1;
    this.liveVersions.set(deckId, next);
    return next;
  }

  async getVersion(deckId: DeckId): Promise<number> {
    await this.ensureInitialized();
    return this.liveVersions.get(deckId) ?? 0;
  }

  async getVersionAndOnline(
    deckId: DeckId,
    windowMs: number = POLL_INTERVALS.onlineWindowMs,
  ): Promise<{ version: number; onlineParticipants: number }> {
    await this.ensureInitialized();
    const version = this.liveVersions.get(deckId) ?? 0;
    const onlineParticipants = await this.countOnline(deckId, windowMs);
    return { version, onlineParticipants };
  }

  async addParticipant(deckId: DeckId, sessionId: SessionId, p: Participant): Promise<void> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const existing = rt.participants.get(p.id);
    if (!existing && rt.participants.size >= LIMITS.maxParticipantsPerSession) {
      throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
        retryAfterS: 10,
      });
    }
    if (existing) {
      existing.name = p.name;
      existing.lastSeenAt = p.lastSeenAt;
      this.enqueueNdjson(deckId, sessionId, {
        k: 'rename',
        t: p.lastSeenAt,
        pid: p.id,
        name: p.name,
      });
    } else {
      rt.participants.set(p.id, { ...p, recentCids: [] });
      this.enqueueNdjson(deckId, sessionId, {
        k: 'join',
        t: p.joinedAt,
        pid: p.id,
        name: p.name,
      });
    }
    await this.touchOnline(deckId, p.id);
  }

  async renameParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
    name: string,
  ): Promise<void> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const p = rt.participants.get(pid);
    const now = Date.now();
    if (p) {
      p.name = name;
      p.lastSeenAt = now;
      this.enqueueNdjson(deckId, sessionId, { k: 'rename', t: now, pid, name });
    } else {
      await this.addParticipant(deckId, sessionId, {
        id: pid,
        sessionId,
        name,
        joinedAt: now,
        lastSeenAt: now,
      });
    }
  }

  async getParticipant(
    deckId: DeckId,
    sessionId: SessionId,
    pid: ParticipantId,
  ): Promise<Participant | null> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const p = rt.participants.get(pid);
    if (!p) return null;
    return {
      id: p.id,
      sessionId: p.sessionId,
      name: p.name,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
    };
  }

  async listParticipants(deckId: DeckId, sessionId: SessionId): Promise<Participant[]> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    return Array.from(rt.participants.values()).map((p) => ({
      id: p.id,
      sessionId: p.sessionId,
      name: p.name,
      joinedAt: p.joinedAt,
      lastSeenAt: p.lastSeenAt,
    }));
  }

  async getMySlideStatus(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
    pid: ParticipantId,
  ): Promise<MySlideStatus> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    if (slide.type === 'multiple_choice') {
      const mc = rt.mc.get(slide.id);
      const cur = mc?.current.get(pid);
      if (!cur) {
        return { submitted: 0, remaining: 1 };
      }
      return {
        submitted: 1,
        remaining: slide.settings.allowChangeAnswer ? 1 : 0,
        choiceIds: [...cur.choiceIds],
      };
    }

    if (slide.type === 'select_answer') {
      const mc = rt.mc.get(slide.id);
      const cur = mc?.current.get(pid);
      if (!cur) return { submitted: 0, remaining: 1 };
      return { submitted: 1, remaining: 0, choiceIds: [...cur.choiceIds] };
    }

    if (slide.type === 'wordcloud') {
      const wc = rt.wc.get(slide.id);
      const pp = wc?.perParticipant.get(pid);
      const maxAllowed = slide.settings.allowMultipleSubmissions
        ? slide.settings.maxSubmissionsPerParticipant
        : 1;
      const submitted = pp?.submissions ?? 0;
      return {
        submitted,
        remaining: Math.max(0, maxAllowed - submitted),
      };
    }

    let submitted = 0;
    for (const rec of rt.submissions.values()) {
      if (!rec.deleted && !rec.replaced && rec.slideId === slide.id && rec.participantId === pid) {
        submitted += 1;
      }
    }
    if (slide.type === 'open_ended') {
      const maxAllowed = slide.settings.allowMultipleSubmissions
        ? slide.settings.maxSubmissionsPerParticipant
        : 1;
      return { submitted, remaining: Math.max(0, maxAllowed - submitted) };
    }
    if (slide.type === 'qa') {
      const maxAllowed = slide.settings.allowMultipleQuestions
        ? slide.settings.maxQuestionsPerParticipant
        : 1;
      return { submitted, remaining: Math.max(0, maxAllowed - submitted) };
    }
    if (slide.type === 'pin_on_image') {
      return {
        submitted: submitted > 0 ? 1 : 0,
        remaining: slide.settings.allowChangeAnswer || submitted === 0 ? 1 : 0,
      };
    }
    if (slide.type === 'leaderboard') {
      return { submitted: 0, remaining: 0 };
    }
    return {
      submitted: submitted > 0 ? 1 : 0,
      remaining: submitted > 0 ? 0 : 1,
    };
  }

  async submit(input: SubmitCommand): Promise<SubmitOutcome> {
    await this.ensureInitialized();
    const deck = this.decks.get(input.deckId);
    const rt = await this.getOrReplaySession(input.deckId, input.sessionId, deck?.slides);

    let participant = rt.participants.get(input.participantId);
    const now = input.submittedAt ?? Date.now();
    if (!participant) {
      if (rt.participants.size >= LIMITS.maxParticipantsPerSession) {
        throw new AppError('ROOM_FULL', 'Room has reached participant capacity', {
          retryAfterS: 10,
        });
      }
      participant = {
        id: input.participantId,
        sessionId: input.sessionId,
        name: input.participantName,
        joinedAt: now,
        lastSeenAt: now,
        recentCids: [],
      };
      rt.participants.set(input.participantId, participant);
    } else {
      participant.lastSeenAt = now;
    }

    // Idempotency check
    const replayHit = participant.recentCids.find((e) => e.cid === input.clientSubmissionId);
    if (replayHit) {
      return { idempotentReplay: true, response: structuredClone(replayHit.response) };
    }

    if (rt.submissions.size >= LIMITS.maxSubmissionsPerSession) {
      throw new AppError('SERVER_BUSY', 'Session submission capacity reached', {
        retryAfterS: 10,
      });
    }

    const submissionId = crypto.randomUUID();
    const effectiveName = participant.name || input.participantName;
    const score = computeSubmissionScore({
      slide: input.slide,
      submittedAt: now,
      slideActivatedAt: input.slideActivatedAt,
      explicitResponseMs: input.responseMs,
      choiceIds: input.choiceIds,
      text: input.text,
      pins: input.pins,
    });

    if (input.slide.type === 'multiple_choice' || input.slide.type === 'select_answer') {
      const choiceIds = input.choiceIds ?? [];
      const mc = getOrCreateMc(rt, input.slide.id);
      const prev = mc.current.get(input.participantId);
      const allowChange =
        input.slide.type === 'multiple_choice' && input.slide.settings.allowChangeAnswer;

      if (prev && !allowChange) {
        throw new AppError('ALREADY_ANSWERED', 'You have already answered this question');
      }

      let supersedes: SubmissionId | undefined;
      if (prev) {
        supersedes = prev.submissionId;
        const prevRec = rt.submissions.get(prev.submissionId);
        if (prevRec) prevRec.replaced = true;
        for (const oid of prev.choiceIds) {
          mc.counts.set(oid, Math.max(0, (mc.counts.get(oid) ?? 0) - 1));
          mc.totalSelections = Math.max(0, mc.totalSelections - 1);
        }
      }

      for (const oid of choiceIds) {
        mc.counts.set(oid, (mc.counts.get(oid) ?? 0) + 1);
        mc.totalSelections += 1;
      }
      mc.current.set(input.participantId, { submissionId, choiceIds: [...choiceIds] });

      const record: SubmissionRecord = {
        id: submissionId,
        deckId: input.deckId,
        sessionId: input.sessionId,
        slideId: input.slide.id,
        slideType: input.slide.type,
        participantId: input.participantId,
        participantName: effectiveName,
        clientSubmissionId: input.clientSubmissionId,
        submittedAt: now,
        choiceIds: [...choiceIds],
        ...(supersedes ? { supersedes } : {}),
        ...(score.responseMs !== undefined ? { responseMs: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { isCorrect: score.isCorrect } : {}),
        ...(score.points !== undefined ? { points: score.points } : {}),
      };
      rt.submissions.set(submissionId, record);
      rt.submissionOrder.push(submissionId);

      const labelMap = new Map(input.slide.options.map((o) => [o.id, o.label]));
      this.pushFeedItem(rt, {
        submissionId,
        slideId: input.slide.id,
        participantId: input.participantId,
        name: input.showNamesInFeed ? effectiveName : '',
        answer: choiceIds.map((id) => labelMap.get(id) ?? id).join(' · '),
        ts: now,
      });

      this.enqueueNdjson(input.deckId, input.sessionId, {
        k: 'sub',
        t: now,
        id: submissionId,
        pid: input.participantId,
        pname: effectiveName,
        sid: input.slide.id,
        st: input.slide.type,
        cid: input.clientSubmissionId,
        ch: choiceIds,
        ...(supersedes ? { sup: supersedes } : {}),
        ...(score.responseMs !== undefined ? { rms: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { ic: score.isCorrect } : {}),
        ...(score.points !== undefined ? { pts: score.points } : {}),
      });

      await this.bumpVersion(input.deckId);

      const response: SubmitResponse = {
        ok: true,
        submissionId,
        accepted: choiceIds.map((id) => labelMap.get(id) ?? id),
        remaining: allowChange ? 1 : 0,
        choiceIds: [...choiceIds],
        ...(input.slide.type === 'select_answer' && score.isCorrect !== undefined
          ? { isCorrect: score.isCorrect, points: score.points ?? 0 }
          : {}),
      };
      this.recordIdempotency(participant, input.clientSubmissionId, response);
      return { idempotentReplay: false, response, record };
    }

    if (
      input.slide.type === 'open_ended' ||
      input.slide.type === 'qa' ||
      input.slide.type === 'type_answer'
    ) {
      const text = input.text ?? '';
      let existingCount = 0;
      for (const rec of rt.submissions.values()) {
        if (
          !rec.deleted &&
          !rec.replaced &&
          rec.slideId === input.slide.id &&
          rec.participantId === input.participantId
        ) {
          existingCount += 1;
        }
      }

      const maxAllowed =
        input.slide.type === 'open_ended'
          ? input.slide.settings.allowMultipleSubmissions
            ? input.slide.settings.maxSubmissionsPerParticipant
            : 1
          : input.slide.type === 'qa'
            ? input.slide.settings.allowMultipleQuestions
              ? input.slide.settings.maxQuestionsPerParticipant
              : 1
            : 1;

      if (existingCount >= maxAllowed) {
        if (maxAllowed === 1) {
          throw new AppError('ALREADY_ANSWERED', 'You have already submitted an answer');
        }
        throw new AppError('SUBMISSION_LIMIT_REACHED', 'Submission limit reached for this question');
      }

      const record: SubmissionRecord = {
        id: submissionId,
        deckId: input.deckId,
        sessionId: input.sessionId,
        slideId: input.slide.id,
        slideType: input.slide.type,
        participantId: input.participantId,
        participantName: effectiveName,
        clientSubmissionId: input.clientSubmissionId,
        submittedAt: now,
        text,
        ...(input.slide.type === 'qa' ? { upvotes: 0, answered: false } : {}),
        ...(score.responseMs !== undefined ? { responseMs: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { isCorrect: score.isCorrect } : {}),
        ...(score.points !== undefined ? { points: score.points } : {}),
      };
      if (input.slide.type === 'qa') {
        rt.qaUpvoters.set(submissionId, new Set());
      }
      rt.submissions.set(submissionId, record);
      rt.submissionOrder.push(submissionId);

      this.pushFeedItem(rt, {
        submissionId,
        slideId: input.slide.id,
        participantId: input.participantId,
        name: input.showNamesInFeed ? effectiveName : '',
        answer: text,
        ts: now,
      });

      this.enqueueNdjson(input.deckId, input.sessionId, {
        k: 'sub',
        t: now,
        id: submissionId,
        pid: input.participantId,
        pname: effectiveName,
        sid: input.slide.id,
        st: input.slide.type,
        cid: input.clientSubmissionId,
        txt: text,
        ...(score.responseMs !== undefined ? { rms: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { ic: score.isCorrect } : {}),
        ...(score.points !== undefined ? { pts: score.points } : {}),
      });

      await this.bumpVersion(input.deckId);

      const response: SubmitResponse = {
        ok: true,
        submissionId,
        accepted: [text],
        remaining: Math.max(0, maxAllowed - (existingCount + 1)),
        ...(input.slide.type === 'type_answer' && score.isCorrect !== undefined
          ? { isCorrect: score.isCorrect, points: score.points ?? 0 }
          : {}),
      };
      this.recordIdempotency(participant, input.clientSubmissionId, response);
      return { idempotentReplay: false, response, record };
    }

    if (input.slide.type === 'pin_on_image') {
      const pins = input.pins ?? [];
      let prevRec: SubmissionRecord | undefined;
      for (const rec of rt.submissions.values()) {
        if (
          !rec.deleted &&
          !rec.replaced &&
          rec.slideId === input.slide.id &&
          rec.participantId === input.participantId
        ) {
          prevRec = rec;
        }
      }
      if (prevRec && !input.slide.settings.allowChangeAnswer) {
        throw new AppError('ALREADY_ANSWERED', 'You have already placed your pin');
      }
      let supersedes: SubmissionId | undefined;
      if (prevRec) {
        prevRec.replaced = true;
        supersedes = prevRec.id;
      }

      const record: SubmissionRecord = {
        id: submissionId,
        deckId: input.deckId,
        sessionId: input.sessionId,
        slideId: input.slide.id,
        slideType: 'pin_on_image',
        participantId: input.participantId,
        participantName: effectiveName,
        clientSubmissionId: input.clientSubmissionId,
        submittedAt: now,
        pins: pins.map((p) => ({ ...p })),
        ...(supersedes ? { supersedes } : {}),
        ...(score.responseMs !== undefined ? { responseMs: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { isCorrect: score.isCorrect } : {}),
        ...(score.points !== undefined ? { points: score.points } : {}),
      };
      rt.submissions.set(submissionId, record);
      rt.submissionOrder.push(submissionId);

      const answerSummary = pins.map((p) => `(${p.x.toFixed(0)}%, ${p.y.toFixed(0)}%)`).join(', ');
      this.pushFeedItem(rt, {
        submissionId,
        slideId: input.slide.id,
        participantId: input.participantId,
        name: input.showNamesInFeed ? effectiveName : '',
        answer: answerSummary,
        ts: now,
      });

      this.enqueueNdjson(input.deckId, input.sessionId, {
        k: 'sub',
        t: now,
        id: submissionId,
        pid: input.participantId,
        pname: effectiveName,
        sid: input.slide.id,
        st: 'pin_on_image',
        cid: input.clientSubmissionId,
        pins: record.pins,
        ...(supersedes ? { sup: supersedes } : {}),
        ...(score.responseMs !== undefined ? { rms: score.responseMs } : {}),
        ...(score.isCorrect !== undefined ? { ic: score.isCorrect } : {}),
        ...(score.points !== undefined ? { pts: score.points } : {}),
      });

      await this.bumpVersion(input.deckId);

      const response: SubmitResponse = {
        ok: true,
        submissionId,
        accepted: [answerSummary],
        remaining: input.slide.settings.allowChangeAnswer ? 1 : 0,
        pins: record.pins,
        ...(score.isCorrect !== undefined
          ? { isCorrect: score.isCorrect, points: score.points ?? 0 }
          : {}),
      };
      this.recordIdempotency(participant, input.clientSubmissionId, response);
      return { idempotentReplay: false, response, record };
    }

    if (input.slide.type === 'leaderboard') {
      throw new AppError('VOTING_LOCKED', 'Leaderboard slide does not accept submissions');
    }

    // Word Cloud submission
    const words = input.words ?? [];
    const wc = getOrCreateWc(rt, input.slide.id);
    let pp = wc.perParticipant.get(input.participantId);
    const maxAllowed = input.slide.settings.allowMultipleSubmissions
      ? input.slide.settings.maxSubmissionsPerParticipant
      : 1;
    const currentCount = pp?.submissions ?? 0;

    if (currentCount >= maxAllowed) {
      if (!input.slide.settings.allowMultipleSubmissions) {
        throw new AppError('ALREADY_ANSWERED', 'You have already submitted an answer');
      }
      throw new AppError('SUBMISSION_LIMIT_REACHED', 'Submission limit reached for this question');
    }

    const acceptedEntries: WordEntry[] = [];
    const skippedTexts: string[] = [];
    const seenKeys = pp?.keys ?? new Set<string>();

    for (const w of words) {
      if (seenKeys.has(w.key)) {
        skippedTexts.push(w.text);
      } else {
        acceptedEntries.push(w);
      }
    }

    if (acceptedEntries.length === 0) {
      throw new AppError('DUPLICATE_ENTRY', 'You have already submitted that word');
    }

    if (!pp) {
      pp = { submissions: 0, keys: new Set<string>() };
      wc.perParticipant.set(input.participantId, pp);
    }
    pp.submissions += 1;

    for (const entry of acceptedEntries) {
      pp.keys.add(entry.key);
      wc.totalEntries += 1;
      const existingWord = wc.words.get(entry.key);
      if (existingWord) {
        existingWord.count += 1;
        existingWord.names.unshift(effectiveName);
        if (existingWord.names.length > LIMITS.wcTooltipNamesMax) {
          existingWord.names.length = LIMITS.wcTooltipNamesMax;
        }
      } else if (wc.words.size >= LIMITS.wcMaxDistinctKeys) {
        wc.overflowed = true;
      } else {
        wc.seq += 1;
        wc.words.set(entry.key, {
          key: entry.key,
          text: entry.text,
          count: 1,
          firstSeq: wc.seq,
          names: [effectiveName],
        });
      }
    }

    const record: SubmissionRecord = {
      id: submissionId,
      deckId: input.deckId,
      sessionId: input.sessionId,
      slideId: input.slide.id,
      slideType: 'wordcloud',
      participantId: input.participantId,
      participantName: effectiveName,
      clientSubmissionId: input.clientSubmissionId,
      submittedAt: now,
      words: acceptedEntries,
      ...(score.responseMs !== undefined ? { responseMs: score.responseMs } : {}),
    };
    rt.submissions.set(submissionId, record);
    rt.submissionOrder.push(submissionId);

    this.pushFeedItem(rt, {
      submissionId,
      slideId: input.slide.id,
      participantId: input.participantId,
      name: input.showNamesInFeed ? effectiveName : '',
      answer: acceptedEntries.map((w) => w.text).join(', '),
      ts: now,
    });

    this.enqueueNdjson(input.deckId, input.sessionId, {
      k: 'sub',
      t: now,
      id: submissionId,
      pid: input.participantId,
      pname: effectiveName,
      sid: input.slide.id,
      st: 'wordcloud',
      cid: input.clientSubmissionId,
      w: acceptedEntries.map((e) => [e.text, e.key]),
      ...(score.responseMs !== undefined ? { rms: score.responseMs } : {}),
    });

    await this.bumpVersion(input.deckId);

    const response: SubmitResponse = {
      ok: true,
      submissionId,
      accepted: acceptedEntries.map((w) => w.text),
      ...(skippedTexts.length > 0 ? { skipped: skippedTexts } : {}),
      remaining: Math.max(0, maxAllowed - pp.submissions),
    };
    this.recordIdempotency(participant, input.clientSubmissionId, response);
    return { idempotentReplay: false, response, record };
  }

  private recordIdempotency(
    participant: ParticipantRuntime,
    cid: string,
    response: SubmitResponse,
  ): void {
    participant.recentCids.push({ cid, response });
    if (participant.recentCids.length > LIMITS.idempotencyWindow) {
      participant.recentCids.shift();
    }
  }

  private applyDeleteInMemory(rt: SessionRuntime, submissionId: SubmissionId): SubmissionRecord | null {
    const rec = rt.submissions.get(submissionId);
    if (!rec || rec.deleted) return null;
    rec.deleted = true;

    if (rec.slideType === 'multiple_choice' || rec.slideType === 'select_answer') {
      const mc = rt.mc.get(rec.slideId);
      if (mc && !rec.replaced) {
        const cur = mc.current.get(rec.participantId);
        if (cur && cur.submissionId === rec.id) {
          for (const oid of cur.choiceIds) {
            mc.counts.set(oid, Math.max(0, (mc.counts.get(oid) ?? 0) - 1));
            mc.totalSelections = Math.max(0, mc.totalSelections - 1);
          }
          mc.current.delete(rec.participantId);
        }
      }
    } else if (rec.slideType === 'wordcloud') {
      const wc = rt.wc.get(rec.slideId);
      if (wc && rec.words) {
        wc.totalEntries = Math.max(0, wc.totalEntries - rec.words.length);
        const pp = wc.perParticipant.get(rec.participantId);
        if (pp) {
          pp.submissions = Math.max(0, pp.submissions - 1);
        }
        for (const w of rec.words) {
          if (pp) pp.keys.delete(w.key);
          const entry = wc.words.get(w.key);
          if (entry) {
            entry.count -= 1;
            if (entry.count <= 0) {
              wc.words.delete(w.key);
            }
          }
        }
        if (pp && pp.submissions === 0 && pp.keys.size === 0) {
          wc.perParticipant.delete(rec.participantId);
        }
      }
    } else if (rec.slideType === 'qa') {
      rt.qaUpvoters.delete(submissionId);
    }

    rt.feed = rt.feed.filter((item) => item.submissionId !== submissionId);
    return rec;
  }

  async deleteSubmission(
    deckId: DeckId,
    sessionId: SessionId,
    id: SubmissionId,
    slidesById?: Map<SlideId, Slide>,
  ): Promise<{ deleted: boolean; aggregate: SlideAggregate | null }> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const rec = this.applyDeleteInMemory(rt, id);
    if (!rec) return { deleted: false, aggregate: null };

    this.enqueueNdjson(deckId, sessionId, { k: 'del', t: Date.now(), id });
    await this.bumpVersion(deckId);

    const slide = slidesById?.get(rec.slideId) ?? deck?.slides.find((s) => s.id === rec.slideId);
    const aggregate = slide ? this.buildAggregate(rt, slide) : null;
    return { deleted: true, aggregate };
  }

  private applyResetInMemory(rt: SessionRuntime, slideId: SlideId): void {
    rt.mc.delete(slideId);
    rt.wc.delete(slideId);
    for (const rec of rt.submissions.values()) {
      if (rec.slideId === slideId) {
        rec.deleted = true;
      }
    }
    rt.feed = rt.feed.filter((item) => item.slideId !== slideId);
  }

  async resetSlide(
    deckId: DeckId,
    sessionId: SessionId,
    slide: Slide,
  ): Promise<SlideAggregate> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    this.applyResetInMemory(rt, slide.id);
    this.enqueueNdjson(deckId, sessionId, { k: 'reset', t: Date.now(), sid: slide.id });
    await this.bumpVersion(deckId);
    return this.buildAggregate(rt, slide);
  }

  async toggleQaUpvote(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    submissionId: SubmissionId,
    participantId: ParticipantId,
  ): Promise<QaUpvoteResponse> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const rec = rt.submissions.get(submissionId);
    if (!rec || rec.deleted || rec.slideId !== slideId || rec.slideType !== 'qa') {
      throw new AppError('SUBMISSION_NOT_FOUND', 'Question not found');
    }
    let voters = rt.qaUpvoters.get(submissionId);
    if (!voters) {
      voters = new Set();
      rt.qaUpvoters.set(submissionId, voters);
    }
    let upvoted: boolean;
    if (voters.has(participantId)) {
      voters.delete(participantId);
      upvoted = false;
    } else {
      voters.add(participantId);
      upvoted = true;
    }
    rec.upvotes = voters.size;
    this.enqueueNdjson(deckId, sessionId, {
      k: 'qa_up',
      t: Date.now(),
      id: submissionId,
      pid: participantId,
    });
    await this.bumpVersion(deckId);
    return { ok: true, submissionId, upvotes: rec.upvotes, upvoted };
  }

  async setQaAnswered(
    deckId: DeckId,
    sessionId: SessionId,
    slide: QaSlide,
    submissionId: SubmissionId,
    answered: boolean,
  ): Promise<QaAggregate> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const rec = rt.submissions.get(submissionId);
    if (!rec || rec.deleted || rec.slideId !== slide.id || rec.slideType !== 'qa') {
      throw new AppError('SUBMISSION_NOT_FOUND', 'Question not found');
    }
    rec.answered = answered;
    this.enqueueNdjson(deckId, sessionId, {
      k: 'qa_ans',
      t: Date.now(),
      id: submissionId,
      ans: answered,
    });
    await this.bumpVersion(deckId);
    return buildQaAggregate(slide.id, rt.submissions.values());
  }

  async approveTypeAnswer(
    deckId: DeckId,
    sessionId: SessionId,
    slide: TypeAnswerSlide,
    answerText: string,
  ): Promise<TypeAnswerAggregate> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const augmentedSlide: TypeAnswerSlide = {
      ...slide,
      settings: {
        ...slide.settings,
        acceptedAnswers: slide.settings.acceptedAnswers.includes(answerText)
          ? slide.settings.acceptedAnswers
          : [...slide.settings.acceptedAnswers, answerText],
      },
    };
    for (const rec of rt.submissions.values()) {
      if (rec.deleted || rec.slideId !== slide.id || rec.slideType !== 'type_answer') continue;
      if (!rec.isCorrect && rec.text && isTypeAnswerMatch(augmentedSlide, rec.text)) {
        rec.isCorrect = true;
        rec.points = computeQuizPoints({
          isCorrect: true,
          fasterGetsMorePoints: augmentedSlide.settings.fasterGetsMorePoints,
          timerSeconds: augmentedSlide.settings.timerSeconds,
          responseMs: rec.responseMs,
        });
      }
    }
    this.enqueueNdjson(deckId, sessionId, {
      k: 'ta_app',
      t: Date.now(),
      sid: slide.id,
      txt: answerText,
    });
    await this.bumpVersion(deckId);
    return buildTypeAnswerAggregate(augmentedSlide, rt.submissions.values());
  }

  private buildAggregate(rt: SessionRuntime, slide: Slide): SlideAggregate {
    const now = Date.now();
    if (slide.type === 'multiple_choice' || slide.type === 'select_answer') {
      const mc = rt.mc.get(slide.id);
      const counts: Record<OptionId, number> = {};
      for (const opt of slide.options) {
        counts[opt.id] = mc?.counts.get(opt.id) ?? 0;
      }
      if (mc) {
        for (const [optId, count] of mc.counts.entries()) {
          if (count > 0 && counts[optId] === undefined) {
            counts[optId] = count;
          }
        }
      }
      if (slide.type === 'select_answer') {
        let correctCount = 0;
        if (mc) {
          for (const cur of mc.current.values()) {
            const rec = rt.submissions.get(cur.submissionId);
            if (rec?.isCorrect) correctCount += 1;
          }
        }
        return {
          type: 'select_answer',
          slideId: slide.id,
          counts,
          totalSelections: mc?.totalSelections ?? 0,
          correctCount,
          respondents: mc?.current.size ?? 0,
          updatedAt: now,
        };
      }
      const agg: MultipleChoiceAggregate = {
        type: 'multiple_choice',
        slideId: slide.id,
        counts,
        totalSelections: mc?.totalSelections ?? 0,
        respondents: mc?.current.size ?? 0,
        updatedAt: now,
      };
      return agg;
    }

    if (slide.type === 'open_ended') {
      return buildOpenEndedAggregate(slide.id, rt.submissions.values());
    }
    if (slide.type === 'qa') {
      return buildQaAggregate(slide.id, rt.submissions.values());
    }
    if (slide.type === 'pin_on_image') {
      return buildPinOnImageAggregate(slide, rt.submissions.values());
    }
    if (slide.type === 'type_answer') {
      return buildTypeAnswerAggregate(slide, rt.submissions.values());
    }
    if (slide.type === 'leaderboard') {
      return {
        type: 'leaderboard',
        slideId: slide.id,
        totalParticipants: rt.participants.size,
        entries: [],
        updatedAt: now,
      };
    }

    const wc = rt.wc.get(slide.id);
    const top: WordCount[] = wc
      ? Array.from(wc.words.values())
          .sort((a, b) => b.count - a.count || a.firstSeq - b.firstSeq)
          .slice(0, LIMITS.wcTopN)
          .map((w) => ({ key: w.key, text: w.text, count: w.count }))
      : [];

    const agg: WordCloudAggregate = {
      type: 'wordcloud',
      slideId: slide.id,
      top,
      totalEntries: wc?.totalEntries ?? 0,
      distinctWords: wc?.words.size ?? 0,
      respondents: wc?.perParticipant.size ?? 0,
      overflowed: wc?.overflowed ?? false,
      updatedAt: now,
    };
    return agg;
  }

  async getAggregates(
    deckId: DeckId,
    sessionId: SessionId,
    slides: Slide[],
  ): Promise<Record<SlideId, SlideAggregate>> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const out: Record<SlideId, SlideAggregate> = {};
    const leaderboardSlides: Slide[] = [];
    for (const slide of slides) {
      if (slide.type === 'leaderboard') {
        leaderboardSlides.push(slide);
      } else {
        out[slide.id] = this.buildAggregate(rt, slide);
      }
    }
    if (leaderboardSlides.length > 0 && deck) {
      const allAggs: Record<SlideId, SlideAggregate> = { ...out };
      for (const s of deck.slides) {
        if (s.type !== 'leaderboard' && !allAggs[s.id]) {
          allAggs[s.id] = this.buildAggregate(rt, s);
        }
      }
      const summary = buildDeckResultsSummary({
        deck,
        sessionId,
        participants: Array.from(rt.participants.values()),
        submissions: Array.from(rt.submissions.values()),
        aggregates: allAggs,
      });
      for (const ls of leaderboardSlides) {
        out[ls.id] = buildLeaderboardAggregate(ls.id, summary);
      }
    }
    return out;
  }

  async getFeed(deckId: DeckId, sessionId: SessionId, limit: number): Promise<FeedItem[]> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const showNames = deck?.settings.showNamesInFeed ?? true;
    return rt.feed.slice(0, limit).map((item) => ({
      ...item,
      name: showNames ? item.name : '',
    }));
  }

  async listSubmissions(
    q: SubmissionQuery,
  ): Promise<{ items: SubmissionRecord[]; nextCursor: string | null; total: number }> {
    await this.ensureInitialized();
    const deck = this.decks.get(q.deckId);
    const rt = await this.getOrReplaySession(q.deckId, q.sessionId, deck?.slides);

    const slidesById =
      q.slidesById ?? new Map((deck?.slides ?? []).map((s) => [s.id, s]));

    const searchRaw = q.q?.trim() ?? '';
    const searchNorm = searchRaw ? wordKey(searchRaw.normalize('NFC')) : '';
    const searchLower = searchRaw.toLowerCase();

    const matched: SubmissionRecord[] = [];
    for (let i = rt.submissionOrder.length - 1; i >= 0; i--) {
      const id = rt.submissionOrder[i]!;
      const rec = rt.submissions.get(id);
      if (!rec || rec.deleted) continue;
      if (q.slideId && rec.slideId !== q.slideId) continue;

      if (searchRaw) {
        const nameMatch =
          rec.participantName.toLowerCase().includes(searchLower) ||
          wordKey(rec.participantName).includes(searchNorm);
        let ansMatch = false;
        if (rec.slideType === 'wordcloud') {
          ansMatch = (rec.words ?? []).some(
            (w) => w.text.toLowerCase().includes(searchLower) || w.key.includes(searchNorm),
          );
        } else if (
          rec.slideType === 'open_ended' ||
          rec.slideType === 'qa' ||
          rec.slideType === 'type_answer'
        ) {
          ansMatch =
            (rec.text ?? '').toLowerCase().includes(searchLower) ||
            wordKey(rec.text ?? '').includes(searchNorm);
        } else {
          const slide = slidesById.get(rec.slideId);
          const optMap =
            slide?.type === 'multiple_choice' || slide?.type === 'select_answer'
              ? new Map(slide.options.map((o) => [o.id, o.label]))
              : new Map<string, string>();
          ansMatch = (rec.choiceIds ?? []).some((cid) => {
            const label = optMap.get(cid) ?? cid;
            return label.toLowerCase().includes(searchLower);
          });
        }
        if (!nameMatch && !ansMatch) continue;
      }

      matched.push(rec);
    }

    const offset = q.cursor ? Math.max(0, Number.parseInt(q.cursor, 10) || 0) : 0;
    const limit = Math.max(1, Math.min(200, q.limit || 50));
    const items = matched.slice(offset, offset + limit);
    const nextCursor = offset + items.length < matched.length ? String(offset + items.length) : null;
    return { items, nextCursor, total: matched.length };
  }

  async getAllSubmissions(
    deckId: DeckId,
    sessionId: SessionId,
    slideId?: SlideId,
  ): Promise<SubmissionRecord[]> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const out: SubmissionRecord[] = [];
    for (const id of rt.submissionOrder) {
      const rec = rt.submissions.get(id);
      if (!rec) continue;
      if (slideId && rec.slideId !== slideId) continue;
      out.push(rec);
    }
    return out;
  }

  async getWordRespondents(
    deckId: DeckId,
    sessionId: SessionId,
    slideId: SlideId,
    key: string,
  ): Promise<WordRespondentsResult> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    const wc = rt.wc.get(slideId);
    const entry = wc?.words.get(key);
    if (!entry) {
      return { key, text: key, count: 0, names: [] };
    }
    return {
      key: entry.key,
      text: entry.text,
      count: entry.count,
      names: [...entry.names],
    };
  }

  async countParticipants(deckId: DeckId, sessionId: SessionId): Promise<number> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    return rt.participants.size;
  }

  async getSessionStats(
    deckId: DeckId,
    sessionIds: SessionId[],
  ): Promise<Record<SessionId, SessionStats>> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const out: Record<SessionId, SessionStats> = {};
    for (const sid of sessionIds) {
      const rt = await this.getOrReplaySession(deckId, sid, deck?.slides);
      let responseCount = 0;
      for (const rec of rt.submissions.values()) {
        if (!rec.deleted && !rec.replaced) responseCount += 1;
      }
      out[sid] = {
        responseCount,
        participantCount: rt.participants.size,
      };
    }
    return out;
  }

  async touchOnline(deckId: DeckId, pid: ParticipantId): Promise<void> {
    let map = this.online.get(deckId);
    if (!map) {
      map = new Map();
      this.online.set(deckId, map);
    }
    map.set(pid, Date.now());
  }

  async countOnline(deckId: DeckId, windowMs: number = POLL_INTERVALS.onlineWindowMs): Promise<number> {
    const map = this.online.get(deckId);
    if (!map) return 0;
    const cutoff = Date.now() - windowMs;
    for (const [pid, ts] of map.entries()) {
      if (ts < cutoff) map.delete(pid);
    }
    return map.size;
  }

  async incrementReaction(deckId: DeckId, sessionId: SessionId): Promise<number> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    rt.reactionCount += 1;
    this.enqueueNdjson(deckId, sessionId, { k: 'react', t: Date.now() });
    await this.bumpVersion(deckId);
    return rt.reactionCount;
  }

  async getReactionCount(deckId: DeckId, sessionId: SessionId): Promise<number> {
    await this.ensureInitialized();
    const deck = this.decks.get(deckId);
    const rt = await this.getOrReplaySession(deckId, sessionId, deck?.slides);
    return rt.reactionCount;
  }

  async hit(
    bucketKey: string,
    limit: number,
    windowS: number,
  ): Promise<{ allowed: boolean; retryAfterS: number }> {
    const now = Date.now();
    if (this.rateBuckets.size > 10_000) {
      for (const [k, v] of this.rateBuckets.entries()) {
        if (v.expiresAt <= now) this.rateBuckets.delete(k);
      }
    }
    let bucket = this.rateBuckets.get(bucketKey);
    if (!bucket || bucket.expiresAt <= now) {
      bucket = { count: 1, expiresAt: now + windowS * 1000 };
      this.rateBuckets.set(bucketKey, bucket);
      return { allowed: true, retryAfterS: 0 };
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      const retryAfterS = Math.max(1, Math.ceil((bucket.expiresAt - now) / 1000));
      return { allowed: false, retryAfterS };
    }
    return { allowed: true, retryAfterS: 0 };
  }

  async listAllUsers(): Promise<UserAccount[]> {
    await this.ensureInitialized();
    const out: UserAccount[] = [];
    for (const u of this.usersById.values()) {
      out.push(this.toPublicUser(u));
    }
    out.sort((a, b) => b.createdAt - a.createdAt);
    return out;
  }

  async recordAnalyticsEvent(item: GeoActivityItem): Promise<void> {
    const field =
      item.event === 'visit'
        ? 'visits'
        : item.event === 'join'
          ? 'joins'
          : item.event === 'submit'
            ? 'submissions'
            : 'signups';
    this.analyticsTotals[field] += 1;
    const dateKey = new Date(item.at + 7 * 3600_000).toISOString().slice(0, 10);
    const day = this.analyticsDaily.get(dateKey) ?? {
      visits: 0,
      joins: 0,
      submissions: 0,
      signups: 0,
    };
    day[field] += 1;
    this.analyticsDaily.set(dateKey, day);

    const country = item.country || 'UNKNOWN';
    this.analyticsCountries.set(country, (this.analyticsCountries.get(country) ?? 0) + 1);
    const cityKey = `${item.city || 'Unknown'}|${item.region || ''}|${country}`;
    this.analyticsCities.set(cityKey, (this.analyticsCities.get(cityKey) ?? 0) + 1);
    this.analyticsDevices[item.device] = (this.analyticsDevices[item.device] ?? 0) + 1;
    this.analyticsRecent.unshift(item);
    if (this.analyticsRecent.length > 40) this.analyticsRecent.length = 40;
  }

  async getAnalyticsSnapshot(days = 14): Promise<AnalyticsSnapshot> {
    const now = Date.now();
    const daily: AnalyticsSnapshot['daily'] = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date(now + 7 * 3600_000 - i * 86_400_000).toISOString().slice(0, 10);
      const d = this.analyticsDaily.get(date) ?? {
        visits: 0,
        joins: 0,
        submissions: 0,
        signups: 0,
      };
      daily.push({ date, ...d });
    }
    return {
      totals: { ...this.analyticsTotals },
      daily,
      countries: Object.fromEntries(this.analyticsCountries.entries()),
      cities: Object.fromEntries(this.analyticsCities.entries()),
      devices: { ...this.analyticsDevices },
      recentEvents: [...this.analyticsRecent],
    };
  }
}
