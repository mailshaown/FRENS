# Changelog — Frens

All notable architectural, design, and engineering changes to **Frens** are documented in this file.

## [0.5.0-phase2] — 2026-11-27

### Added (Frens Network Phase 2 — Profile Vibes, Crews, SideQuests, OP-Controlled Sharing, The Loop, Sparks, Threads & Vibe Check)

- **Sprint 1 — `Profile Vibes` & Field-Level Privacy (`/api/me/profile-vibes`, `/api/profile-vibes/:handle`):**
  - Added temporary Vibe statuses (`Locked In`, `Lowkey`, `Just Vibing`, `AFK`, `Touching Grass`, `In My Era`, `Down to Hang`, `Do Not Disturb`, `Custom Vibe`) with optional expiration, favorite music, hobbies, games, profile emoji, licensed track metadata, and field-level privacy controls (`public`, `friends`, `selected_crews`, `only_me`).
  - Enforced strict membership privacy: private Crews and all SideQuest memberships are never exposed on Profile Vibes.
- **Sprint 2 — `Crews` & `SideQuests` ("Private Circles Within Circles" — `/api/crews*`, `/api/sidequests*`):**
  - Implemented `Crews` with `private` default visibility (`private`, `request_to_join`, `public`), `crew_lead`/`admin`/`moderator`/`member` roles, invitations, and join request approvals.
  - Implemented `SideQuests` allowing any active Crew member to freely start an invite-only subgroup branching from a Crew (or parent SideQuest up to 4 levels deep) without requiring Parent Crew Lead approval.
  - Enforced strict backend isolation (`SIDEQUEST_PRIVATE_BOUNDARY`): Parent Crew members and even Parent Crew Leads (`crew_lead`) cannot discover, view, or access unauthorized SideQuests, their member lists, posts, or threads.
- **Sprint 3 — `OP-Controlled Sharing` ("Your Post. Your Call." — `/api/scoped-posts*`, `/api/sharing*`):**
  - Built centralized content-level authorization (`canUserViewScopedPost`) and cross-boundary `SharingRequest` / destination-scoped `SharingGrant` workflows.
  - Pending or declined sharing requests keep content 100% locked from the target destination; Crew Leads cannot override OP permissions (`OP_AUTHORITY_ONLY`).
  - Approved sharing requests create traceable destination-scoped references (not uncontrolled duplicate copies), and `revokeSharingGrant` immediately invalidates destination access.
- **Sprint 4 — `The Loop` Intelligent Discovery Feed (`/api/loop*`):**
  - Added 5 feed views (`For Your Vibe`, `Following`, `My Frens`, `My Crews`, `Explore`) with transparent `"Why Am I Seeing This?"` explanations and user topic controls (`more`, `less`, `not_my_vibe`, `muted`).
- **Sprint 5 — `Sparks` & Focused Discussion `Threads` (`/api/sparks*`, `/api/threads*`):**
  - Added `Sparks` (`hangout`, `poll`, `discussion`, `activity`, `plan`) with scoped external guest containment (approved external guests gain access only to the Spark discussion, never to the originating private Crew or SideQuest).
  - Added Focused Discussion `Threads` with explicit `Graduate to SideQuest` (`graduateThreadToSideQuest`) that creates a clean SideQuest without auto-migrating prior messages.
- **Sprint 6 — `Vibe Check` Contextual Gen Z Language Assistant (`/api/vibe-check*`):**
  - Added a 100% local, privacy-preserving slang dictionary and contextual phrase decoder pre-seeded with 14 expressions (`No Cap`, `Bet`, `Lowkey`, `Highkey`, `Rizz`, `Delulu`, `It's Giving`, `Ate`, `Let Him Cook`, `IYKYK`, `Main Character Energy`, `Touch Grass`, `Cooked`, `Sus`), bookmarks, and term suggestions.
- **Phase 2 Database Migration & Automated Verification (`32/32` E2E, `6/6` Integration, `12/12` Unit):**
  - Added additive PostgreSQL migration (`supabase/migrations/20261127000004_phase2_crews_sidequests_op_sharing_sparks_loop_vibecheck.sql`), `docs/PHASE2_ARCHITECTURE.md`, `INT-PHASE2-01`, and Playwright scenarios `E2E-29` through `E2E-32`.

## [0.4.0] — 2026-11-27

### Added (Phase C Enterprise Security, Device Sessions, TOTP 2FA & E2EE Key Verification)

- **RFC 6238 TOTP Two-Factor Authentication (`@frens/security` & `/api/me/2fa/*`):**
  - Base32 secret generation, `otpauth://` URI provisioning, 6-digit HMAC-SHA1 verification with `[-1, 0, +1]` clock-drift tolerance, and recovery backup codes, plus Phase C PostgreSQL migration (`supabase/migrations/20261127000003_phase_c_security_sessions_2fa.sql`).
- **Active Device Sessions & Remote Revocation (`/api/me/sessions/*`):**
  - Live device session inventory in `Settings` displaying active device labels, `Current` badge, individual device revocation, and one-click `Revoke Other Devices`.
- **1:1 Prototype E2EE Safety Number & Key Fingerprint Modal (`/api/conversations/:id/e2ee`):**
  - Out-of-band 12-group SHA-256 numeric Safety Number and X25519 key fingerprint verification dialog in 1:1 `FrenChat` with live Prototype E2EE toggle.
- **Granular Notification Category Controls (`/api/me/notifications`):**
  - Category-level toggles for Web Push, Direct Messages & Frenzy Groups, Incoming Fren Requests, 24h Moments & Reactions, and Instant Drops.
