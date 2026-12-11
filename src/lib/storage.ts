import type { OptionId, ParticipantId, RoomCode, SlideId, SlideType } from '../../shared/types.js';

const NAME_KEY = 'mentilive.name';
const BASE_URL_KEY = 'mentilive.baseUrl';
const SHORTCUTS_DISABLED_KEY = 'mentilive.shortcutsDisabled';
const LAST_SLIDE_TYPE_KEY = 'mentilive.lastSlideType';

/** Participant client session cache TTL: 30 minutes */
export const CLIENT_SESSION_TTL_MS = 30 * 60 * 1000;

export interface RoomIdentity {
  participantId: ParticipantId;
  token: string;
  name: string;
  expiresAt?: number;
}

export interface LocalSlideSubmission {
  count: number;
  lastAnswerText?: string;
  choiceIds?: OptionId[];
  expiresAt?: number;
}

function safeGet(store: Storage, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(store: Storage, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // ignore quota / private-mode storage errors
  }
}

function safeRemove(store: Storage, key: string): void {
  try {
    store.removeItem(key);
  } catch {
    // ignore
  }
}

function safeRemoveByPrefix(store: Storage, prefix: string): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(prefix)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k);
    }
  } catch {
    // ignore
  }
}

function isNotExpired(expiresAt: unknown): expiresAt is number {
  return typeof expiresAt === 'number' && Number.isFinite(expiresAt) && Date.now() <= expiresAt;
}

export function getSavedName(): string {
  const raw = safeGet(localStorage, NAME_KEY);
  if (!raw) return '';
  try {
    const parsed = JSON.parse(raw) as { name?: unknown; expiresAt?: unknown };
    if (typeof parsed?.name === 'string' && isNotExpired(parsed.expiresAt)) {
      return parsed.name;
    }
  } catch {
    // Legacy plain-string value without TTL — expire it cleanly
  }
  safeRemove(localStorage, NAME_KEY);
  return '';
}

export function setSavedName(name: string, expiresAt = Date.now() + CLIENT_SESSION_TTL_MS): void {
  if (name) {
    safeSet(localStorage, NAME_KEY, JSON.stringify({ name, expiresAt }));
  } else {
    safeRemove(localStorage, NAME_KEY);
  }
}

