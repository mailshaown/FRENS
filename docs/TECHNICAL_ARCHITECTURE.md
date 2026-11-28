# Technical Architecture & Engineering Decisions — Frens

**Document Status:** Iteration 0 — Foundational Architecture Specification

---

## 1. Architectural Principles

1. **Modular Monorepo with Platform-Agnostic Domain Packages:** Separate pure TypeScript validation schemas, state logic, cryptographic utilities, and shared types (`packages/*`) from platform presentation layers (`apps/web` PWA now; `apps/mobile` Expo React Native later).
2. **Defense-in-Depth Authorization:** Never trust client filtering. Enforce access controls simultaneously in Next.js Server Actions / Route Handlers, PostgreSQL Row-Level Security (RLS), and Supabase Storage policies.
3. **Pragmatic MVP Simplicity:** Avoid premature microservices, Kafka clusters, or paid external SaaS dependencies during MVP. Leverage PostgreSQL, Supabase Realtime, Edge Functions, and `pg_cron` to their full capability within free-tier boundaries.
4. **Honest Security & Privacy Engineering:** Use audited cryptographic libraries (`libsodium` / Web Crypto API), enforce server-authoritative expiration via RLS timestamps, and transparently document browser/PWA security boundaries.

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        PWA["Next.js App Router PWA (apps/web)<br/>React 19 · Tailwind · shadcn/ui · Motion"]
        SW["Service Worker<br/>App Shell Cache & Web Push Receiver"]
        IDB[("IndexedDB Keystore<br/>Local E2EE Keys & Client Search Index")]
        EXPO["Future Mobile App (apps/mobile)<br/>React Native · Expo Router · SecureStore"]
    end

    subgraph SharedPackages["Shared Workspace Packages (packages/*)"]
        PKG_TYPES["@frens/types<br/>Zod Schemas & DB DTOs"]
        PKG_SEC["@frens/security<br/>WebCrypto / Sodium E2EE & Sanitization"]
        PKG_UTILS["@frens/utils<br/>Timers, Formatting, Rate-Limit Helpers"]
        PKG_UI["@frens/ui<br/>Design Tokens & Accessible Primitives"]
    end

    subgraph EdgeAndServer["Next.js Server & Edge Layer"]
        MW["Edge Middleware<br/>Session Refresh · CSP Nonce · Route Guards"]
        RSC["Server Components & Server Actions<br/>Auth Validation · Rate Limiting · Admin Actions"]
    end

    subgraph SupabasePlatform["Supabase Backend Platform"]
        AUTH["Supabase Auth (GoTrue)<br/>Email/Password · Magic Link · OAuth · JWT"]
        DB[("PostgreSQL 15+<br/>Normalized Schema · Strict RLS · pg_trgm")]
        RT["Supabase Realtime<br/>Broadcast (Typing) · Presence (Online) · CDC (Messages)"]
        STORAGE[("Supabase Storage<br/>Private Buckets · Short-Lived Signed URLs")]
        EDGE_FN["Supabase Edge Functions<br/>Web Push Dispatch · Media Cleanup · Invite Resolution"]
        CRON["pg_cron Scheduled Jobs<br/>Purge Expired Drops, Vanish Msgs & Moments"]
    end

    subgraph FutureComm["Post-MVP Calling Infrastructure (Iteration 8)"]
        SIGNAL["WebRTC Signaling Channel<br/>(via Supabase Realtime Broadcast)"]
        TURN["STUN / Coturn Relay<br/>NAT Traversal Media Path"]
    end

    PWA <--> SW
    PWA <--> IDB
    PWA --> SharedPackages
    EXPO -.-> SharedPackages
    PWA <--> MW
    MW --> RSC
    RSC <--> AUTH
    RSC <--> DB
    RSC <--> STORAGE
    PWA <-->|"JWT Authenticated WebSockets"| RT
    PWA <-->|"RLS-Scoped Queries & Signed Uploads"| DB
    PWA <-->|"Short-Lived Signed URLs"| STORAGE
    CRON --> DB
    CRON --> EDGE_FN
    EDGE_FN --> STORAGE
    EDGE_FN -->|"VAPID Web Push"| SW
    PWA -.->|"Post-MVP"| SIGNAL
    PWA -.->|"Post-MVP SRTP"| TURN
