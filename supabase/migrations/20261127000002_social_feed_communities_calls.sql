-- ============================================================================
-- FRENS PHASE B MIGRATION — SOCIAL FEED, COMMUNITIES, VOICE/VIDEO CALLS & APPEALS
-- Version: 20261127000002 (Iterations 6, 7 Expansion & 8)
-- ============================================================================

-- 1. Communities & Membership (Section 26 & 32)
CREATE TABLE IF NOT EXISTS public.communities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug citext NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,32}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 64),
  category text NOT NULL CHECK (category IN (
    'Gaming', 'Technology', 'Music', 'Travel', 'Food',
    'Photography', 'Art', 'Sports', 'Education', 'Lifestyle'
  )),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 320),
  is_approved boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_communities_category ON public.communities (category);

CREATE TABLE IF NOT EXISTS public.community_members (
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'moderator', 'member')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.community_roles (
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('owner', 'moderator')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, user_id)
);

-- 2. Social Feed: Posts, Media, Comments, Reactions, Saves & Follows (Section 25 & 32)
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  community_id uuid REFERENCES public.communities(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  visibility public.visibility_enum NOT NULL DEFAULT 'friends',
  edited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_posts_author_created ON public.posts (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_community_created ON public.posts (community_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.post_media (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  asset_id uuid NOT NULL REFERENCES public.media_assets(id) ON DELETE CASCADE,
  display_order smallint NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, asset_id)
);

CREATE TABLE IF NOT EXISTS public.community_posts (
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (community_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_comment_id uuid REFERENCES public.comments(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_comments_post_created ON public.comments (post_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.post_reactions (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) <= 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.saved_posts (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.hidden_posts (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, post_id)
);

CREATE TABLE IF NOT EXISTS public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  creator_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, creator_id),
  CHECK (follower_id <> creator_id)
);

-- 3. Voice & Video Call Sessions (Section 27)
CREATE TABLE IF NOT EXISTS public.call_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  caller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  call_type text NOT NULL CHECK (call_type IN ('voice', 'video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing', 'active', 'ended', 'declined', 'missed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_calls_participants ON public.call_sessions (caller_id, callee_id, started_at DESC);

-- 4. Enable Row-Level Security on All Phase B Tables
DO $$ DECLARE tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'communities','community_members','community_roles','posts','post_media',
    'community_posts','comments','post_reactions','saved_posts','hidden_posts',
    'follows','call_sessions'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

CREATE POLICY communities_select ON public.communities FOR SELECT
  USING (is_approved = true OR created_by = auth.uid());

CREATE POLICY community_members_select ON public.community_members FOR SELECT
  USING (true);
CREATE POLICY community_members_self ON public.community_members FOR INSERT
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY community_members_leave ON public.community_members FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY posts_select ON public.posts FOR SELECT
  USING (
    author_id = auth.uid()
    OR (
      public.is_not_blocked(author_id)
      AND (
        (visibility = 'friends' AND public.are_friends(author_id))
        OR (visibility = 'public')
      )
    )
  );
CREATE POLICY posts_insert ON public.posts FOR INSERT
  WITH CHECK (auth.uid() = author_id);
CREATE POLICY posts_update ON public.posts FOR UPDATE
  USING (auth.uid() = author_id);
CREATE POLICY posts_delete ON public.posts FOR DELETE
  USING (auth.uid() = author_id);

CREATE POLICY comments_select ON public.comments FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id) AND public.is_not_blocked(author_id));
CREATE POLICY comments_insert ON public.comments FOR INSERT
  WITH CHECK (auth.uid() = author_id);

CREATE POLICY saved_posts_self ON public.saved_posts FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY hidden_posts_self ON public.hidden_posts FOR ALL
  USING (auth.uid() = user_id);

CREATE POLICY follows_select ON public.follows FOR SELECT
  USING (auth.uid() IN (follower_id, creator_id) OR public.is_not_blocked(creator_id));
CREATE POLICY follows_self ON public.follows FOR INSERT
  WITH CHECK (auth.uid() = follower_id AND public.is_not_blocked(creator_id));

CREATE POLICY calls_participants ON public.call_sessions FOR ALL
  USING (auth.uid() IN (caller_id, callee_id));
