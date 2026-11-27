-- ============================================================================
-- FRENS MVP CORE POSTGRESQL SCHEMA, INDEXES, ATOMIC RPCS & ROW-LEVEL SECURITY
-- Version: 20261127000001
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Enumerated Domain Types
DO $$ BEGIN
  CREATE TYPE public.account_status_enum AS ENUM ('active', 'restricted', 'suspended', 'terminated');
  CREATE TYPE public.visibility_enum AS ENUM ('friends', 'public', 'only_me');
  CREATE TYPE public.moment_vis_enum AS ENUM ('friends', 'inner_circle', 'selected', 'only_me', 'public');
  CREATE TYPE public.req_status_enum AS ENUM ('pending', 'accepted', 'declined', 'canceled');
  CREATE TYPE public.conv_kind_enum AS ENUM ('direct', 'frenzy_group');
  CREATE TYPE public.member_role_enum AS ENUM ('owner', 'admin', 'member');
  CREATE TYPE public.msg_kind_enum AS ENUM ('text', 'media', 'drop', 'profile_card', 'system');
  CREATE TYPE public.vanish_enum AS ENUM ('off', 'view_once', '30s', '1m', '5m', '1h', '24h', '7d');
  CREATE TYPE public.drop_policy_enum AS ENUM ('view_once', 'timed', 'keep');
  CREATE TYPE public.drop_status_enum AS ENUM ('sending', 'sent', 'delivered', 'opened', 'expired', 'failed');
  CREATE TYPE public.report_target_enum AS ENUM ('account', 'message', 'post', 'moment', 'community', 'group');
  CREATE TYPE public.report_cat_enum AS ENUM (
    'spam', 'harassment', 'bullying', 'impersonation', 'fraud',
    'threats', 'inappropriate_content', 'exploitation', 'privacy_violation', 'other'
  );
  CREATE TYPE public.case_status_enum AS ENUM ('open', 'assigned', 'investigating', 'resolved', 'appealed');
  CREATE TYPE public.mod_action_enum AS ENUM ('dismiss', 'content_remove', 'restrict', 'suspend', 'terminate', 'restore');
  CREATE TYPE public.admin_role_type AS ENUM ('super_admin', 'platform_admin', 'moderator', 'support_agent', 'read_only_analyst');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Identity & Privacy Tables
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username citext NOT NULL UNIQUE CHECK (username ~ '^[a-zA-Z0-9._]{3,24}$'),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 64),
  first_name text NOT NULL CHECK (char_length(first_name) BETWEEN 1 AND 64),
  last_name text NOT NULL CHECK (char_length(last_name) BETWEEN 1 AND 64),
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 160),
  avatar_asset_id uuid,
  cover_asset_id uuid,
  accent_color text NOT NULL DEFAULT '#D4FC53' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  pronouns text NOT NULL DEFAULT '' CHECK (char_length(pronouns) <= 32),
  social_links jsonb NOT NULL DEFAULT '{}'::jsonb,
  vibe_preset text NOT NULL DEFAULT 'Vibin''',
  vibe_custom text NOT NULL DEFAULT '' CHECK (char_length(vibe_custom) <= 60),
  vibe_expires_at timestamptz,
  onboarding_step smallint NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 10),
  onboarding_completed_at timestamptz,
  account_status public.account_status_enum NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profiles_username_trgm ON public.profiles USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles (account_status);

