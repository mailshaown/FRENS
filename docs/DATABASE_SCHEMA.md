# Database Architecture & Schema Specification — Frens

**Document Status:** Iteration 0 — Normalized PostgreSQL Schema & RLS Blueprint  
**Database Engine:** PostgreSQL 15+ (Supabase)  
**Extensions Required:** `pgcrypto`, `citext`, `pg_trgm` (fast username/search indexing), `pg_cron` (ephemeral cleanup)

---

## 1. Schema Phasing Policy

Per engineering governance (*"Do not create future-feature tables prematurely unless they are needed for an approved architectural dependency"*):
- **Phase A — MVP Core Migrations (Iterations 1–5 & Core Safety/Admin):** Identity, Social Relationships, Messaging (`FrenChat` + `Frenzy`), Ephemeral Media (`Drops`, `Moments`, `Memz`), Notifications, Safety Reports, Moderation Cases, and Admin Audit Logs.
- **Phase B — Post-MVP Deferred Migrations (Iteration 6+):** Public Social Feed (`posts`, `post_media`, `comments`, `post_reactions`, `saved_posts`, `follows`) and Communities (`communities`, `community_members`, `community_roles`, `community_posts`). Documented fully below so foreign-key boundaries, polymorphic report targets, and reserved namespaces remain 100% compatible.

---