- **Automated Verification (`28/28` E2E, `5/5` Integration, `12/12` Unit):**
  - Added `UNIT-TOTP-01`, `INT-PHASE-C-SEC-01`, `E2E-27`, and `E2E-28`.

## [0.3.0-full-platform] — 2026-11-27

### Added (Post-MVP Iterations 6, 7 Expansion, 8 & 9 QA)

- **Iteration 6 — Chronological Social Feed & 10-Category Discover Communities:**
  - Added Phase B PostgreSQL migration (`supabase/migrations/20261127000002_social_feed_communities_calls.sql`) and local SQLite persistence for `communities`, `community_members`, `posts`, `post_media`, `comments`, `post_reactions`, `saved_posts`, `hidden_posts`, and `follows`.
  - Auto-seeded all 10 approved Discover community categories (`Gaming`, `Technology`, `Music`, `Travel`, `Food`, `Photography`, `Art`, `Sports`, `Education`, `Lifestyle`) with Join/Leave toggles and category filters.
  - Built pressure-free chronological Social Feed with `Frens Only`, `Public`, and `Only Me` visibility, emoji reactions, threaded comments, post saving, and post hiding.
- **Iteration 7 Expansion — Administration User Directory & Community Metrics:**
  - Expanded `/admin` portal with active community counts and a recent user account directory (`account_status`, `@username`, verification status).
- **Iteration 8 — Voice Messages, WebRTC Voice & Video Calls, Global Search & Mobile Workspace:**
  - Added binary magic-byte verification for WAV (`RIFF....WAVE`), Ogg (`OggS`), and WebM (`audio/webm`) audio files in `@frens/utils` and private `voice-notes` bucket storage with inline `<audio controls>` playback in `FrenChat`.
  - Added WebRTC Voice & Video Call session lifecycle (`call_sessions`, `/api/calls/start`, `/api/calls/update`, `/api/calls`, real-time WebSocket `call:incoming`, `call:updated`, and `webrtc:signal` relay, plus missed-call notifications and call history modal).
  - Added Section 34 Global Authorized Search (`GET /api/search?q=...`) across `@username`s, friends, non-E2EE conversations, public posts, communities, interests, and private `Memz`.
  - Created React Native + Expo Router mobile workspace (`apps/mobile/app/_layout.tsx`, `apps/mobile/app/(tabs)/index.tsx`) sharing `@frens/ui`, `@frens/types`, and `@frens/utils`.
- **Iteration 9 — Expanded Automated Verification:**
  - Verified `11/11` Unit tests, `4/4` Integration & RLS test suites (`INT-FEED-CALL-SEARCH-01`), and `26/26` Playwright Chromium E2E scenarios (`E2E-01` through `E2E-26`).

## [0.2.0-mvp] — 2026-11-27

### Added (MVP Implementation — Iterations 1, 2, 3, 4, 5, Core 7 & 9 QA)

- **Monorepo & Shared Domain Packages:** `@frens/config`, `@frens/types`, `@frens/utils`, `@frens/security` (`scrypt`, HMAC signed URLs, X25519 + HKDF + AES-256-GCM prototype E2EE, strict CSP), and `@frens/ui` implementing Stakeholder-Approved **Logo Concept 1 (Kinetic Overlap)** and **Visual Concept C (Editorial Raw / Zine Pulse)**.
- **Supabase PostgreSQL Schema & RLS (`supabase/`):** Complete versioned migration (`20261127000001_mvp_core_schema_and_rls.sql`), `SECURITY DEFINER` RLS helpers, `admin_audit_logs` immutability trigger, and Edge Functions (`cleanup-expired`, `send-push`).
- **Full-Stack Application & Local Zero-Dependency Runtime (`apps/web/`):**
  - Public Landing Page, `18+` Registration, Email Verification, Login, Magic Link / Password Recovery, Self-Service Account Export & Account Deletion.
  - Progressive 10-Step Onboarding with skippable optional steps and pre-permission primers.
  - Responsive Multi-Column Desktop Sidebar + Native-Feel Mobile 5-Tab Navigation Bar with central Electric Lime Camera button + persistent `Light / Dark / Auto` Appearance Widget.
  - Real-time **FrenChat** (1:1) & **Frenzy** (private groups with instant `removed_at` read cutoff) over RFC 6455 WebSockets (`160ms` measured delivery), read receipts, typing indicators, reactions, unsend, and **Vanish** disappearing timers.
  - **FrenCam** studio with opt-in live camera + upload fallback, JPEG EXIF stripping, overlays, and atomic `View Once` / `Timed` **Drops**.
  - 24-hour **Moments**, silent **Inner Circle** close-friends sharing, private **Memz** vault, **Vibe** mood statuses, and revocable **FrenCode** QR / **FrenLink** invites.
  - Safety blocking, structured abuse reporting, and role-gated `/admin` Moderation Portal with append-only `admin_audit_logs`.
- **Automated Verification:** `11/11` Unit tests, `3/3` Database/RLS integration suites, and `22/22` Playwright Chromium end-to-end user journeys passing with captured screenshots.

## [0.1.0-iter0] — 2026-11-27

### Added (Iteration 0 — Discovery, Architecture, Branding & Prototypes)

- Complete PRD, Technical Architecture & ADRs, Database Schema & ERD, STRIDE Threat Model, Privacy Design, Design System, and Interactive Prototype Studio.
