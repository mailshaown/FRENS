-- =============================================================================
-- FRENS — PHASE C ENTERPRISE SECURITY, TOTP 2FA & DEVICE SESSIONS MIGRATION
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.user_totp (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  secret_base32 TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT false,
  backup_codes_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_device_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_label TEXT NOT NULL DEFAULT 'Web PWA',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_user_device_sessions_user
  ON public.user_device_sessions(user_id, created_at DESC);

ALTER TABLE public.user_totp ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_device_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_totp_owner_policy ON public.user_totp
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY user_device_sessions_owner_policy ON public.user_device_sessions
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
