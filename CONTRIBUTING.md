# Contributing to Frens (`frens.`)

## 1. Workflow & Branching Conventions

- Never commit directly to `main` once CI protection is active; create scoped feature branches:
  - `feat/<iteration>-<short-slug>` (e.g., `feat/iter1-auth-onboarding`)
  - `fix/<issue>-<short-slug>`
  - `sec/<control-slug>`
  - `docs/<topic>`
- Use Conventional Commits (`feat(chat): ...`, `sec(rls): ...`, `test(e2e): ...`, `docs(arch): ...`).

## 2. Security & Privacy Guardrails (Strict)

1. **Never commit secrets:** `.env*` files containing real keys, `.pem`/`.key` files, or production tokens must never be staged.
2. **Never bypass RLS:** Client components must use the anon/authenticated user-scoped Supabase client; `SUPABASE_SERVICE_ROLE_KEY` is restricted to audited server-only maintenance/admin routines.
3. **Never use real user data in tests:** Always generate synthetic test fixtures.
4. **Zero custom crypto:** Route all cryptographic helpers through `@frens/security` using audited primitives.

## 3. Pre-PR Verification Checklist

Before marking any feature complete or opening a Pull Request:
- [ ] `pnpm lint` passes with 0 errors
- [ ] `pnpm typecheck` passes with 0 errors
- [ ] `pnpm test:unit` & `pnpm test:integration` pass
- [ ] Relevant Playwright E2E journey passes across Desktop & Mobile viewports in both Light & Dark modes
- [ ] `docs/PRODUCT_REQUIREMENTS.md` (`RTM`), `docs/TEST_RESULTS.md`, and `docs/DEVELOPMENT_PROGRESS.md` updated
