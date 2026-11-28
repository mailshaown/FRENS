# Privacy Design & Data Governance — Frens

**Document Status:** Iteration 0 — Privacy-by-Design Specification

---

## 1. Core Privacy Commitments

1. **Private by Default:** Every newly created Frens account starts with friends-only visibility, discovery disabled, notification previews hidden, and location/EXIF metadata stripped from uploads.
2. **Zero Contact Harvesting:** Frens never automatically reads or uploads device address books.
3. **Zero Sentiment/Mood Surveillance:** **Vibe** statuses are 100% user-selected; Frens never scans private messages to infer moods, habits, or advertising segments.
4. **Zero Sale of Personal Data:** Business architecture strictly excludes behavioral ad-tech trackers, third-party data brokers, or monetization of private conversations.

---

## 2. Default Privacy Matrix (New Accounts)

| Setting                           | Default Value                                   | User-Configurable Options                                                       | Enforcement Layer                |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------- | -------------------------------- |
| **Profile Visibility**            | `Friends Only`                                  | `Public`, `Friends Only`, `Only Me` (minimal card)                              | `profiles` DTO projection + RLS  |
| **Friend List Visibility**        | `Friends Only`                                  | `Friends Only`, `Mutuals Only`, `Only Me`                                       | `friendships` RLS                |
| **Moments Default Audience**      | `All Friends`                                   | `All Friends`, `Inner Circle`, `Selected Friends`, `Only Me`, `Public` (opt-in) | `moments` RLS                    |
| **Who Can Send Friend Requests**  | `Everyone` (via exact `@username` / `FrenCode`) | `Everyone`, `Friends of Friends`, `FrenCode / Link Only`, `No One`              | `friend_requests` INSERT policy  |
| **Who Can Message Me**            | `Friends Only`                                  | `Friends Only`, `No One` (pause DMs)                                            | `conversations` / `messages` RLS |
| **Online Status (`Presence`)**    | `Friends Only` (On)                             | `On`, `Off` (reciprocal: disabling hides others' online status too)             | Realtime Presence channel guard  |
| **Last Active Timestamp**         | `Off`                                           | `On`, `Off`                                                                     | `profiles` / Presence serializer |
| **Read Receipts**                 | `On`                                            | `On`, `Off`                                                                     | `message_receipts` serializer    |
| **Typing Indicators**             | `On`                                            | `On`, `Off`                                                                     | Composer Broadcast suppression   |
| **Public Search Discoverability** | `Off` (exact `@username` only)                  | `On` (appear in Discover), `Off`                                                | Search RPC filter                |
| **Push Notification Previews**    | `Hidden` (_"New message on Frens"_)             | `Hidden`, `Sender Name Only`, `Full Preview`                                    | Push Edge Function formatter     |

---

## 3. Ephemeral Content & Timer Semantics (`Vanish`, `Drop`, `Moments`)

Clear, deterministic rules govern when timers begin:

| Feature     | Option            | Timer Start Trigger                                                                                   | Server Behavior at Expiration                                                                                                                                    |
| ----------- | ----------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Drop**    | `View Once`       | Recipient invokes `open_drop()` (`opened_at`)                                                         | Status immediately becomes `opened` -> `expired` on close or +60s ceiling; signed URL invalidated; blob queued for deletion. Unopened Drops expire after 7 days. |
| **Drop**    | `Timed (1–15s)`   | Media decoded & displayed (`opened_at`)                                                               | Client closes viewer at `N` seconds; server marks `expired` at `opened_at + N seconds + 5s grace`.                                                               |
| **Vanish**  | `30s`, `1m`, `5m` | First `read_at` receipt by recipient (`expires_at = read_at + duration`, with 7-day unopened max TTL) | PostgreSQL RLS hides row the millisecond `now() >= expires_at`; `pg_cron` purges DB row & Storage asset within 60s.                                              |
| **Vanish**  | `1h`, `24h`, `7d` | Message `created_at` (`expires_at = created_at + duration`)                                           | Same synchronous RLS read-cutoff + `pg_cron` hard purge.                                                                                                         |
| **Moments** | `24 Hours`        | Moment `created_at` (`expires_at = created_at + 24 hours`)                                            | Inaccessible to all viewers at +24h; asset purged unless owner explicitly saved to **Memz** (`memories`).                                                        |

### Documented Ephemeral Limitations

- Database point-in-time recovery (PITR) backups, if enabled on production infrastructure, may retain encrypted disk blocks for the provider's short rolling backup window (typically 7 days) before automatic rotation.
- Recipients could take a physical photo, screenshot, or copy text while the message was legitimately visible prior to expiration.
- **Memz Isolation:** Users can save _only their own_ captured content and Moments to **Memz**. No UI or API endpoint permits saving another user's Drop or Vanish media into Memz.

---

## 4. Storage Encryption Disclosure (`Memz` & Media)

- **Default Mode (MVP Standard):** Media stored in **Memz**, **Moments**, and standard **FrenChat** is encrypted **in transit via TLS 1.3** and **at rest via AES-256** inside private Supabase Storage buckets protected by per-owner RLS and short-lived signed URLs.
- **E2EE Prototype Mode:** Attachments sent inside an E2EE-enabled 1:1 FrenChat are encrypted client-side using AES-256-GCM prior to upload so Supabase Storage holds only ciphertext.

---

## 5. Data Subject Rights: Export & Account Deletion

- **Download My Data (`Settings -> Account -> Download Account Data`):** Generates a structured JSON + personal Memz archive containing the user's profile metadata, settings, friendships list, and self-authored content.
- **Account Deletion (`Settings -> Account -> Delete Account`):**
  1. Requires re-authentication confirmation.
  2. Deletes `auth.users` record, triggering `ON DELETE CASCADE` across `profiles`, `user_private_account`, `privacy_settings`, `friendships`, `friend_requests`, `inner_circles`, `moments`, `memories`, and `public_encryption_keys`.
  3. Queues asynchronous deletion of all user-owned Supabase Storage objects (`avatars`, `covers`, `memz`, `moments`).
  4. Anonymizes `messages.sender_id -> NULL` (or deletes 1:1 orphaned threads) so remaining group conversations preserve structural integrity without retaining the deleted user's PII.
