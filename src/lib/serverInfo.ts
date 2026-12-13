import type { RoomCode, ServerInfoResponse } from '../../shared/types.js';
import { getBaseUrlOverride } from './storage.js';

export function isLoopbackHost(hostname: string = window.location.hostname): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    hostname.startsWith('127.')
  );
}

/**
 * Normalizes a base URL string by stripping trailing slashes.
 */
export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

/**
 * Replaces the port in a candidate URL with window.location.port when running Vite dev (:5173)
 * vs production (:3000) so phones on the LAN reach the active frontend port.
 */
export function alignUrlPort(candidateUrl: string): string {
  try {
    const parsed = new URL(candidateUrl);
    if (window.location.port) {
      parsed.port = window.location.port;
    }
    return parsed.origin;
  } catch {
    return normalizeBaseUrl(candidateUrl);
  }
}

export function isVercelHost(hostname: string = window.location.hostname): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'vercel.app' || lower.endsWith('.vercel.app');
}

/**
 * Computes the effective join base URL:
 * 1. Presenter's localStorage override if set (ignored on custom production domains if it points to *.vercel.app)
 * 2. If not loopback (e.g. production domain or already opened via LAN IP), use location.origin
 * 3. Else use server-detected preferredBaseUrl aligned to location.port (handles Vite :5173 vs Node :3000)
 * 4. Fallback to location.origin
 */
export function resolveJoinBaseUrl(serverInfo: ServerInfoResponse | null): string {
  const override = getBaseUrlOverride();
  if (override) {
    const normalized = normalizeBaseUrl(override);
    const onCustomDomain = !isLoopbackHost() && !isVercelHost();
    let ignoreOverride = false;
    if (onCustomDomain) {
      try {
        const parsed = new URL(normalized);
        if (isVercelHost(parsed.hostname)) {
          ignoreOverride = true;
        }
      } catch {
        // Keep normalized fallback below if unparseable
      }
    }
    if (!ignoreOverride) {
      return normalized;
    }
  }

  if (!isLoopbackHost()) {
    return window.location.origin;
  }

  if (serverInfo?.preferredBaseUrl) {
    return alignUrlPort(serverInfo.preferredBaseUrl);
  }

  if (serverInfo?.candidates && serverInfo.candidates.length > 0) {
    return alignUrlPort(serverInfo.candidates[0]!.url);
  }

  return window.location.origin;
}

export function buildJoinUrl(baseUrl: string, code: RoomCode): string {
  return `${normalizeBaseUrl(baseUrl)}/join/${code}`;
}

export function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//i, '');
}

export function isLocalOnlyUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return isLoopbackHost(parsed.hostname);
  } catch {
    return false;
  }
}
