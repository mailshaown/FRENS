-- =============================================================================
-- FRENS NETWORK — PHASE 2 MIGRATION: PROFILE VIBES, CREWS, SIDEQUESTS,
-- OP-CONTROLLED SHARING, THE LOOP, SPARKS, THREADS & VIBE CHECK
-- =============================================================================

-- 1. Profile Vibes Extended Metadata & Field-Level Privacy
CREATE TABLE IF NOT EXISTS public.profile_vibes_meta (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  favorite_music TEXT NOT NULL DEFAULT '',
  hobbies TEXT NOT NULL DEFAULT '',
  favorite_games TEXT NOT NULL DEFAULT '',
  profile_emoji TEXT NOT NULL DEFAULT '⚡',
  licensed_track_title TEXT NOT NULL DEFAULT '',
  vibe_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (vibe_visibility IN ('public','friends','crews','only_me')),
  field_privacy_json JSONB NOT NULL DEFAULT '{"bio":"friends","interests":"public","music":"friends","crews":"friends"}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Crews (Main Social Communities)
CREATE TABLE IF NOT EXISTS public.crews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  guidelines TEXT NOT NULL DEFAULT 'Be authentic, respect OP sharing permissions, and keep the vibe supportive.',
  category TEXT NOT NULL DEFAULT 'Lifestyle',
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','request_to_join','public')),
  banner_color TEXT NOT NULL DEFAULT '#7856FF',
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.crew_memberships (
  crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('crew_lead','admin','moderator','member')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending_approval','invited')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notifications_muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (crew_id, user_id)
);

-- 3. SideQuests (Independently Controlled Private Circles Within Circles)
CREATE TABLE IF NOT EXISTS public.sidequests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_crew_id UUID NOT NULL REFERENCES public.crews(id) ON DELETE CASCADE,
  parent_sidequest_id UUID REFERENCES public.sidequests(id) ON DELETE CASCADE,
  nesting_depth INTEGER NOT NULL DEFAULT 1 CHECK (nesting_depth BETWEEN 1 AND 4),
  max_members INTEGER NOT NULL DEFAULT 50 CHECK (max_members BETWEEN 2 AND 500),
  name TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT '',
  quest_lead_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sidequest_memberships (
  sidequest_id UUID NOT NULL REFERENCES public.sidequests(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('quest_lead','admin','member')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('active','invited')),
  invited_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  notifications_muted BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (sidequest_id, user_id)
);

-- 4. Scoped Posts & OP-Controlled Sharing Requests / Destination Grants
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS crew_id UUID REFERENCES public.crews(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS sidequest_id UUID REFERENCES public.sidequests(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS post_kind TEXT NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS topic_slug TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS allow_direct_share BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.sharing_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  op_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requester_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('loop','crew','sidequest')),
  source_id TEXT NOT NULL,
  destination_type TEXT NOT NULL CHECK (destination_type IN ('crew','sidequest','loop_public','dm')),
  destination_id TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined','revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.sharing_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL UNIQUE REFERENCES public.sharing_requests(id) ON DELETE CASCADE,
  post_id UUID NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  op_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  shared_by_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  destination_type TEXT NOT NULL CHECK (destination_type IN ('crew','sidequest','loop_public','dm')),
  destination_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

-- 5. Sparks (Turn Content Into Connection)
CREATE TABLE IF NOT EXISTS public.sparks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  origin_post_id UUID REFERENCES public.posts(id) ON DELETE SET NULL,
  origin_op_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  crew_id UUID REFERENCES public.crews(id) ON DELETE CASCADE,
  sidequest_id UUID REFERENCES public.sidequests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  activity_type TEXT NOT NULL DEFAULT 'discussion' CHECK (activity_type IN ('discussion','poll','hangout','activity','plan')),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private','request_to_join','public')),
  poll_options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  proposed_time TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.spark_participants (
  spark_id UUID NOT NULL REFERENCES public.sparks(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'participant' CHECK (role IN ('host','participant','external_guest')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending_host','pending_op')),
  op_approved BOOLEAN NOT NULL DEFAULT true,
  host_approved BOOLEAN NOT NULL DEFAULT true,
  bookmarked BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (spark_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.spark_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  spark_id UUID NOT NULL REFERENCES public.sparks(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  vote_option TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Focused Discussion Threads (Inside Crews, SideQuests, or Conversations)
CREATE TABLE IF NOT EXISTS public.discussion_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('crew','sidequest','conversation')),
  scope_id UUID NOT NULL,
  title TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.thread_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.discussion_threads(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reply_to_id UUID REFERENCES public.thread_messages(id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. The Loop Personalization & Vibe Check Slang Dictionary
CREATE TABLE IF NOT EXISTS public.loop_topic_preferences (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic_slug TEXT NOT NULL,
  preference TEXT NOT NULL CHECK (preference IN ('more','less','not_my_vibe','muted')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic_slug)
);

CREATE TABLE IF NOT EXISTS public.vibe_check_terms (
  slug TEXT PRIMARY KEY,
  term TEXT NOT NULL,
  primary_meaning TEXT NOT NULL,
  alternate_context TEXT NOT NULL,
  example_usage TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Gen Z Slang',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.vibe_check_bookmarks (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  term_slug TEXT NOT NULL REFERENCES public.vibe_check_terms(slug) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, term_slug)
);

-- Enable Row-Level Security on all Phase 2 tables
ALTER TABLE public.profile_vibes_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crew_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sidequests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sidequest_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sharing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sharing_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sparks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spark_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spark_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.discussion_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thread_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loop_topic_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vibe_check_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vibe_check_bookmarks ENABLE ROW LEVEL SECURITY;

-- Strictly isolated SideQuest RLS helper: Parent Crew Leads do NOT get SideQuest access!
CREATE OR REPLACE FUNCTION public.is_active_sidequest_member(sq_id UUID, u_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.sidequest_memberships
    WHERE sidequest_id = sq_id AND user_id = u_id AND status = 'active'
  );
$$;

CREATE POLICY sidequests_strict_member_select ON public.sidequests
  FOR SELECT USING (public.is_active_sidequest_member(id, auth.uid()));
