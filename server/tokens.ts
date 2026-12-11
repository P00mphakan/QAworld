import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DeckId, ParticipantId, SessionId } from '../shared/types.js';

let cachedSecret: string | null = null;

function resolveDataDir(): string {
  return process.env.DATA_DIR?.trim() || path.resolve(process.cwd(), 'data');
}

function deriveFallbackSecret(): string {
  const seed =
    process.env.VERCEL_PROJECT_ID ||
    process.env.VERCEL_URL ||
    'mentilive-vercel-secret';
  return crypto
    .createHash('sha256')
    .update(`mentilive-hmac:${seed}`)
    .digest('base64url');
}

/**
 * Resolves the HMAC secret:
 * 1. `process.env.MENTI_SECRET`
 * 2. Local `DATA_DIR/secret.json` (created with 0600 when writable)
 * 3. Deterministic runtime fallback derived from VERCEL_PROJECT_ID / VERCEL_URL / constant
 */
export function getHmacSecret(): string {
  if (cachedSecret) return cachedSecret;

  const envSecret = process.env.MENTI_SECRET?.trim();
  if (envSecret) {
    cachedSecret = envSecret;
    return cachedSecret;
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
  }

  cachedSecret = deriveFallbackSecret();
  return cachedSecret;
}

function hmacSign(payload: string): string {
  return crypto
    .createHmac('sha256', getHmacSecret())
    .update(payload)
    .digest('base64url')
    .slice(0, 22);
}

function safeEqualText(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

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
