# Development Plan, Milestones & Prioritized Backlog — Frens

**Document Status:** Iteration 0 — Approved Execution Blueprint Pending Stakeholder Sign-Off

---

## 1. Iterative Development Milestones (Iterations 0–9)

| Milestone                                                                               | Scope Summary                                                                                                                                                                                              | Entry Gate                 | Exit Gate / Deliverable                                                                   |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------- |
| **Iteration 0 — Discovery, Architecture & Brand Prototypes** _(Current)_                | PRD, Architecture, ERD, STRIDE Threat Model, Design System, 3 Logos, 3 Visual Concepts, Interactive Prototypes                                                                                             | Initial Project Charter    | Stakeholder approval of Architecture, Logo Concept (1/2/3), and Visual Concept (A/B/C)    |
| **Iteration 1 — Application Foundation**                                                | Monorepo init (`pnpm` + Turborepo), Next.js PWA shell, Design System (`@frens/ui`), Light/Dark/Auto widget, Responsive Nav, Supabase Auth (18+ gate, email verify, recovery), Profiles, 10-Step Onboarding | Iteration 0 Approval       | Passing lint, typecheck, unit tests, & Playwright Auth/Onboarding/Theme E2E tests         |
| **Iteration 2 — Friendship & Real-Time Messaging**                                      | `@username` discovery, Friend Requests, Friendship state machine, 1:1 **FrenChat**, Realtime delivery, Receipts, Typing indicators, Reactions, Replies, Edits, Conversation controls, Blocking & Reporting | Iteration 1 Complete       | Multi-browser Playwright E2E messaging (`p95 < 250ms`), receipt & block verification      |
| **Iteration 3 — Privacy & Security Hardening**                                          | Full RLS audit & negative tests, Private Storage buckets + signed URLs, Privacy Settings center, Rate limiting, E2EE 1:1 prototype mode (`@frens/security`), Security headers & CSP                        | Iteration 2 Complete       | 100% RLS negative test pass (`E2E-22`), CSP validation, upload magic-byte verification    |
| **Iteration 4 — FrenCam, Drops & Vanish**                                               | **FrenCam** WebRTC capture + file fallback, Canvas overlays/filters, **Drop** (`view_once` / `timed` / `keep`), **Vanish** server-authoritative timers (`30s`–`7d`), `pg_cron` cleanup                     | Iteration 3 Security Gate  | Automated Drop open-once & Vanish expiration integration + E2E tests (`E2E-09`, `E2E-10`) |
| **Iteration 5 — Social Experiences**                                                    | 24h **Moments**, **Inner Circle** silent visibility, **Frenzy** private groups (roles & removal cutoff), **Memz** private vault, **Vibe** statuses, **FrenCode** QR & **FrenLink** URLs                    | Iteration 4 Complete       | Moment expiry & Inner Circle isolation tests (`E2E-11..13`)                               |
| **Iteration 6 — Social Feed & Discover** _(Post-MVP Phase)_                             | Chronological Friends Feed, Posts, Comments, Reactions, **Discover** public profiles & moderated interest Communities                                                                                      | Explicit MVP Sign-Off      | Feed pagination, visibility & moderation E2E verification                                 |
| **Iteration 7 — Administration Portal** _(Core Queue in MVP; Full Analytics in Iter 7)_ | Role-gated `/admin`, Aggregate privacy-safe metrics, User management, Moderation queue workflow, Immutable `admin_audit_logs`                                                                              | Safety Schema Ready        | Role boundary tests & end-to-end report -> admin action (`E2E-17`, `E2E-18`)              |
| **Iteration 8 — Voice, Video & Mobile Prep** _(Post-MVP Phase)_                         | Voice notes, 1:1 WebRTC Voice & Video Calls (STUN/TURN evaluation), Advanced Push, `apps/mobile` Expo scaffold                                                                                             | Explicit Post-MVP Approval | Dual-peer WebRTC signaling & media state machine verification                             |
| **Iteration 9 — Comprehensive QA, Accessibility & Release Readiness**                   | Full 22-scenario Playwright regression, `@axe-core` AA audit, Lighthouse PWA/Performance benchmark, Staging & Deployment runbooks                                                                          | Feature Complete Scope     | Zero P0/P1 defects, measured SLA report in `TEST_RESULTS.md`, release sign-off            |

---

## 2. Prioritized Product Backlog (MVP First)

Priority Tiers: **P0** (MVP Critical Path), **P1** (MVP Complete Experience), **P2** (Post-MVP Approved Roadmap).

