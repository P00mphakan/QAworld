/**
 * 6-digit room code parsing & formatting.
 * Handles spaces, dashes, invisible chars and Thai digits (๐-๙).
 */

import { LIMITS } from './constants.js';
import { thaiDigitsToAscii } from './normalize.js';
import type { RoomCode } from './types.js';

const SIX_DIGITS_RE = new RegExp(`^\\d{${LIMITS.roomCodeLength}}$`);

/** Parses user input ("123 456", "๑๒๓-๔๕๖", URL ending in /123456) into a 6-digit RoomCode or null. */
export function parseRoomCode(raw: string): RoomCode | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  // If user pasted a join URL, extract the last path segment
  const candidate = trimmed.includes('/') ? (trimmed.split('/').filter(Boolean).pop() ?? '') : trimmed;
  const ascii = thaiDigitsToAscii(candidate);
  const digits = ascii.replace(/[\s\-\u200B-\u200D\uFEFF]+/g, '');
  return SIX_DIGITS_RE.test(digits) ? digits : null;
}

/** Formats "123456" as "123 456" for display on the presentation stage & editor chip. */
export function formatRoomCode(code: RoomCode): string {
  const clean = parseRoomCode(code);
  if (!clean) return code;
  return `${clean.slice(0, 3)} ${clean.slice(3)}`;
}

/** Generates a random 6-digit room code using Web Crypto (isomorphic). */
export function generateRoomCode(existingCodes?: ReadonlySet<string>): RoomCode {
  const buf = new Uint32Array(1);
  for (let attempt = 0; attempt < 50; attempt++) {
    globalThis.crypto.getRandomValues(buf);
    const num = (buf[0]! % 900_000) + 100_000; // 100000..999999 (avoid leading 0 confusion)
    const code = String(num);
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  // Fallback: include 000000..999999
  for (let attempt = 0; attempt < 100; attempt++) {
    globalThis.crypto.getRandomValues(buf);
    const code = String(buf[0]! % 1_000_000).padStart(LIMITS.roomCodeLength, '0');
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error('Unable to allocate a unique room code');
}