CREATE TABLE IF NOT EXISTS public.user_private_account (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  date_of_birth date NOT NULL CHECK (date_of_birth <= (CURRENT_DATE - INTERVAL '18 years')),
  age_tier text NOT NULL DEFAULT 'adult_18_plus',
  tos_accepted_at timestamptz NOT NULL,
  privacy_accepted_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme_mode text NOT NULL DEFAULT 'auto' CHECK (theme_mode IN ('light', 'dark', 'auto')),
  reduced_motion boolean NOT NULL DEFAULT false,
  text_size text NOT NULL DEFAULT 'medium' CHECK (text_size IN ('small', 'medium', 'large')),
  media_auto_download boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.privacy_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  profile_visibility public.visibility_enum NOT NULL DEFAULT 'friends',
  friend_list_visibility text NOT NULL DEFAULT 'friends' CHECK (friend_list_visibility IN ('friends', 'mutuals', 'only_me')),
  moment_visibility public.moment_vis_enum NOT NULL DEFAULT 'friends',
  post_visibility public.visibility_enum NOT NULL DEFAULT 'friends',
  who_can_request text NOT NULL DEFAULT 'everyone' CHECK (who_can_request IN ('everyone', 'frencode_only', 'no_one')),
  who_can_message text NOT NULL DEFAULT 'friends' CHECK (who_can_message IN ('friends', 'no_one')),
  show_online_status boolean NOT NULL DEFAULT true,
  show_last_active boolean NOT NULL DEFAULT false,
  send_read_receipts boolean NOT NULL DEFAULT true,
  send_typing_indicators boolean NOT NULL DEFAULT true,
  allow_discovery boolean NOT NULL DEFAULT false,
  hide_notification_previews boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_label text NOT NULL DEFAULT 'Web Browser',
  platform text NOT NULL DEFAULT 'pwa',
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_devices_user ON public.user_devices (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS public.user_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.user_devices(id) ON DELETE SET NULL,
  session_hint text,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.public_encryption_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id uuid REFERENCES public.user_devices(id) ON DELETE CASCADE,
  key_type text NOT NULL DEFAULT 'x25519',
  public_key_b64 text NOT NULL,
  key_fingerprint text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_pubkeys_user_active ON public.public_encryption_keys (user_id, is_active);

CREATE TABLE IF NOT EXISTS public.user_interests (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  interest_slug text NOT NULL CHECK (char_length(interest_slug) BETWEEN 2 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, interest_slug)
);

-- 3. Social Relationships Tables
CREATE TABLE IF NOT EXISTS public.blocked_users (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_blocked_reverse ON public.blocked_users (blocked_id, blocker_id);

CREATE TABLE IF NOT EXISTS public.friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.req_status_enum NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (sender_id <> receiver_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_friend_req
  ON public.friend_requests (LEAST(sender_id, receiver_id), GREATEST(sender_id, receiver_id))
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.friendships (
  user_a uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_b uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_a, user_b),
  CHECK (user_a < user_b)
);
CREATE INDEX IF NOT EXISTS idx_friendships_b ON public.friendships (user_b);

CREATE TABLE IF NOT EXISTS public.inner_circles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT 'Inner Circle',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.inner_circle_members (
  circle_id uuid NOT NULL REFERENCES public.inner_circles(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (circle_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.profile_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invite_code text NOT NULL UNIQUE,
  kind text NOT NULL DEFAULT 'frencode' CHECK (kind IN ('frencode', 'frenlink')),
  uses_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Media, Messaging, Drops, Moments & Memz Tables
CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  bucket_id text NOT NULL,
  object_path text NOT NULL,
  mime_type text NOT NULL,
  byte_size bigint NOT NULL CHECK (byte_size > 0),
  width integer,
  height integer,
  duration_ms integer,
  is_encrypted boolean NOT NULL DEFAULT false,
  encryption_iv text,
  expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket_id, object_path)
);
CREATE INDEX IF NOT EXISTS idx_media_expires ON public.media_assets (expires_at)
  WHERE expires_at IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind public.conv_kind_enum NOT NULL DEFAULT 'direct',
  direct_pair_key text UNIQUE,
  title text,
  avatar_asset_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  vanish_mode public.vanish_enum NOT NULL DEFAULT 'off',
  is_e2ee boolean NOT NULL DEFAULT false,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.member_role_enum NOT NULL DEFAULT 'member',
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  removed_at timestamptz,
  last_read_message_id uuid,
  cleared_before_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  client_msg_id uuid NOT NULL,
  kind public.msg_kind_enum NOT NULL DEFAULT 'text',
  body text,
  ciphertext_b64 text,
  encryption_metadata jsonb,
  reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  vanish_duration_sec integer,
  expires_at timestamptz,
  edited_at timestamptz,
  deleted_for_everyone_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (sender_id, client_msg_id)
);
CREATE INDEX IF NOT EXISTS idx_messages_conv_created ON public.messages (conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_expires ON public.messages (expires_at) WHERE expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.message_receipts (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delivered_at timestamptz,
  read_at timestamptz,
  deleted_for_me_at timestamptz,
  PRIMARY KEY (message_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) <= 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS public.message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  display_order smallint NOT NULL DEFAULT 0,
  UNIQUE (message_id, asset_id)
);

CREATE TABLE IF NOT EXISTS public.conversation_settings (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_pinned boolean NOT NULL DEFAULT false,
  is_archived boolean NOT NULL DEFAULT false,
  muted_until timestamptz,
  marked_unread boolean NOT NULL DEFAULT false,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.pinned_messages (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  pinned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  pinned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, message_id)
);

CREATE TABLE IF NOT EXISTS public.drops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  view_policy public.drop_policy_enum NOT NULL DEFAULT 'view_once',
  view_duration_sec smallint NOT NULL DEFAULT 5 CHECK (view_duration_sec BETWEEN 1 AND 60),
  caption text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL DEFAULT (now() + INTERVAL '7 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.drop_recipients (
  drop_id uuid NOT NULL REFERENCES public.drops(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status public.drop_status_enum NOT NULL DEFAULT 'sent',
  delivered_at timestamptz,
  opened_at timestamptz,
  expired_at timestamptz,
  PRIMARY KEY (drop_id, recipient_id)
);

CREATE TABLE IF NOT EXISTS public.moments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  bg_style text NOT NULL DEFAULT '#141414',
  caption text NOT NULL DEFAULT '' CHECK (char_length(caption) <= 280),
  overlay_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  visibility public.moment_vis_enum NOT NULL DEFAULT 'friends',
  allowed_viewer_ids uuid[] NOT NULL DEFAULT '{}',
  expires_at timestamptz NOT NULL DEFAULT (now() + INTERVAL '24 hours'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_moments_author_exp ON public.moments (author_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS public.moment_viewers (
  moment_id uuid NOT NULL REFERENCES public.moments(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (moment_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS public.moment_reactions (
  moment_id uuid NOT NULL REFERENCES public.moments(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) <= 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (moment_id, viewer_id)
);

CREATE TABLE IF NOT EXISTS public.memory_albums (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  album_id uuid REFERENCES public.memory_albums(id) ON DELETE SET NULL,
  caption text NOT NULL DEFAULT '',
  source_type text NOT NULL CHECK (source_type IN ('frencam', 'moment', 'upload')),
  captured_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Operations, Notifications, Safety & Immutable Admin Audit Tables
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  kind text NOT NULL,
  entity_type text,
  entity_id uuid,
  safe_title text NOT NULL,
  safe_preview text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON public.notifications (recipient_id, read_at, created_at DESC);

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  push_enabled boolean NOT NULL DEFAULT false,
  messages_enabled boolean NOT NULL DEFAULT true,
  social_enabled boolean NOT NULL DEFAULT true,
  quiet_hours_start time,
  quiet_hours_end time,
  dnd_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh_key text NOT NULL,
  auth_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.moderation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  priority smallint NOT NULL DEFAULT 2,
  status public.case_status_enum NOT NULL DEFAULT 'open',
  assigned_to uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_summary text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.user_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reported_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type public.report_target_enum NOT NULL,
  target_id text NOT NULL,
  category public.report_cat_enum NOT NULL,
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  voluntary_evidence_json jsonb,
  case_id uuid REFERENCES public.moderation_cases(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'acknowledged',
  acknowledged_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES public.moderation_cases(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  target_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action_type public.mod_action_enum NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) >= 10),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_roles (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  role public.admin_role_type NOT NULL,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_role public.admin_role_type NOT NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_record_id text NOT NULL,
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.forbid_audit_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only; UPDATE and DELETE are prohibited';
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.admin_audit_logs;
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.admin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_mutation();

CREATE TABLE IF NOT EXISTS public.application_settings (
  key text PRIMARY KEY,
  value_json jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Security Helper Functions & Enable Row-Level Security on ALL Tables
CREATE OR REPLACE FUNCTION public.is_not_blocked(target_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.blocked_users b
    WHERE (b.blocker_id = auth.uid() AND b.blocked_id = target_user_id)
       OR (b.blocker_id = target_user_id AND b.blocked_id = auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.are_friends(target_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL
     AND auth.uid() <> target_user_id
     AND public.is_not_blocked(target_user_id)
     AND EXISTS (
       SELECT 1 FROM public.friendships f
       WHERE f.user_a = LEAST(auth.uid(), target_user_id)
         AND f.user_b = GREATEST(auth.uid(), target_user_id)
     );
$$;

CREATE OR REPLACE FUNCTION public.is_in_inner_circle(circle_owner_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.are_friends(circle_owner_id)
     AND EXISTS (
       SELECT 1 FROM public.inner_circles ic
       JOIN public.inner_circle_members icm ON icm.circle_id = ic.id
       WHERE ic.owner_id = circle_owner_id AND icm.member_id = auth.uid()
     );
$$;

CREATE OR REPLACE FUNCTION public.is_active_conversation_member(conv_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.conversation_members cm
    WHERE cm.conversation_id = conv_id
      AND cm.user_id = auth.uid()
      AND cm.left_at IS NULL
      AND cm.removed_at IS NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.has_admin_role(allowed public.admin_role_type[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_roles ar
    WHERE ar.user_id = auth.uid()
      AND ar.revoked_at IS NULL
      AND ar.role = ANY(allowed)
  );
$$;

DO $$ DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles','user_private_account','user_settings','privacy_settings','user_devices',
    'user_sessions','public_encryption_keys','user_interests','blocked_users','friend_requests',
    'friendships','inner_circles','inner_circle_members','profile_invites','media_assets',
    'conversations','conversation_members','messages','message_receipts','message_reactions',
    'message_attachments','conversation_settings','pinned_messages','drops','drop_recipients',
    'moments','moment_viewers','moment_reactions','memory_albums','memories','notifications',
    'notification_preferences','push_subscriptions','moderation_cases','user_reports',
    'moderation_actions','admin_roles','admin_audit_logs','application_settings'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Core Representative RLS Policies
CREATE POLICY profiles_select ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_not_blocked(id));
CREATE POLICY profiles_update_self ON public.profiles FOR UPDATE
  USING (auth.uid() = id AND account_status = 'active');

CREATE POLICY private_account_self ON public.user_private_account FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY user_settings_self ON public.user_settings FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY privacy_settings_self ON public.privacy_settings FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY blocked_users_owner ON public.blocked_users FOR ALL
  USING (auth.uid() = blocker_id);

CREATE POLICY friend_requests_select ON public.friend_requests FOR SELECT
  USING (auth.uid() IN (sender_id, receiver_id));
CREATE POLICY friend_requests_insert ON public.friend_requests FOR INSERT
  WITH CHECK (auth.uid() = sender_id AND public.is_not_blocked(receiver_id));

CREATE POLICY friendships_select ON public.friendships FOR SELECT
  USING (auth.uid() IN (user_a, user_b));
CREATE POLICY friendships_delete ON public.friendships FOR DELETE
  USING (auth.uid() IN (user_a, user_b));

CREATE POLICY inner_circles_owner ON public.inner_circles FOR ALL
  USING (auth.uid() = owner_id);
CREATE POLICY inner_circle_members_owner ON public.inner_circle_members FOR ALL
  USING (EXISTS (SELECT 1 FROM public.inner_circles ic WHERE ic.id = circle_id AND ic.owner_id = auth.uid()));

CREATE POLICY conversations_select ON public.conversations FOR SELECT
  USING (public.is_active_conversation_member(id));

CREATE POLICY messages_select ON public.messages FOR SELECT
  USING (
    (expires_at IS NULL OR expires_at > now())
    AND EXISTS (
      SELECT 1 FROM public.conversation_members cm
      WHERE cm.conversation_id = messages.conversation_id
        AND cm.user_id = auth.uid()
        AND (cm.removed_at IS NULL OR messages.created_at <= cm.removed_at)
        AND (cm.left_at IS NULL OR messages.created_at <= cm.left_at)
    )
  );
CREATE POLICY messages_insert ON public.messages FOR INSERT
  WITH CHECK (auth.uid() = sender_id AND public.is_active_conversation_member(conversation_id));

CREATE POLICY moments_select ON public.moments FOR SELECT
  USING (
    (author_id = auth.uid())
    OR (
      expires_at > now()
      AND public.is_not_blocked(author_id)
      AND (
        (visibility = 'friends' AND public.are_friends(author_id))
        OR (visibility = 'inner_circle' AND public.is_in_inner_circle(author_id))
        OR (visibility = 'selected' AND auth.uid() = ANY(allowed_viewer_ids))
        OR (visibility = 'public')
      )
    )
  );

CREATE POLICY memories_owner_only ON public.memories FOR ALL
  USING (auth.uid() = owner_id);

CREATE POLICY notifications_owner_only ON public.notifications FOR ALL
  USING (auth.uid() = recipient_id);

CREATE POLICY reports_insert ON public.user_reports FOR INSERT
  WITH CHECK (auth.uid() = reporter_id);
CREATE POLICY reports_select ON public.user_reports FOR SELECT
  USING (auth.uid() = reporter_id OR public.has_admin_role(ARRAY['super_admin','platform_admin','moderator']::public.admin_role_type[]));

CREATE POLICY audit_logs_admin_read ON public.admin_audit_logs FOR SELECT
  USING (public.has_admin_role(ARRAY['super_admin','platform_admin','read_only_analyst']::public.admin_role_type[]));
