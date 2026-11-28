# Test Execution Results & Measured Performance — Frens

**Current Phase:** Frens Network Phase 2 Complete (`Iterations 0–9 + Phase C + Phase 2 Sprints 1–6 — v0.5.0-phase2`)  
**Policy:** Per Engineering Rule #45 (_"Do not fabricate test results"_), all entries below are direct outputs from automated test executions on this environment.

---

## 1. Executed Test Suites Summary (`2026-11-27 UTC`)

| Suite                                  | Command                    | Passed / Total                                            | Duration   | Status   |
| -------------------------------------- | -------------------------- | --------------------------------------------------------- | ---------- | -------- |
| **Static Analysis (`ESLint 10`)**      | `npm run lint`             | `0` errors / `0` warnings                                 | `0.8s`     | **PASS** |
| **Formatting (`Prettier 3`)**          | `prettier --check ...`     | All files clean                                           | `1.2s`     | **PASS** |
| **Unit Tests (`Node 22 Test Runner`)** | `npm run test:unit`        | **12 / 12**                                               | `425.6ms`  | **PASS** |
| **Integration & RLS Security Suite**   | `npm run test:integration` | **6 / 6** (multi-tenant assertions incl. `INT-PHASE2-01`) | `2077.7ms` | **PASS** |
| **Playwright Chromium E2E Journeys**   | `npm run test:e2e`         | **32 / 32** (`E2E-01` through `E2E-32`)                   | `24.1s`    | **PASS** |

---

## 2. Measured Non-Functional & Performance SLAs

| Metric                                         | Target SLA                             | Measured Value                                                          | Verdict  |
| ---------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------- | -------- |
| **Initial Application Shell Load**             | `< 1800ms` Desktop / `< 2500ms` Mobile | **`581.2ms`** (`networkidle`)                                           | **PASS** |
| **Real-Time WebSocket Message Delivery**       | `p95 < 250ms`                          | **`130.2ms`** (browser-to-browser end-to-end)                           | **PASS** |
| **Username Discovery Query Roundtrip**         | `< 200ms` UI / `< 80ms` DB             | **`80.0ms`** (end-to-end UI + API + SQLite)                             | **PASS** |
| **Authenticated Image Upload + Signed Render** | `< 2000ms`                             | **`120.8ms`** (upload + magic-byte check + signed render)               | **PASS** |
| **WCAG 2.1 AA Contrast Ratio**                 | `>= 4.5:1` body / `>= 3.0:1` UI        | **`17.2:1`** Dark · **`17.2:1`** Light · **`15.7:1`** Electric Lime CTA | **PASS** |
| **PWA Service Worker Private Cache Leakage**   | `0` cached `/api/*` entries            | **`0` leaked entries** verified via `window.caches`                     | **PASS** |

---

## 3. All 32 Playwright End-to-End Scenarios (`tests/e2e/run_e2e_suite.py`)