| Backlog ID | Priority | Iteration | Epic / Feature                 | User Story / Engineering Task                                                                                                                      | Est. Pts | Dependencies       |
| ---------- | -------- | --------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------ |
| `BL-001`   | **P0**   | Iter 1    | Monorepo & Tooling             | Initialize `pnpm` + Turborepo (`apps/web`, `packages/*`, `supabase/`), ESLint, Prettier, TypeScript strict, Vitest, Playwright, GitHub Actions CI  | 5        | Iter 0 Approval    |
| `BL-002`   | **P0**   | Iter 1    | Design System & Theme          | Build `@frens/ui` 24 accessible primitives, chosen Logo SVG + play-once animation, and zero-FOUC Light/Dark/Auto Appearance Widget                 | 8        | `BL-001`           |
| `BL-003`   | **P0**   | Iter 1    | Public Landing & Legal         | Build public Landing Page (`frens.`), Hero preview, FAQ, Privacy Policy, Terms of Service, Community Guidelines                                    | 5        | `BL-002`           |
| `BL-004`   | **P0**   | Iter 1    | Auth & 18+ Verification        | Implement Supabase Auth (Sign Up with 18+ DOB check, Email Verify, Login, Magic Link, Password Reset, Session Mgmt, Account Deletion)              | 8        | `BL-001`           |
| `BL-005`   | **P0**   | Iter 1    | Profiles & Onboarding          | Implement `profiles`, `privacy_settings` (private defaults), rate-limited `@username` validator, and 10-step skippable Onboarding flow             | 8        | `BL-004`           |
| `BL-006`   | **P0**   | Iter 1    | Navigation & PWA Shell         | Build 5-tab Mobile Bottom Nav (central Camera button), multi-column Desktop Sidebar, Web App Manifest, and safe Service Worker                     | 5        | `BL-002`           |
| `BL-007`   | **P0**   | Iter 2    | Frens Relationship Engine      | Implement username search (`pg_trgm`), send/accept/decline/cancel Friend Requests, Mutuals, Unfriend, and Block/Unblock (`blocked_users`)          | 8        | `BL-005`           |
| `BL-008`   | **P0**   | Iter 2    | FrenChat Core & Realtime       | Implement 1:1 `conversations` & `messages`, optimistic UI (`client_msg_id`), Realtime WebSockets, cursor pagination, and reconnection sync         | 13       | `BL-007`           |
| `BL-009`   | **P1**   | Iter 2    | Receipts, Typing & Actions     | Add Sent/Delivered/Read receipts, Presence/Typing broadcast, Emoji reactions, Replies, Edits, Delete-for-me/everyone, Pin/Archive/Mute             | 8        | `BL-008`           |
| `BL-010`   | **P0**   | Iter 3    | RLS, Storage & Privacy         | Harden all RLS policies, configure private Storage buckets + short-lived signed URLs, EXIF stripping, Magic-byte validation, Privacy Settings UI   | 8        | `BL-008`           |
| `BL-011`   | **P1**   | Iter 3    | Prototype 1:1 E2EE             | Implement `@frens/security` WebCrypto/Sodium key generation (`IndexedDB`), `public_encryption_keys`, safety fingerprint modal, local chat search   | 8        | `BL-010`           |
| `BL-012`   | **P0**   | Iter 4    | FrenCam & Basic Editor         | Build FrenCam (`getUserMedia` front/rear + flash + upload fallback) and `<canvas>` editor (caption, text, stickers, crop/rotate, draw, filters)    | 8        | `BL-010`           |
| `BL-013`   | **P0**   | Iter 4    | Disappearing Drops & Vanish    | Implement `drops` (`view_once`, `timed`, `keep`), atomic `open_drop()` RPC, conversation/message **Vanish** timers (`30s`–`7d`), `pg_cron` sweeper | 8        | `BL-012`           |
| `BL-014`   | **P0**   | Iter 5    | Moments & Inner Circle         | Implement 24h `moments`, story ring bar, Moment theatre viewer, emoji reactions/private replies, and silent `inner_circles` filtering              | 8        | `BL-012`           |
| `BL-015`   | **P1**   | Iter 5    | Frenzy, Memz, Vibe & QR        | Implement **Frenzy** groups (admin roles, member removal cutoff), **Memz** private vault, **Vibe** status picker, **FrenCode** QR & **FrenLink**   | 13       | `BL-008`, `BL-010` |
| `BL-016`   | **P0**   | Iter 3/7  | Safety Reports & Admin MVP     | Implement structured `user_reports`, restricted `/admin` Moderation Queue, account restrict/suspend/restore, and immutable `admin_audit_logs`      | 8        | `BL-010`           |
| `BL-017`   | **P1**   | Iter 5/7  | Notifications & Settings       | Implement In-App Notification Center, Web Push VAPID (hidden previews default), Quiet Hours/DND, Storage/Cache settings, Data Export               | 5        | `BL-008`           |
| `BL-018`   | **P2**   | Iter 6    | Feed & Discover _(Post-MVP)_   | Chronological Social Feed, multi-photo posts, comments, and opt-in **Discover** interest communities                                               | 13       | MVP Sign-Off       |
| `BL-019`   | **P2**   | Iter 8    | Voice/Video Calls _(Post-MVP)_ | Voice messages + 1:1 WebRTC Voice/Video calling with STUN/TURN & call history                                                                      | 13       | Post-MVP Approval  |

---

## 3. Definition of Done (Mandatory Per Feature)

No backlog item transitions to `Done` until all 13 gates pass:

1. Functional requirements & acceptance criteria satisfied.
2. Frontend UI implemented with loading, empty, and error states (zero dead/unlabeled buttons).
3. Real Supabase PostgreSQL / Auth / Storage / Realtime integration (zero hardcoded mock data substituting for backend state).
4. Server-side authorization & PostgreSQL RLS policies enforced and negatively tested.
5. Zod input validation on client & server boundaries.
6. Responsive layout verified across Mobile (`375×812`) and Desktop (`1440×900`).
7. Light Mode, Dark Mode, and Auto Mode contrast & appearance verified.
8. Keyboard navigation, focus rings, ARIA labels, and `prefers-reduced-motion` verified.
9. ESLint and `tsc --noEmit` exit cleanly (`0` errors).
10. Relevant Vitest unit/integration and Playwright E2E specs pass with captured evidence.
11. Documentation & Requirements Traceability Matrix (`RTM`) updated.
12. Known platform or security limitations transparently disclosed in `docs/KNOWN_LIMITATIONS.md`.
