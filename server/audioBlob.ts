import fs from 'node:fs/promises';
import path from 'node:path';
import { del, put } from '@vercel/blob';
import { LIMITS } from '../shared/constants.js';
import type { UserCustomAudio, UserId } from '../shared/types.js';
import { AppError } from './errors.js';

const ALLOWED_AUDIO_MIME_TO_EXT: Record<string, string> = {
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/wave': 'wav',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/webm': 'webm',
};

const LOCAL_AUDIO_DIR = path.resolve(process.cwd(), 'data', 'audio');
const LOCAL_AUDIO_URL_PREFIX = '/api/audio/local/';
const SAFE_LOCAL_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(mp3|ogg|wav|m4a|aac|webm)$/;

export function isBlobStorageConfigured(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export function normalizeAudioMime(raw: string | undefined): { mime: string; ext: string } | null {
  if (!raw) return null;
  const base = raw.split(';')[0]?.trim().toLowerCase() ?? '';
  const ext = ALLOWED_AUDIO_MIME_TO_EXT[base];
  if (!ext) return null;
  const canonicalMime = base === 'audio/mp3' ? 'audio/mpeg' : base;
  return { mime: canonicalMime, ext };
}

export function sanitizeAudioFileName(raw: string | undefined, fallbackExt: string): string {
  const trimmed = (raw ?? '').trim().replace(/[\r\n\t/\\]/g, '');
  if (!trimmed) return `custom-bgm.${fallbackExt}`;
  return trimmed.slice(0, 120);
}

export async function saveUserCustomAudio(params: {
  userId: UserId;
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  previousUrl?: string | null;
}): Promise<UserCustomAudio> {
  const { userId, buffer, mimeType, fileName, previousUrl } = params;

  if (!buffer || buffer.length === 0) {
    throw new AppError('VALIDATION_FAILED', 'ไฟล์เสียงว่างเปล่า', { field: 'audio' });
  }
  if (buffer.length > LIMITS.customAudioMaxBytes) {
    throw new AppError('PAYLOAD_TOO_LARGE', 'ขนาดไฟล์เสียงต้องไม่เกิน 4 MB', { field: 'audio' });
  }

  const normalized = normalizeAudioMime(mimeType);
  if (!normalized) {
    throw new AppError(
      'VALIDATION_FAILED',
      'รองรับเฉพาะไฟล์เสียง MP3, M4A, AAC, OGG, WAV หรือ WebM เท่านั้น',
      { field: 'audio' },
    );
  }

  const safeName = sanitizeAudioFileName(fileName, normalized.ext);
  const safeUid = userId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'user';
  const uploadedAt = Date.now();

  if (isBlobStorageConfigured()) {
    const pathname = `bgm/${safeUid}-${uploadedAt}.${normalized.ext}`;
    const blob = await put(pathname, buffer, {
      access: 'public',
      contentType: normalized.mime,
      addRandomSuffix: true,
    });

    if (previousUrl && previousUrl !== blob.url) {
      await deleteUserCustomAudioAsset(previousUrl).catch(() => {});
    }

    return {
      url: blob.url,
      fileName: safeName,
      mimeType: normalized.mime,
      sizeBytes: buffer.length,
      uploadedAt,
    };
  }

  if (process.env.VERCEL === '1') {
    throw new AppError(
      'BAD_REQUEST',
      'ยังไม่ได้เชื่อมต่อ Vercel Blob Storage (BLOB_READ_WRITE_TOKEN) ในโปรเจกต์ Vercel — กรุณาเปิด Storage > Blob ใน Vercel Dashboard แล้ว redeploy',
    );
  }

  // Local Node.js dev fallback: store under data/audio/
  await fs.mkdir(LOCAL_AUDIO_DIR, { recursive: true });
  const localFile = `${safeUid}-${uploadedAt}.${normalized.ext}`;
  await fs.writeFile(path.join(LOCAL_AUDIO_DIR, localFile), buffer);

  if (previousUrl) {
    await deleteUserCustomAudioAsset(previousUrl).catch(() => {});
  }

  return {
    url: `${LOCAL_AUDIO_URL_PREFIX}${localFile}`,
    fileName: safeName,
    mimeType: normalized.mime,
    sizeBytes: buffer.length,
    uploadedAt,
  };
}

export async function deleteUserCustomAudioAsset(url: string | null | undefined): Promise<void> {
  if (!url) return;
  if (url.startsWith(LOCAL_AUDIO_URL_PREFIX)) {
    const fileName = url.slice(LOCAL_AUDIO_URL_PREFIX.length);
    if (!SAFE_LOCAL_FILENAME_RE.test(fileName)) return;
    await fs.unlink(path.join(LOCAL_AUDIO_DIR, fileName)).catch(() => {});
    return;
  }
  if (isBlobStorageConfigured() && url.startsWith('https://')) {
    await del(url).catch(() => {});
  }
}

export function resolveLocalAudioPath(fileName: string): { filePath: string; mime: string } | null {
  if (!SAFE_LOCAL_FILENAME_RE.test(fileName)) return null;
  const ext = fileName.split('.').pop()?.toLowerCase() ?? 'mp3';
  const extToMime: Record<string, string> = {
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    webm: 'audio/webm',
  };
  return {
    filePath: path.join(LOCAL_AUDIO_DIR, fileName),
    mime: extToMime[ext] ?? 'audio/mpeg',
  };
}
