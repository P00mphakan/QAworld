import dns from 'node:dns/promises';

interface CacheEntry {
  valid: boolean;
  exp: number;
}

const DOMAIN_CACHE = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DNS_TIMEOUT_MS = 2500;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(Object.assign(new Error('DNS_TIMEOUT'), { code: 'ETIMEOUT' })), ms);
    promise.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (err) => {
        clearTimeout(id);
        reject(err);
      },
    );
  });
}

function isDefinitiveNotFound(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return (
    code === 'ENOTFOUND' ||
    code === 'ENODATA' ||
    code === 'NODATA' ||
    code === 'NXDOMAIN' ||
    code === 'NOTFOUND'
  );
}

/**
 * Verifies that an email's domain has a real mail server (MX record, or RFC 5321 A/AAAA fallback).
 * Supports ALL valid mail servers worldwide (Gmail, Outlook, .ac.th, .co.th, corporate/university servers).
 * Rejects definitively non-existent / typo domains, while failing open on transient DNS timeouts.
 */
export async function verifyEmailDomainExists(
  email: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const atIdx = email.lastIndexOf('@');
  if (atIdx < 1) {
    return { ok: false, message: 'รูปแบบอีเมลไม่ถูกต้อง' };
  }
  const domain = email.slice(atIdx + 1).trim().toLowerCase();
  if (!domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return { ok: false, message: 'รูปแบบโดเมนอีเมลไม่ถูกต้อง' };
  }

  // Allow synthetic test domains only in non-Vercel local tests
  if (!process.env.VERCEL && (domain.endsWith('.test') || domain === 'example.com' || domain.endsWith('.example'))) {
    return { ok: true };
  }

  const cached = DOMAIN_CACHE.get(domain);
  if (cached && Date.now() < cached.exp) {
    return cached.valid
      ? { ok: true }
      : { ok: false, message: 'ไม่พบเซิร์ฟเวอร์อีเมลของโดเมนนี้ กรุณาตรวจสอบการสะกดอีเมลอีกครั้ง' };
  }

  const saveCache = (valid: boolean) => {
    if (DOMAIN_CACHE.size >= 1000) DOMAIN_CACHE.clear();
    DOMAIN_CACHE.set(domain, { valid, exp: Date.now() + CACHE_TTL_MS });
  };

  try {
    const mx = await withTimeout(dns.resolveMx(domain), DNS_TIMEOUT_MS);
    if (Array.isArray(mx) && mx.length > 0 && mx.some((r) => Boolean(r.exchange))) {
      saveCache(true);
      return { ok: true };
    }
  } catch (err) {
    if (!isDefinitiveNotFound(err)) {
      // Transient DNS timeout / SERVFAIL — fail open so legitimate users aren't blocked
      return { ok: true };
    }
  }

  // RFC 5321 fallback: mail servers without explicit MX may accept mail on A / AAAA
  try {
    const a = await withTimeout(dns.resolve4(domain), DNS_TIMEOUT_MS);
    if (Array.isArray(a) && a.length > 0) {
      saveCache(true);
      return { ok: true };
    }
  } catch (err) {
    if (!isDefinitiveNotFound(err)) {
      return { ok: true };
    }
  }

  try {
    const aaaa = await withTimeout(dns.resolve6(domain), DNS_TIMEOUT_MS);
    if (Array.isArray(aaaa) && aaaa.length > 0) {
      saveCache(true);
      return { ok: true };
    }
  } catch (err) {
    if (!isDefinitiveNotFound(err)) {
      return { ok: true };
    }
  }

  saveCache(false);
  return {
    ok: false,
    message: 'ไม่พบเซิร์ฟเวอร์อีเมลของโดเมนนี้ กรุณาตรวจสอบการสะกดอีเมลอีกครั้ง',
  };
}
