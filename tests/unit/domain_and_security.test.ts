import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateEmailFormat,
  validatePasswordStrength,
  validateHexAccent,
} from '../../packages/types/src/index.ts';
import {
  isEligibleAdult18Plus,
  validateUsername,
  canonicalUserPair,
  directPairKey,
  computeVanishExpiresAt,
  computeMomentExpiresAt,
  isIsoExpired,
  SlidingWindowRateLimiter,
  verifyMediaMagicBytes,
  escapeHtml,
} from '../../packages/utils/src/index.ts';
import {
  hashPassword,
  verifyPassword,
  signMediaUrl,
  verifySignedMediaUrl,
  generateE2eeIdentityKeyPair,
  deriveConversationAesKey,
  encryptE2eeEnvelope,
  decryptE2eeEnvelope,
  buildSecurityHeaders,
  computeSafetyNumber,
  generateTotpSecret,
  computeTotpCode,
  verifyTotpCode,
} from '../../packages/security/src/index.ts';
import { renderFrensLogoSvg, FRENS_BRAND } from '../../packages/ui/src/index.ts';

describe('@frens/types & @frens/utils — Identity & Validation Logic', () => {
  it('UNIT-AGE-01: enforces strict 18+ launch age policy on exact UTC birthday boundaries', () => {
    const ref = new Date('2026-11-27T00:00:00Z');
    assert.equal(isEligibleAdult18Plus('2008-11-27', ref), true, 'Exact 18th birthday is eligible');
    assert.equal(isEligibleAdult18Plus('2008-11-28', ref), false, '17y 364d is ineligible');
    assert.equal(isEligibleAdult18Plus('2012-05-01', ref), false, 'Underage 14yo rejected');
    assert.equal(isEligibleAdult18Plus('2000-02-29', ref), true, 'Valid leap-year adult');
    assert.equal(isEligibleAdult18Plus('2001-02-29', ref), false, 'Invalid calendar date rejected');
  });

  it('UNIT-USER-01: normalizes usernames case-insensitively and blocks reserved/impersonation/profane handles', () => {
    const ok = validateUsername('@Maya.Chen_26');
    assert.equal(ok.ok, true);
    if (ok.ok) assert.equal(ok.data, 'maya.chen_26');

    assert.equal(validateUsername('admin').ok, false, 'Blocks reserved admin');
    assert.equal(validateUsername('frens.support').ok, false, 'Blocks brand impersonation prefix');
    assert.equal(validateUsername('bob_admin').ok, false, 'Blocks _admin suffix');
    assert.equal(validateUsername('..double').ok, false, 'Blocks consecutive periods');
    assert.equal(validateUsername('ab').ok, false, 'Blocks < 3 chars');
    assert.equal(validateUsername('bad_fuck_name').ok, false, 'Blocks profanity');
  });

  it('validates email, password length >= 10, and hex accent tokens', () => {
    assert.equal(validateEmailFormat('maya@university.edu'), true);
    assert.equal(validateEmailFormat('not-an-email'), false);
    assert.equal(validatePasswordStrength('short123').ok, false);
    assert.equal(validatePasswordStrength('correct-horse-battery-staple').ok, true);
    assert.equal(validateHexAccent('#D4FC53'), true);
    assert.equal(validateHexAccent('javascript:alert(1)'), false);
  });

  it('produces deterministic canonical friendship pairs and direct conversation keys', () => {
    const [a, b] = canonicalUserPair('usr_z', 'usr_a');
    assert.equal(a, 'usr_a');
    assert.equal(b, 'usr_z');
    assert.equal(directPairKey('usr_z', 'usr_a'), directPairKey('usr_a', 'usr_z'));
    assert.throws(() => canonicalUserPair('usr_a', 'usr_a'));
  });
});

describe('@frens/utils — Ephemeral Timers, Rate Limiter & File Magic Bytes', () => {
  it('computes server-authoritative Vanish and 24h Moment expiration timestamps accurately', () => {
    const baseMs = Date.parse('2026-11-27T12:00:00.000Z');
    assert.equal(computeVanishExpiresAt('off', baseMs), null);
    const exp30 = computeVanishExpiresAt('30s', baseMs);
    assert.equal(exp30, '2026-11-27T12:00:30.000Z');
    assert.equal(isIsoExpired(exp30, baseMs + 29_999), false);
    assert.equal(isIsoExpired(exp30, baseMs + 30_000), true);

    const momentExp = computeMomentExpiresAt(baseMs);
    assert.equal(momentExp, '2026-11-28T12:00:00.000Z');
  });

  it('enforces sliding-window rate limits with accurate retryAfterSec', () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 1_000_000;
    assert.equal(limiter.check('u1', 2, 60_000, t0).allowed, true);
    assert.equal(limiter.check('u1', 2, 60_000, t0 + 1000).allowed, true);
    const blocked = limiter.check('u1', 2, 60_000, t0 + 2000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSec, 58);
    assert.equal(limiter.check('u1', 2, 60_000, t0 + 61_000).allowed, true);
  });

  it('SEC-UPLOAD-01: verifies binary magic bytes and rejects disguised HTML/SVG/EXE payloads', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const pngRes = verifyMediaMagicBytes(pngBytes, 'image/png');
    assert.equal(pngRes.ok, true);

    const fakeJpgWithHtml = new TextEncoder().encode('<script>alert(document.cookie)</script>');
    const xssRes = verifyMediaMagicBytes(fakeJpgWithHtml, 'image/jpeg');
    assert.equal(xssRes.ok, false);
    if (!xssRes.ok) assert.equal(xssRes.code, 'DISALLOWED_EXECUTABLE_OR_SCRIPT');

    const svgScript = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    assert.equal(verifyMediaMagicBytes(svgScript, 'image/png').ok, false);

    // Valid WAV audio magic bytes (RIFF....WAVE) for voice messages
    const wavBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74,
      0x20,
    ]);
    const wavRes = verifyMediaMagicBytes(wavBytes, 'audio/wav');
    assert.equal(wavRes.ok, true);
    if (wavRes.ok) assert.equal(wavRes.data.category, 'audio');

    assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  });
});

