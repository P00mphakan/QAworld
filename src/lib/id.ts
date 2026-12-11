/**
 * UUID v4 generator safe in insecure HTTP LAN contexts (where crypto.randomUUID is unavailable).
 */
export function uuidv4(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  // RFC 4122 v4 bits
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  let out = '';
  for (let i = 0; i < 16; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
    if (i === 3 || i === 5 || i === 7 || i === 9) {
      out += '-';
    }
  }
  return out;
}

/** Short 8-char random ID for option IDs etc. */
export function shortId(): string {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}