export function getRoomIdentity(code: RoomCode): RoomIdentity | null {
  const raw = safeGet(localStorage, `ml:room:${code}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<RoomIdentity>;
    if (
      typeof parsed.participantId === 'string' &&
      typeof parsed.token === 'string' &&
      typeof parsed.name === 'string' &&
      isNotExpired(parsed.expiresAt)
    ) {
      return {
        participantId: parsed.participantId,
        token: parsed.token,
        name: parsed.name,
        expiresAt: parsed.expiresAt,
      };
    }
  } catch {
    // fall through to clear
  }
  clearRoomIdentity(code);
  return null;
}

export function setRoomIdentity(code: RoomCode, identity: RoomIdentity): RoomIdentity {
  const expiresAt = isNotExpired(identity.expiresAt)
    ? identity.expiresAt
    : Date.now() + CLIENT_SESSION_TTL_MS;
  const stored: RoomIdentity = {
    participantId: identity.participantId,
    token: identity.token,
    name: identity.name,
    expiresAt,
  };
  safeSet(localStorage, `ml:room:${code}`, JSON.stringify(stored));
  setSavedName(stored.name, expiresAt);
  return stored;
}

export function clearRoomIdentity(code: RoomCode, options?: { clearName?: boolean }): void {
  safeRemove(localStorage, `ml:room:${code}`);
  safeRemoveByPrefix(localStorage, `ml:sub:${code}:`);
  safeRemoveByPrefix(sessionStorage, `ml:draft:wc:${code}:`);
  if (options?.clearName !== false) {
    safeRemove(localStorage, NAME_KEY);
  }
}

export function getLocalSlideSubmission(code: RoomCode, slideId: SlideId): LocalSlideSubmission | null {
  const raw = safeGet(localStorage, `ml:sub:${code}:${slideId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalSlideSubmission>;
    if (typeof parsed.count === 'number' && isNotExpired(parsed.expiresAt)) {
      return {
        count: parsed.count,
        lastAnswerText: typeof parsed.lastAnswerText === 'string' ? parsed.lastAnswerText : undefined,
        choiceIds: Array.isArray(parsed.choiceIds) ? parsed.choiceIds : undefined,
        expiresAt: parsed.expiresAt,
      };
    }
  } catch {
    // fall through to remove
  }
  safeRemove(localStorage, `ml:sub:${code}:${slideId}`);
  return null;
}

export function setLocalSlideSubmission(
  code: RoomCode,
  slideId: SlideId,
  value: LocalSlideSubmission,
): void {
  const room = getRoomIdentity(code);
  const expiresAt = isNotExpired(value.expiresAt)
    ? value.expiresAt
    : room?.expiresAt ?? Date.now() + CLIENT_SESSION_TTL_MS;
  safeSet(
    localStorage,
    `ml:sub:${code}:${slideId}`,
    JSON.stringify({
      count: value.count,
      lastAnswerText: value.lastAnswerText,
      choiceIds: value.choiceIds,
      expiresAt,
    }),
  );
}

export function getWordDraft(code: RoomCode, slideId: SlideId): string[] | null {
  const raw = safeGet(sessionStorage, `ml:draft:wc:${code}:${slideId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { words?: unknown; expiresAt?: unknown };
    if (parsed && Array.isArray(parsed.words) && isNotExpired(parsed.expiresAt)) {
      return parsed.words.map(String);
    }
  } catch {
    // fall through to remove
  }
  safeRemove(sessionStorage, `ml:draft:wc:${code}:${slideId}`);
  return null;
}

export function setWordDraft(code: RoomCode, slideId: SlideId, words: string[]): void {
  const room = getRoomIdentity(code);
  const expiresAt = room?.expiresAt ?? Date.now() + CLIENT_SESSION_TTL_MS;
  safeSet(sessionStorage, `ml:draft:wc:${code}:${slideId}`, JSON.stringify({ words, expiresAt }));
}

export function clearWordDraft(code: RoomCode, slideId: SlideId): void {
  safeRemove(sessionStorage, `ml:draft:wc:${code}:${slideId}`);
}

export function getBaseUrlOverride(): string {
  return safeGet(localStorage, BASE_URL_KEY) ?? '';
}

export function setBaseUrlOverride(url: string): void {
  const cleaned = url.trim().replace(/\/+$/, '');
  if (cleaned) {
    safeSet(localStorage, BASE_URL_KEY, cleaned);
  } else {
    safeRemove(localStorage, BASE_URL_KEY);
  }
}

export function getShortcutsDisabled(): boolean {
  return safeGet(localStorage, SHORTCUTS_DISABLED_KEY) === '1';
}

export function setShortcutsDisabled(disabled: boolean): void {
  if (disabled) {
    safeSet(localStorage, SHORTCUTS_DISABLED_KEY, '1');
  } else {
    safeRemove(localStorage, SHORTCUTS_DISABLED_KEY);
  }
}

const VALID_SLIDE_TYPES: SlideType[] = [
  'wordcloud',
  'multiple_choice',
  'open_ended',
  'qa',
  'pin_on_image',
  'select_answer',
  'type_answer',
  'leaderboard',
];

export function getLastSlideType(): SlideType {
  const v = safeGet(localStorage, LAST_SLIDE_TYPE_KEY);
  return VALID_SLIDE_TYPES.includes(v as SlideType) ? (v as SlideType) : 'wordcloud';
}

export function setLastSlideType(type: SlideType): void {
  safeSet(localStorage, LAST_SLIDE_TYPE_KEY, type);
}
