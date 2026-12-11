import type { OptionId, ParticipantId, RoomCode, SlideId, SlideType } from '../../shared/types.js';

const NAME_KEY = 'mentilive.name';
const BASE_URL_KEY = 'mentilive.baseUrl';
const SHORTCUTS_DISABLED_KEY = 'mentilive.shortcutsDisabled';
const LAST_SLIDE_TYPE_KEY = 'mentilive.lastSlideType';

export interface RoomIdentity {
  participantId: ParticipantId;
  token: string;
  name: string;
}

export interface LocalSlideSubmission {
  count: number;
  lastAnswerText?: string;
  choiceIds?: OptionId[];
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

export function getSavedName(): string {
  return safeGet(localStorage, NAME_KEY) ?? '';
}

export function setSavedName(name: string): void {
  if (name) {
    safeSet(localStorage, NAME_KEY, name);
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
      typeof parsed.name === 'string'
    ) {
      return {
        participantId: parsed.participantId,
        token: parsed.token,
        name: parsed.name,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setRoomIdentity(code: RoomCode, identity: RoomIdentity): void {
  safeSet(localStorage, `ml:room:${code}`, JSON.stringify(identity));
  setSavedName(identity.name);
}

export function clearRoomIdentity(code: RoomCode): void {
  safeRemove(localStorage, `ml:room:${code}`);
}

export function getLocalSlideSubmission(code: RoomCode, slideId: SlideId): LocalSlideSubmission | null {
  const raw = safeGet(localStorage, `ml:sub:${code}:${slideId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<LocalSlideSubmission>;
    if (typeof parsed.count === 'number') {
      return {
        count: parsed.count,
        lastAnswerText: typeof parsed.lastAnswerText === 'string' ? parsed.lastAnswerText : undefined,
        choiceIds: Array.isArray(parsed.choiceIds) ? parsed.choiceIds : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setLocalSlideSubmission(
  code: RoomCode,
  slideId: SlideId,
  value: LocalSlideSubmission,
): void {
  safeSet(localStorage, `ml:sub:${code}:${slideId}`, JSON.stringify(value));
}

export function getWordDraft(code: RoomCode, slideId: SlideId): string[] | null {
  const raw = safeGet(sessionStorage, `ml:draft:wc:${code}:${slideId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : null;
  } catch {
    return null;
  }
}

export function setWordDraft(code: RoomCode, slideId: SlideId, words: string[]): void {
  safeSet(sessionStorage, `ml:draft:wc:${code}:${slideId}`, JSON.stringify(words));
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
