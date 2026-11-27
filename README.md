# frens.

> **Your people. Your vibe.**  
> *Chat. Capture. Connect. — Social without the pressure.*

**Frens** (`frens.`, pronounced *Friends*) is a modern, privacy-conscious, friendship-first social networking and real-time messaging platform designed for Gen Z, young adults, close friend circles, families, and authentic communities.

---

## Project Status & Quick Start

**Current Milestone:** `MVP Complete (Iterations 0–5, Core Admin Moderation & Iteration 9 E2E Verification)`  
**Approved Design Identity:** **Logo Concept 1 (Kinetic Overlap)** + **Visual Concept C (Editorial Raw / Zine Pulse)**

```bash
# Run the zero-dependency full-stack Node 22 + SQLite + WebSocket PWA locally on port 3000
npm run dev:local

# Run ESLint static analysis
npm run lint

# Run unit & database Row-Level Authorization integration suites
npm test

# Run all 22 multi-user Playwright Chromium end-to-end journeys
npm run test:e2e
```

---

## Core Experience Pillars (MVP & Roadmap)

- **FrenChat:** Low-latency 1:1 private messaging with receipts, typing indicators, emoji reactions, replies, edits, and optional prototype 1:1 end-to-end encryption.
- **FrenCam & Drop:** Spontaneous browser/mobile camera capture with graceful upload fallback, overlays, and view-once or timed disappearing **Drops**.
- **Vanish:** Server-authoritative disappearing message timers (`30s` to `7d`) backed by synchronous PostgreSQL RLS cutoffs and automated Storage cleanup.
- **Moments & Inner Circle:** 24-hour social stories defaulting to Friends-Only, plus silent, private **Inner Circle** sharing.
- **Frenzy:** Private group conversations with backend-enforced membership and instant read-cutoff on removal.
- **Memz, Vibe, FrenCode & FrenLink:** Private personal media archive, opt-in ephemeral mood statuses, and revocable QR/link invitations.
- **Trust, Safety & Privacy by Default:** `18+` MVP launch policy, zero contact-book scraping, hidden lock-screen push previews, one-tap blocking/reporting, and role-gated moderation with immutable audit logs.

---

## Planned Technology Stack

| Layer | Technologies |
|---|---|
| **Web Application (PWA)** | Next.js (App Router), React, TypeScript, Tailwind CSS, shadcn/ui, Lucide Icons, Motion, TanStack Query, Zustand |
| **Future Mobile (`apps/mobile`)** | React Native, Expo, Expo Router, Native Camera, Push & SecureStore (sharing `packages/*`) |
| **Backend & Realtime** | Supabase (PostgreSQL 15+, Auth, Realtime WebSockets, Private Storage, Edge Functions, `pg_cron`, Row-Level Security) |
| **Security & Crypto** | HTTPS/TLS 1.3, CSP, Zod Server Validation, Web Crypto API / `libsodium` (`@frens/security`), Immutable Audit Logs |
| **Quality & DevOps** | pnpm Workspaces, Turborepo, ESLint, Prettier, Vitest, Playwright, `@axe-core/playwright`, GitHub Actions |

---

## Complete Documentation Index

| Document | Purpose |
|---|---|
| [PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) | Vision, personas, functional & non-functional specs, MVP matrix, Requirements Traceability Matrix (`RTM`) |
| [TECHNICAL_ARCHITECTURE.md](docs/TECHNICAL_ARCHITECTURE.md) | System diagram, monorepo layout, ADRs (`001`–`006`), module boundaries, technical risk register |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Normalized PostgreSQL schema, Mermaid ERD, indexes, Row-Level Security policies, retention rules |
| [SECURITY_ARCHITECTURE.md](docs/SECURITY_ARCHITECTURE.md) | Auth/session security, E2EE 1:1 prototype design, CSP, upload sanitization, rate limiting |
| [THREAT_MODEL.md](docs/THREAT_MODEL.md) | STRIDE threat analysis across trust boundaries and verified mitigations |
| [PRIVACY_DESIGN.md](docs/PRIVACY_DESIGN.md) | Privacy-by-default defaults, ephemeral timer triggers, storage encryption & deletion flows |
| [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Brand palette, WCAG AA contrast rules, typography, 3 logo concepts, 3 UI concepts, 24 components |
| [API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md) | Server Actions, atomic PostgreSQL RPCs, Realtime channels, Storage buckets & error codes |
| [DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md) | Iterations 0–9 milestones, prioritized product backlog, and 13-point Definition of Done |
| [DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) | Live iteration tracker & Iteration 0 deliverable checklist |
| [TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md) | Vitest unit/integration architecture, synthetic data policy & 22 Playwright E2E scenarios |
| [TEST_RESULTS.md](docs/TEST_RESULTS.md) | Verified test execution & measured performance ledger |
| [DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Dev / QA / Staging / Production isolation, database migrations, rollbacks & backups |
| [ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | RBAC role matrix, moderation workflow state machine & audit trail governance |
| [KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) | Transparent disclosures on screenshots, backups, E2EE prototype status, and iOS PWA behavior |
| [ROADMAP.md](docs/ROADMAP.md) | Phased delivery roadmap from MVP through native mobile and ethical `Frens Plus` monetization |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Branching, commit conventions, security hygiene & PR verification checklist |
| [CHANGELOG.md](CHANGELOG.md) | Chronological release and iteration history |
| [.env.example](.env.example) | Documented environment variable template (zero secrets) |
