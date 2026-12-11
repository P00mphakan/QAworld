import os from 'node:os';
import type { JoinUrlCandidate } from '../shared/types.js';

const VIRTUAL_IFACE_RE =
  /^(lo\d*|docker\d*|br-|veth|vmnet|vboxnet|utun|awdl|llw|bridge|tailscale|zt|vEthernet|tun|tap|wg)/i;
const PREFERRED_IFACE_RE = /^(en\d+|eth\d+|wlan\d+|wi-?fi)/i;

function ipRank(ip: string, iface: string): number {
  let rangeScore = 50;
  if (ip.startsWith('10.')) {
    rangeScore = 10;
  } else if (ip.startsWith('192.168.')) {
    rangeScore = 20;
  } else if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    if (second >= 16 && second <= 31) rangeScore = 30;
  } else if (ip.startsWith('169.254.')) {
    rangeScore = 90;
  }
  const ifaceBonus = PREFERRED_IFACE_RE.test(iface) ? 0 : 5;
  return rangeScore + ifaceBonus;
}

export interface LanDetectionResult {
  preferredBaseUrl: string | null;
  candidates: JoinUrlCandidate[];
}

/**
 * Detects private LAN IPv4 interfaces suitable for phones scanning the QR code.
 * Excludes loopback and virtual/tunnel adapters.
 */
export function detectLanInfo(port: number): LanDetectionResult {
  const publicOverride = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '');
  if (process.env.VERCEL) {
    const vercelUrl = process.env.VERCEL_URL?.trim();
    const preferredBaseUrl =
      publicOverride || (vercelUrl ? `https://${vercelUrl}` : null);
    return { preferredBaseUrl, candidates: [] };
  }

  const nets = os.networkInterfaces();
  const entries: Array<JoinUrlCandidate & { rank: number }> = [];

  for (const [iface, addrs] of Object.entries(nets)) {
    if (!addrs || VIRTUAL_IFACE_RE.test(iface)) continue;
    for (const info of addrs) {
      const isV4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isV4 || info.internal) continue;
      if (!info.address || info.address.startsWith('127.')) continue;
      const url = `http://${info.address}:${port}`;
      entries.push({
        iface,
        address: info.address,
        url,
        rank: ipRank(info.address, iface),
      });
    }
  }

  entries.sort((a, b) => a.rank - b.rank || a.iface.localeCompare(b.iface));

  const candidates: JoinUrlCandidate[] = entries.map(({ iface, address, url }) => ({
    iface,
    address,
    url,
  }));

  const preferredBaseUrl = publicOverride || candidates[0]?.url || null;
  return { preferredBaseUrl, candidates };
}
