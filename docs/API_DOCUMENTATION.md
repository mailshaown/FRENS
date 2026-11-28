# API, Realtime & RPC Contract Documentation — Frens

**Document Status:** Iteration 0 — Interface Specification  
**Transport Architecture:** Next.js App Router Server Actions + Route Handlers + Supabase PostgREST (RLS) + PostgreSQL Atomic RPCs + Supabase Realtime Channels

---

## 1. API Design Conventions

1. **Typed End-to-End Contracts:** Every request and response payload is validated via shared `Zod` schemas in `@frens/types`.
2. **Standardized Envelope (Server Actions & Route Handlers):**
   ```ts
   type ApiResult<T> =
     | { ok: true; data: T }
     | { ok: false; error: { code: string; message: string; retryAfterSec?: number } };
   ```
3. **Idempotency:** All message and Drop creation endpoints require a UUIDv4 `clientMsgId` enforced by `UNIQUE(sender_id, client_msg_id)` so network retries never duplicate messages.

---

## 2. Core Domain Endpoints & Atomic PostgreSQL RPCs

### 2.1 Authentication & Onboarding (`apps/web/app/(auth)/actions.ts`)

- `registerAccount(input: RegisterSchema)` — Validates `dateOfBirth <= today - 18y`, reserved/profane username filter, and invokes `supabase.auth.signUp()`.
- `checkUsernameAvailability(username: string)` — Rate-limited (`20/min`), case-insensitive `citext` lookup returning `{ available: boolean, reason?: 'taken' | 'reserved' | 'invalid_format' }`.
- `completeOnboardingStep(step: number, payload)` — Updates `profiles.onboarding_step`, `privacy_settings`, and `user_interests`.
- `requestAccountDeletion(confirmation: string)` — Verifies recent session authentication, purges storage buckets, and cascades deletion on `auth.users`.

### 2.2 Social Relationships & Invites (`supabase/migrations/*` RPCs)

- `rpc('send_friend_request', { target_user_id })` — Verifies `is_not_blocked()`, checks `privacy_settings.who_can_request`, enforces canonical pending uniqueness, and emits `friend_request` notification.
- `rpc('respond_friend_request', { request_id, decision: 'accept' | 'decline' })` — Atomically updates `friend_requests` and inserts canonical `(least(a,b), greatest(a,b))` into `friendships`.
- `rpc('block_user', { target_user_id, reason? })` — Atomically inserts `blocked_users`, deletes any existing `friendships`, cancels pending `friend_requests`, and removes both users from each other's `inner_circle_members`.
- `rpc('resolve_fren_invite', { invite_code })` — Resolves unrevoked `profile_invites` token to permitted public profile preview fields without leaking private identifiers.

### 2.3 Messaging, Drops & Vanish

- `rpc('get_or_create_direct_conversation', { peer_user_id })` — Verifies friendship/message permissions and `is_not_blocked()`, returning deterministic `direct_pair_key` thread.
- `rpc('send_message', { conversation_id, client_msg_id, kind, body?, ciphertext_b64?, encryption_metadata?, reply_to_id?, attachment_ids? })` — Computes `expires_at` when conversation or message Vanish timer is active, inserts message idempotently, updates `conversations.last_message_at`.
- `rpc('open_drop', { drop_id })` — Locks `drop_recipients` row (`FOR UPDATE`), verifies `status IN ('sent','delivered')` and `drops.expires_at > now()`, transitions status to `'opened'`, sets `opened_at = now()`, and issues a single `60s` signed Storage URL. Subsequent calls return `410 DROP_EXPIRED`.

### 2.4 Moments, Inner Circle & Memz

