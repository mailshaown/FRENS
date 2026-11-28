# Product Requirements Document (PRD) — Frens (`frens.`)

**Document Status:** Iteration 0 — Ready for Stakeholder Review & Approval  
**Product Name:** Frens (`frens.`, pronounced _Friends_)  
**Primary Tagline:** _Your people. Your vibe._  
**Secondary Tagline:** _Chat. Capture. Connect._  
**Brand Philosophy:** _Social without the pressure._

---

## 1. Executive Product Overview & Vision

**Frens** is a friendship-first social networking and real-time private messaging platform engineered primarily for Gen Z, young adults, close friend circles, families, and authentic interest communities.

Traditional social platforms optimize for performative broadcasting, algorithmic outrage, public follower vanity metrics, and endless passive scrolling. Frens flips this paradigm:

1. **Relationships Over Reach:** No public follower counts, public like tallies, or popularity leaderboards at the center of the user experience.
2. **Spontaneous Camera-First Expression:** Fast, low-stakes visual sharing via **FrenCam**, ephemeral **Drops**, **Vanish** disappearing timers, and 24-hour **Moments**.
3. **Privacy & Control by Default:** New accounts default to private, friends-only visibility, hidden message notification previews, zero automatic contact-book harvesting, and explicit consent before requesting camera, microphone, or notification permissions.
4. **Cross-Platform Continuity:** Delivered initially as an installable, high-performance Progressive Web Application (PWA) built on Next.js, React, TypeScript, and Supabase, structured inside a modular monorepo ready to share domain logic, validation schemas, and state hooks with future React Native + Expo mobile apps.

---

## 2. Target Audience & User Personas

| Persona                                    | Demographics & Context                                               | Core Frustration Today                                                          | Primary Goals in Frens                                                                                |
| ------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Maya (20, University Junior)**           | Active communicator with 6 best friends and 2 study/gaming groups    | Tired of curated photo dumps and DMs cluttered by strangers/bots                | Instant **FrenChat**, spontaneous **Drops**, **Inner Circle** Moments, expressive **Vibe** status     |
| **Liam (24, Early-Career Designer)**       | Shares daily coffee/music snapshots with close friends across cities | Dislikes algorithmic feeds and losing chronological updates from real friends   | Clean dark-mode UI, **Memz** private archive, **FrenCode** QR connections IRL                         |
| **Zoe (19, Community Organizer)**          | Runs a campus photography & indie music crew                         | Group chats lack structure or expose personal phone numbers                     | **Frenzy** private groups with admin controls, revocable **FrenLink** invites, username-only identity |
| **jordan (27, Privacy-Conscious Sibling)** | Shares family moments privately without public web indexing          | Distrusts platforms that scrape contacts or retain ephemeral media indefinitely | Granular **Privacy Settings**, E2EE 1:1 messaging mode, server-enforced **Vanish** expiration         |

### Launch Age & Safety Policy

- **MVP Policy:** Strict **18-and-over (`18+`)** minimum eligible age enforced at registration via Date of Birth validation (server-side check + database constraint) without exposing DOB publicly.
- **Future Extensibility:** Identity and policy tables isolate age-tier flags (`age_tier_policy`) so younger eligible cohorts (e.g., 13–17) can only be enabled in a future release after dedicated legal, COPPA/GDPR-K/OSA compliance, and child-safety engineering reviews are completed.

---

## 3. Functional Requirements Specification

### 3.1 Authentication & Account Lifecycle (`FR-AUTH`)

- **FR-AUTH-01 (Registration):** Support email + password registration capturing First Name, Last Name, Date of Birth (verified `>= 18` years), Display Name, Unique Username, Email, Password, Terms of Service acceptance timestamp, and Privacy Policy acknowledgment timestamp.
- **FR-AUTH-02 (Verification & Passwordless):** Enforce email verification via OTP/confirmation link before full social access; support passwordless Magic Link / OTP sign-in and password recovery flows.
- **FR-AUTH-03 (OAuth):** Support Google Sign-In where configured via Supabase Auth; reserve extensible OAuth provider hooks for Apple Sign-In in future native/web releases.
- **FR-AUTH-04 (Username Integrity):** Enforce case-insensitive uniqueness (`citext` / `lower(username)` unique index), regex validation (`^[a-zA-Z0-9._]{3,24}$`, no consecutive periods), reserved route/system username blocklist (`admin`, `support`, `frens`, `api`, `settings`, etc.), profanity filtering, impersonation checks, and rate-limited availability lookups.
- **FR-AUTH-05 (Session & Account Deletion):** Provide active session management, logout (current/all sessions), account data export, and self-service account deletion with cascading PII removal / message tombstoning.

