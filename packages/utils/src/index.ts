/**
 * @frens/utils — Pure Domain Utilities: Age Gate, Username Integrity,
 * Canonical Social Graph Keys, Ephemeral Timers, Rate Limiting & File Magic Bytes.
 */
import type { ValidationResult, VanishMode } from '../../types/src/index.ts';

export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'root',
  'system',
  'support',
  'help',
  'security',
  'moderator',
  'mod',
  'staff',
  'official',
  'frens',
  'fren',
  'frenchat',
  'frencam',
  'frenzy',
  'frencode',
  'frenlink',
  'moments',
  'memz',
  'discover',
  'settings',
  'api',
  'auth',
  'login',
  'signup',
  'u',
  'null',
  'undefined',
]);

const PROFANE_SUBSTRINGS = ['fuck', 'shit', 'bitch', 'nazi', 'hitler', 'slur', 'cunt', 'rapist'];

export function isEligibleAdult18Plus(dobIso: string, now: Date = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return false;
  const parts = dobIso.split('-').map(Number);
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 0;
  const day = parts[2] ?? 0;
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;

  const birthCheck = new Date(Date.UTC(year, month - 1, day));
  if (
    birthCheck.getUTCFullYear() !== year ||
    birthCheck.getUTCMonth() !== month - 1 ||
    birthCheck.getUTCDate() !== day
  ) {
    return false;
  }

  let age = now.getUTCFullYear() - year;
  const monthDiff = now.getUTCMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < day)) {
    age -= 1;
  }
  return age >= 18 && age <= 120;
}

export function validateUsername(raw: string): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'INVALID_USERNAME', message: 'Username is required.' };
  }
  const normalized = raw.trim().toLowerCase().replace(/^@/, '');
  if (normalized.length < 3 || normalized.length > 24) {
    return {
      ok: false,
      code: 'USERNAME_LENGTH',
      message: 'Username must be between 3 and 24 characters.',
    };
  }
  if (!/^[a-z0-9._]+$/.test(normalized)) {
    return {
      ok: false,
      code: 'USERNAME_CHARS',
      message: 'Username can only contain letters, numbers, periods, and underscores.',
    };
  }
  if (normalized.startsWith('.') || normalized.endsWith('.') || normalized.includes('..')) {
    return {
      ok: false,
      code: 'USERNAME_PERIODS',
      message: 'Username cannot start, end, or repeat periods consecutively.',
    };
  }
  if (
    RESERVED_USERNAMES.has(normalized) ||
    normalized.startsWith('frens_') ||
    normalized.startsWith('frens.') ||
    normalized.endsWith('_admin') ||
    normalized.endsWith('.official')
  ) {
    return {
      ok: false,
      code: 'USERNAME_RESERVED',
      message: 'This username is reserved to prevent impersonation.',
    };
  }
  for (const bad of PROFANE_SUBSTRINGS) {
    if (normalized.includes(bad)) {
      return {
        ok: false,
        code: 'USERNAME_PROHIBITED',
        message: 'This username violates community guidelines.',
      };
    }
  }
  return { ok: true, data: normalized };
}

export function canonicalUserPair(userIdA: string, userIdB: string): [string, string] {
  if (userIdA === userIdB) {
    throw new Error('Self-pair is not permitted.');
  }
  return userIdA < userIdB ? [userIdA, userIdB] : [userIdB, userIdA];
}

export function directPairKey(userIdA: string, userIdB: string): string {
  const [a, b] = canonicalUserPair(userIdA, userIdB);
  return `${a}:${b}`;
}

export function vanishModeToSeconds(mode: VanishMode): number | null {
  switch (mode) {
    case 'off':
      return null;
    case 'view_once':
      return 10;
    case '30s':
      return 30;
    case '1m':
      return 60;
    case '5m':
      return 300;
    case '1h':
      return 3600;
    case '24h':
      return 86400;
    case '7d':
      return 604800;
    default:
      return null;
  }
}

