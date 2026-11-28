# Testing Strategy & Quality Assurance Plan — Frens

**Document Status:** Iteration 0 — Automated & Manual QA Specification

---

## 1. Testing Pyramid & Tooling

| Layer                                      | Framework & Tools                                                 | Scope                                                                                                                                                                                        | Target Execution Cadence      |
| ------------------------------------------ | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| **Static Analysis**                        | TypeScript (`tsc --noEmit`), ESLint, Prettier                     | Strict null safety, banned XSS APIs, import boundaries                                                                                                                                       | Every save & CI commit        |
| **Unit Testing**                           | **Vitest**                                                        | Zod validators, 18+ age math, username profanity/reserved filters, Vanish/Drop expiration calculators, relationship state transitions, permission evaluators                                 | Every iteration & CI commit   |
| **Integration & Security Testing**         | **Vitest** + Local Supabase PostgreSQL / Storage                  | Row-Level Security (positive & negative cross-user probes), `open_drop` race locks, Frenzy member-removal read cutoff, Storage upload MIME/size enforcement, `admin_audit_logs` immutability | Every backend change & CI run |
| **End-to-End (E2E) & Multi-User Realtime** | **Playwright** (Multi-BrowserContext + Mobile Viewport Emulation) | Complete 22 user journeys across Desktop & Mobile viewports, Light/Dark modes, offline/reconnect simulation, screenshot capture                                                              | Every iteration exit gate     |
| **Accessibility & Performance**            | `@axe-core/playwright` + Lighthouse CI                            | WCAG 2.1 AA contrast, ARIA labels, keyboard focus traps, PWA manifest/cache hygiene, LCP/INP budgets                                                                                         | Iterations 1, 5, and 9        |

---

## 2. Synthetic Test Data Governance

- **Zero Real User Data:** All automated and manual test suites strictly generate synthetic accounts (`@maya_test_<runId>`, `@liam_test_<runId>`) on isolated local/ephemeral databases (`supabase/seed.sql`).
- **Deterministic Cleanup:** Each integration/E2E suite scopes synthetic users per worker so parallel Playwright shards never collide.

---

## 3. Mandatory 22 End-to-End Playwright User Journeys (`tests/e2e/`)

| Spec ID  | Scenario                                                                                      | Multi-Context?      | Key Assertions                                                                                      |
| -------- | --------------------------------------------------------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------- |
| `E2E-01` | Register two synthetic users (`18+` verified; `< 18` rejected)                                | Yes (Context A & B) | Rejects underage DOB; creates accounts for Maya & Liam                                              |
| `E2E-02` | Verify accounts via local Inbucket / Mailpit confirmation link                                | Yes                 | Unverified route guard -> verified session established                                              |
| `E2E-03` | Complete onboarding & customize user profiles (avatar, bio, Vibe)                             | Yes                 | Progress indicator advances; optional steps skippable; DOB/email hidden                             |
| `E2E-04` | Search for another user by `@username`                                                        | Context A           | Finds `@liam_test`, respects rate limit & case-insensitivity                                        |
| `E2E-05` | Send a friend request                                                                         | Context A -> B      | Status becomes `Request Sent` (A) & realtime `Request Received` notification (B); duplicate blocked |
| `E2E-06` | Accept a friend request                                                                       | Context B -> A      | Status transitions to `Frens` on both screens without reload                                        |
| `E2E-07` | Start a 1:1 `FrenChat` conversation                                                           | Context A           | Deterministic direct thread opens with composer ready                                               |
| `E2E-08` | Exchange real-time messages, typing indicators, reactions & receipts                          | Context A <-> B     | Sub-second delivery, optimistic -> sent -> read transitions, live emoji reaction                    |
| `E2E-09` | Upload/capture and send an image attachment                                                   | Context A -> B      | Client EXIF stripped, signed URL renders image for B, blocked for unauthenticated Context C         |
| `E2E-10` | Send & open a `View Once` disappearing **Drop**                                               | Context A -> B      | B opens Drop once -> closes -> second open attempt blocked (`Expired`); A sees `Opened` badge       |
| `E2E-11` | Create a 24h **Moment** (Friends & Inner Circle variants)                                     | Context A           | Story ring lights up in Electric Lime (`#D4FC53`) / Digital Violet (`#7856FF`)                      |
| `E2E-12` | View an authorized Moment & verify non-friend exclusion                                       | Context B & C       | Friend B views & reacts; non-friend C receives 0 rows                                               |
| `E2E-13` | Create a **Frenzy** group, chat, and verify removed-member read cutoff                        | Context A, B, D     | Removed member D cannot fetch or receive messages sent after `removed_at`                           |
| `E2E-14` | Configure granular **Privacy Settings** (disable read receipts & online dot)                  | Context B           | A no longer sees B's online indicator or new read timestamps                                        |
| `E2E-15` | Block another user                                                                            | Context A blocks B  | Friendship severed, thread locked                                                                   |
| `E2E-16` | Verify blocked-user restrictions                                                              | Context B -> A      | B cannot view A's profile, send friend request, or post messages to A                               |
| `E2E-17` | Submit a structured safety report                                                             | Context A           | Report saved with acknowledgment receipt & linked `moderation_cases` record                         |
| `E2E-18` | Review & action report through `/admin` portal                                                | Admin Context       | Moderator restricts reported user; `admin_audit_logs` entry verified; non-admin rejected            |
| `E2E-19` | Validate Mobile 5-tab navigation & safe areas (`390×844` viewport)                            | Mobile Context      | Central Camera button, tab state preservation, back/forward history                                 |
| `E2E-20` | Validate Light, Dark & Auto appearance modes + WCAG AA axe scan                               | Desktop & Mobile    | Theme persists across reload; `0` critical/serious contrast violations                              |
| `E2E-21` | Execute self-service **Account Deletion**                                                     | Context B           | Session terminated, profile & private storage purged, cascade verified                              |
| `E2E-22` | Negative security suite: IDOR, expired signed URL, `/admin` privilege escalation, XSS payload | Attacker Context    | All unauthorized probes rejected (`401`/`403`/`404`); script tags rendered inertly as text          |