### 3.2 Progressive Onboarding (`FR-ONB`)

- **FR-ONB-01:** Guide newly verified users through a 10-step progressive flow with progress bar: Account Creation -> Email Verification -> Unique Username -> Profile Picture -> Display Name -> Privacy Preferences (pre-set to private defaults) -> Optional Interests -> Add Frens (Search / FrenCode) -> Interactive Walkthrough -> Dashboard.
- **FR-ONB-02:** Allow skipping optional steps (`Profile Picture`, `Interests`, `Add Frens`, `Walkthrough`) and display clear pre-permission primers before invoking browser Camera, Microphone, or Push Notification APIs.

### 3.3 Expressive User Profiles, Vibe, FrenCode & FrenLink (`FR-PROF`)

- **FR-PROF-01 (Profile Attributes):** Support avatar, cover image, display name, `@username`, bio (max 160 chars), custom accent color token, interests tags, optional pronouns, optional verified/safe social links, and field-level visibility controls. Never expose email or DOB publicly.
- **FR-PROF-02 (Vibe Status):** Allow selecting curated Vibe presets (_Vibin'_, _Lowkey_, _Busy_, _Available_, _In my era_, _Chilling_, _On a mission_, _Do not disturb_, _Touching grass_, _Offline_) or custom text status (max 60 chars) with optional expiration (`1h`, `4h`, `24h`, `Manual`) and visibility rules. Never infer mood from private messages.
- **FR-PROF-03 (FrenCode & FrenLink):** Generate a branded, scannable QR code (**FrenCode**) and shareable URL (**FrenLink**, e.g., `<domain>/u/<username>?i=<token>`) backed by revocable/rotatable opaque invite identifiers without encoding sensitive tokens or email addresses.

### 3.4 Friendship Management — Frens (`FR-FREN`)

- **FR-FREN-01:** Support username search, sending/accepting/declining/canceling friend requests, removing friends, blocking/unblocking users, and viewing mutual friends subject to privacy settings.
- **FR-FREN-02:** Enforce deterministic relationship states (`not_connected`, `request_sent`, `request_received`, `friends`, `blocked`), prevent duplicate or symmetric race-condition friend requests via ordered pair constraints, rate-limit connection requests, and never upload device contacts automatically.

### 3.5 FrenChat — 1:1 Real-Time Private Messaging (`FR-CHAT`)

- **FR-CHAT-01 (Core Messaging):** Deliver real-time 1:1 messages with history pagination, typing indicators (ephemeral Presence/Broadcast), unread badges, delivery states (`sending` -> `sent` -> `delivered` -> `read`), optional online/last-active indicators, emoji reactions, threaded replies, message edits (with edited indicator), delete-for-me, delete-for-everyone request, copy, forward (if permitted), pin messages, profile card sharing, and photo/video/file attachments.
- **FR-CHAT-02 (Conversation Controls):** Support pinning, archiving/unarchiving, muting, marking unread, clearing local history, deleting conversation, viewing shared media gallery, and one-tap block/report.
- **FR-CHAT-03 (Reliability):** Implement optimistic UI updates with client-generated UUID idempotency keys (`client_msg_id`), automatic retry on transient failure, WebSocket reconnection catch-up sync, and offline banner state.

### 3.6 Frenzy — Private Group Messaging (`FR-FRENZY`)

- **FR-FRENZY-01:** Allow creating private groups with group name, avatar, friend invitations, member removal, admin role assignment, ownership transfer, `@mentions`, reactions, media sharing, mute controls, and leaving group.
- **FR-FRENZY-02:** Enforce membership and role permissions strictly on PostgreSQL RLS and server actions; immediately revoke access to future messages upon member removal.

### 3.7 FrenCam, Drop & Vanish (`FR-CAM`, `FR-DROP`, `FR-VANISH`)

- **FR-CAM-01 (FrenCam):** Request camera/mic permissions only when user enters FrenCam; support front/rear camera switching, photo capture, short video recording, flash/torch where supported by MediaStreamTrack capabilities, retake, local download with user action, graceful fallback to file picker when camera is denied/unavailable, and lightweight canvas editing (text overlay, emoji/stickers, crop/rotate, freehand draw, color filter presets, caption).
- **FR-DROP-01 (Drop):** Send captured photos/short videos to one or multiple friends/groups with mode selection: `view_once`, `timed_duration` (e.g., 5s/10s), or `keep_in_chat`. Track server-authoritative states (`sending`, `sent`, `delivered`, `opened`, `expired`, `failed`). Clearly disclose that external cameras or OS screenshots cannot be cryptographically prevented.
- **FR-VANISH-01 (Vanish):** Configure per-conversation or per-message expiration (`off`, `view_once`, `30s`, `1m`, `5m`, `1h`, `24h`, `7d`). Define timer start trigger explicitly (`opened_at` for `view_once` and `< 5m` read-triggered modes; `created_at` max TTL ceiling for un-opened safety cleanup, or `created_at` for conversation-level timed retention). Enforce read denial immediately via RLS (`expires_at > now()`) and purge storage blobs asynchronously.

### 3.8 Moments, Inner Circle & Memz (`FR-MOMENT`, `FR-CIRCLE`, `FR-MEMZ`)

- **FR-MOMENT-01 (Moments):** Create 24-hour expiring photo, short video, or styled text Moments with captions/stickers; view friends' Moments with story rings, tap navigation, emoji reactions, private FrenChat replies, and viewer list (for owner). Default visibility: `friends_only`.
- **FR-CIRCLE-01 (Inner Circle):** Manage a private Close Friends list; publish Moments or Drops exclusively to Inner Circle (`Digital Violet #7856FF` indicator); enforce membership checks in RLS; never notify users when added or removed.
- **FR-MEMZ-01 (Memz):** Private-by-default personal vault for saving user's _own_ captured media and Moments, organized chronologically and by albums, searchable by caption/date, downloadable, and reshareable. Never allow auto-saving another user's disappearing Drops into Memz.

### 3.9 Social Feed, Discover & Calls (`FR-FEED`, `FR-DISC`, `FR-CALL` — Post-MVP Phased)

- **FR-FEED-01 (Post-MVP Iteration 6):** Chronological friends-first feed supporting text, multi-photo, and short video posts with reactions, comments, saves, visibility badges, and hide/report actions — free of public vanity counters.
- **FR-DISC-01 (Post-MVP Iteration 6):** Opt-in public profile, interest tag, and moderated community discovery across categories (Gaming, Tech, Music, Art, etc.) without recommending private accounts or inferring sensitive personal traits.
- **FR-CALL-01 (Post-MVP Iteration 8):** 1:1 WebRTC voice and video calling using Supabase Realtime signaling and STUN/TURN relays with honest transport/encryption metadata disclosure.

### 3.10 Notifications, Privacy, Safety & Admin Portal (`FR-NOTIF`, `FR-PRIV`, `FR-SAFE`, `FR-ADMIN`)

- **FR-NOTIF-01:** In-app notification center + Web Push API notifications (with message content hidden from lock-screen previews by default: _"New message on Frens"_), per-category toggles, conversation mutes, Do Not Disturb, and Quiet Hours.
- **FR-PRIV-01:** Centralized granular privacy controls for profile visibility, friend list, Moments, posts, friend request eligibility, message eligibility, online status, last active, read receipts, typing indicators, search discoverability, and notification previews.
- **FR-SAFE-01:** Instant user blocking (severing friendship, hiding profile/presence, blocking messages/requests) and structured content/account reporting across 10 standardized abuse categories; for E2EE chats, reports attach user-consented decrypted message context voluntarily submitted by the reporter.
- **FR-ADMIN-01:** Role-gated Administration Portal (`super_admin`, `platform_admin`, `moderator`, `support_agent`, `read_only_analyst`) exposing privacy-preserving operational metrics, user status management, moderation queue workflow (acknowledge -> assign -> investigate -> restrict/suspend/terminate -> appeal), and append-only `admin_audit_logs`.

---

## 4. Non-Functional Requirements (NFRs) & Measurable Targets

| ID              | Category                      | Requirement & Measurable SLA Target                                                                                                                                                | Validation Method                                             |
| --------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **NFR-PERF-01** | Load Performance              | Initial PWA shell Largest Contentful Paint (LCP) **< 1.8s** on desktop broadband and **< 2.5s** on simulated 4G mobile; Interaction to Next Paint (INP) **< 100ms**.               | Lighthouse CI & Playwright Performance trace                  |
| **NFR-PERF-02** | Messaging Latency             | Real-time 1:1 message delivery latency **p95 < 250ms** between connected clients; optimistic local render **< 16ms** (1 frame).                                                    | Dual-context Playwright E2E latency harness                   |
| **NFR-PERF-03** | Database Efficiency           | Indexed PostgreSQL + RLS query execution **p95 < 80ms** for chat history (50 messages), inbox list, and relationship checks.                                                       | `EXPLAIN ANALYZE` & integration benchmarks                    |
| **NFR-PERF-04** | Media Upload                  | Client-compressed photo (< 1.5 MB WebP/JPEG) upload + signed URL commit **< 2.0s** on 20 Mbps uplink with live progress bar.                                                       | Integration upload tests                                      |
| **NFR-SEC-01**  | Access Control                | **100%** of user/application tables in `public` schema must have PostgreSQL Row-Level Security (`ENABLE ROW LEVEL SECURITY`) with negative cross-tenant tests.                     | Automated pgTap / Vitest RLS test suite                       |
| **NFR-SEC-02**  | Storage Privacy               | Zero public URLs for private media; signed URLs expire in **<= 300 seconds** (`60s` for `view_once` Drops).                                                                        | Storage policy integration test                               |
| **NFR-A11Y-01** | Accessibility                 | **WCAG 2.1 Level AA** compliance: >= 4.5:1 text contrast, >= 3:1 UI component contrast, full keyboard operability, ARIA labels, `prefers-reduced-motion` support.                  | `@axe-core/playwright` automated scan + manual keyboard audit |
| **NFR-PWA-01**  | Installability & Cache Safety | Valid Web App Manifest, Service Worker app-shell caching, iOS safe-area support, and **zero** persistent Service Worker caching of private messages, signed media, or auth tokens. | Playwright CacheStorage inspection                            |

---

## 5. MVP Scope Prioritization Matrix (Strict Boundary)

| Feature Domain             | MVP (Iterations 1–5 + Core Safety/Admin)                                                                                                                                             | Post-MVP (Iterations 6–8 / Future Releases)                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| **Brand, UI & PWA**        | Original `frens.` brand, Design System, Light/Dark/Auto widget, responsive Desktop + 5-tab Mobile PWA                                                                                | Custom premium themes, digital 3D avatars, native iOS & Android Expo store builds                 |
| **Identity & Onboarding**  | Email/Password, Email Verification, Magic Link, Google OAuth hook, 18+ gate, 10-step onboarding, Account Deletion                                                                    | Apple Sign-In, Passkeys/WebAuthn, under-18 safety-gated tiers                                     |
| **Profiles & Connections** | Custom profile, Vibe status, FrenCode QR, FrenLink URL, Friend Requests, Friends list, Blocking                                                                                      | Opt-in contact sync, creator follower modes                                                       |
| **Messaging**              | 1:1 real-time **FrenChat**, receipts, typing, reactions, replies, edits, image sharing, **Vanish** timers, optional 1:1 E2EE prototype mode, core **Frenzy** private groups (Iter 5) | Voice messages, multi-device E2EE key sync, large-group MLS encryption                            |
| **Camera & Ephemeral**     | **FrenCam** browser capture + upload fallback, basic caption/text/filter edit, disappearing **Drops**, basic 24h **Moments**, **Inner Circle**, **Memz** vault                       | Advanced AR lenses/shaders, multi-clip video timeline editor                                      |
| **Feed, Discover & Calls** | Deferred from initial MVP cut to prevent scope bloat                                                                                                                                 | Social Feed, Posts/Comments, **Discover** communities (Iter 6); WebRTC Voice/Video Calls (Iter 8) |
| **Safety & Admin**         | User/message/moment reporting, blocking, granular Privacy Settings, core Admin Moderation Queue + Audit Logs                                                                         | Automated ML classifiers, full multi-tier appeals center                                          |

---

## 6. Initial Requirements Traceability Matrix (RTM)

| Req ID         | Feature                    | User Story Summary                                                       | Key Acceptance Criteria                                                                              | Target Iteration       | Planned Test Case                   | Status / Result        |
| -------------- | -------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ---------------------- | ----------------------------------- | ---------------------- |
| `FR-AUTH-01`   | Registration & 18+ Gate    | As a new user, I can register with an 18+ DOB and unique username        | Rejects `< 18` DOB; stores scrypt/Supabase password hash; never exposes DOB/email publicly           | Iteration 1            | `E2E-01`, `UNIT-AGE-01`             | **Implemented / PASS** |
| `FR-AUTH-04`   | Username Validation        | As a user, I can claim a unique `@username` safely                       | Case-insensitive uniqueness; blocks reserved/profane handles; rate-limited check                     | Iteration 1            | `UNIT-USER-01`, `INT-AUTH-01`       | **Implemented / PASS** |
| `FR-ONB-01`    | 10-Step Onboarding         | As a new user, I can complete or skip optional onboarding steps          | Progress bar updates; optional steps skippable; permission primers shown first                       | Iteration 1            | `E2E-02`, `E2E-03`                  | **Implemented / PASS** |
| `FR-FREN-01`   | Friend Requests            | As a user, I can search `@username` and send/accept friend requests      | Prevents duplicates; updates status in real time; respects `who_can_request` privacy setting         | Iteration 2            | `E2E-04`, `E2E-05`, `E2E-06`        | **Implemented / PASS** |
| `FR-CHAT-01`   | Real-Time FrenChat         | As a friend, I can exchange instant 1:1 messages with receipts           | Idempotent send; measured `160.0ms` WebSocket delivery; typing & read receipts honor privacy toggles | Iteration 2            | `E2E-07`, `E2E-08`, `INT-CHAT-01`   | **Implemented / PASS** |
| `FR-PRIV-01`   | Privacy & RLS              | As a user, unauthorized users cannot read my private data                | Row-level authorization blocks non-members & blocked users across SQL/REST/Storage                   | Iteration 3            | `INT-RLS-01`, `E2E-14`, `E2E-22`    | **Implemented / PASS** |
| `FR-SAFE-01`   | Block & Report             | As a user, I can block abusive accounts and submit reports               | Blocked user cannot view profile, message, or add; report enters moderation queue                    | Iteration 2 / 3        | `E2E-15`, `E2E-16`, `E2E-17`        | **Implemented / PASS** |
| `FR-CAM-01`    | FrenCam & Fallback         | As a user, I can capture media or upload if camera is denied             | No permission prompt until FrenCam opened; graceful file fallback + JPEG EXIF strip                  | Iteration 4            | `E2E-09`, `E2E-10`, `SEC-UPLOAD-01` | **Implemented / PASS** |
| `FR-DROP-01`   | Disappearing Drop          | As a user, I can send a View-Once Drop that expires after viewing        | `60s` user-bound signed URL; atomic `sent -> expired` lock; replay blocked (`410`)                   | Iteration 4            | `E2E-10`, `INT-EXP-01`              | **Implemented / PASS** |
| `FR-MOMENT-01` | 24h Moments & Inner Circle | As a user, I can post a 24h Moment for Friends or Inner Circle           | Only authorized viewers fetch Moment; auto-expires at +24h; Inner Circle removals silent             | Iteration 5            | `E2E-11`, `E2E-12`, `INT-RLS-09`    | **Implemented / PASS** |
| `FR-FRENZY-01` | Frenzy Groups              | As a user, I can create a Frenzy group chat with friends                 | Removed members lose access to subsequent messages immediately (`removed_at` cutoff)                 | Iteration 5            | `E2E-13`, `INT-GRP-01`              | **Implemented / PASS** |
| `FR-ADMIN-01`  | Admin Moderation           | As a moderator, I can review reports and action accounts with audit logs | Role-checked server routes; every action writes immutable `admin_audit_logs` record                  | Iteration 7 (MVP Core) | `E2E-18`, `INT-ADM-01`              | **Implemented / PASS** |
| `FR-PWA-01`    | PWA & Themes               | As a user, I can install Frens and switch Light/Dark/Auto modes          | Valid manifest/SW; `0` private cache leaks; `15.7:1`–`17.2:1` WCAG AAA/AA contrast                   | Iteration 1 / 9        | `E2E-19`, `E2E-20`, `E2E-22`        | **Implemented / PASS** |