| ID       | User Journey                                                                                                                   | Result   | Evidence                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------- |
| `E2E-01` | Register synthetic users & enforce `18+` age gate (`< 18` rejected)                                                            | **PASS** | `01_landing_dark_concept_c.png`                       |
| `E2E-02` | Verify accounts via cryptographic email confirmation token                                                                     | **PASS** | `02_onboarding_and_verification.png`                  |
| `E2E-03` | Complete progressive onboarding & create expressive profiles                                                                   | **PASS** | `02_onboarding_and_verification.png`                  |
| `E2E-04` | Search for another user by `@username` (`80.0ms`)                                                                              | **PASS** | `e2e_summary.json`                                    |
| `E2E-05` | Send a friend request                                                                                                          | **PASS** | `e2e_summary.json`                                    |
| `E2E-06` | Accept a friend request across isolated browser contexts                                                                       | **PASS** | `e2e_summary.json`                                    |
| `E2E-07` | Start a deterministic 1:1 `FrenChat` conversation                                                                              | **PASS** | `03_frenchat_realtime_desktop.png`                    |
| `E2E-08` | Exchange real-time WebSocket messages, receipts & reactions (`130.2ms`)                                                        | **PASS** | `03_frenchat_realtime_desktop.png`                    |
| `E2E-09` | Upload & render authenticated signed image in `FrenChat` (`120.8ms`)                                                           | **PASS** | `e2e_summary.json`                                    |
| `E2E-10` | Capture & open a `View Once` disappearing **Drop** (single-view enforced)                                                      | **PASS** | `04_frencam_studio.png`, `05_drop_view_once_open.png` |
| `E2E-11` | Create a 24-hour **Moment**                                                                                                    | **PASS** | `06_moments_24h_viewer.png`                           |
| `E2E-12` | View authorized Moment & verify non-friend exclusion                                                                           | **PASS** | `06_moments_24h_viewer.png`                           |
| `E2E-13` | Create a **Frenzy** private group & sync messages across members                                                               | **PASS** | `10_light_mode_concept_c.png`                         |
| `E2E-14` | Configure granular **Privacy Settings** & rotate **FrenCode** QR                                                               | **PASS** | `07_profile_and_frencode_qr.png`                      |
| `E2E-15` | Block another user                                                                                                             | **PASS** | `e2e_summary.json`                                    |
| `E2E-16` | Verify blocked-user profile (`404`) & request (`400`) restrictions                                                             | **PASS** | `e2e_summary.json`                                    |
| `E2E-17` | Submit a structured safety report with immediate acknowledgment                                                                | **PASS** | `e2e_summary.json`                                    |
| `E2E-18` | Review report & suspend account via `/admin` with append-only audit log                                                        | **PASS** | `08_admin_moderation_portal.png`                      |
| `E2E-19` | Validate Mobile 5-tab navigation & central Camera button (`390×844`)                                                           | **PASS** | `09_mobile_5tab_navigation.png`                       |
| `E2E-20` | Validate Light, Dark & Auto modes + persistence + WCAG AA contrast                                                             | **PASS** | `10_light_mode_concept_c.png`                         |
| `E2E-21` | Execute self-service **Account Deletion** & verify cascade (`401`/`404`)                                                       | **PASS** | `e2e_summary.json`                                    |
| `E2E-22` | Reject XSS, disguised script uploads (`400`), stolen signed URLs (`403`), `/admin` escalation (`403`) & SW cache leaks         | **PASS** | `e2e_summary.json`                                    |
| `E2E-23` | Record, upload & play back authenticated WAV **Voice Message** in `FrenChat`                                                   | **PASS** | `e2e_summary.json`                                    |
| `E2E-24` | Initiate, accept & end real-time **Voice Call** over WebSockets with Call History                                              | **PASS** | `e2e_summary.json`                                    |
| `E2E-25` | Publish chronological **Social Feed** post, react, comment & join **Discover Community**                                       | **PASS** | `11_discover_feed_communities_and_search.png`         |
| `E2E-26` | Execute **Global Search** across authorized posts, communities, users & memories                                               | **PASS** | `11_discover_feed_communities_and_search.png`         |
| `E2E-27` | Verify 1:1 **E2EE Safety Number & X25519 Fingerprints** and enable Prototype E2EE                                              | **PASS** | `e2e_summary.json`                                    |
| `E2E-28` | Enroll **TOTP 2FA**, manage **Active Device Sessions** & configure **Notification Categories**                                 | **PASS** | `12_phase_c_security_2fa_sessions_e2ee.png`           |
| `E2E-29` | Configure **Profile Vibes** field-level privacy & decode Gen Z expressions in **Vibe Check** (`No Cap`, `Ate`, `Bet`)          | **PASS** | `13_phase2_crews_sidequests_sparks_loop.png`          |
| `E2E-30` | Create **Crew** & invite-only **SideQuest** and enforce Parent Crew Lead exclusion boundary (`403 SIDEQUEST_PRIVATE_BOUNDARY`) | **PASS** | `13_phase2_crews_sidequests_sparks_loop.png`          |
| `E2E-31` | Enforce **OP-Controlled Sharing** request, destination grant approval & immediate access revocation                            | **PASS** | `13_phase2_crews_sidequests_sparks_loop.png`          |
| `E2E-32` | Publish in **The Loop** (`Why Am I Seeing This?`), launch interactive **Spark** & graduate **Thread** to clean **SideQuest**   | **PASS** | `13_phase2_crews_sidequests_sparks_loop.png`          |
