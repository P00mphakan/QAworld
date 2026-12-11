/**
 * Thai & English text normalization + grapheme counting.
 * Spec: docs/ARCHITECTURE.md §11.
 *
 * CRITICAL: Never use NFKC/NFKD on Thai text — U+0E33 SARA AM (ำ) has a
 * compatibility decomposition to NIKHAHIT + SARA AA (ํา), which corrupts Thai.
 */

import { LIMITS } from './constants.js';
import type { ErrorCode, WordEntry } from './types.js';

const graphemeSegmenter = new Intl.Segmenter('th', { granularity: 'grapheme' });

// Invisible/control/bidi characters stripped before normalization
const INVISIBLE_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
// Fullwidth ASCII !..~ (FF01..FF5E) -> 0021..007E
const FULLWIDTH_ASCII_RE = /[\uFF01-\uFF5E]/g;
// Tone/thanthakhat (\u0E48-\u0E4C) accidentally typed BEFORE an above/below vowel (\u0E31, \u0E34-\u0E3A)
const THAI_TONE_BEFORE_VOWEL_RE = /([\u0E48-\u0E4C])([\u0E31\u0E34-\u0E3A])/g;
// Repeated identical Thai combining vowel/diacritic
const THAI_REPEATED_MARK_RE = /([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E])\1+/g;
// Orphan combining mark at the very start of a string
const THAI_LEADING_MARK_RE = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+/;
// Inter-Thai-character space (e.g. "ขอบ คุณ" -> "ขอบคุณ")
const THAI_INNER_SPACE_RE = /(?<=[\u0E01-\u0E5B]) (?=[\u0E01-\u0E5B])/g;
// Leading/trailing Unicode punctuation only (preserves symbols & emoji like 🦷)
const EDGE_PUNCTUATION_RE = /^[\p{P}]+|[\p{P}]+$/gu;

/** Counts visual grapheme clusters (consonant + stacked Thai marks = 1). */
export function graphemeLength(text: string): number {
  let count = 0;
  for (const _ of graphemeSegmenter.segment(text)) {
    count += 1;
  }
  return count;
}

/** Converts Thai digits ๐-๙ to ASCII 0-9. */
export function thaiDigitsToAscii(text: string): string {
  return text.replace(/[\u0E50-\u0E59]/g, (ch) => String(ch.charCodeAt(0) - 0x0E50));
}

/**
 * Repairs common Thai mobile-keyboard / paste artifacts without touching valid text.
 */
function repairThai(input: string): string {
  // NIKHAHIT + SARA AA -> SARA AM, and double SARA E -> SARA AE
  let s = input.replace(/\u0E4D\u0E32/g, '\u0E33').replace(/\u0E40\u0E40/g, '\u0E41');
  // Reorder tone mark placed before vowel (up to 3 passes until stable)
  for (let i = 0; i < 3; i++) {
    const next = s.replace(THAI_TONE_BEFORE_VOWEL_RE, '$2$1');
    if (next === s) break;
    s = next;
  }
  s = s.replace(THAI_REPEATED_MARK_RE, '$1');
  s = s.replace(THAI_LEADING_MARK_RE, '');
  return s;
}

export type NormalizeOutcome =
  | { ok: true; text: string; graphemes: number }
  | { ok: false; code: Extract<ErrorCode, 'TEXT_EMPTY' | 'TEXT_TOO_LONG'> };

/**
 * Display normalization (docs/ARCHITECTURE.md §11.1).
 * Safe for Thai + English + emoji; enforces grapheme limit.
 */
export function normalizeText(raw: string, maxGraphemes: number = LIMITS.wcMaxWordLength): NormalizeOutcome {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'TEXT_EMPTY' };
  }
  if (raw.length > LIMITS.rawTextMaxUtf16) {
    // Allow longer raw strings only when caller passed a higher maxGraphemes (e.g. description)
    const rawCap = Math.max(LIMITS.rawTextMaxUtf16, maxGraphemes * 6);
    if (raw.length > rawCap) {
      return { ok: false, code: 'TEXT_TOO_LONG' };
    }
  }

  let s = raw.normalize('NFC');
  s = s.replace(INVISIBLE_RE, '');
  s = s
    .replace(FULLWIDTH_ASCII_RE, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/\u3000/g, ' ');
  s = repairThai(s);
  s = s.replace(/[\s\u00A0]+/g, ' ').trim();
  s = s.normalize('NFC');

  if (!s) {
    return { ok: false, code: 'TEXT_EMPTY' };
  }
  const graphemes = graphemeLength(s);
  if (graphemes > maxGraphemes) {
    return { ok: false, code: 'TEXT_TOO_LONG' };
  }
  return { ok: true, text: s, graphemes };
}

/**
 * Grouping key for Word Cloud entries & search (docs/ARCHITECTURE.md §11.2).
 * Expects display-normalized text from `normalizeText`.
 */
export function wordKey(normalizedText: string): string {
  let k = normalizedText.toLowerCase();
  k = thaiDigitsToAscii(k);
  k = k.replace(THAI_INNER_SPACE_RE, '');
  const stripped = k.replace(EDGE_PUNCTUATION_RE, '').trim();
  return stripped || k;
}

/** Normalizes a Word Cloud submission entry into `{ text, key }` or an error code. */
export function normalizeWordEntry(
  raw: string,
  maxGraphemes: number = LIMITS.wcMaxWordLength,
): { ok: true; entry: WordEntry } | { ok: false; code: Extract<ErrorCode, 'TEXT_EMPTY' | 'TEXT_TOO_LONG'> } {
  const res = normalizeText(raw, maxGraphemes);
  if (!res.ok) return res;
  const key = wordKey(res.text);
  if (!key) {
    return { ok: false, code: 'TEXT_EMPTY' };
  }
  return { ok: true, entry: { text: res.text, key } };
}

/** Normalizes a participant display name (1..24 graphemes). */
export function normalizeName(
  raw: string,
): { ok: true; name: string; graphemes: number } | { ok: false; code: 'NAME_INVALID' } {
  const res = normalizeText(raw, LIMITS.nameMax);
  if (!res.ok) {
    return { ok: false, code: 'NAME_INVALID' };
  }
  return { ok: true, name: res.text, graphemes: res.graphemes };
}
