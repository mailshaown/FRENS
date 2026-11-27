# Security Threat Model (STRIDE) — Frens

**Document Status:** Iteration 0 — Threat Analysis & Mitigation Matrix  
**Methodology:** Microsoft STRIDE (Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, Elevation of Privilege)

---

## 1. Trust Boundaries

1. **Boundary TB-1 (Untrusted Client <-> Next.js Edge/Server):** Browser/PWA memory, DevTools, and network requests can be inspected or modified by a malicious client.
2. **Boundary TB-2 (Authenticated User A <-> User B Data via Supabase):** Multi-tenant PostgreSQL & Storage where User A may attempt direct PostgREST/Storage calls targeting User B's UUIDs.
3. **Boundary TB-3 (Ephemeral Lifecycle <-> Recipient Device):** Once pixels or audio frames render on a recipient's physical screen, OS-level capture or external photography is outside application cryptographic control.
4. **Boundary TB-4 (Standard User <-> Administrative Control Plane):** Privileged moderation, restriction, and operational analytics endpoints.

---

## 2. STRIDE Threat Matrix & Controls

| Threat ID | STRIDE Category | Component / Asset | Threat Scenario | Severity | Implemented Architectural Mitigation | Verification Test |
|---|---|---|---|---|---|---|
| **TM-01** | **S**poofing | Identity / Usernames | Attacker registers lookalike handle (`@frens_admin`, `@support`, or case variant `@Maya` vs `@maya`) to phish users. | High | `citext` case-insensitive unique index; reserved system/brand handle blocklist; strict ASCII character regex preventing homograph attacks; verified staff never DM for passwords. | `UNIT-USER-01`, `INT-AUTH-02` |
| **TM-02** | **S**poofing | FrenCode / FrenLink | Attacker harvests a user's shared QR code and spams requests indefinitely, or guesses sequential invite IDs. | Medium | Invite codes use 128-bit cryptographic randomness encoded in URL-safe Base62; user can one-tap **Rotate / Revoke FrenCode** in Profile, invalidating old QR/links immediately; zero auth tokens or emails embedded in QR. | `INT-INVITE-01` |
| **TM-03** | **T**ampering | FrenChat / Drops | Malicious sender alters `sender_id`, forges `created_at`, or replays a `view_once` Drop open request. | High | RLS enforces `sender_id = auth.uid()`; `created_at` set by DB default trigger (client value ignored); `open_drop()` atomic RPC locks `drop_recipients` row (`FOR UPDATE`) and transitions `status -> 'opened'` once. | `INT-RLS-04`, `INT-EXP-01` |
| **TM-04** | **T**ampering | File Uploads | Attacker uploads an `.html` or scripted `.svg` renamed `.jpg` to execute stored XSS on media view. | Critical | Magic-byte MIME verification + client canvas WebP/JPEG transcode; Storage served from isolated domain with `Content-Disposition` / `X-Content-Type-Options: nosniff`; strict CSP `object-src 'none'`. | `SEC-UPLOAD-01` |
| **TM-05** | **R**epudiation | Admin Moderation | Rogue moderator suspends an account or dismisses harassment reports and attempts to erase the log. | High | Every moderation mutation requires non-empty `reason` and writes inside the same DB transaction to `admin_audit_logs`; PostgreSQL trigger blocks `UPDATE` and `DELETE` on `admin_audit_logs`. | `INT-ADM-02` |
| **TM-06** | **I**nformation Disclosure | Private Profiles, DOB & Email | Scraper queries `profiles` API to harvest user emails, dates of birth, or blocked users' posts/Moments. | Critical | Email lives only in `auth.users`; DOB lives in isolated `user_private_account` (self-only RLS); `profiles`, `moments`, and `messages` RLS enforce `is_not_blocked()` and `privacy_settings`. | `INT-RLS-01..12`, `E2E-22` |
| **TM-07** | **I**nformation Disclosure | Expired Vanish / Drops / Moments | Recipient caches message ID and queries DB or Storage after the 24h / 30s timer expires. | High | RLS policies include `(expires_at IS NULL OR expires_at > now())` for instant zero-latency read denial; signed Storage URLs expire in `<= 60s–300s`; `pg_cron` permanently deletes expired rows & Storage objects; Service Worker never caches private API/media responses. | `INT-EXP-02`, `PWA-02` |
| **TM-08** | **I**nformation Disclosure | Frenzy Group Removal | Former member removed from a Frenzy group keeps WebSocket open or queries `messages` for future group chats. | High | `conversation_members.removed_at` immediately invalidates `is_active_conversation_member(conv_id)` for new queries and Realtime RLS authorization; historical policy caps read access at `messages.created_at <= removed_at`. | `INT-GRP-02` |
| **TM-09** | **I**nformation Disclosure | Push Notification Lock Screen | Private message text leaks on shared/locked device screen via Web Push banner. | Medium | `privacy_settings.hide_notification_previews` defaults to `true`, sending generic payload (*"New message on Frens"*) unless user explicitly opts into previews. | `UNIT-NOTIF-01` |
| **TM-10** | **I**nformation Disclosure | Inner Circle Membership | User infers removal from an Inner Circle via notification or GraphQL/REST diffing. | Medium | `inner_circles` and `inner_circle_members` have owner-only RLS; zero notifications emitted on add/remove; Moments query simply returns authorized items indistinguishable from author posting nothing. | `INT-RLS-09` |
| **TM-11** | **D**enial of Service | Messaging / Discovery | Bot floods username checks, friend requests, or 50MB video uploads to exhaust free-tier quotas. | High | Per-user/IP sliding-window rate limiters; strict upload byte caps (`10MB` photo, `50MB` max video) enforced on Storage bucket config; CAPTCHA/email-verification gate prior to social actions. | `INT-RATE-01` |
| **TM-12** | **E**levation of Privilege | Admin Portal & Group Roles | Standard user navigates to `/admin` or calls moderation Server Action; regular Frenzy member attempts to kick group owner. | Critical | Dual enforcement: Next.js Server Action checks `has_admin_role()` AND PostgreSQL RLS rejects unauthorized mutations; group mutations check `conversation_members.role IN ('owner','admin')` on backend. | `E2E-22`, `INT-ADM-01` |

---

## 3. Residual Risks & Transparent User Disclosures

1. **Analog Hole / Screen Capture:** No web or mobile software can prevent a recipient from photographing their display with a second camera or using OS-level screen recording on desktop browsers. Frens explicitly informs users before sending their first Drop or enabling Vanish: *"Only share Drops with frens you trust — screen capture or external cameras cannot be prevented on all devices."*
2. **Client Search vs. Server Blindness:** For E2EE conversations, server-side full-text search cannot index ciphertext without breaking E2EE; therefore search operates locally over decrypted messages stored in session/device cache.
3. **Un-Audited Prototype Notice:** Until external cryptographic review is completed, E2EE key management is surfaced transparently with prototype labeling.
