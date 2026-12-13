import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DeckId, ParticipantId, SessionId, UserId } from '../shared/types.js';

let cachedSecret: string | null = null;
let warnedFallbackSecret = false;

function resolveDataDir(): string {
  return process.env.DATA_DIR?.trim() || path.resolve(process.cwd(), 'data');
}

function deriveFallbackSecret(): string {
  const seed = process.env.VERCEL_PROJECT_ID || 'mentilive-vercel-secret';
  return crypto
    .createHash('sha256')
    .update(`mentilive-hmac:${seed}`)
    .digest('base64url');
}

/**
 * Resolves the HMAC secret:
 * 1. `process.env.MENTI_SECRET` (required to be >=32 chars in production; fail-closed if `REQUIRE_MENTI_SECRET=true`)
 * 2. Local `DATA_DIR/secret.json` (created with 0600 when writable)
 * 3. Deterministic runtime fallback derived from VERCEL_PROJECT_ID / constant (with loud warning on Vercel)
 */
export function getHmacSecret(): string {
  if (cachedSecret) return cachedSecret;

  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const envSecret = process.env.MENTI_SECRET?.trim();
  if (envSecret) {
    if (isProd && envSecret.length < 32) {
      throw new Error(
        '[SECURITY] MENTI_SECRET must be at least 32 characters in production',
      );
    }
    cachedSecret = envSecret;
    return cachedSecret;
  }

  if (process.env.REQUIRE_MENTI_SECRET === 'true') {
    throw new Error(
      '[SECURITY] MENTI_SECRET is required when REQUIRE_MENTI_SECRET=true',
    );
  }

  if (!process.env.VERCEL) {
    const secretFile = path.join(resolveDataDir(), 'secret.json');
    try {
      if (fs.existsSync(secretFile)) {
        const raw = fs.readFileSync(secretFile, 'utf8');
        const parsed = JSON.parse(raw) as { hmacSecret?: unknown };
        if (typeof parsed.hmacSecret === 'string' && parsed.hmacSecret.length >= 16) {
          cachedSecret = parsed.hmacSecret;
          return cachedSecret;
        }
      }
      const generated = crypto.randomBytes(32).toString('base64url');
      fs.mkdirSync(path.dirname(secretFile), { recursive: true });
      fs.writeFileSync(
        secretFile,
        JSON.stringify({ hmacSecret: generated }, null, 2) + '\n',
        { mode: 0o600 },
      );
      cachedSecret = generated;
      return cachedSecret;
    } catch {
      // Read-only filesystem or permission issue: fall back safely without crashing.
    }
  } else if (!warnedFallbackSecret) {
    warnedFallbackSecret = true;
    console.error(
      '[SECURITY] MENTI_SECRET is not set on Vercel; falling back to deterministic secret. Configure a >=32-char MENTI_SECRET and REQUIRE_MENTI_SECRET=true before production launch.',
    );
  }

  cachedSecret = deriveFallbackSecret();
  return cachedSecret;
}

function hmacSign(payload: string): string {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(payload)
    .digest('base64url');
}

function safeEqualText(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

/** Participant session token TTL: 30 minutes */
export const PARTICIPANT_TOKEN_TTL_MS = 30 * 60 * 1000;

/**
 * Issues a stateless participant token: `<pid>.<iat>.<sig>` or `<pid>.<sig>`.
 * Spec includes `(pid, deckId, sessionId, iat)`.
 */
export function signParticipantToken(
  pid: ParticipantId,
  deckId: DeckId,
  sessionId: SessionId,
  iat = Date.now(),
): string {
  const sig = hmacSign(`p|${pid}|${deckId}|${sessionId}|${iat}`);
  return `${pid}.${iat}.${sig}`;
}

export type VerifyParticipantResult =
  | { valid: true; pid: ParticipantId; iat: number }
  | { valid: false; reason: 'TOKEN_INVALID' | 'SESSION_RESET'; pid?: ParticipantId };

export function verifyParticipantToken(
  token: string,
  deckId: DeckId,
  currentSessionId: SessionId,
  allSessionIds: readonly SessionId[] = [],
): VerifyParticipantResult {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  const [pid, iatStr, sig] = parts as [string, string, string];
  if (!pid || !iatStr || !sig) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  const iat = Number(iatStr);
  if (!Number.isFinite(iat) || iat <= 0) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }
  if (Date.now() - iat > PARTICIPANT_TOKEN_TTL_MS) {
    return { valid: false, reason: 'TOKEN_INVALID' };
  }

  const expectedCurrent = hmacSign(`p|${pid}|${deckId}|${currentSessionId}|${iat}`);
  if (safeEqualText(sig, expectedCurrent)) {
    return { valid: true, pid, iat };
  }

  for (const sid of allSessionIds) {
    if (sid === currentSessionId) continue;
    const expectedOld = hmacSign(`p|${pid}|${deckId}|${sid}|${iat}`);
    if (safeEqualText(sig, expectedOld)) {
      return { valid: false, reason: 'SESSION_RESET', pid };
    }
  }

  return { valid: false, reason: 'TOKEN_INVALID' };
}

