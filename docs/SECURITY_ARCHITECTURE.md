# Security Architecture — Frens

**Document Status:** Iteration 0 — Foundational Security Blueprint

---

## 1. Security Philosophy & Non-Negotiable Mandates

1. **Zero Custom Cryptography:** All cryptographic operations strictly use platform-native **Web Crypto API (`SubtleCrypto`)** or audited, peer-reviewed **`libsodium-wrappers`**. Custom ciphers, homebrew key derivation, or bespoke handshake schemes are strictly prohibited.
2. **Honest Security Claims:** Until Frens undergoes an independent third-party cryptographic and penetration audit, E2EE features are labeled as a **development prototype capability**, and Frens is never marketed as Signal-equivalent.
3. **Zero Client-Side Privileged Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `VAPID_PRIVATE_KEY`, and `CRON_CLEANUP_SECRET` exist strictly in server/edge runtime memory and are barred from client bundles via build-time checks.
4. **Mandatory Multi-Layer Authorization:** Every user or admin mutation passes through Zod input validation -> Server-Side Authorization / Rate-Limit check -> PostgreSQL Row-Level Security (RLS).

---

## 2. Authentication & Session Security

- **Transport & Cookies:** Enforced HTTPS/TLS 1.3 in staging/production (`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`). Supabase SSR session tokens are stored in `HttpOnly`, `Secure`, `SameSite=Lax` cookies refreshed via Next.js Edge Middleware.
- **Password Hygiene:** Minimum 10 characters, NIST SP 800-63B aligned (supports passphrases up to 128 chars, breached/common password screening), hashed via `bcrypt`/`Argon2id` managed in Supabase Auth.
- **Account Enumeration Resistance:** Password recovery and magic-link endpoints return identical HTTP status codes and timing profiles regardless of whether an email exists. Username availability checks are rate-limited (`20 req/min/IP+user`) and exclude banned/reserved system handles.

---

## 3. End-to-End Encryption (E2EE) Architecture (1:1 Prototype Mode)

```mermaid
sequenceDiagram
    participant Alice as Alice Device (Browser)
    participant IDB_A as Alice IndexedDB Keystore
    participant Server as Supabase (Keys + Ciphertext + Storage)
    participant IDB_B as Bob IndexedDB Keystore
    participant Bob as Bob Device (Browser)

    Alice->>IDB_A: Generate Identity KeyPair + X25519/ECDH PreKey
    Alice->>Server: Publish Public Key + Fingerprint (public_encryption_keys)
    Bob->>IDB_B: Generate Identity KeyPair + X25519/ECDH PreKey
    Bob->>Server: Publish Public Key + Fingerprint (public_encryption_keys)
    Alice->>Server: Fetch Bob's Active Public Key
    Alice->>Alice: Derive Shared Conversation Key (HKDF-SHA256)<br/>Encrypt Message via AES-256-GCM / XChaCha20-Poly1305
    Alice->>Server: Store Ciphertext + Nonce + Sender Key Fingerprint (messages)
    Server-->>Bob: Realtime Push (Ciphertext Only)
    Bob->>IDB_B: Load Private Key & Derive Shared Key
    Bob->>Bob: Authenticate & Decrypt Plaintext Locally
    Note over Alice,Bob: Out-of-band Safety Number / QR Fingerprint Verification Available in Chat Info
```

### Key Management, Rotation & Moderation Compatibility

- **Client Key Storage:** Private keys remain on the client inside `IndexedDB` (using non-extractable `CryptoKey` handles for WebCrypto ECDH/AES keys and optional Argon2id/PBKDF2 passphrase-wrapped export bundles for device migration).
- **Encrypted Attachments:** When sending media in an E2EE conversation, the client generates a single-use random 256-bit symmetric file key + IV, encrypts the file bytes before uploading to Supabase Storage (`media_assets.is_encrypted = true`), and transmits the file key + SHA-256 ciphertext digest inside the encrypted message envelope.
- **Key Rotation & Device Changes:** Rotating keys or registering a new device publishes a new row in `public_encryption_keys` and inserts a visible system banner in E2EE threads (_" Maya's security key changed — tap to verify"_).
- **Group Messaging (`Frenzy`):** MVP Frenzy groups use TLS 1.3 in transit + PostgreSQL/Storage encryption at rest + strict RLS membership enforcement (immediately blocking removed members from future messages). If encrypted group messaging is enabled in a later phase, it will adopt an established TreeKEM / Messaging Layer Security (MLS, RFC 9420) or Sender Keys library rather than ad-hoc key sharing.
- **Moderation in E2EE Conversations:** Administrators have **zero silent backdoor** into encrypted messages. Moderation relies exclusively on decrypted message context voluntarily submitted by the reporting participant when filing a safety report (`user_reports.voluntary_evidence_json`).

---

## 4. Application & Infrastructure Security Controls

### 4.1 Content Security Policy (CSP) & HTTP Security Headers

Configured via Next.js Middleware:

- `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'nonce-<random>'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://*.supabase.co; media-src 'self' blob: https://*.supabase.co; connect-src 'self' https://*.supabase.co wss://*.supabase.co; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=()` (explicitly disables geolocation and third-party iframe camera access).

### 4.2 Input Validation, XSS & SQL Injection Protection

- All Server Actions, Route Handlers, and Edge Functions validate payloads with shared `Zod` schemas (`@frens/types`).
- User-generated text (bios, messages, captions, comments) is rendered as escaped React text nodes — `dangerouslySetInnerHTML` is banned by ESLint rule across user content surfaces.
- Parameterized queries via Supabase / PostgREST prevent SQL injection; dynamic sorting/filtering strictly whitelists allowed column enums.

### 4.3 Secure Media Storage & Upload Pipeline

1. **Private Buckets Only:** Buckets (`avatars`, `covers`, `chat-media`, `drops`, `moments`, `memz`) are configured with `public = false` (or signed-read avatars respecting profile visibility).
2. **Magic-Byte & Size Verification:** Rejects disguised executables/HTML/SVG script uploads in user photo slots (`image/jpeg`, `image/png`, `image/webp`, `video/mp4`, `video/webm` verified by file header bytes, not file extension alone).
3. **Metadata (EXIF/GPS) Stripping:** Client canvas re-encoding strips camera EXIF GPS coordinates, serial numbers, and timestamps before upload.
4. **Short-Lived Signed URLs:** Signed download URLs default to `300s` TTL (`60s` TTL for `view_once` Drops), issued only after RLS authorization succeeds.

### 4.4 Rate Limiting & Abuse Prevention

Sliding-window rate limits enforced per authenticated `user_id` and client IP:

- Auth login / OTP verification: `5 attempts / 5 min`
- Username availability check: `20 req / min`
- Outgoing friend requests: `30 req / hour`
- Message / Drop dispatch: `60 msg / min`
- Report submission: `10 reports / hour`

### 4.5 Administrative Least-Privilege & Immutable Audit Trail

- Admin routes (`/admin/*`) verify session MFA/aal level (where configured) and active `admin_roles` membership on every server request.
- Every administrative read of sensitive case metadata or state-changing moderation action invokes an atomic database transaction that writes `(actor_id, actor_role, action, target_table, target_record_id, reason, created_at)` to `admin_audit_logs`.
- A PostgreSQL `BEFORE UPDATE OR DELETE` trigger on `admin_audit_logs` raises an exception, guaranteeing tamper-evident operational history.
