/**
 * @frens/security — Audited Platform Cryptographic Primitives & Security Headers
 * Strictly uses Node / Web Standard Crypto APIs (scrypt, HMAC-SHA256, X25519, HKDF, AES-256-GCM).
 * Zero custom cryptographic algorithms.
 */
import crypto from 'node:crypto';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1] ?? '', 'hex');
  const expected = Buffer.from(parts[2] ?? '', 'hex');
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(actual, expected);
}

export function generateOpaqueToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function signMediaUrl(
  secret: string,
  assetId: string,
  viewerUserId: string,
  ttlSeconds: number = 300,
  nowMs: number = Date.now(),
): { exp: number; sig: string; path: string } {
  const exp = Math.floor(nowMs / 1000) + ttlSeconds;
  const payload = `${assetId}:${viewerUserId}:${exp}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    exp,
    sig,
    path: `/api/media/${encodeURIComponent(assetId)}?uid=${encodeURIComponent(viewerUserId)}&exp=${exp}&sig=${encodeURIComponent(sig)}`,
  };
}

export function verifySignedMediaUrl(
  secret: string,
  assetId: string,
  viewerUserId: string,
  exp: number,
  sig: string,
  nowMs: number = Date.now(),
): boolean {
  const nowSec = Math.floor(nowMs / 1000);
  if (!Number.isFinite(exp) || exp <= nowSec) return false;
  const payload = `${assetId}:${viewerUserId}:${exp}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(sig || '', 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Prototype 1:1 End-to-End Encryption (X25519 + HKDF-SHA256 + AES-256-GCM)
 * Disclosed as an un-audited prototype capability per SECURITY_ARCHITECTURE.md.
 */
export interface E2eeKeyPairBundle {
  publicKeyDerB64: string;
  privateKeyDerB64: string;
  fingerprint: string;
}

export function generateE2eeIdentityKeyPair(): E2eeKeyPairBundle {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });
  const publicKeyDerB64 = Buffer.from(pubDer).toString('base64');
  const privateKeyDerB64 = Buffer.from(privDer).toString('base64');
  const fingerprint = computeKeyFingerprint(publicKeyDerB64);
  return { publicKeyDerB64, privateKeyDerB64, fingerprint };
}

export function computeKeyFingerprint(publicKeyB64: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(publicKeyB64, 'utf8')
    .digest('hex')
    .toUpperCase();
  const groups: string[] = [];
  for (let i = 0; i < 24; i += 4) {
    groups.push(digest.slice(i, i + 4));
  }
  return groups.join('-');
}

export function deriveConversationAesKey(
  myPrivateKeyDerB64: string,
  peerPublicKeyDerB64: string,
  conversationId: string,
): Buffer {
  const privKey = crypto.createPrivateKey({
    key: Buffer.from(myPrivateKeyDerB64, 'base64'),
    format: 'der',
    type: 'pkcs8',
  });
  const pubKey = crypto.createPublicKey({
    key: Buffer.from(peerPublicKeyDerB64, 'base64'),
    format: 'der',
    type: 'spki',
  });
  const sharedSecret = crypto.diffieHellman({ privateKey: privKey, publicKey: pubKey });
  const hkdfOut = crypto.hkdfSync(
    'sha256',
    sharedSecret,
    Buffer.from(`frens-e2ee-v1:${conversationId}`, 'utf8'),
    Buffer.from('message-envelope-aes256gcm', 'utf8'),
    32,
  );
  return Buffer.from(hkdfOut);
}

export interface EncryptedEnvelope {
  ciphertextB64: string;
  ivB64: string;
  authTagB64: string;
  alg: 'X25519-HKDF-AES256GCM';
}

export function encryptE2eeEnvelope(
  plaintext: string,
  aesKey32: Buffer,
  aad: string = '',
): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', aesKey32, iv);
  if (aad) cipher.setAAD(Buffer.from(aad, 'utf8'));
  const enc = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertextB64: enc.toString('base64'),
    ivB64: iv.toString('base64'),
    authTagB64: tag.toString('base64'),
    alg: 'X25519-HKDF-AES256GCM',
  };
}

export function decryptE2eeEnvelope(
  envelope: EncryptedEnvelope,
  aesKey32: Buffer,
  aad: string = '',
): string {
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    aesKey32,
    Buffer.from(envelope.ivB64, 'base64'),
  );
  if (aad) decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(envelope.authTagB64, 'base64'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertextB64, 'base64')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

export function buildSecurityHeaders(
  nonce?: string,
  isHttps: boolean = false,
): Record<string, string> {
  const scriptSrc = nonce ? `'self' 'nonce-${nonce}'` : "'self'";
  const headers: Record<string, string> = {
    'Content-Security-Policy': [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "media-src 'self' data: blob:",
      "connect-src 'self' ws: wss:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; '),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(), payment=()',
  };
  if (isHttps) {
    headers['Strict-Transport-Security'] = 'max-age=63072000; includeSubDomains; preload';
  }
  return headers;
}

/**
 * Computes a deterministic 12-group numeric Safety Number for 1:1 E2EE out-of-band key verification.
 */
export function computeSafetyNumber(pubKeyA: string, pubKeyB: string): string {
  const [first, second] = [pubKeyA, pubKeyB].sort();
  const digest = crypto.createHash('sha256').update(`${first}:${second}`, 'utf8').digest();
  const groups: string[] = [];
  for (let i = 0; i < 12; i++) {
    const val = ((digest[i * 2]! << 8) | digest[i * 2 + 1]!) % 100000;
    groups.push(String(val).padStart(5, '0'));
  }
  return groups.join(' ');
}

/**
 * RFC 6238 / RFC 4226 TOTP Two-Factor Authentication (HMAC-SHA1, 6 digits, 30s period)
 */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(base32: string): Buffer {
  const clean = base32.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]!);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateTotpSecret(username: string): {
  secretBase32: string;
  otpauthUri: string;
  backupCodes: string[];
} {
  const secretBase32 = encodeBase32(crypto.randomBytes(20));
  const label = encodeURIComponent(`Frens:${username}`);
  const otpauthUri = `otpauth://totp/${label}?secret=${secretBase32}&issuer=Frens&algorithm=SHA1&digits=6&period=30`;
  const backupCodes = Array.from({ length: 6 }, () =>
    crypto.randomBytes(4).toString('hex').toUpperCase(),
  );
  return { secretBase32, otpauthUri, backupCodes };
}

export function computeTotpCode(secretBase32: string, timestampMs: number = Date.now()): string {
  const key = decodeBase32(secretBase32);
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  code: string,
  timestampMs: number = Date.now(),
): boolean {
  const clean = (code || '').trim();
  if (!/^\d{6}$/.test(clean)) return false;
  const codeBuf = Buffer.from(clean, 'utf8');
  for (const stepOffset of [-1, 0, 1]) {
    const candidate = computeTotpCode(secretBase32, timestampMs + stepOffset * 30_000);
    if (crypto.timingSafeEqual(codeBuf, Buffer.from(candidate, 'utf8'))) {
      return true;
    }
  }
  return false;
}