export const ADMIN_COOKIE_NAME = 'ml_admin';
export const ADMIN_COOKIE_TTL_S = 12 * 60 * 60; // 12 hours

function pinDigest(pin: string): string {
  return crypto.createHash('sha256').update(pin).digest('base64url').slice(0, 16);
}

export function verifyAdminPin(candidate: string, expectedPin: string): boolean {
  const ha = crypto.createHash('sha256').update(candidate).digest();
  const hb = crypto.createHash('sha256').update(expectedPin).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function signAdminCookie(pin: string, ttlSeconds = ADMIN_COOKIE_TTL_S): string {
  const exp = Date.now() + ttlSeconds * 1000;
  const nonce = crypto.randomBytes(8).toString('base64url');
  const sig = hmacSign(`admin|${exp}|${nonce}|${pinDigest(pin)}`);
  return `${exp}.${nonce}.${sig}`;
}

export function verifyAdminCookie(cookieValue: string | undefined, expectedPin: string): boolean {
  if (!cookieValue || typeof cookieValue !== 'string') return false;
  const parts = cookieValue.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts as [string, string, string];
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() >= exp || !nonce || !sig) {
    return false;
  }
  const expectedSig = hmacSign(`admin|${exp}|${nonce}|${pinDigest(expectedPin)}`);
  return safeEqualText(sig, expectedSig);
}

// ───────────────────────────── User Accounts & Session Cookie ─────────────────────────────
export const USER_COOKIE_NAME = 'dl_user';
export const USER_COOKIE_TTL_S = 7 * 24 * 60 * 60; // 7 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const idx = storedHash.indexOf(':');
  if (idx <= 0) return false;
  const salt = storedHash.slice(0, idx);
  const expectedHex = storedHash.slice(idx + 1);
  if (!salt || expectedHex.length !== 128) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function signUserCookie(
  uid: UserId,
  ttlSeconds = USER_COOKIE_TTL_S,
  iat = Date.now(),
): string {
  const exp = iat + ttlSeconds * 1000;
  const payload = Buffer.from(JSON.stringify({ uid, iat, exp }), 'utf8').toString('base64url');
  const sig = hmacSign(`user|${payload}`);
  return `${payload}.${sig}`;
}

export function verifyUserCookie(
  cookieValue: string | undefined,
): { valid: true; uid: UserId; iat: number } | { valid: false } {
  if (!cookieValue || typeof cookieValue !== 'string') {
    return { valid: false };
  }
  const dot = cookieValue.indexOf('.');
  if (dot <= 0) return { valid: false };
  const payload = cookieValue.slice(0, dot);
  const sig = cookieValue.slice(dot + 1);
  if (!payload || !sig) return { valid: false };
  const expectedSig = hmacSign(`user|${payload}`);
  if (!safeEqualText(sig, expectedSig)) return { valid: false };

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: unknown;
      iat?: unknown;
      exp?: unknown;
    };
    if (
      typeof parsed.uid === 'string' &&
      parsed.uid.length > 0 &&
      typeof parsed.exp === 'number' &&
      Date.now() < parsed.exp
    ) {
      const iat = typeof parsed.iat === 'number' && Number.isFinite(parsed.iat) ? parsed.iat : 0;
      return { valid: true, uid: parsed.uid, iat };
    }
  } catch {
    return { valid: false };
  }
  return { valid: false };
}