```

---

## 3. Proposed Repository Structure

```text
frens/
├── .github/
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md
│   │   └── feature_request.md
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/
│       └── ci.yml                  # Lint, Typecheck, Vitest, Playwright, Audit
├── apps/
│   ├── web/                        # Primary Next.js PWA (App Router, TypeScript)
│   │   ├── app/
│   │   │   ├── (marketing)/        # Public Landing Page, Legal, FrenLink Preview
│   │   │   ├── (auth)/             # Sign In, Sign Up (18+), Verify, Reset, Onboarding
│   │   │   ├── (app)/              # Authenticated Shell (Chats, Frens, Cam, Moments, Profile, Settings)
│   │   │   ├── (admin)/            # Restricted Role-Gated Administration Portal
│   │   │   └── api/                # Health, CSP Reports, Cron Hooks, Signed Upload Helpers
│   │   ├── components/             # Feature-scoped UI modules
│   │   ├── hooks/                  # TanStack Query, Realtime Subscriptions, Camera hooks
│   │   ├── stores/                 # Zustand stores (Theme, Composer, FrenCam, Presence)
│   │   ├── lib/                    # Supabase SSR/Browser clients, Rate limiters
│   │   └── public/                 # PWA manifest.webmanifest, icons, sw.js
│   └── mobile/                     # Prepared workspace stub for React Native + Expo (Post-MVP)
│       └── README.md               # Shared package integration contract
├── packages/
│   ├── ui/                         # Design System tokens, theme variables, core primitives
│   ├── types/                      # Shared TypeScript interfaces, Zod validators, DB types
│   ├── utils/                      # Expiration calculators, username validators, slug helpers
│   ├── security/                   # Audited E2EE wrapper, CSP builder, EXIF stripper, RBAC helpers
│   └── config/                     # Shared ESLint, TypeScript, Tailwind & Prettier configs
├── supabase/
│   ├── config.toml                 # Local Supabase CLI stack config
│   ├── migrations/                 # Version-controlled SQL schema, indexes, triggers & RLS
│   ├── functions/                  # Deno Edge Functions (cleanup-expired, send-push)
│   └── seed.sql                    # Synthetic development & QA seed accounts (never real data)
├── tests/
│   ├── unit/                       # Vitest unit tests (validation, timers, permissions)
│   ├── integration/                # Database RLS, storage policies, realtime & auth tests
│   └── e2e/                        # Playwright multi-user end-to-end user journeys (1–22)
├── docs/                           # Complete engineering, security, design & ops documentation
├── .env.example
├── .gitignore
├── CHANGELOG.md
├── CONTRIBUTING.md
├── README.md
├── package.json
├── pnpm-workspace.yaml
└── turbo.json
```

---

## 4. Technology Stack & Alternatives Evaluation (ADRs)

### ADR-001: Monorepo Tooling — `pnpm` Workspaces + Turborepo

- **Selected:** `pnpm` + `Turborepo`
- **Alternatives Considered:** Single flat Next.js repo; `Nx`.
- **Rationale:** Strict workspace boundaries enforce clean separation between UI, domain types, and security logic so future Expo mobile apps (`apps/mobile`) import `@frens/types`, `@frens/utils`, and `@frens/security` directly without code duplication, while remaining far lighter to configure than Nx.

### ADR-002: Web Application Framework — Next.js (App Router) + React + TypeScript + Tailwind CSS + shadcn/ui + Motion

- **Selected:** Next.js (latest stable LTS) with React, strict TypeScript, Tailwind CSS, accessible Radix-based `shadcn/ui` primitives, `lucide-react`, and `motion` (`framer-motion` successor).
- **Alternatives Considered:** Vite SPA + separate Express API; Remix.
- **Rationale:** Next.js App Router provides SSR/ISR for SEO-critical public surfaces (Landing Page, `frens.example/u/username` FrenLink cards), Edge Middleware for session security and CSP headers, and Server Actions for privileged server-side rate limiting and admin operations, while supporting instant client-side SPA transitions inside the `(app)` group.

### ADR-003: Backend & Real-Time Platform — Supabase (PostgreSQL + Auth + Realtime + Storage + Edge Functions)

- **Selected:** Supabase (Local Docker CLI for Dev/CI; Supabase Cloud Free Tier for initial staging/preview upon approval).
- **Alternatives Considered:** Firebase (Firestore + Auth); Custom Fastify/Go + self-managed PostgreSQL + Redis + S3.
- **Rationale:** Relational social graphs (mutual friends, blocked-user exclusion joins, Inner Circle membership, moderation audit trails) are vastly cleaner, safer, and cheaper to express in normalized PostgreSQL with Row-Level Security than in NoSQL document stores. Supabase Realtime natively provides low-latency Broadcast (typing indicators), Presence (opt-in online status), and Postgres Changes (message/receipt sync).
- **Free-Tier Verification (No Paid Resources Without Approval):**
  - Database: 500 MB PostgreSQL (sufficient for ~500k+ text messages & metadata in MVP).
  - Storage: 1 GB Private Storage (enforced via client-side WebP compression + automatic Vanish/Drop/Moment purge).
  - Auth: 50,000 Monthly Active Users free.
  - Realtime: 200 concurrent peak WebSocket connections, 2 million messages/month free.

### ADR-004: Client State Management — TanStack Query v5 + Zustand

- **Selected:** TanStack Query v5 (server cache, cursor pagination, optimistic message mutations) + Zustand (lightweight local UI state: active camera lens/overlay, composer drafts, appearance mode, ephemeral typing map).
- **Alternatives Considered:** Redux Toolkit; React Context only.
- **Rationale:** Prevents Context re-render storms during rapid typing/presence events while keeping server synchronization declarative and resilient to offline/reconnection cycles.

### ADR-005: End-to-End Encryption (E2EE) Architecture & Honest Security Gate

- **Selected:** Audited Web Crypto API (`SubtleCrypto` X25519 / ECDH P-256 + AES-256-GCM) and/or `libsodium-wrappers` (X25519 + XChaCha20-Poly1305) isolated inside `@frens/security`. Zero custom cryptographic primitives.
- **Scope & Disclosure:**
  - Supports client-side encryption of 1:1 FrenChat payloads and encrypted attachment blobs with safety-number fingerprint verification (`public_encryption_keys`).
  - Private keys are stored locally in browser `IndexedDB` (non-extractable `CryptoKey` handles where supported) with optional passphrase-encrypted key backup.
  - **Explicit MVP Gate:** Until an independent external cryptographic audit is completed and multi-device key synchronization is finalized, the UI and documentation explicitly label E2EE as an **un-audited prototype capability** and never market Frens as Signal-equivalent.

### ADR-006: Server-Authoritative Ephemeral Media & Vanish Lifecycle

- **Selected:** Dual-layer expiration enforcement:
  1. **Zero-Latency Read Blocking (Synchronous):** Every RLS `SELECT` policy on `messages`, `drops`, and `moments` includes `(expires_at IS NULL OR expires_at > now())` and checks `opened_at` counts for `view_once` Drops. The instant the clock passes `expires_at`, PostgreSQL refuses to return the row or generate a signed Storage URL — even if the background sweeper has not yet run.
  2. **Storage & Row Reclamation (Asynchronous):** Scheduled `pg_cron` job triggers a cleanup routine every minute to delete expired rows and invoke Storage object deletion for orphaned/expired media blobs.

---

## 5. Module Service Boundaries

| Domain Module    | Responsibility                                               | Allowed Dependencies                               | Forbidden Patterns                                              |
| ---------------- | ------------------------------------------------------------ | -------------------------------------------------- | --------------------------------------------------------------- |
| `auth`           | Registration, 18+ check, verification, session lifecycle     | `profiles`, `privacy_settings`, Supabase Auth      | Storing plaintext tokens in `localStorage`                      |
| `profiles`       | Public/friends profile view, Vibe, FrenCode, FrenLink        | `friendships`, `blocked_users`, `privacy_settings` | Returning `email` or `date_of_birth` in profile DTOs            |
| `relationships`  | Friend requests, friendships, blocks, Inner Circle           | `notifications`, `privacy_settings`                | Notifying removed Inner Circle members; auto-uploading contacts |
| `messaging`      | 1:1 FrenChat, Frenzy groups, receipts, reactions, Vanish     | `relationships`, `media`, `security`, Realtime     | Bypassing `client_msg_id` idempotency or `blocked_users` checks |
| `media`          | FrenCam capture, client compression, EXIF strip, Drops, Memz | Supabase Storage (private buckets), `messaging`    | Using public storage buckets for private user media             |
| `moments`        | 24h stories, Inner Circle filtering, viewer tracking         | `relationships`, `media`                           | Serving Moments where `expires_at <= now()`                     |
| `safety & admin` | Reports, moderation queue, account restrictions, audit log   | Append-only `admin_audit_logs`, RBAC middleware    | Reading E2EE messages without voluntary reporter submission     |

---

## 6. Technical Risks, Dependencies & Mitigations

| Risk ID     | Risk Description                                                                                                                                                             | Likelihood | Impact | Mitigation Strategy                                                                                                                                                                                              |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RISK-01** | **iOS Safari PWA Limitations:** Web Push on iOS requires PWA installation to Home Screen (`iOS 16.4+`), and `getUserMedia` camera permissions may re-prompt across sessions. | High       | Medium | Detect iOS browser vs standalone display-mode; show guided "Add to Home Screen" drawer; provide seamless native file/camera input `<input type="file" capture="environment">` fallback in FrenCam.               |
| **RISK-02** | **Supabase Free-Tier Realtime / Storage Quotas:** High-resolution video Drops could exhaust 1 GB free storage quickly.                                                       | Medium     | High   | Enforce strict client-side image compression (`<= 1600px` WebP), short video duration/size caps (`<= 15s` / `50MB`, `15MB` default in free tier), and aggressive `pg_cron` purging of expired Drops and Moments. |
| **RISK-03** | **Browser Key Loss in Prototype E2EE:** Clearing browser site data wipes `IndexedDB` private keys, rendering historical ciphertext unreadable on that device.                | Medium     | High   | Provide clear key-backup passphrase export/import flow during E2EE opt-in, graceful "Encrypted on a previous session" message placeholder, and clear user education.                                             |
| **RISK-04** | **Ephemeral Bypass via Screenshots / External Cameras:** Recipients can photograph a screen showing a View-Once Drop.                                                        | High       | Medium | Never claim screenshot immunity in copy; use short-lived (`60s`) signed URLs, disable right-click/drag casual saving in Drop viewer, and display clear user safety expectations.                                 |
| **RISK-05** | **Realtime Connection Drops on Mobile Networks:** Cellular handoffs drop WebSockets mid-conversation.                                                                        | High       | Medium | Implement optimistic outbox queue with `client_msg_id` deduplication and automatic `created_at > last_synced_at` delta fetch on WebSocket reconnect.                                                             |
