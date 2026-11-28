# Deployment, Environments & Operations Runbook — Frens

**Document Status:** Iteration 0 — Operational Readiness Guide  
**Public Release Policy:** **Do NOT deploy publicly or provision paid external resources without explicit stakeholder approval.**

---

## 1. Environment Isolation Matrix

| Environment               | Purpose                                                             | Frontend Target                                      | Backend / DB Target                                             | Data Policy                                             |
| ------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- |
| **Development (`local`)** | Feature coding, rapid UI iteration, unit tests                      | `localhost:3000` (`pnpm dev`)                        | Local Supabase CLI stack (`supabase start` via Docker)          | 100% synthetic seed data (`supabase/seed.sql`)          |
| **QA (`ci / preview`)**   | Automated Vitest, RLS negative suite, Playwright 22 E2E specs       | Ephemeral CI server / Preview build                  | Ephemeral Supabase container in GitHub Actions                  | Ephemeral synthetic worker accounts                     |
| **Staging (`staging`)**   | Pre-release acceptance, PWA install check, Web Push & Realtime test | Vercel Preview / Staging project (isolated env vars) | Dedicated Staging Supabase project (Free Tier)                  | Synthetic staging accounts only                         |
| **Production (`prod`)**   | Approved public launch                                              | Vercel Production (approved custom domain)           | Dedicated Production Supabase project (isolated keys + backups) | Live user data protected by strict RLS & audit controls |

Each environment uses strictly separate `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `VAPID_*` keys. Cross-environment credential reuse is forbidden.

---

## 2. Database Migration & Rollback Procedures

### Applying Versioned Migrations

1. Author additive, backward-compatible SQL files in `supabase/migrations/<YYYYMMDDHHMMSS>_<name>.sql`.
2. Validate locally:
   ```bash
   npx supabase db reset          # Replays all migrations + seed.sql from scratch
   pnpm test:integration          # Runs RLS & constraint verification
   ```
3. Apply to target environment (only after CI green & approval):
   ```bash
   npx supabase db push --linked
   ```

### Rollback Runbook

1. **Expand-and-Contract Rule:** Destructive column/table drops are split across two releases so web rollbacks remain instant without breaking active SQL queries.
2. **Application Rollback (< 60s):** Promote previous verified deployment in Vercel (`vercel rollback`) or revert release commit on `main`.
3. **Database Rollback:** Execute paired compensating down-migration script in `supabase/migrations/rollbacks/` and verify `admin_audit_logs` & health endpoint `/api/health`.

---

## 3. Backup, Recovery & Ephemeral Hygiene

- **Automated Backups:** Production PostgreSQL uses daily encrypted automated snapshots (and Point-in-Time Recovery when upgraded with approval).
- **Quarterly Restore Drill:** Restore snapshot into an isolated scratch project and verify schema integrity without exposing live push endpoints.
- **Ephemeral Cleanup Verification:** Monitor `pg_cron` job `purge_expired_ephemeral_content` via `/api/health` (verifying zero overdue `drops`/`moments`/`messages` stalled > 5 minutes past `expires_at`).

---

## 4. Monitoring & Incident Triage

- **Health Endpoint (`/api/health`):** Verifies Next.js runtime, PostgreSQL read connectivity, and cron heartbeat without leaking internal versions or credentials.
- **Error Reporting:** Privacy-scrubbed structured logs (stripping message bodies, emails, tokens, and IP last octets before emission).