export function computeVanishExpiresAt(
  mode: VanishMode,
  anchorMs: number = Date.now(),
): string | null {
  const sec = vanishModeToSeconds(mode);
  if (sec === null) return null;
  return new Date(anchorMs + sec * 1000).toISOString();
}

export function computeMomentExpiresAt(createdMs: number = Date.now()): string {
  return new Date(createdMs + 24 * 3600 * 1000).toISOString();
}

export function isIsoExpired(
  expiresAtIso: string | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!expiresAtIso) return false;
  const ts = Date.parse(expiresAtIso);
  if (Number.isNaN(ts)) return true;
  return ts <= nowMs;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RateLimitVerdict {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class SlidingWindowRateLimiter {
  private buckets: Map<string, number[]> = new Map();

  check(
    key: string,
    maxRequests: number,
    windowMs: number,
    nowMs: number = Date.now(),
  ): RateLimitVerdict {
    const cutoff = nowMs - windowMs;
    const prev = this.buckets.get(key) ?? [];
    const active = prev.filter((ts) => ts > cutoff);
    if (active.length >= maxRequests) {
      const oldest = active[0] ?? nowMs;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
      this.buckets.set(key, active);
      return { allowed: false, remaining: 0, retryAfterSec };
    }
    active.push(nowMs);
    this.buckets.set(key, active);
    return { allowed: true, remaining: maxRequests - active.length, retryAfterSec: 0 };
  }
}

export function verifyMediaMagicBytes(
  bytes: Uint8Array,
  declaredMime: string,
): ValidationResult<{ mime: string; category: 'image' | 'video' | 'audio' | 'document' }> {
  if (bytes.byteLength < 8) {
    return {
      ok: false,
      code: 'EMPTY_OR_CORRUPT_FILE',
      message: 'Uploaded file is too small or empty.',
    };
  }

  // Reject HTML / SVG / XML / Executable script masquerading
  const asciiHead = new TextDecoder('utf-8', { fatal: false })
    .decode(bytes.subarray(0, Math.min(256, bytes.byteLength)))
    .trimStart()
    .toLowerCase();
  if (
    asciiHead.startsWith('<!doctype') ||
    asciiHead.startsWith('<html') ||
    asciiHead.startsWith('<script') ||
    asciiHead.startsWith('<svg') ||
    asciiHead.startsWith('<?xml') ||
    (bytes[0] === 0x4d && bytes[1] === 0x5a) // MZ PE executable
  ) {
    return {
      ok: false,
      code: 'DISALLOWED_EXECUTABLE_OR_SCRIPT',
      message: 'Executable, HTML, and active SVG uploads are prohibited.',
    };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ok: true, data: { mime: 'image/png', category: 'image' } };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ok: true, data: { mime: 'image/jpeg', category: 'image' } };
  }

  // GIF: GIF87a / GIF89a
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { ok: true, data: { mime: 'image/gif', category: 'image' } };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes.byteLength >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ok: true, data: { mime: 'image/webp', category: 'image' } };
  }

  // WAV Audio (Voice Message): RIFF....WAVE
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes.byteLength >= 12 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return { ok: true, data: { mime: 'audio/wav', category: 'audio' } };
  }

  // Ogg Audio (Voice Message): OggS
  if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { ok: true, data: { mime: 'audio/ogg', category: 'audio' } };
  }

  // MP4: ....ftyp (bytes 4..7 == 'ftyp')
  if (
    bytes.byteLength >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    return { ok: true, data: { mime: 'video/mp4', category: 'video' } };
  }

  // WebM / Matroska: 1A 45 DF A3 (video/webm or audio/webm)
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    if (declaredMime.startsWith('audio/')) {
      return { ok: true, data: { mime: 'audio/webm', category: 'audio' } };
    }
    return { ok: true, data: { mime: 'video/webm', category: 'video' } };
  }

  // PDF: %PDF-
  if (
    declaredMime === 'application/pdf' &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return { ok: true, data: { mime: 'application/pdf', category: 'document' } };
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_MEDIA_TYPE',
    message: 'File signature does not match an approved photo, video, audio, or PDF format.',
  };
}