describe('@frens/security & @frens/ui — Cryptography, Signed URLs, CSP & Logo 1', () => {
  it('hashes and verifies passwords with scrypt and rejects wrong passwords', () => {
    const hash = hashPassword('MySecurePassphrase!2026');
    assert.equal(verifyPassword('MySecurePassphrase!2026', hash), true);
    assert.equal(verifyPassword('WrongPassphrase!2026', hash), false);
  });

  it('binds short-lived signed media URLs to viewerUserId and rejects expired or tampered URLs', () => {
    const secret = 'test-hmac-secret-32-bytes-minimum';
    const now = 1_700_000_000_000;
    const signed = signMediaUrl(secret, 'asset_123', 'viewer_maya', 60, now);
    assert.equal(
      verifySignedMediaUrl(
        secret,
        'asset_123',
        'viewer_maya',
        signed.exp,
        signed.sig,
        now + 30_000,
      ),
      true,
    );
    assert.equal(
      verifySignedMediaUrl(
        secret,
        'asset_123',
        'viewer_attacker',
        signed.exp,
        signed.sig,
        now + 1000,
      ),
      false,
      'Cannot reuse signed URL as a different user',
    );
    assert.equal(
      verifySignedMediaUrl(
        secret,
        'asset_123',
        'viewer_maya',
        signed.exp,
        signed.sig,
        now + 61_000,
      ),
      false,
      'Rejects URL after 60s Drop TTL expires',
    );
  });

  it('performs authenticated X25519 + HKDF-SHA256 + AES-256-GCM 1:1 prototype E2EE and detects tampering', () => {
    const alice = generateE2eeIdentityKeyPair();
    const bob = generateE2eeIdentityKeyPair();
    const convId = 'conv_alice_bob_01';

    const aliceShared = deriveConversationAesKey(
      alice.privateKeyDerB64,
      bob.publicKeyDerB64,
      convId,
    );
    const bobShared = deriveConversationAesKey(bob.privateKeyDerB64, alice.publicKeyDerB64, convId);
    assert.deepEqual(aliceShared, bobShared);

    const env = encryptE2eeEnvelope('Meet at rooftop cinema at 8pm!', aliceShared, convId);
    const decrypted = decryptE2eeEnvelope(env, bobShared, convId);
    assert.equal(decrypted, 'Meet at rooftop cinema at 8pm!');

    // Tamper with AAD or ciphertext must throw authentication error
    assert.throws(() => decryptE2eeEnvelope(env, bobShared, 'wrong_conv_id'));
  });

  it('generates strict CSP headers and renders Approved Logo Concept 1 + Concept C tokens', () => {
    const headers = buildSecurityHeaders('nonce123', true);
    assert.match(headers['Content-Security-Policy'] ?? '', /nonce-nonce123/);
    assert.equal(headers['X-Content-Type-Options'], 'nosniff');
    assert.equal(FRENS_BRAND.radii.button, '8px');
    const svg = renderFrensLogoSvg({ animated: true, darkSurface: true });
    assert.match(svg, /#D4FC53/);
    assert.match(svg, /#7856FF/);
  });

  it('UNIT-TOTP-01: generates RFC 6238 TOTP secrets, verifies 6-digit codes across +/-30s drift, and computes symmetric 12-group E2EE safety numbers', () => {
    const totp = generateTotpSecret('maya.chen');
    assert.match(totp.secretBase32, /^[A-Z2-7]+$/);
    assert.match(totp.otpauthUri, /^otpauth:\/\/totp\/Frens%3Amaya\.chen/);
    assert.equal(totp.backupCodes.length, 6);

    const t0 = 1_750_000_000_000;
    const code = computeTotpCode(totp.secretBase32, t0);
    assert.match(code, /^\d{6}$/);
    assert.equal(verifyTotpCode(totp.secretBase32, code, t0), true);
    assert.equal(
      verifyTotpCode(totp.secretBase32, code, t0 + 25_000),
      true,
      'Allows +/- 1 step clock drift',
    );
    assert.equal(verifyTotpCode(totp.secretBase32, '000000', t0 + 180_000), false);

    const snAB = computeSafetyNumber('pubKeyAlice', 'pubKeyBob');
    const snBA = computeSafetyNumber('pubKeyBob', 'pubKeyAlice');
    assert.equal(snAB, snBA, 'Safety number is symmetric regardless of participant order');
    assert.equal(snAB.split(' ').length, 12, '12 5-digit groups');
  });
});