- `POST /api/media/upload-url` — Validates MIME type, byte size cap (`<= 10MB` photo, `<= 50MB` video), and quota, returning a scoped single-upload signed Storage URL.
- `rpc('create_moment', { asset_id, caption, visibility, allowed_viewer_ids? })` — Creates 24h Moment (`expires_at = now() + interval '24 hours'`).
- `rpc('save_to_memz', { asset_id, album_id?, caption? })` — Verifies `media_assets.owner_id = auth.uid()` before inserting into `memories` (blocks saving other users' Drops).

### 2.5 Safety Reporting & Administration (`/admin/actions.ts`)

- `submitSafetyReport(input: ReportSchema)` — Files `user_reports` (with optional user-consented `voluntary_evidence_json` for E2EE threads) and creates/links `moderation_cases`.
- `adminExecuteModerationAction(input: ModActionSchema)` — Requires `has_admin_role(['moderator','platform_admin','super_admin'])`; updates `moderation_cases`, applies account restriction/suspension, and writes immutable row to `admin_audit_logs` in a single transaction.

---

## 3. Supabase Realtime Channel Protocol

| Channel Topic Pattern               | Mechanism                                 | Authorized Subscribers                               | Payload / Event Types                                                                                                                                |
| ----------------------------------- | ----------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conv:{conversationId}`             | Realtime **Broadcast** + **Postgres CDC** | Active `conversation_members`                        | `typing:start`, `typing:stop` (ephemeral, respects `send_typing_indicators`), `INSERT/UPDATE` on `messages`, `message_receipts`, `message_reactions` |
| `user:{userId}:inbox`               | Realtime **Postgres CDC**                 | `auth.uid() = userId`                                | New `notifications`, `friend_requests`, `drop_recipients` status updates                                                                             |
| `presence:friends:{shard}`          | Realtime **Presence**                     | Authenticated users with `show_online_status = true` | `{ userId, onlineAt, vibePreset }`                                                                                                                   |
| `call:{callId}` _(Post-MVP Iter 8)_ | Realtime **Broadcast**                    | Verified 1:1 call peers                              | WebRTC SDP `offer`, `answer`, `ice-candidate`, `hangup`                                                                                              |

---

## 4. Storage Bucket Matrix

| Bucket ID    | Public?                | Max File Size | Allowed MIME Types                                      | Signed URL TTL | Cleanup Policy                                   |
| ------------ | ---------------------- | ------------- | ------------------------------------------------------- | -------------- | ------------------------------------------------ |
| `avatars`    | Private (Signed/Proxy) | `5 MB`        | `image/webp`, `image/jpeg`, `image/png`                 | `3600s`        | Old avatar deleted on replacement                |
| `covers`     | Private (Signed/Proxy) | `8 MB`        | `image/webp`, `image/jpeg`, `image/png`                 | `3600s`        | Old cover deleted on replacement                 |
| `chat-media` | Private                | `50 MB`       | `image/*`, `video/mp4`, `video/webm`, `application/pdf` | `300s`         | Purged when parent Vanish message/thread deleted |
| `drops`      | Private                | `25 MB`       | `image/webp`, `image/jpeg`, `video/mp4`, `video/webm`   | `60s`          | Purged after all recipients open or `expires_at` |
| `moments`    | Private                | `25 MB`       | `image/webp`, `image/jpeg`, `video/mp4`, `video/webm`   | `300s`         | Purged at +24h unless referenced in `memories`   |
| `memz`       | Private (Owner Only)   | `50 MB`       | `image/*`, `video/mp4`, `video/webm`                    | `300s`         | Retained until owner deletes                     |

---

## 5. Standard Error Codes

| Code                         | HTTP Equiv | Meaning                                                                    |
| ---------------------------- | ---------- | -------------------------------------------------------------------------- |
| `AUTH_AGE_INELIGIBLE`        | `403`      | Registration DOB does not meet minimum 18+ launch policy                   |
| `USERNAME_RESERVED_OR_TAKEN` | `409`      | Requested `@username` is unavailable or restricted                         |
| `USER_BLOCKED_OR_NOT_FOUND`  | `404`      | Generic indistinguishable response preventing block-status enumeration     |
| `PRIVACY_RESTRICTED`         | `403`      | Target user's privacy settings disallow friend requests or direct messages |
| `DROP_EXPIRED`               | `410`      | Disappearing Drop or Moment has already been opened or passed `expires_at` |
| `RATE_LIMIT_EXCEEDED`        | `429`      | Sliding-window limit exceeded (`retryAfterSec` populated)                  |
| `ADMIN_FORBIDDEN`            | `403`      | Actor lacks required role in `admin_roles`                                 |