## 2. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "1:1 identity"
    PROFILES ||--|| USER_SETTINGS : "has"
    PROFILES ||--|| PRIVACY_SETTINGS : "controls"
    PROFILES ||--|| NOTIFICATION_PREFERENCES : "configures"
    PROFILES ||--o{ USER_DEVICES : "registers"
    PROFILES ||--o{ PUBLIC_ENCRYPTION_KEYS : "publishes"
    PROFILES ||--o{ USER_INTERESTS : "selects"
    PROFILES ||--o{ PROFILE_INVITES : "generates FrenCode/Link"

    PROFILES ||--o{ FRIEND_REQUESTS : "sends / receives"
    PROFILES ||--o{ FRIENDSHIPS : "user_a / user_b"
    PROFILES ||--o{ BLOCKED_USERS : "blocker / blocked"
    PROFILES ||--|| INNER_CIRCLES : "owns"
    INNER_CIRCLES ||--o{ INNER_CIRCLE_MEMBERS : "includes"

    CONVERSATIONS ||--o{ CONVERSATION_MEMBERS : "has members"
    PROFILES ||--o{ CONVERSATION_MEMBERS : "participates"
    CONVERSATIONS ||--o{ MESSAGES : "contains"
    PROFILES ||--o{ MESSAGES : "sends"
    MESSAGES ||--o{ MESSAGE_RECEIPTS : "tracks delivery/read"
    MESSAGES ||--o{ MESSAGE_REACTIONS : "receives"
    MESSAGES ||--o{ MESSAGE_ATTACHMENTS : "attaches"
    MEDIA_ASSETS ||--o{ MESSAGE_ATTACHMENTS : "backs"
    CONVERSATIONS ||--o{ PINNED_MESSAGES : "pins"
    CONVERSATIONS ||--o{ CONVERSATION_SETTINGS : "per-user prefs"

    PROFILES ||--o{ MEDIA_ASSETS : "uploads"
    PROFILES ||--o{ DROPS : "sends"
    MEDIA_ASSETS ||--o{ DROPS : "media payload"
    DROPS ||--o{ DROP_RECIPIENTS : "targets"
    PROFILES ||--o{ MOMENTS : "publishes 24h"
    MOMENTS ||--o{ MOMENT_VIEWERS : "viewed by"
    MOMENTS ||--o{ MOMENT_REACTIONS : "reacted by"
    PROFILES ||--o{ MEMORY_ALBUMS : "organizes"
    PROFILES ||--o{ MEMORIES : "saves private Memz"
    MEMORY_ALBUMS ||--o{ MEMORIES : "groups"

    PROFILES ||--o{ NOTIFICATIONS : "receives"
    PROFILES ||--o{ PUSH_SUBSCRIPTIONS : "subscribes"
    PROFILES ||--o{ USER_REPORTS : "submits"
    MODERATION_CASES ||--o{ USER_REPORTS : "aggregates"
    MODERATION_CASES ||--o{ MODERATION_ACTIONS : "records"
    PROFILES ||--o{ ADMIN_ROLES : "assigned"
    PROFILES ||--o{ ADMIN_AUDIT_LOGS : "actor"
```

---

## 3. Security Helper Functions (Used Across RLS Policies)

All RLS policies rely on `SECURITY DEFINER` SQL helper functions with `SET search_path = public` to avoid infinite policy recursion and maximize planner caching:

- `public.is_not_blocked(target_user_id uuid) -> boolean`: Returns `true` iff no row exists in `blocked_users` in either direction `(auth.uid(), target_user_id)` or `(target_user_id, auth.uid())`.
- `public.are_friends(target_user_id uuid) -> boolean`: Returns `true` iff ordered pair `(least(auth.uid(), target_user_id), greatest(auth.uid(), target_user_id))` exists in `friendships` AND `is_not_blocked(target_user_id)`.
- `public.is_in_inner_circle(owner_id uuid) -> boolean`: Returns `true` iff `auth.uid()` is in `inner_circle_members` for `owner_id`'s `inner_circles` record AND `are_friends(owner_id)`.
- `public.is_active_conversation_member(conv_id uuid) -> boolean`: Returns `true` iff `auth.uid()` has a row in `conversation_members` with `left_at IS NULL AND removed_at IS NULL`.
- `public.has_admin_role(allowed_roles admin_role_type[]) -> boolean`: Returns `true` iff `auth.uid()` holds an active, unrevoked role in `admin_roles` matching `allowed_roles`.

---

## 4. Detailed Table Specifications (Phase A — MVP Core)

### 4.1 Identity Domain

| Table | Primary Key | Key Columns & Types | Unique & Check Constraints | Foreign Keys & Cascade | Indexes | RLS & Access Policy Summary | Retention |
|---|---|---|---|---|---|---|---|
| **`profiles`** | `id uuid` | `username citext NOT NULL`, `display_name text NOT NULL`, `first_name text NOT NULL`, `last_name text NOT NULL`, `bio text`, `avatar_asset_id uuid`, `cover_asset_id uuid`, `accent_color text DEFAULT '#D4FC53'`, `pronouns text`, `social_links jsonb`, `vibe_preset text`, `vibe_custom text`, `vibe_expires_at timestamptz`, `onboarding_step smallint DEFAULT 1`, `onboarding_completed_at timestamptz`, `account_status account_status_enum DEFAULT 'active'`, `created_at timestamptz` | `UNIQUE(username)`, `CHECK (username ~ '^[a-zA-Z0-9._]{3,24}$')`, `CHECK (char_length(bio) <= 160)` | `id -> auth.users(id) ON DELETE CASCADE` | `GIN (username gin_trgm_ops)`, `idx_profiles_status` | **SELECT:** Self, or non-blocked users respecting `privacy_settings.profile_visibility` (note: sensitive PII lives in `user_private_account` / `auth.users`, never in `profiles`). **UPDATE:** Self only (when `account_status = 'active'`). | Deleted on account deletion (`CASCADE`). |
| **`user_private_account`** *(1:1 extension protecting DOB/PII)* | `user_id uuid` | `date_of_birth date NOT NULL`, `age_tier text DEFAULT 'adult_18_plus'`, `tos_accepted_at timestamptz NOT NULL`, `privacy_accepted_at timestamptz NOT NULL` | `CHECK (date_of_birth <= (CURRENT_DATE - INTERVAL '18 years'))` | `user_id -> profiles(id) ON DELETE CASCADE` | PK | **SELECT/INSERT:** Self only (`auth.uid() = user_id`) or `super_admin` via server function. Never readable by other users. | Deleted on account deletion. |
| **`user_settings`** | `user_id uuid` | `theme_mode text DEFAULT 'auto'`, `reduced_motion boolean DEFAULT false`, `text_size text DEFAULT 'medium'`, `media_auto_download boolean DEFAULT true`, `updated_at timestamptz` | `CHECK (theme_mode IN ('light','dark','auto'))` | `user_id -> profiles(id) ON DELETE CASCADE` | PK | **ALL:** Owner only (`auth.uid() = user_id`). | Deleted on account deletion. |
| **`privacy_settings`** | `user_id uuid` | `profile_visibility visibility_enum DEFAULT 'friends'`, `friend_list_visibility visibility_enum DEFAULT 'friends'`, `moment_visibility moment_vis_enum DEFAULT 'friends'`, `post_visibility visibility_enum DEFAULT 'friends'`, `who_can_request req_perm_enum DEFAULT 'everyone'`, `who_can_message msg_perm_enum DEFAULT 'friends'`, `show_online_status boolean DEFAULT true`, `show_last_active boolean DEFAULT false`, `send_read_receipts boolean DEFAULT true`, `send_typing_indicators boolean DEFAULT true`, `allow_discovery boolean DEFAULT false`, `hide_notification_previews boolean DEFAULT true` | Strict enum checks; privacy-first defaults | `user_id -> profiles(id) ON DELETE CASCADE` | PK | **SELECT:** Owner, plus server helper evaluation for visibility gates. **UPDATE:** Owner only. | Deleted on account deletion. |
| **`user_devices`** | `id uuid` | `user_id uuid NOT NULL`, `device_label text`, `platform text`, `last_seen_at timestamptz`, `revoked_at timestamptz` | — | `user_id -> profiles(id) ON DELETE CASCADE` | `(user_id, revoked_at)` | **SELECT/UPDATE/DELETE:** Owner only (`auth.uid() = user_id`). | Revoked devices purged after 90 days. |
| **`user_sessions`** | `id uuid` | `user_id uuid NOT NULL`, `device_id uuid`, `session_hint text`, `expires_at timestamptz NOT NULL`, `revoked_at timestamptz` | — | `user_id -> profiles(id) ON DELETE CASCADE`, `device_id -> user_devices(id) ON DELETE SET NULL` | `(user_id, expires_at)` | **SELECT/UPDATE:** Owner only. Coordinates with `auth.sessions`. | Purged when expired > 30 days. |
| **`public_encryption_keys`** | `id uuid` | `user_id uuid NOT NULL`, `device_id uuid NOT NULL`, `key_type text NOT NULL`, `public_key_b64 text NOT NULL`, `key_fingerprint text NOT NULL`, `is_active boolean DEFAULT true`, `created_at timestamptz`, `rotated_at timestamptz` | `UNIQUE(device_id, key_type, is_active)` where `is_active = true` | `user_id -> profiles(id) ON DELETE CASCADE`, `device_id -> user_devices(id) ON DELETE CASCADE` | `(user_id, is_active)` | **SELECT:** Authenticated non-blocked friends/conversation peers. **INSERT/UPDATE:** Owner only. | Retained for key-change verification; deleted on account deletion. |
| **`user_interests`** | `user_id, interest_slug` | `user_id uuid`, `interest_slug text`, `created_at timestamptz` | Composite PK `(user_id, interest_slug)` | `user_id -> profiles(id) ON DELETE CASCADE` | `(interest_slug)` | **SELECT:** Self or permitted profile viewers. **INSERT/DELETE:** Owner only. | Deleted on account deletion. |

### 4.2 Social Relationships Domain

| Table | Primary Key | Key Columns & Types | Unique & Check Constraints | Foreign Keys & Cascade | Indexes | RLS & Access Policy Summary | Retention |
|---|---|---|---|---|---|---|---|
| **`friend_requests`** | `id uuid` | `sender_id uuid NOT NULL`, `receiver_id uuid NOT NULL`, `status req_status_enum DEFAULT 'pending'`, `created_at timestamptz`, `responded_at timestamptz` | `CHECK (sender_id <> receiver_id)`, Partial `UNIQUE (least(sender_id, receiver_id), greatest(sender_id, receiver_id)) WHERE status = 'pending'` | `sender_id, receiver_id -> profiles(id) ON DELETE CASCADE` | `(receiver_id, status)`, `(sender_id, status)` | **SELECT:** `sender_id` or `receiver_id`. **INSERT:** `sender_id = auth.uid()` AND `is_not_blocked(receiver_id)` AND not already friends. **UPDATE:** `receiver_id` (accept/decline) or `sender_id` (cancel). | Declined/canceled requests purged after 30 days. |
| **`friendships`** | `(user_a, user_b)` | `user_a uuid NOT NULL`, `user_b uuid NOT NULL`, `created_at timestamptz` | `CHECK (user_a < user_b)` (canonical ordered pair eliminates duplicates!) | `user_a, user_b -> profiles(id) ON DELETE CASCADE` | `(user_a)`, `(user_b)` | **SELECT:** Participant (`auth.uid() IN (user_a, user_b)`) or mutual-friend lookup when `friend_list_visibility` permits. **DELETE:** Either participant (`unfriend`). **INSERT:** Trigger-driven on `friend_requests` acceptance. | Active until unfriended, blocked, or account deleted. |
| **`blocked_users`** | `(blocker_id, blocked_id)` | `blocker_id uuid NOT NULL`, `blocked_id uuid NOT NULL`, `reason text`, `created_at timestamptz` | `CHECK (blocker_id <> blocked_id)` | `blocker_id, blocked_id -> profiles(id) ON DELETE CASCADE` | `(blocker_id)`, `(blocked_id)` | **SELECT/INSERT/DELETE:** `blocker_id = auth.uid()` ONLY (blocked user cannot query who blocked them directly, preventing enumeration, while `is_not_blocked()` enforces mutual invisibility). | Active until unblocked or account deleted. |
| **`inner_circles`** | `id uuid` | `owner_id uuid NOT NULL`, `name text DEFAULT 'Inner Circle'`, `created_at timestamptz` | `UNIQUE(owner_id)` | `owner_id -> profiles(id) ON DELETE CASCADE` | `(owner_id)` | **ALL:** `owner_id = auth.uid()` ONLY. | Deleted on account deletion. |
| **`inner_circle_members`** | `(circle_id, member_id)` | `circle_id uuid NOT NULL`, `member_id uuid NOT NULL`, `added_at timestamptz` | Composite PK | `circle_id -> inner_circles(id) ON DELETE CASCADE`, `member_id -> profiles(id) ON DELETE CASCADE` | `(member_id)` | **SELECT/INSERT/DELETE:** Circle `owner_id = auth.uid()` ONLY. Zero triggers to `notifications` on `DELETE` (silent removal guarantee). | Deleted on unfriend, block, or removal. |
| **`profile_invites`** | `id uuid` | `user_id uuid NOT NULL`, `invite_code text NOT NULL`, `kind text ('frencode'\|'frenlink')`, `uses_count int DEFAULT 0`, `max_uses int`, `expires_at timestamptz`, `revoked_at timestamptz` | `UNIQUE(invite_code)` | `user_id -> profiles(id) ON DELETE CASCADE` | `(invite_code) WHERE revoked_at IS NULL` | **ALL:** Owner `user_id = auth.uid()`; public token resolution via rate-limited security-definer RPC returning only permitted public preview fields. | Revocable anytime by owner. |

### 4.3 Messaging Domain (`FrenChat` & `Frenzy`)

| Table | Primary Key | Key Columns & Types | Unique & Check Constraints | Foreign Keys & Cascade | Indexes | RLS & Access Policy Summary | Retention |
|---|---|---|---|---|---|---|---|
| **`conversations`** | `id uuid` | `kind conv_kind_enum ('direct'\|'frenzy_group')`, `direct_pair_key text`, `title text`, `avatar_asset_id uuid`, `created_by uuid`, `owner_id uuid`, `vanish_mode vanish_enum DEFAULT 'off'`, `is_e2ee boolean DEFAULT false`, `last_message_at timestamptz`, `created_at timestamptz` | `UNIQUE(direct_pair_key)` (format `uuidA:uuidB` for 1:1 prevents duplicate DM threads) | `created_by, owner_id -> profiles(id) ON DELETE SET NULL` | `(last_message_at DESC)` | **SELECT:** `is_active_conversation_member(id)`. **INSERT:** Authenticated non-blocked users. **UPDATE:** Group `owner_id` / `admin` or 1:1 members (for `vanish_mode`). | Retained while >= 1 active member exists. |
| **`conversation_members`** | `(conversation_id, user_id)` | `role member_role_enum DEFAULT 'member' ('owner'\|'admin'\|'member')`, `joined_at timestamptz`, `left_at timestamptz`, `removed_at timestamptz`, `last_read_message_id uuid`, `cleared_before_at timestamptz` | Composite PK | `conversation_id -> conversations(id) ON DELETE CASCADE`, `user_id -> profiles(id) ON DELETE CASCADE` | `(user_id) WHERE left_at IS NULL AND removed_at IS NULL` | **SELECT:** Members of same conversation. **UPDATE/INSERT:** Enforced by group role permissions (`owner`/`admin`) on backend. | Historical membership timestamp (`removed_at`) blocks reading messages `created_at > removed_at`! |
| **`messages`** | `id uuid` | `conversation_id uuid NOT NULL`, `sender_id uuid`, `client_msg_id uuid NOT NULL`, `kind msg_kind_enum ('text'\|'media'\|'drop'\|'profile_card'\|'system')`, `body text`, `ciphertext_b64 text`, `encryption_metadata jsonb`, `reply_to_id uuid`, `vanish_duration_sec int`, `expires_at timestamptz`, `edited_at timestamptz`, `deleted_for_everyone_at timestamptz`, `created_at timestamptz` | `UNIQUE(sender_id, client_msg_id)` (idempotent submission!) | `conversation_id -> conversations(id) ON DELETE CASCADE`, `sender_id -> profiles(id) ON DELETE SET NULL`, `reply_to_id -> messages(id) ON DELETE SET NULL` | `(conversation_id, created_at DESC)`, Partial `(expires_at) WHERE expires_at IS NOT NULL` | **SELECT:** Active member (or historical member only where `messages.created_at <= removed_at`) AND `(expires_at IS NULL OR expires_at > now())` AND not hidden in user's local deletions. **INSERT:** Active member & `is_not_blocked` (for direct). **UPDATE:** `sender_id = auth.uid()` (edit/unsend). | Vanish rows hard-deleted by `pg_cron` once `expires_at <= now()`. |
| **`message_receipts`** | `(message_id, user_id)` | `delivered_at timestamptz`, `read_at timestamptz`, `deleted_for_me_at timestamptz` | Composite PK | `message_id -> messages(id) ON DELETE CASCADE`, `user_id -> profiles(id) ON DELETE CASCADE` | `(user_id, read_at) WHERE read_at IS NULL` | **SELECT:** Conversation members (read timestamp masked if `privacy_settings.send_read_receipts = false`). **INSERT/UPDATE:** `user_id = auth.uid()`. | Cascades with `messages`. |
| **`message_reactions`** | `(message_id, user_id, emoji)` | `created_at timestamptz` | `CHECK (char_length(emoji) <= 16)` | `message_id -> messages(id) ON DELETE CASCADE`, `user_id -> profiles(id) ON DELETE CASCADE` | `(message_id)` | **SELECT/INSERT/DELETE:** Active conversation members. | Cascades with `messages`. |
| **`message_attachments`** | `id uuid` | `message_id uuid NOT NULL`, `asset_id uuid NOT NULL`, `display_order smallint DEFAULT 0` | `UNIQUE(message_id, asset_id)` | `message_id -> messages(id) ON DELETE CASCADE`, `asset_id -> media_assets(id) ON DELETE RESTRICT` | `(message_id)` | **SELECT:** Visible iff parent `message_id` is visible under RLS. | Cascades with `messages`; triggers orphan check on `media_assets`. |
| **`conversation_settings`** | `(conversation_id, user_id)` | `is_pinned boolean DEFAULT false`, `is_archived boolean DEFAULT false`, `muted_until timestamptz`, `marked_unread boolean DEFAULT false` | Composite PK | `conversation_id -> conversations(id) ON DELETE CASCADE`, `user_id -> profiles(id) ON DELETE CASCADE` | `(user_id, is_pinned, is_archived)` | **ALL:** `user_id = auth.uid()` ONLY. | Cascades with conversation/user. |
| **`pinned_messages`** | `(conversation_id, message_id)` | `pinned_by uuid`, `pinned_at timestamptz` | Composite PK | `conversation_id -> conversations(id) ON DELETE CASCADE`, `message_id -> messages(id) ON DELETE CASCADE` | `(conversation_id, pinned_at DESC)` | **SELECT/INSERT/DELETE:** Active conversation members (admins/members per group permission). | Cascades when message expires/deletes. |

### 4.4 Media, Ephemeral & Vault Domain (`Drops`, `Moments`, `Memz`)

| Table | Primary Key | Key Columns & Types | Unique & Check Constraints | Foreign Keys & Cascade | Indexes | RLS & Access Policy Summary | Retention |
|---|---|---|---|---|---|---|---|
| **`media_assets`** | `id uuid` | `owner_id uuid NOT NULL`, `bucket_id text NOT NULL`, `object_path text NOT NULL`, `mime_type text NOT NULL`, `byte_size bigint NOT NULL`, `width int`, `height int`, `duration_ms int`, `thumbnail_path text`, `is_encrypted boolean DEFAULT false`, `encryption_iv text`, `expires_at timestamptz`, `deleted_at timestamptz`, `created_at timestamptz` | `UNIQUE(bucket_id, object_path)`, `CHECK (byte_size > 0)` | `owner_id -> profiles(id) ON DELETE CASCADE` | `(owner_id)`, Partial `(expires_at) WHERE expires_at IS NOT NULL AND deleted_at IS NULL` | **SELECT:** Owner or authorized viewer of referencing `message`, `drop`, `moment`, or `profile`. Signed URL issued only via authorized check. | Storage object purged on `expires_at` or `deleted_at`. |
| **`drops`** | `id uuid` | `sender_id uuid NOT NULL`, `conversation_id uuid`, `asset_id uuid NOT NULL`, `view_policy drop_policy_enum ('view_once'\|'timed'\|'keep')`, `view_duration_sec smallint DEFAULT 5`, `caption text`, `expires_at timestamptz NOT NULL`, `created_at timestamptz` | `CHECK (view_duration_sec BETWEEN 1 AND 60)` | `sender_id -> profiles(id) ON DELETE CASCADE`, `asset_id -> media_assets(id) ON DELETE CASCADE` | `(conversation_id, created_at DESC)`, `(expires_at)` | **SELECT:** `sender_id` or listed in `drop_recipients` while `expires_at > now()`. | Unopened Drops expire after max 7 days (`expires_at`); `view_once` expires immediately upon open. |
| **`drop_recipients`** | `(drop_id, recipient_id)` | `status drop_status_enum DEFAULT 'sent' ('sent'\|'delivered'\|'opened'\|'expired')`, `delivered_at timestamptz`, `opened_at timestamptz`, `expired_at timestamptz` | Composite PK | `drop_id -> drops(id) ON DELETE CASCADE`, `recipient_id -> profiles(id) ON DELETE CASCADE` | `(recipient_id, status)` | **SELECT:** `recipient_id` or parent `drops.sender_id`. **UPDATE:** Transition enforced by server RPC (`open_drop`) preventing replay once `status IN ('opened','expired')`. | Metadata status badge kept in chat; underlying `media_assets` blob purged once all recipients open or `expires_at` passes. |
| **`moments`** | `id uuid` | `author_id uuid NOT NULL`, `asset_id uuid`, `bg_style text`, `caption text`, `overlay_json jsonb`, `visibility moment_vis_enum DEFAULT 'friends' ('friends'\|'inner_circle'\|'selected'\|'only_me'\|'public')`, `allowed_viewer_ids uuid[]`, `expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')`, `created_at timestamptz` | `CHECK (expires_at > created_at)` | `author_id -> profiles(id) ON DELETE CASCADE`, `asset_id -> media_assets(id) ON DELETE SET NULL` | `(author_id, expires_at DESC)` | **SELECT:** **Strictly requires `expires_at > now()`** (unless `author_id = auth.uid()` saving to Memz) AND (`friends` -> `are_friends(author_id)`, `inner_circle` -> `is_in_inner_circle(author_id)`, `selected` -> `auth.uid() = ANY(allowed_viewer_ids)`, `only_me` -> `author_id = auth.uid()`). | Expired Moments inaccessible at +24h; purged unless explicitly saved by owner to `memories`. |
| **`moment_viewers`** | `(moment_id, viewer_id)` | `viewed_at timestamptz DEFAULT now()` | Composite PK | `moment_id -> moments(id) ON DELETE CASCADE`, `viewer_id -> profiles(id) ON DELETE CASCADE` | `(moment_id, viewed_at DESC)` | **SELECT:** `moments.author_id = auth.uid()` or `viewer_id = auth.uid()`. **INSERT:** Authorized Moment viewer. | Cascades with `moments`. |
| **`moment_reactions`** | `(moment_id, viewer_id)` | `emoji text NOT NULL`, `created_at timestamptz` | Composite PK | `moment_id -> moments(id) ON DELETE CASCADE`, `viewer_id -> profiles(id) ON DELETE CASCADE` | `(moment_id)` | **SELECT:** Moment author or reactor. **INSERT/UPDATE:** Authorized Moment viewer. | Cascades with `moments`. |
| **`memory_albums`** | `id uuid` | `owner_id uuid NOT NULL`, `title text NOT NULL`, `cover_asset_id uuid`, `created_at timestamptz` | — | `owner_id -> profiles(id) ON DELETE CASCADE` | `(owner_id, created_at DESC)` | **ALL:** `owner_id = auth.uid()` ONLY (strictly private). | Retained until user deletes memory/account. |
| **`memories`** | `id uuid` | `owner_id uuid NOT NULL`, `asset_id uuid NOT NULL`, `album_id uuid`, `caption text`, `captured_at timestamptz DEFAULT now()`, `source_type text ('frencam'\|'moment'\|'upload')`, `created_at timestamptz` | `CHECK (source_type IN ('frencam','moment','upload'))` (cannot ingest another user's Drop!) | `owner_id -> profiles(id) ON DELETE CASCADE`, `asset_id -> media_assets(id) ON DELETE CASCADE`, `album_id -> memory_albums(id) ON DELETE SET NULL` | `(owner_id, captured_at DESC)`, `GIN (to_tsvector('english', coalesce(caption,'')))` | **ALL:** `owner_id = auth.uid()` AND `media_assets.owner_id = auth.uid()` ONLY. | Private until user deletes. |

### 4.5 Operations, Notifications & Safety Domain

| Table | Primary Key | Key Columns & Types | Unique & Check Constraints | Foreign Keys & Cascade | Indexes | RLS & Access Policy Summary | Retention |
|---|---|---|---|---|---|---|---|
| **`notifications`** | `id uuid` | `recipient_id uuid NOT NULL`, `actor_id uuid`, `kind notif_kind_enum NOT NULL`, `entity_type text`, `entity_id uuid`, `safe_title text NOT NULL`, `safe_preview text`, `read_at timestamptz`, `created_at timestamptz` | — | `recipient_id -> profiles(id) ON DELETE CASCADE`, `actor_id -> profiles(id) ON DELETE SET NULL` | `(recipient_id, read_at, created_at DESC)` | **SELECT/UPDATE/DELETE:** `recipient_id = auth.uid()` ONLY. `safe_preview` omits private message bodies by default. | Purged after 90 days. |
| **`notification_preferences`** | `user_id uuid` | `push_enabled boolean DEFAULT false`, `messages_enabled boolean DEFAULT true`, `social_enabled boolean DEFAULT true`, `quiet_hours_start time`, `quiet_hours_end time`, `dnd_enabled boolean DEFAULT false`, `updated_at timestamptz` | — | `user_id -> profiles(id) ON DELETE CASCADE` | PK | **ALL:** `user_id = auth.uid()`. | Deleted on account deletion. |
| **`push_subscriptions`** | `id uuid` | `user_id uuid NOT NULL`, `device_id uuid`, `endpoint text NOT NULL`, `p256dh_key text NOT NULL`, `auth_key text NOT NULL`, `created_at timestamptz` | `UNIQUE(endpoint)` | `user_id -> profiles(id) ON DELETE CASCADE` | `(user_id)` | **ALL:** `user_id = auth.uid()`. | Purged on 410 Gone push error or logout. |
| **`user_reports`** | `id uuid` | `reporter_id uuid`, `reported_user_id uuid`, `target_type report_target_enum ('account'\|'message'\|'post'\|'moment'\|'community'\|'group')`, `target_id uuid NOT NULL`, `category report_cat_enum NOT NULL`, `description text`, `voluntary_evidence_json jsonb`, `case_id uuid`, `status text DEFAULT 'submitted'`, `acknowledged_at timestamptz`, `created_at timestamptz` | `CHECK (char_length(description) <= 2000)` | `reporter_id -> profiles(id) ON DELETE SET NULL`, `reported_user_id -> profiles(id) ON DELETE SET NULL`, `case_id -> moderation_cases(id) ON DELETE SET NULL` | `(status, created_at)`, `(reported_user_id)` | **INSERT:** Authenticated users (`reporter_id = auth.uid()`). **SELECT:** Reporter sees own submission acknowledgment metadata; Moderators/Admins see full queue. | Retained per legal/safety compliance window (1 year). |
| **`moderation_cases`** | `id uuid` | `subject_user_id uuid`, `priority smallint DEFAULT 2`, `status case_status_enum ('open'\|'assigned'\|'investigating'\|'resolved'\|'appealed')`, `assigned_to uuid`, `resolution_summary text`, `created_at timestamptz`, `resolved_at timestamptz` | — | `subject_user_id, assigned_to -> profiles(id) ON DELETE SET NULL` | `(status, priority DESC, created_at)` | **SELECT/UPDATE:** `has_admin_role(ARRAY['super_admin','platform_admin','moderator'])`. | Compliance retention (2 years). |
| **`moderation_actions`** | `id uuid` | `case_id uuid NOT NULL`, `actor_id uuid NOT NULL`, `target_user_id uuid`, `action_type mod_action_enum ('dismiss'\|'content_remove'\|'restrict'\|'suspend'\|'terminate'\|'restore')`, `reason text NOT NULL`, `expires_at timestamptz`, `created_at timestamptz` | — | `case_id -> moderation_cases(id) ON DELETE RESTRICT`, `actor_id -> profiles(id) ON DELETE RESTRICT` | `(target_user_id, created_at DESC)` | **SELECT/INSERT:** Authorized `moderator`, `platform_admin`, `super_admin` (`terminate` restricted to `platform_admin`/`super_admin`). No `DELETE`. | Immutable compliance record. |
| **`admin_roles`** | `user_id uuid` | `role admin_role_type NOT NULL ('super_admin'\|'platform_admin'\|'moderator'\|'support_agent'\|'read_only_analyst')`, `granted_by uuid`, `granted_at timestamptz`, `revoked_at timestamptz` | — | `user_id -> profiles(id) ON DELETE CASCADE` | `(role) WHERE revoked_at IS NULL` | **SELECT:** Self or `platform_admin`/`super_admin`. **INSERT/UPDATE:** `super_admin` ONLY. | Audited indefinitely. |
| **`admin_audit_logs`** | `id uuid` | `actor_id uuid NOT NULL`, `actor_role admin_role_type NOT NULL`, `action text NOT NULL`, `target_table text NOT NULL`, `target_record_id text NOT NULL`, `reason text NOT NULL`, `metadata jsonb`, `created_at timestamptz DEFAULT now()` | Append-only trigger blocks `UPDATE` and `DELETE`! | `actor_id -> profiles(id) ON DELETE RESTRICT` | `(created_at DESC)`, `(actor_id, created_at DESC)` | **SELECT:** `super_admin`, `platform_admin`, `read_only_analyst`. **INSERT:** Server-side security-definer audit trigger/RPC only. **UPDATE/DELETE:** Forbidden (`RAISE EXCEPTION`). | Append-only audit log. |
| **`application_settings`** | `key text` | `value_json jsonb NOT NULL`, `updated_by uuid`, `updated_at timestamptz` | — | `updated_by -> profiles(id) ON DELETE SET NULL` | PK | **SELECT:** Public non-sensitive flags (`min_age`, `maintenance_mode`). **UPDATE:** `super_admin` only with audit log. | Persistent config. |

---

## 5. Phase B Blueprint Tables (Post-MVP Iteration 6 — Social Feed & Communities)

Created only when Iteration 6 begins:
- **`posts`**: `(id uuid PK, author_id uuid FK, caption text, visibility visibility_enum DEFAULT 'friends', created_at timestamptz, edited_at timestamptz)` — chronological index `(author_id, created_at DESC)` + RLS respecting `are_friends(author_id)` and `is_not_blocked(author_id)`. No public reaction counter columns promoted on cards.
- **`post_media`**: `(post_id uuid FK, asset_id uuid FK, display_order smallint, PK(post_id, display_order))`
- **`comments`**: `(id uuid PK, post_id uuid FK, author_id uuid FK, parent_comment_id uuid FK, body text, created_at timestamptz)`
- **`post_reactions`**: `(post_id uuid FK, user_id uuid FK, emoji text, PK(post_id, user_id))`
- **`saved_posts`**: `(user_id uuid FK, post_id uuid FK, saved_at timestamptz, PK(user_id, post_id))` — owner-only RLS.
- **`follows`**: `(follower_id uuid FK, creator_id uuid FK, created_at timestamptz, PK(follower_id, creator_id))` — enabled only for accounts opting into public creator mode.
- **`communities`**: `(id uuid PK, slug citext UNIQUE, name text, category text, description text, is_approved boolean DEFAULT false, created_by uuid FK, created_at timestamptz)`
- **`community_members`** & **`community_roles`**: Role-scoped membership (`owner`, `moderator`, `member`).
- **`community_posts`**: `(community_id uuid FK, post_id uuid FK, pinned boolean, PK(community_id, post_id))`.
