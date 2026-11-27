/**
 * Frens Relational Database, Row-Level Authorization & Private Storage Engine
 * Backed by Node 22 native SQLite (WAL + strict Foreign Keys + Triggers) and private disk buckets,
 * mirroring `supabase/migrations/20261127000001_mvp_core_schema_and_rls.sql`.
 */
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  validateEmailFormat,
  validatePasswordStrength,
  validateHexAccent,
  VIBE_PRESETS,
  REPORT_CATEGORIES,
} from '../../../packages/types/src/index.ts';
import type {
  AdminRole,
  DropPolicy,
  MomentVisibility,
  PrivacySettingsDTO,
  RegisterInput,
  ReportCategory,
  ValidationResult,
  VanishMode,
} from '../../../packages/types/src/index.ts';
import {
  isEligibleAdult18Plus,
  validateUsername,
  canonicalUserPair,
  directPairKey,
  computeVanishExpiresAt,
  computeMomentExpiresAt,
  isIsoExpired,
  verifyMediaMagicBytes,
} from '../../../packages/utils/src/index.ts';
import {
  hashPassword,
  verifyPassword,
  generateOpaqueToken,
  sha256Hex,
  signMediaUrl,
  verifySignedMediaUrl,
  generateE2eeIdentityKeyPair,
  computeSafetyNumber,
  generateTotpSecret,
  computeTotpCode,
  verifyTotpCode,
} from '../../../packages/security/src/index.ts';

/**
 * Strips JPEG APP1 (EXIF/GPS) segments while preserving image scan data.
 */
export function stripJpegExifSegments(bytes: Uint8Array): Uint8Array {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes;
  }
  const chunks: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1] ?? 0;
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(bytes.subarray(offset));
      break;
    }
    const segLen = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if (segLen < 2 || offset + 2 + segLen > bytes.length) {
      chunks.push(bytes.subarray(offset));
      break;
    }
    // Skip APP1 (0xFFE1 — EXIF/XMP/GPS) and COM (0xFFFE — camera comments)
    if (marker !== 0xe1 && marker !== 0xfe) {
      chunks.push(bytes.subarray(offset, offset + 2 + segLen));
    }
    offset += 2 + segLen;
  }
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export interface FrensDbOptions {
  dataDir: string;
  signingSecret: string;
}

export class FrensDatabase {
  readonly db: DatabaseSync;
  readonly storageRoot: string;
  readonly signingSecret: string;

  constructor(opts: FrensDbOptions) {
    fs.mkdirSync(opts.dataDir, { recursive: true });
    this.storageRoot = path.join(opts.dataDir, 'storage');
    fs.mkdirSync(this.storageRoot, { recursive: true });
    this.signingSecret = opts.signingSecret;

    const dbPath = path.join(opts.dataDir, 'frens.sqlite');
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users_auth (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        email_verified_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_tokens (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users_auth(id) ON DELETE CASCADE,
        email TEXT NOT NULL COLLATE NOCASE,
        kind TEXT NOT NULL CHECK (kind IN ('verify_email', 'magic_link', 'reset_password')),
        raw_dev_preview TEXT,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY REFERENCES users_auth(id) ON DELETE CASCADE,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        avatar_asset_id TEXT,
        cover_asset_id TEXT,
        accent_color TEXT NOT NULL DEFAULT '#D4FC53',
        pronouns TEXT NOT NULL DEFAULT '',
        social_links_json TEXT NOT NULL DEFAULT '{}',
        vibe_preset TEXT NOT NULL DEFAULT 'Vibin''',
        vibe_custom TEXT NOT NULL DEFAULT '',
        vibe_expires_at TEXT,
        onboarding_step INTEGER NOT NULL DEFAULT 1,
        onboarding_completed_at TEXT,
        account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active','restricted','suspended','terminated')),
        last_active_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_private_account (
        user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        date_of_birth TEXT NOT NULL,
        age_tier TEXT NOT NULL DEFAULT 'adult_18_plus',
        tos_accepted_at TEXT NOT NULL,
        privacy_accepted_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        theme_mode TEXT NOT NULL DEFAULT 'auto' CHECK (theme_mode IN ('light','dark','auto')),
        reduced_motion INTEGER NOT NULL DEFAULT 0,
        text_size TEXT NOT NULL DEFAULT 'medium' CHECK (text_size IN ('small','medium','large')),
        media_auto_download INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS privacy_settings (
        user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        profile_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (profile_visibility IN ('friends','public','only_me')),
        friend_list_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (friend_list_visibility IN ('friends','mutuals','only_me')),
        moment_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (moment_visibility IN ('friends','inner_circle','selected','only_me','public')),
        post_visibility TEXT NOT NULL DEFAULT 'friends' CHECK (post_visibility IN ('friends','public','only_me')),
        who_can_request TEXT NOT NULL DEFAULT 'everyone' CHECK (who_can_request IN ('everyone','frencode_only','no_one')),
        who_can_message TEXT NOT NULL DEFAULT 'friends' CHECK (who_can_message IN ('friends','no_one')),
        show_online_status INTEGER NOT NULL DEFAULT 1,
        show_last_active INTEGER NOT NULL DEFAULT 0,
        send_read_receipts INTEGER NOT NULL DEFAULT 1,
        send_typing_indicators INTEGER NOT NULL DEFAULT 1,
        allow_discovery INTEGER NOT NULL DEFAULT 0,
        hide_notification_previews INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_devices (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        device_label TEXT NOT NULL,
        platform TEXT NOT NULL DEFAULT 'pwa',
        last_seen_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        device_id TEXT REFERENCES user_devices(id) ON DELETE SET NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS public_encryption_keys (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        public_key_b64 TEXT NOT NULL,
        key_fingerprint TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        rotated_at TEXT
      );

      CREATE TABLE IF NOT EXISTS user_interests (
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        interest_slug TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, interest_slug)
      );

      CREATE TABLE IF NOT EXISTS blocked_users (
        blocker_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        blocked_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        reason TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        PRIMARY KEY (blocker_id, blocked_id),
        CHECK (blocker_id <> blocked_id)
      );

      CREATE TABLE IF NOT EXISTS friend_requests (
        id TEXT PRIMARY KEY,
        sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        receiver_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        pair_key TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','canceled')),
        created_at TEXT NOT NULL,
        responded_at TEXT,
        CHECK (sender_id <> receiver_id)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_friend_req_pending
        ON friend_requests(pair_key) WHERE status = 'pending';

      CREATE TABLE IF NOT EXISTS friendships (
        user_a TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        user_b TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_a, user_b),
        CHECK (user_a < user_b)
      );

      CREATE TABLE IF NOT EXISTS inner_circles (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
        name TEXT NOT NULL DEFAULT 'Inner Circle',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS inner_circle_members (
        circle_id TEXT NOT NULL REFERENCES inner_circles(id) ON DELETE CASCADE,
        member_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        added_at TEXT NOT NULL,
        PRIMARY KEY (circle_id, member_id)
      );

      CREATE TABLE IF NOT EXISTS profile_invites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        invite_code TEXT NOT NULL UNIQUE,
        uses_count INTEGER NOT NULL DEFAULT 0,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        bucket_id TEXT NOT NULL,
        object_path TEXT NOT NULL UNIQUE,
        mime_type TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        is_encrypted INTEGER NOT NULL DEFAULT 0,
        expires_at TEXT,
        deleted_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK (kind IN ('direct','frenzy_group')),
        direct_pair_key TEXT UNIQUE,
        title TEXT NOT NULL DEFAULT '',
        avatar_asset_id TEXT,
        created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        owner_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        vanish_mode TEXT NOT NULL DEFAULT 'off',
        is_e2ee INTEGER NOT NULL DEFAULT 0,
        last_message_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_members (
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','admin','member')),
        joined_at TEXT NOT NULL,
        left_at TEXT,
        removed_at TEXT,
        cleared_before_at TEXT,
        PRIMARY KEY (conversation_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        client_msg_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('text','media','drop','profile_card','system')),
        body TEXT NOT NULL DEFAULT '',
        ciphertext_b64 TEXT,
        encryption_metadata_json TEXT,
        reply_to_id TEXT REFERENCES messages(id) ON DELETE SET NULL,
        drop_id TEXT,
        vanish_mode TEXT NOT NULL DEFAULT 'off',
        expires_at TEXT,
        edited_at TEXT,
        deleted_for_everyone_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (sender_id, client_msg_id)
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);

      CREATE TABLE IF NOT EXISTS message_receipts (
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        delivered_at TEXT,
        read_at TEXT,
        deleted_for_me_at TEXT,
        PRIMARY KEY (message_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS message_reactions (
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (message_id, user_id, emoji)
      );

      CREATE TABLE IF NOT EXISTS message_attachments (
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
        PRIMARY KEY (message_id, asset_id)
      );

      CREATE TABLE IF NOT EXISTS conversation_settings (
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        is_pinned INTEGER NOT NULL DEFAULT 0,
        is_archived INTEGER NOT NULL DEFAULT 0,
        muted_until TEXT,
        marked_unread INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (conversation_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS pinned_messages (
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
        pinned_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        pinned_at TEXT NOT NULL,
        PRIMARY KEY (conversation_id, message_id)
      );

      CREATE TABLE IF NOT EXISTS drops (
        id TEXT PRIMARY KEY,
        sender_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        conversation_id TEXT REFERENCES conversations(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
        view_policy TEXT NOT NULL CHECK (view_policy IN ('view_once','timed','keep')),
        view_duration_sec INTEGER NOT NULL DEFAULT 5,
        caption TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS drop_recipients (
        drop_id TEXT NOT NULL REFERENCES drops(id) ON DELETE CASCADE,
        recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','delivered','opened','expired')),
        opened_at TEXT,
        expired_at TEXT,
        PRIMARY KEY (drop_id, recipient_id)
      );

      CREATE TABLE IF NOT EXISTS moments (
        id TEXT PRIMARY KEY,
        author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        asset_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
        bg_style TEXT NOT NULL DEFAULT '#141414',
        caption TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('friends','inner_circle','selected','only_me','public')),
        allowed_viewers_json TEXT NOT NULL DEFAULT '[]',
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS moment_viewers (
        moment_id TEXT NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
        viewer_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        viewed_at TEXT NOT NULL,
        PRIMARY KEY (moment_id, viewer_id)
      );

      CREATE TABLE IF NOT EXISTS moment_reactions (
        moment_id TEXT NOT NULL REFERENCES moments(id) ON DELETE CASCADE,
        viewer_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (moment_id, viewer_id)
      );

      CREATE TABLE IF NOT EXISTS memory_albums (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
        album_id TEXT REFERENCES memory_albums(id) ON DELETE SET NULL,
        caption TEXT NOT NULL DEFAULT '',
        source_type TEXT NOT NULL CHECK (source_type IN ('frencam','moment','upload')),
        captured_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        recipient_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        actor_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        kind TEXT NOT NULL,
        entity_id TEXT,
        safe_title TEXT NOT NULL,
        safe_preview TEXT NOT NULL DEFAULT '',
        read_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS notification_preferences (
        user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        push_enabled INTEGER NOT NULL DEFAULT 0,
        messages_enabled INTEGER NOT NULL DEFAULT 1,
        social_enabled INTEGER NOT NULL DEFAULT 1,
        quiet_hours_start TEXT,
        quiet_hours_end TEXT,
        dnd_enabled INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS moderation_cases (
        id TEXT PRIMARY KEY,
        subject_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','assigned','investigating','resolved','appealed')),
        assigned_to TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        resolution_summary TEXT,
        created_at TEXT NOT NULL,
        resolved_at TEXT
      );

      CREATE TABLE IF NOT EXISTS user_reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        reported_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        target_type TEXT NOT NULL CHECK (target_type IN ('account','message','post','moment','community','group')),
        target_id TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        voluntary_evidence_json TEXT,
        case_id TEXT REFERENCES moderation_cases(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'acknowledged',
        acknowledged_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS moderation_actions (
        id TEXT PRIMARY KEY,
        case_id TEXT NOT NULL REFERENCES moderation_cases(id),
        actor_id TEXT NOT NULL REFERENCES profiles(id),
        target_user_id TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        action_type TEXT NOT NULL CHECK (action_type IN ('dismiss','content_remove','restrict','suspend','terminate','restore')),
        reason TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_roles (
        user_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('super_admin','platform_admin','moderator','support_agent','read_only_analyst')),
        granted_at TEXT NOT NULL,
        revoked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        actor_id TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        action TEXT NOT NULL,
        target_table TEXT NOT NULL,
        target_record_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        metadata_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL
      );

      CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
      BEFORE UPDATE ON admin_audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'admin_audit_logs is append-only; UPDATE is prohibited');
      END;

      CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
      BEFORE DELETE ON admin_audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'admin_audit_logs is append-only; DELETE is prohibited');
      END;

      CREATE TABLE IF NOT EXISTS communities (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        is_approved INTEGER NOT NULL DEFAULT 1,
        created_by TEXT REFERENCES profiles(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS community_members (
        community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner','moderator','member')),
        joined_at TEXT NOT NULL,
        PRIMARY KEY (community_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        community_id TEXT REFERENCES communities(id) ON DELETE CASCADE,
        body TEXT NOT NULL DEFAULT '',
        visibility TEXT NOT NULL DEFAULT 'friends' CHECK (visibility IN ('friends','public','only_me')),
        edited_at TEXT,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);

      CREATE TABLE IF NOT EXISTS post_media (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
        display_order INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (post_id, asset_id)
      );

      CREATE TABLE IF NOT EXISTS comments (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        author_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        parent_comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS post_reactions (
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        emoji TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (post_id, user_id)
      );

      CREATE TABLE IF NOT EXISTS saved_posts (
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, post_id)
      );

      CREATE TABLE IF NOT EXISTS hidden_posts (
        user_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (user_id, post_id)
      );

      CREATE TABLE IF NOT EXISTS follows (
        follower_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        creator_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        PRIMARY KEY (follower_id, creator_id),
        CHECK (follower_id <> creator_id)
      );

      CREATE TABLE IF NOT EXISTS call_sessions (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        caller_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        callee_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
        call_type TEXT NOT NULL CHECK (call_type IN ('voice','video')),
        status TEXT NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','active','ended','declined','missed')),
        started_at TEXT NOT NULL,
        answered_at TEXT,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS user_totp (
        user_id TEXT PRIMARY KEY REFERENCES users_auth(id) ON DELETE CASCADE,
        secret_base32 TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        backup_codes_json TEXT NOT NULL DEFAULT '[]',
        updated_at TEXT NOT NULL
      );
    `);

    const defaultCommunities: Array<[string, string, string, string]> = [
      [
        'analog-35mm',
        '35mm & Candid Film',
        'Photography',
        'Low-pressure film photography, disposables, and darkroom notes.',
      ],
      [
        'indie-crate-diggers',
        'Indie & Vinyl Crate Diggers',
        'Music',
        'Late-night album swaps, bedroom synths, and live basement sets.',
      ],
      [
        'co-op-arcade',
        'Co-Op & Indie Arcade',
        'Gaming',
        'Chill multiplayer sessions without toxic ranked sweat.',
      ],
      [
        'open-web-builders',
        'Creative Code & Web Craft',
        'Technology',
        'Shaders, creative web experiments, and privacy-first tools.',
      ],
      [
        'street-food-diaries',
        'Late Night Noodle & Coffee Club',
        'Food',
        'Neighborhood espresso spots, matcha tests, and street food gems.',
      ],
      [
        'zine-press',
        'DIY Zine & Risograph Lab',
        'Art',
        'Editorial typography, sketchbooks, and independent print design.',
      ],
      [
        'backpack-rail',
        'Hostel & Rail Explorers',
        'Travel',
        'Budget train routes, city walks, and hidden viewpoints.',
      ],
      [
        'pickup-skate-climb',
        'Skate & Bouldering Crew',
        'Sports',
        'Local park sessions, climbing gyms, and sunset rides.',
      ],
      [
        'study-loft',
        'Quiet Study & Research Loft',
        'Education',
        'Deep-work sprints, reading lists, and peer notes.',
      ],
      [
        'touching-grass',
        'Offline & Touching Grass',
        'Lifestyle',
        'Digital detox rituals, park picnics, and slow weekends.',
      ],
    ];
    const insComm = this.db.prepare(
      `INSERT OR IGNORE INTO communities (id, slug, name, category, description, is_approved, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
    );
    const seedTs = '2026-11-27T00:00:00.000Z';
    for (const [slug, name, cat, desc] of defaultCommunities) {
      insComm.run(`comm_${slug}`, slug, name, cat, desc, seedTs);
    }
  }

  /* =========================================================================
     SECURITY & ROW-LEVEL AUTHORIZATION HELPERS
     ========================================================================= */
  isBlockedEitherWay(userA: string, userB: string): boolean {
    if (!userA || !userB || userA === userB) return false;
    const row = this.db
      .prepare(
        `SELECT 1 FROM blocked_users
         WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1`,
      )
      .get(userA, userB, userB, userA);
    return Boolean(row);
  }

  areFriends(userA: string, userB: string): boolean {
    if (!userA || !userB || userA === userB) return false;
    if (this.isBlockedEitherWay(userA, userB)) return false;
    const [a, b] = canonicalUserPair(userA, userB);
    const row = this.db
      .prepare(`SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ? LIMIT 1`)
      .get(a, b);
    return Boolean(row);
  }

  isInInnerCircle(ownerId: string, viewerId: string): boolean {
    if (!this.areFriends(ownerId, viewerId)) return false;
    const row = this.db
      .prepare(
        `SELECT 1 FROM inner_circles ic
         JOIN inner_circle_members icm ON icm.circle_id = ic.id
         WHERE ic.owner_id = ? AND icm.member_id = ? LIMIT 1`,
      )
      .get(ownerId, viewerId);
    return Boolean(row);
  }

  getRelationshipStatus(viewerId: string, targetId: string): string {
    if (viewerId === targetId) return 'self';
    const blockedByMe = this.db
      .prepare(`SELECT 1 FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`)
      .get(viewerId, targetId);
    if (blockedByMe) return 'blocked';
    if (this.isBlockedEitherWay(viewerId, targetId)) return 'blocked_by_peer';
    if (this.areFriends(viewerId, targetId)) return 'friends';
    const req = this.db
      .prepare(
        `SELECT id, sender_id FROM friend_requests
         WHERE pair_key = ? AND status = 'pending' LIMIT 1`,
      )
      .get(directPairKey(viewerId, targetId)) as { id: string; sender_id: string } | undefined;
    if (!req) return 'not_connected';
    return req.sender_id === viewerId ? 'request_sent' : 'request_received';
  }

  getAdminRole(userId: string): AdminRole | null {
    const row = this.db
      .prepare(`SELECT role FROM admin_roles WHERE user_id = ? AND revoked_at IS NULL`)
      .get(userId) as { role: AdminRole } | undefined;
    return row?.role ?? null;
  }

  grantAdminRoleForBootstrap(userId: string, role: AdminRole): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO admin_roles (user_id, role, granted_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, revoked_at = NULL`,
      )
      .run(userId, role, now);
  }

  /* =========================================================================
     AUTHENTICATION, SESSIONS, ONBOARDING & PROFILES
     ========================================================================= */
  checkUsernameAvailability(raw: string): {
    available: boolean;
    reason?: string;
    normalized?: string;
  } {
    const v = validateUsername(raw);
    if (!v.ok) return { available: false, reason: v.code };
    const existing = this.db
      .prepare(`SELECT 1 FROM profiles WHERE username = ? COLLATE NOCASE LIMIT 1`)
      .get(v.data);
    if (existing) return { available: false, reason: 'USERNAME_TAKEN' };
    return { available: true, normalized: v.data };
  }

  registerUser(
    input: RegisterInput,
    now: Date = new Date(),
  ): ValidationResult<{ userId: string; sessionToken: string; verificationCode: string }> {
    if (!input.acceptedTerms || !input.acknowledgedPrivacy) {
      return {
        ok: false,
        code: 'LEGAL_ACCEPTANCE_REQUIRED',
        message: 'You must accept the Terms of Service and Privacy Policy.',
      };
    }
    if (!isEligibleAdult18Plus(input.dateOfBirth, now)) {
      return {
        ok: false,
        code: 'AUTH_AGE_INELIGIBLE',
        message: 'Frens currently requires users to be 18 or older.',
      };
    }
    if (!validateEmailFormat(input.email)) {
      return { ok: false, code: 'INVALID_EMAIL', message: 'Enter a valid email address.' };
    }
    const pwCheck = validatePasswordStrength(input.password);
    if (!pwCheck.ok) return pwCheck;

    const uCheck = validateUsername(input.username);
    if (!uCheck.ok) return uCheck;

    const firstName = (input.firstName || '').trim().slice(0, 64);
    const lastName = (input.lastName || '').trim().slice(0, 64);
    const displayName = (input.displayName || `${firstName} ${lastName}`).trim().slice(0, 64);
    if (!firstName || !lastName || !displayName) {
      return {
        ok: false,
        code: 'MISSING_NAME',
        message: 'First, last, and display names are required.',
      };
    }

    const emailNorm = input.email.trim().toLowerCase();
    const existingEmail = this.db
      .prepare(`SELECT 1 FROM users_auth WHERE email = ? COLLATE NOCASE`)
      .get(emailNorm);
    if (existingEmail) {
      return {
        ok: false,
        code: 'EMAIL_ALREADY_REGISTERED',
        message: 'Unable to register with those details.',
      };
    }
    const existingUser = this.db
      .prepare(`SELECT 1 FROM profiles WHERE username = ? COLLATE NOCASE`)
      .get(uCheck.data);
    if (existingUser) {
      return { ok: false, code: 'USERNAME_TAKEN', message: 'That username is already taken.' };
    }

    const userId = crypto.randomUUID();
    const nowIso = now.toISOString();
    const pwHash = hashPassword(input.password);
    const verifyToken = `frn_verify_${generateOpaqueToken(18)}`;
    const inviteCode = `frn_${generateOpaqueToken(12)}`;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO users_auth (id, email, password_hash, email_verified_at, created_at)
           VALUES (?, ?, ?, NULL, ?)`,
        )
        .run(userId, emailNorm, pwHash, nowIso);

      this.db
        .prepare(
          `INSERT INTO profiles (id, username, display_name, first_name, last_name, onboarding_step, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 2, ?, ?)`,
        )
        .run(userId, uCheck.data, displayName, firstName, lastName, nowIso, nowIso);

      this.db
        .prepare(
          `INSERT INTO user_private_account (user_id, date_of_birth, tos_accepted_at, privacy_accepted_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(userId, input.dateOfBirth, nowIso, nowIso);

      this.db
        .prepare(`INSERT INTO user_settings (user_id, updated_at) VALUES (?, ?)`)
        .run(userId, nowIso);
      this.db
        .prepare(`INSERT INTO privacy_settings (user_id, updated_at) VALUES (?, ?)`)
        .run(userId, nowIso);
      this.db
        .prepare(`INSERT INTO notification_preferences (user_id, updated_at) VALUES (?, ?)`)
        .run(userId, nowIso);
      this.db
        .prepare(`INSERT INTO inner_circles (id, owner_id, created_at) VALUES (?, ?, ?)`)
        .run(crypto.randomUUID(), userId, nowIso);
      this.db
        .prepare(
          `INSERT INTO profile_invites (id, user_id, invite_code, created_at) VALUES (?, ?, ?, ?)`,
        )
        .run(crypto.randomUUID(), userId, inviteCode, nowIso);

      const expVerify = new Date(now.getTime() + 24 * 3600 * 1000).toISOString();
      this.db
        .prepare(
          `INSERT INTO auth_tokens (token_hash, user_id, email, kind, raw_dev_preview, expires_at, created_at)
           VALUES (?, ?, ?, 'verify_email', ?, ?, ?)`,
        )
        .run(sha256Hex(verifyToken), userId, emailNorm, verifyToken, expVerify, nowIso);

      const sessionToken = this.createSessionInternal(userId, 'Primary Web PWA', now);
      this.db.exec('COMMIT');
      return { ok: true, data: { userId, sessionToken, verificationCode: verifyToken } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private createSessionInternal(
    userId: string,
    deviceLabel: string,
    now: Date = new Date(),
  ): string {
    const rawToken = generateOpaqueToken(32);
    const nowIso = now.toISOString();
    const expIso = new Date(now.getTime() + 14 * 86400 * 1000).toISOString();
    const deviceId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO user_devices (id, user_id, device_label, last_seen_at, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(deviceId, userId, deviceLabel.slice(0, 80), nowIso, nowIso);
    this.db
      .prepare(
        `INSERT INTO user_sessions (id, token_hash, user_id, device_id, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), sha256Hex(rawToken), userId, deviceId, expIso, nowIso);
    return rawToken;
  }

  verifyEmailToken(rawToken: string): ValidationResult<{ userId: string }> {
    const row = this.db
      .prepare(
        `SELECT token_hash, user_id, expires_at, used_at FROM auth_tokens
         WHERE token_hash = ? AND kind = 'verify_email'`,
      )
      .get(sha256Hex(rawToken.trim())) as
      | { token_hash: string; user_id: string; expires_at: string; used_at: string | null }
      | undefined;
    if (!row || row.used_at || isIsoExpired(row.expires_at)) {
      return {
        ok: false,
        code: 'INVALID_OR_EXPIRED_TOKEN',
        message: 'Verification link is invalid or expired.',
      };
    }
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?`)
      .run(nowIso, row.token_hash);
    this.db
      .prepare(
        `UPDATE users_auth SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?`,
      )
      .run(nowIso, row.user_id);
    this.db
      .prepare(
        `UPDATE profiles SET onboarding_step = MAX(onboarding_step, 3), updated_at = ? WHERE id = ?`,
      )
      .run(nowIso, row.user_id);
    return { ok: true, data: { userId: row.user_id } };
  }

  getDevMailboxTokens(email: string): Array<{ kind: string; token: string; createdAt: string }> {
    const rows = this.db
      .prepare(
        `SELECT kind, raw_dev_preview AS token, created_at AS createdAt
         FROM auth_tokens WHERE email = ? COLLATE NOCASE AND used_at IS NULL
         ORDER BY created_at DESC LIMIT 5`,
      )
      .all(email.trim().toLowerCase()) as Array<{ kind: string; token: string; createdAt: string }>;
    return rows;
  }

  loginWithPassword(
    identifier: string,
    password: string,
    deviceLabel: string = 'Web Browser',
  ): ValidationResult<{ userId: string; sessionToken: string }> {
    const clean = identifier.trim().replace(/^@/, '').toLowerCase();
    const row = this.db
      .prepare(
        `SELECT ua.id, ua.password_hash, p.account_status
         FROM users_auth ua JOIN profiles p ON p.id = ua.id
         WHERE ua.email = ? COLLATE NOCASE OR p.username = ? COLLATE NOCASE LIMIT 1`,
      )
      .get(clean, clean) as
      { id: string; password_hash: string; account_status: string } | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      return {
        ok: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid username/email or password.',
      };
    }
    if (row.account_status === 'suspended' || row.account_status === 'terminated') {
      return {
        ok: false,
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account is currently suspended or terminated.',
      };
    }
    const sessionToken = this.createSessionInternal(row.id, deviceLabel);
    return { ok: true, data: { userId: row.id, sessionToken } };
  }

  requestPasswordlessOrReset(
    email: string,
    kind: 'magic_link' | 'reset_password',
  ): { dispatched: true } {
    const clean = email.trim().toLowerCase();
    const user = this.db
      .prepare(`SELECT id FROM users_auth WHERE email = ? COLLATE NOCASE`)
      .get(clean) as { id: string } | undefined;
    if (user) {
      const raw = `frn_${kind}_${generateOpaqueToken(18)}`;
      const now = new Date();
      const exp = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
      this.db
        .prepare(
          `INSERT INTO auth_tokens (token_hash, user_id, email, kind, raw_dev_preview, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(sha256Hex(raw), user.id, clean, kind, raw, exp, now.toISOString());
    }
    // Identical response prevents email enumeration
    return { dispatched: true };
  }

  consumeMagicLink(rawToken: string): ValidationResult<{ userId: string; sessionToken: string }> {
    const row = this.db
      .prepare(
        `SELECT at.token_hash, at.user_id, at.expires_at, at.used_at, p.account_status
         FROM auth_tokens at JOIN profiles p ON p.id = at.user_id
         WHERE at.token_hash = ? AND at.kind = 'magic_link'`,
      )
      .get(sha256Hex(rawToken.trim())) as
      | {
          token_hash: string;
          user_id: string;
          expires_at: string;
          used_at: string | null;
          account_status: string;
        }
      | undefined;
    if (!row || row.used_at || isIsoExpired(row.expires_at)) {
      return { ok: false, code: 'INVALID_TOKEN', message: 'Magic link is invalid or expired.' };
    }
    if (row.account_status === 'suspended' || row.account_status === 'terminated') {
      return { ok: false, code: 'ACCOUNT_SUSPENDED', message: 'Account is suspended.' };
    }
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE auth_tokens SET used_at = ? WHERE token_hash = ?`)
      .run(nowIso, row.token_hash);
    const sessionToken = this.createSessionInternal(row.user_id, 'Magic Link Session');
    return { ok: true, data: { userId: row.user_id, sessionToken } };
  }

  authenticateSession(rawToken: string | undefined | null): {
    userId: string;
    sessionId: string;
    emailVerified: boolean;
    accountStatus: string;
    adminRole: AdminRole | null;
  } | null {
    if (!rawToken) return null;
    const row = this.db
      .prepare(
        `SELECT s.id AS sessionId, s.user_id AS userId, s.expires_at AS expiresAt, s.revoked_at AS revokedAt,
                ua.email_verified_at AS emailVerifiedAt, p.account_status AS accountStatus
         FROM user_sessions s
         JOIN users_auth ua ON ua.id = s.user_id
         JOIN profiles p ON p.id = s.user_id
         WHERE s.token_hash = ? LIMIT 1`,
      )
      .get(sha256Hex(rawToken)) as
      | {
          sessionId: string;
          userId: string;
          expiresAt: string;
          revokedAt: string | null;
          emailVerifiedAt: string | null;
          accountStatus: string;
        }
      | undefined;

    if (!row || row.revokedAt || isIsoExpired(row.expiresAt)) return null;
    if (row.accountStatus === 'suspended' || row.accountStatus === 'terminated') return null;

    this.db
      .prepare(`UPDATE profiles SET last_active_at = ? WHERE id = ?`)
      .run(new Date().toISOString(), row.userId);

    return {
      userId: row.userId,
      sessionId: row.sessionId,
      emailVerified: Boolean(row.emailVerifiedAt),
      accountStatus: row.accountStatus,
      adminRole: this.getAdminRole(row.userId),
    };
  }

  logoutSession(rawToken: string): void {
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE user_sessions SET revoked_at = ? WHERE token_hash = ?`)
      .run(nowIso, sha256Hex(rawToken));
  }

  getProfileForViewer(
    viewerId: string | null,
    targetIdOrUsername: string,
  ): Record<string, unknown> | null {
    const clean = targetIdOrUsername.trim().replace(/^@/, '');
    const row = this.db
      .prepare(
        `SELECT p.*, ps.profile_visibility, ps.friend_list_visibility, ps.show_online_status, ps.show_last_active
         FROM profiles p
         JOIN privacy_settings ps ON ps.user_id = p.id
         WHERE p.id = ? OR p.username = ? COLLATE NOCASE LIMIT 1`,
      )
      .get(clean, clean) as Record<string, unknown> | undefined;

    if (!row) return null;
    const targetId = String(row.id);
    if (viewerId && this.isBlockedEitherWay(viewerId, targetId)) {
      return null;
    }

    const isSelf = viewerId === targetId;
    const isFriend = viewerId ? this.areFriends(viewerId, targetId) : false;
    const vis = String(row.profile_visibility);
    const canSeeFull = isSelf || vis === 'public' || (vis === 'friends' && isFriend);

    const interests = (
      this.db
        .prepare(
          `SELECT interest_slug FROM user_interests WHERE user_id = ? ORDER BY interest_slug`,
        )
        .all(targetId) as Array<{ interest_slug: string }>
    ).map((r) => r.interest_slug);

    const inviteRow = isSelf
      ? (this.db
          .prepare(
            `SELECT invite_code FROM profile_invites WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`,
          )
          .get(targetId) as { invite_code: string } | undefined)
      : undefined;

    const avatarAssetId = row.avatar_asset_id ? String(row.avatar_asset_id) : null;
    const avatarUrl =
      avatarAssetId && viewerId
        ? signMediaUrl(this.signingSecret, avatarAssetId, viewerId, 600).path
        : null;

    // Never expose email or date_of_birth in public/friend profile DTO!
    return {
      id: targetId,
      username: row.username,
      displayName: row.display_name,
      bio: canSeeFull ? row.bio : '',
      accentColor: row.accent_color,
      pronouns: canSeeFull ? row.pronouns : '',
      vibePreset: canSeeFull ? row.vibe_preset : '',
      vibeCustom: canSeeFull ? row.vibe_custom : '',
      interests: canSeeFull ? interests : [],
      avatarUrl,
      profileVisibility: vis,
      restrictedPreview: !canSeeFull,
      relationship: viewerId ? this.getRelationshipStatus(viewerId, targetId) : 'not_connected',
      onboardingStep: isSelf ? row.onboarding_step : undefined,
      onboardingCompleted: isSelf ? Boolean(row.onboarding_completed_at) : undefined,
      frenCode: isSelf ? (inviteRow?.invite_code ?? null) : undefined,
      createdAt: row.created_at,
    };
  }

  updateProfile(
    userId: string,
    patch: {
      displayName?: string;
      bio?: string;
      accentColor?: string;
      pronouns?: string;
      vibePreset?: string;
      vibeCustom?: string;
      interests?: string[];
      avatarAssetId?: string;
      onboardingStep?: number;
      completeOnboarding?: boolean;
    },
  ): ValidationResult<Record<string, unknown>> {
    if (patch.accentColor !== undefined && !validateHexAccent(patch.accentColor)) {
      return {
        ok: false,
        code: 'INVALID_ACCENT',
        message: 'Accent color must be a valid 6-digit hex color.',
      };
    }
    if (
      patch.vibePreset !== undefined &&
      !(VIBE_PRESETS as readonly string[]).includes(patch.vibePreset)
    ) {
      return { ok: false, code: 'INVALID_VIBE', message: 'Selected Vibe preset is unsupported.' };
    }
    const nowIso = new Date().toISOString();
    const current = this.db.prepare(`SELECT * FROM profiles WHERE id = ?`).get(userId) as Record<
      string,
      unknown
    >;
    if (!current) return { ok: false, code: 'NOT_FOUND', message: 'Profile not found.' };

    const displayName =
      patch.displayName !== undefined
        ? patch.displayName.trim().slice(0, 64)
        : String(current.display_name);
    const bio = patch.bio !== undefined ? patch.bio.trim().slice(0, 160) : String(current.bio);
    const accentColor = patch.accentColor ?? String(current.accent_color);
    const pronouns =
      patch.pronouns !== undefined ? patch.pronouns.trim().slice(0, 32) : String(current.pronouns);
    const vibePreset = patch.vibePreset ?? String(current.vibe_preset);
    const vibeCustom =
      patch.vibeCustom !== undefined
        ? patch.vibeCustom.trim().slice(0, 60)
        : String(current.vibe_custom);
    const avatarAssetId =
      patch.avatarAssetId !== undefined
        ? patch.avatarAssetId
        : (current.avatar_asset_id as string | null);
    const step =
      patch.onboardingStep !== undefined
        ? Math.max(1, Math.min(10, Number(patch.onboardingStep)))
        : Number(current.onboarding_step);
    const completedAt = patch.completeOnboarding
      ? nowIso
      : (current.onboarding_completed_at as string | null);

    this.db
      .prepare(
        `UPDATE profiles
         SET display_name = ?, bio = ?, accent_color = ?, pronouns = ?, vibe_preset = ?, vibe_custom = ?,
             avatar_asset_id = ?, onboarding_step = ?, onboarding_completed_at = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        displayName,
        bio,
        accentColor,
        pronouns,
        vibePreset,
        vibeCustom,
        avatarAssetId,
        step,
        completedAt,
        nowIso,
        userId,
      );

    if (Array.isArray(patch.interests)) {
      this.db.prepare(`DELETE FROM user_interests WHERE user_id = ?`).run(userId);
      const ins = this.db.prepare(
        `INSERT OR IGNORE INTO user_interests (user_id, interest_slug, created_at) VALUES (?, ?, ?)`,
      );
      for (const rawSlug of patch.interests.slice(0, 12)) {
        const cleanSlug = String(rawSlug).trim().toLowerCase().slice(0, 32);
        if (cleanSlug.length >= 2) ins.run(userId, cleanSlug, nowIso);
      }
    }

    return { ok: true, data: this.getProfileForViewer(userId, userId) ?? {} };
  }

  getSettingsBundle(userId: string): {
    userSettings: Record<string, unknown>;
    privacySettings: PrivacySettingsDTO;
    notificationPreferences: Record<string, unknown>;
  } {
    const us = this.db
      .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
      .get(userId) as Record<string, unknown>;
    const ps = this.db
      .prepare(`SELECT * FROM privacy_settings WHERE user_id = ?`)
      .get(userId) as Record<string, unknown>;
    const np = this.db
      .prepare(`SELECT * FROM notification_preferences WHERE user_id = ?`)
      .get(userId) as Record<string, unknown>;

    return {
      userSettings: {
        themeMode: us?.theme_mode ?? 'auto',
        reducedMotion: Boolean(us?.reduced_motion),
        textSize: us?.text_size ?? 'medium',
        mediaAutoDownload: Boolean(us?.media_auto_download),
      },
      privacySettings: {
        profileVisibility:
          (ps?.profile_visibility as PrivacySettingsDTO['profileVisibility']) ?? 'friends',
        friendListVisibility:
          (ps?.friend_list_visibility as PrivacySettingsDTO['friendListVisibility']) ?? 'friends',
        momentVisibility:
          (ps?.moment_visibility as PrivacySettingsDTO['momentVisibility']) ?? 'friends',
        postVisibility: (ps?.post_visibility as PrivacySettingsDTO['postVisibility']) ?? 'friends',
        whoCanRequest: (ps?.who_can_request as PrivacySettingsDTO['whoCanRequest']) ?? 'everyone',
        whoCanMessage: (ps?.who_can_message as PrivacySettingsDTO['whoCanMessage']) ?? 'friends',
        showOnlineStatus: Boolean(ps?.show_online_status),
        showLastActive: Boolean(ps?.show_last_active),
        sendReadReceipts: Boolean(ps?.send_read_receipts),
        sendTypingIndicators: Boolean(ps?.send_typing_indicators),
        allowDiscovery: Boolean(ps?.allow_discovery),
        hideNotificationPreviews: Boolean(ps?.hide_notification_previews),
      },
      notificationPreferences: {
        pushEnabled: Boolean(np?.push_enabled),
        messagesEnabled: Boolean(np?.messages_enabled),
        socialEnabled: Boolean(np?.social_enabled),
        dndEnabled: Boolean(np?.dnd_enabled),
      },
    };
  }

  updatePrivacySettings(userId: string, patch: Partial<PrivacySettingsDTO>): PrivacySettingsDTO {
    const cur = this.getSettingsBundle(userId).privacySettings;
    const next = { ...cur, ...patch };
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE privacy_settings
         SET profile_visibility = ?, friend_list_visibility = ?, moment_visibility = ?, post_visibility = ?,
             who_can_request = ?, who_can_message = ?, show_online_status = ?, show_last_active = ?,
             send_read_receipts = ?, send_typing_indicators = ?, allow_discovery = ?, hide_notification_previews = ?,
             updated_at = ?
         WHERE user_id = ?`,
      )
      .run(
        next.profileVisibility,
        next.friendListVisibility,
        next.momentVisibility,
        next.postVisibility,
        next.whoCanRequest,
        next.whoCanMessage,
        next.showOnlineStatus ? 1 : 0,
        next.showLastActive ? 1 : 0,
        next.sendReadReceipts ? 1 : 0,
        next.sendTypingIndicators ? 1 : 0,
        next.allowDiscovery ? 1 : 0,
        next.hideNotificationPreviews ? 1 : 0,
        nowIso,
        userId,
      );
    return next;
  }

  updateThemeSettings(
    userId: string,
    patch: {
      themeMode?: 'light' | 'dark' | 'auto';
      reducedMotion?: boolean;
      textSize?: 'small' | 'medium' | 'large';
    },
  ): Record<string, unknown> {
    const cur = this.getSettingsBundle(userId).userSettings;
    const themeMode = patch.themeMode ?? (cur.themeMode as string);
    const reducedMotion = patch.reducedMotion ?? Boolean(cur.reducedMotion);
    const textSize = patch.textSize ?? (cur.textSize as string);
    this.db
      .prepare(
        `UPDATE user_settings SET theme_mode = ?, reduced_motion = ?, text_size = ?, updated_at = ? WHERE user_id = ?`,
      )
      .run(themeMode, reducedMotion ? 1 : 0, textSize, new Date().toISOString(), userId);
    return this.getSettingsBundle(userId).userSettings;
  }

  rotateProfileInvite(userId: string): string {
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE profile_invites SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`)
      .run(nowIso, userId);
    const code = `frn_${generateOpaqueToken(12)}`;
    this.db
      .prepare(
        `INSERT INTO profile_invites (id, user_id, invite_code, created_at) VALUES (?, ?, ?, ?)`,
      )
      .run(crypto.randomUUID(), userId, code, nowIso);
    return code;
  }

  resolveProfileInvite(
    viewerId: string | null,
    inviteCode: string,
  ): ValidationResult<Record<string, unknown>> {
    const row = this.db
      .prepare(`SELECT user_id, revoked_at FROM profile_invites WHERE invite_code = ? LIMIT 1`)
      .get(inviteCode.trim()) as { user_id: string; revoked_at: string | null } | undefined;
    if (!row || row.revoked_at) {
      return {
        ok: false,
        code: 'INVITE_INVALID_OR_REVOKED',
        message: 'This FrenCode or FrenLink has been revoked.',
      };
    }
    const profile = this.getProfileForViewer(viewerId, row.user_id);
    if (!profile) {
      return { ok: false, code: 'USER_NOT_AVAILABLE', message: 'Profile is unavailable.' };
    }
    return { ok: true, data: profile };
  }

  deleteAccount(userId: string): void {
    const assets = this.db
      .prepare(`SELECT object_path FROM media_assets WHERE owner_id = ?`)
      .all(userId) as Array<{ object_path: string }>;

    this.db.exec('BEGIN IMMEDIATE');
    try {
      // Delete 1:1 conversations involving deleted user or cascade user record
      this.db.prepare(`DELETE FROM users_auth WHERE id = ?`).run(userId);
      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    for (const a of assets) {
      const fullPath = path.join(this.storageRoot, a.object_path);
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {
        // Ignore missing disk file
      }
    }
  }

  /* =========================================================================
     SOCIAL RELATIONSHIPS — FRENS, REQUESTS, BLOCKING & INNER CIRCLE
     ========================================================================= */
  searchUsers(viewerId: string, rawQuery: string): Array<Record<string, unknown>> {
    const q = rawQuery.trim().replace(/^@/, '').toLowerCase();
    if (!q) return [];
    const rows = this.db
      .prepare(
        `SELECT p.id, p.username, p.display_name, p.vibe_preset, p.accent_color, ps.allow_discovery
         FROM profiles p
         JOIN privacy_settings ps ON ps.user_id = p.id
         WHERE p.id <> ?
           AND p.account_status = 'active'
           AND (LOWER(p.username) = ? OR (ps.allow_discovery = 1 AND (LOWER(p.username) LIKE ? OR LOWER(p.display_name) LIKE ?)) OR LOWER(p.username) LIKE ?)
         ORDER BY CASE WHEN LOWER(p.username) = ? THEN 0 ELSE 1 END, p.username ASC
         LIMIT 20`,
      )
      .all(viewerId, q, `${q}%`, `%${q}%`, `${q}%`, q) as Array<Record<string, unknown>>;

    return rows
      .filter((r) => !this.isBlockedEitherWay(viewerId, String(r.id)))
      .map((r) => ({
        id: r.id,
        username: r.username,
        displayName: r.display_name,
        vibePreset: r.vibe_preset,
        accentColor: r.accent_color,
        relationship: this.getRelationshipStatus(viewerId, String(r.id)),
      }));
  }

  sendFriendRequest(
    senderId: string,
    targetIdentifier: string,
    viaInviteCode?: string,
  ): ValidationResult<{ requestId: string; status: string }> {
    const clean = targetIdentifier.trim().replace(/^@/, '');
    const target = this.db
      .prepare(
        `SELECT p.id, p.username, ps.who_can_request
         FROM profiles p JOIN privacy_settings ps ON ps.user_id = p.id
         WHERE p.id = ? OR p.username = ? COLLATE NOCASE LIMIT 1`,
      )
      .get(clean, clean) as { id: string; username: string; who_can_request: string } | undefined;

    if (!target || target.id === senderId || this.isBlockedEitherWay(senderId, target.id)) {
      return { ok: false, code: 'USER_NOT_FOUND', message: 'User could not be found.' };
    }
    if (this.areFriends(senderId, target.id)) {
      return { ok: false, code: 'ALREADY_FRIENDS', message: 'You are already frens.' };
    }
    if (target.who_can_request === 'no_one') {
      return {
        ok: false,
        code: 'PRIVACY_RESTRICTED',
        message: 'This user is not accepting friend requests.',
      };
    }
    if (target.who_can_request === 'frencode_only') {
      const validInvite = viaInviteCode
        ? this.db
            .prepare(
              `SELECT 1 FROM profile_invites WHERE user_id = ? AND invite_code = ? AND revoked_at IS NULL`,
            )
            .get(target.id, viaInviteCode)
        : undefined;
      if (!validInvite) {
        return {
          ok: false,
          code: 'FRENCODE_REQUIRED',
          message: 'This user only accepts connections via their FrenCode or FrenLink.',
        };
      }
    }

    const pKey = directPairKey(senderId, target.id);
    const existing = this.db
      .prepare(`SELECT id FROM friend_requests WHERE pair_key = ? AND status = 'pending' LIMIT 1`)
      .get(pKey) as { id: string } | undefined;
    if (existing) {
      return {
        ok: false,
        code: 'DUPLICATE_REQUEST',
        message: 'A pending friend request already exists.',
      };
    }

    const reqId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO friend_requests (id, sender_id, receiver_id, pair_key, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      )
      .run(reqId, senderId, target.id, pKey, nowIso);

    this.createNotification(
      target.id,
      senderId,
      'friend_request',
      reqId,
      'New Fren Request',
      'wants to connect on Frens.',
    );
    return { ok: true, data: { requestId: reqId, status: 'request_sent' } };
  }

  respondFriendRequest(
    actorId: string,
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
  ): ValidationResult<{ status: string }> {
    const req = this.db
      .prepare(`SELECT * FROM friend_requests WHERE id = ? AND status = 'pending'`)
      .get(requestId) as { id: string; sender_id: string; receiver_id: string } | undefined;
    if (!req) {
      return {
        ok: false,
        code: 'REQUEST_NOT_FOUND',
        message: 'Friend request not found or already handled.',
      };
    }

    const nowIso = new Date().toISOString();
    if (decision === 'cancel') {
      if (req.sender_id !== actorId) {
        return {
          ok: false,
          code: 'FORBIDDEN',
          message: 'Only the sender can cancel a pending request.',
        };
      }
      this.db
        .prepare(`UPDATE friend_requests SET status = 'canceled', responded_at = ? WHERE id = ?`)
        .run(nowIso, requestId);
      return { ok: true, data: { status: 'not_connected' } };
    }

    if (req.receiver_id !== actorId) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'Only the recipient can respond to this request.',
      };
    }
    if (this.isBlockedEitherWay(req.sender_id, req.receiver_id)) {
      return { ok: false, code: 'BLOCKED', message: 'Cannot accept request.' };
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const nextStatus = decision === 'accept' ? 'accepted' : 'declined';
      this.db
        .prepare(`UPDATE friend_requests SET status = ?, responded_at = ? WHERE id = ?`)
        .run(nextStatus, nowIso, requestId);

      if (decision === 'accept') {
        const [a, b] = canonicalUserPair(req.sender_id, req.receiver_id);
        this.db
          .prepare(
            `INSERT OR IGNORE INTO friendships (user_a, user_b, created_at) VALUES (?, ?, ?)`,
          )
          .run(a, b, nowIso);
        this.createNotification(
          req.sender_id,
          actorId,
          'friend_accepted',
          actorId,
          'Fren Request Accepted',
          'accepted your fren request.',
        );
      }
      this.db.exec('COMMIT');
      return { ok: true, data: { status: decision === 'accept' ? 'friends' : 'not_connected' } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listRelationships(userId: string): {
    friends: Array<Record<string, unknown>>;
    incomingRequests: Array<Record<string, unknown>>;
    outgoingRequests: Array<Record<string, unknown>>;
    innerCircleIds: string[];
    blockedUsers: Array<Record<string, unknown>>;
  } {
    const friendRows = this.db
      .prepare(
        `SELECT p.id, p.username, p.display_name, p.vibe_preset, p.accent_color, p.last_active_at,
                ps.show_online_status
         FROM friendships f
         JOIN profiles p ON p.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
         JOIN privacy_settings ps ON ps.user_id = p.id
         WHERE (f.user_a = ? OR f.user_b = ?)
         ORDER BY p.display_name ASC`,
      )
      .all(userId, userId, userId) as Array<Record<string, unknown>>;

    const incoming = this.db
      .prepare(
        `SELECT fr.id AS requestId, fr.created_at AS createdAt, p.id AS userId, p.username, p.display_name AS displayName, p.vibe_preset AS vibePreset
         FROM friend_requests fr JOIN profiles p ON p.id = fr.sender_id
         WHERE fr.receiver_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    const outgoing = this.db
      .prepare(
        `SELECT fr.id AS requestId, fr.created_at AS createdAt, p.id AS userId, p.username, p.display_name AS displayName
         FROM friend_requests fr JOIN profiles p ON p.id = fr.receiver_id
         WHERE fr.sender_id = ? AND fr.status = 'pending' ORDER BY fr.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    const icRows = this.db
      .prepare(
        `SELECT icm.member_id FROM inner_circles ic
         JOIN inner_circle_members icm ON icm.circle_id = ic.id
         WHERE ic.owner_id = ?`,
      )
      .all(userId) as Array<{ member_id: string }>;

    const blocked = this.db
      .prepare(
        `SELECT b.blocked_id AS userId, p.username, p.display_name AS displayName, b.created_at AS createdAt
         FROM blocked_users b JOIN profiles p ON p.id = b.blocked_id
         WHERE b.blocker_id = ? ORDER BY b.created_at DESC`,
      )
      .all(userId) as Array<Record<string, unknown>>;

    return {
      friends: friendRows.map((f) => ({
        id: f.id,
        username: f.username,
        displayName: f.display_name,
        vibePreset: f.vibe_preset,
        accentColor: f.accent_color,
        showOnlineStatus: Boolean(f.show_online_status),
      })),
      incomingRequests: incoming,
      outgoingRequests: outgoing,
      innerCircleIds: icRows.map((r) => r.member_id),
      blockedUsers: blocked,
    };
  }

  removeFriend(userId: string, targetUserId: string): void {
    const [a, b] = canonicalUserPair(userId, targetUserId);
    this.db.prepare(`DELETE FROM friendships WHERE user_a = ? AND user_b = ?`).run(a, b);
    this.db
      .prepare(
        `DELETE FROM inner_circle_members
         WHERE (circle_id IN (SELECT id FROM inner_circles WHERE owner_id = ?) AND member_id = ?)
            OR (circle_id IN (SELECT id FROM inner_circles WHERE owner_id = ?) AND member_id = ?)`,
      )
      .run(userId, targetUserId, targetUserId, userId);
  }

  blockUser(
    blockerId: string,
    targetUserId: string,
    reason: string = '',
  ): ValidationResult<{ blocked: true }> {
    if (blockerId === targetUserId) {
      return { ok: false, code: 'INVALID_TARGET', message: 'Cannot block yourself.' };
    }
    const nowIso = new Date().toISOString();
    const [a, b] = canonicalUserPair(blockerId, targetUserId);
    const pKey = `${a}:${b}`;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO blocked_users (blocker_id, blocked_id, reason, created_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(blockerId, targetUserId, reason.slice(0, 200), nowIso);
      this.db.prepare(`DELETE FROM friendships WHERE user_a = ? AND user_b = ?`).run(a, b);
      this.db
        .prepare(
          `UPDATE friend_requests SET status = 'canceled', responded_at = ? WHERE pair_key = ? AND status = 'pending'`,
        )
        .run(nowIso, pKey);
      this.db
        .prepare(
          `DELETE FROM inner_circle_members
           WHERE (circle_id IN (SELECT id FROM inner_circles WHERE owner_id = ?) AND member_id = ?)
              OR (circle_id IN (SELECT id FROM inner_circles WHERE owner_id = ?) AND member_id = ?)`,
        )
        .run(blockerId, targetUserId, targetUserId, blockerId);
      this.db.exec('COMMIT');
      return { ok: true, data: { blocked: true } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  unblockUser(blockerId: string, targetUserId: string): void {
    this.db
      .prepare(`DELETE FROM blocked_users WHERE blocker_id = ? AND blocked_id = ?`)
      .run(blockerId, targetUserId);
  }

  setInnerCircleMembership(
    ownerId: string,
    friendId: string,
    include: boolean,
  ): ValidationResult<{ updated: true }> {
    const circle = this.db
      .prepare(`SELECT id FROM inner_circles WHERE owner_id = ?`)
      .get(ownerId) as { id: string } | undefined;
    if (!circle) return { ok: false, code: 'NOT_FOUND', message: 'Inner Circle not initialized.' };

    if (include) {
      if (!this.areFriends(ownerId, friendId)) {
        return {
          ok: false,
          code: 'NOT_FRIENDS',
          message: 'Only existing frens can be added to your Inner Circle.',
        };
      }
      this.db
        .prepare(
          `INSERT OR IGNORE INTO inner_circle_members (circle_id, member_id, added_at) VALUES (?, ?, ?)`,
        )
        .run(circle.id, friendId, new Date().toISOString());
    } else {
      // Strictly silent removal — never emit a notification!
      this.db
        .prepare(`DELETE FROM inner_circle_members WHERE circle_id = ? AND member_id = ?`)
        .run(circle.id, friendId);
    }
    return { ok: true, data: { updated: true } };
  }

  /* =========================================================================
     CONVERSATIONS, FRENCHAT (1:1), FRENZY (GROUPS), VANISH & E2EE KEYS
     ========================================================================= */
  publishEncryptionKey(userId: string, publicKeyB64: string, keyFingerprint: string): void {
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `UPDATE public_encryption_keys SET is_active = 0, rotated_at = ? WHERE user_id = ? AND is_active = 1`,
      )
      .run(nowIso, userId);
    this.db
      .prepare(
        `INSERT INTO public_encryption_keys (id, user_id, public_key_b64, key_fingerprint, is_active, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .run(crypto.randomUUID(), userId, publicKeyB64, keyFingerprint, nowIso);
  }

  getActiveEncryptionKey(viewerId: string, targetUserId: string): Record<string, unknown> | null {
    if (viewerId !== targetUserId && this.isBlockedEitherWay(viewerId, targetUserId)) return null;
    const row = this.db
      .prepare(
        `SELECT public_key_b64 AS publicKeyB64, key_fingerprint AS keyFingerprint, created_at AS createdAt
         FROM public_encryption_keys WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`,
      )
      .get(targetUserId) as Record<string, unknown> | undefined;
    return row ?? null;
  }

  getOrCreateDirectConversation(
    userId: string,
    peerId: string,
  ): ValidationResult<{ conversationId: string }> {
    if (userId === peerId || this.isBlockedEitherWay(userId, peerId)) {
      return {
        ok: false,
        code: 'CONVERSATION_FORBIDDEN',
        message: 'Cannot start a conversation with this user.',
      };
    }
    const peerPrivacy = this.getSettingsBundle(peerId).privacySettings;
    if (peerPrivacy.whoCanMessage === 'no_one' || !this.areFriends(userId, peerId)) {
      return {
        ok: false,
        code: 'FRIENDS_REQUIRED',
        message: 'You must be frens to start a private FrenChat.',
      };
    }

    const pKey = directPairKey(userId, peerId);
    const existing = this.db
      .prepare(`SELECT id FROM conversations WHERE direct_pair_key = ? LIMIT 1`)
      .get(pKey) as { id: string } | undefined;
    if (existing) {
      return { ok: true, data: { conversationId: existing.id } };
    }

    const convId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO conversations (id, kind, direct_pair_key, created_by, last_message_at, created_at)
           VALUES (?, 'direct', ?, ?, ?, ?)`,
        )
        .run(convId, pKey, userId, nowIso, nowIso);
      const insMember = this.db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)`,
      );
      insMember.run(convId, userId, nowIso);
      insMember.run(convId, peerId, nowIso);
      this.db.exec('COMMIT');
      return { ok: true, data: { conversationId: convId } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  createFrenzyGroup(
    ownerId: string,
    title: string,
    memberIds: string[],
  ): ValidationResult<{ conversationId: string }> {
    const cleanTitle = title.trim().slice(0, 64);
    if (cleanTitle.length < 2) {
      return {
        ok: false,
        code: 'INVALID_GROUP_NAME',
        message: 'Frenzy group name must be at least 2 characters.',
      };
    }
    const validFriends = Array.from(new Set(memberIds)).filter(
      (id) => id !== ownerId && this.areFriends(ownerId, id),
    );
    const convId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO conversations (id, kind, title, created_by, owner_id, last_message_at, created_at)
           VALUES (?, 'frenzy_group', ?, ?, ?, ?, ?)`,
        )
        .run(convId, cleanTitle, ownerId, ownerId, nowIso, nowIso);

      this.db
        .prepare(
          `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)`,
        )
        .run(convId, ownerId, nowIso);

      const ins = this.db.prepare(
        `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)`,
      );
      for (const mId of validFriends) {
        ins.run(convId, mId, nowIso);
        this.createNotification(
          mId,
          ownerId,
          'group_invite',
          convId,
          'Added to Frenzy Group',
          `added you to ${cleanTitle}`,
        );
      }
      this.db.exec('COMMIT');
      return { ok: true, data: { conversationId: convId } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  manageFrenzyMember(
    actorId: string,
    conversationId: string,
    targetUserId: string,
    action: 'add' | 'remove' | 'promote_admin' | 'leave',
  ): ValidationResult<{ ok: true }> {
    const conv = this.db
      .prepare(`SELECT id, kind, owner_id FROM conversations WHERE id = ?`)
      .get(conversationId) as { id: string; kind: string; owner_id: string } | undefined;
    if (!conv || conv.kind !== 'frenzy_group') {
      return { ok: false, code: 'NOT_GROUP', message: 'Frenzy group not found.' };
    }

    const actorMember = this.db
      .prepare(
        `SELECT role FROM conversation_members
         WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL AND removed_at IS NULL`,
      )
      .get(conversationId, actorId) as { role: string } | undefined;
    if (!actorMember) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'You are not an active member of this group.',
      };
    }

    const nowIso = new Date().toISOString();
    if (action === 'leave') {
      this.db
        .prepare(
          `UPDATE conversation_members SET left_at = ? WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(nowIso, conversationId, actorId);
      return { ok: true, data: { ok: true } };
    }

    if (actorMember.role !== 'owner' && actorMember.role !== 'admin') {
      return {
        ok: false,
        code: 'ADMIN_REQUIRED',
        message: 'Group admin or owner permissions required.',
      };
    }

    if (action === 'add') {
      if (!this.areFriends(actorId, targetUserId)) {
        return {
          ok: false,
          code: 'FRIENDS_REQUIRED',
          message: 'Can only add non-blocked frens to a Frenzy group.',
        };
      }
      this.db
        .prepare(
          `INSERT INTO conversation_members (conversation_id, user_id, role, joined_at, left_at, removed_at)
           VALUES (?, ?, 'member', ?, NULL, NULL)
           ON CONFLICT(conversation_id, user_id) DO UPDATE SET left_at = NULL, removed_at = NULL, joined_at = excluded.joined_at`,
        )
        .run(conversationId, targetUserId, nowIso);
      return { ok: true, data: { ok: true } };
    }

    if (targetUserId === conv.owner_id) {
      return {
        ok: false,
        code: 'CANNOT_MODIFY_OWNER',
        message: 'Cannot remove or demote the group owner.',
      };
    }

    if (action === 'remove') {
      this.db
        .prepare(
          `UPDATE conversation_members SET removed_at = ? WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(nowIso, conversationId, targetUserId);
      return { ok: true, data: { ok: true } };
    }

    if (action === 'promote_admin') {
      this.db
        .prepare(
          `UPDATE conversation_members SET role = 'admin' WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(conversationId, targetUserId);
      return { ok: true, data: { ok: true } };
    }
    return { ok: true, data: { ok: true } };
  }

  getActiveConversationMemberIds(conversationId: string): string[] {
    const rows = this.db
      .prepare(
        `SELECT user_id FROM conversation_members
         WHERE conversation_id = ? AND left_at IS NULL AND removed_at IS NULL`,
      )
      .all(conversationId) as Array<{ user_id: string }>;
    return rows.map((r) => r.user_id);
  }

  listConversations(userId: string): Array<Record<string, unknown>> {
    this.purgeExpiredContent();
    const rows = this.db
      .prepare(
        `SELECT c.*, cm.role, cm.removed_at, cm.left_at,
                COALESCE(cs.is_pinned, 0) AS isPinned,
                COALESCE(cs.is_archived, 0) AS isArchived,
                COALESCE(cs.marked_unread, 0) AS markedUnread
         FROM conversation_members cm
         JOIN conversations c ON c.id = cm.conversation_id
         LEFT JOIN conversation_settings cs ON cs.conversation_id = c.id AND cs.user_id = ?
         WHERE cm.user_id = ? AND cm.left_at IS NULL AND cm.removed_at IS NULL
         ORDER BY COALESCE(cs.is_pinned, 0) DESC, c.last_message_at DESC`,
      )
      .all(userId, userId) as Array<Record<string, unknown>>;

    return rows
      .map((c) => {
        const convId = String(c.id);
        let title = String(c.title || '');
        let peerProfile: Record<string, unknown> | null = null;
        if (c.kind === 'direct') {
          const peerRow = this.db
            .prepare(
              `SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id <> ? LIMIT 1`,
            )
            .get(convId, userId) as { user_id: string } | undefined;
          if (peerRow) {
            if (this.isBlockedEitherWay(userId, peerRow.user_id)) return null;
            peerProfile = this.getProfileForViewer(userId, peerRow.user_id);
            title = peerProfile ? String(peerProfile.displayName) : 'Fren';
          }
        }

        const lastMsg = this.db
          .prepare(
            `SELECT id, kind, body, sender_id, is_encrypted_flag, created_at
             FROM (
               SELECT id, kind, body, sender_id, CASE WHEN ciphertext_b64 IS NOT NULL THEN 1 ELSE 0 END AS is_encrypted_flag, created_at, expires_at
               FROM messages
               WHERE conversation_id = ? AND deleted_for_everyone_at IS NULL
             )
             WHERE expires_at IS NULL OR expires_at > ?
             ORDER BY created_at DESC LIMIT 1`,
          )
          .get(convId, new Date().toISOString()) as Record<string, unknown> | undefined;

        const unreadRow = this.db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM messages m
             LEFT JOIN message_receipts mr ON mr.message_id = m.id AND mr.user_id = ?
             WHERE m.conversation_id = ?
               AND m.sender_id <> ?
               AND (m.expires_at IS NULL OR m.expires_at > ?)
               AND mr.read_at IS NULL`,
          )
          .get(userId, convId, userId, new Date().toISOString()) as { cnt: number };

        return {
          id: convId,
          kind: c.kind,
          title,
          peer: peerProfile,
          vanishMode: c.vanish_mode,
          isE2ee: Boolean(c.is_e2ee),
          isPinned: Boolean(c.isPinned),
          isArchived: Boolean(c.isArchived),
          unreadCount: Number(unreadRow?.cnt ?? 0) + (c.markedUnread ? 1 : 0),
          lastMessage: lastMsg
            ? {
                kind: lastMsg.kind,
                preview: lastMsg.is_encrypted_flag
                  ? '🔒 Encrypted message'
                  : lastMsg.kind === 'drop'
                    ? '📸 Instant Drop'
                    : String(lastMsg.body).slice(0, 80),
                createdAt: lastMsg.created_at,
              }
            : null,
          lastMessageAt: c.last_message_at,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  updateConversationSettings(
    userId: string,
    conversationId: string,
    patch: {
      isPinned?: boolean;
      isArchived?: boolean;
      markedUnread?: boolean;
      vanishMode?: VanishMode;
      isE2ee?: boolean;
      clearHistory?: boolean;
    },
  ): ValidationResult<{ updated: true }> {
    const member = this.db
      .prepare(
        `SELECT role FROM conversation_members
         WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL AND removed_at IS NULL`,
      )
      .get(conversationId, userId);
    if (!member)
      return { ok: false, code: 'FORBIDDEN', message: 'Not a member of this conversation.' };

    const cur = this.db
      .prepare(`SELECT * FROM conversation_settings WHERE conversation_id = ? AND user_id = ?`)
      .get(conversationId, userId) as Record<string, unknown> | undefined;

    const isPinned = patch.isPinned ?? Boolean(cur?.is_pinned);
    const isArchived = patch.isArchived ?? Boolean(cur?.is_archived);
    const markedUnread = patch.markedUnread ?? Boolean(cur?.marked_unread);

    this.db
      .prepare(
        `INSERT INTO conversation_settings (conversation_id, user_id, is_pinned, is_archived, marked_unread)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(conversation_id, user_id) DO UPDATE SET
           is_pinned = excluded.is_pinned,
           is_archived = excluded.is_archived,
           marked_unread = excluded.marked_unread`,
      )
      .run(conversationId, userId, isPinned ? 1 : 0, isArchived ? 1 : 0, markedUnread ? 1 : 0);

    if (patch.clearHistory) {
      this.db
        .prepare(
          `UPDATE conversation_members SET cleared_before_at = ? WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(new Date().toISOString(), conversationId, userId);
    }

    if (patch.vanishMode !== undefined) {
      this.db
        .prepare(`UPDATE conversations SET vanish_mode = ? WHERE id = ?`)
        .run(patch.vanishMode, conversationId);
    }
    if (patch.isE2ee !== undefined) {
      this.db
        .prepare(`UPDATE conversations SET is_e2ee = ? WHERE id = ?`)
        .run(patch.isE2ee ? 1 : 0, conversationId);
    }

    return { ok: true, data: { updated: true } };
  }

  sendMessage(
    senderId: string,
    input: {
      conversationId: string;
      clientMsgId: string;
      kind?: 'text' | 'media' | 'profile_card';
      body?: string;
      ciphertextB64?: string;
      encryptionMetadata?: Record<string, unknown>;
      replyToId?: string;
      attachmentAssetIds?: string[];
      vanishModeOverride?: VanishMode;
    },
    nowMs: number = Date.now(),
  ): ValidationResult<Record<string, unknown>> {
    const senderProfile = this.db
      .prepare(`SELECT account_status FROM profiles WHERE id = ?`)
      .get(senderId) as { account_status: string } | undefined;
    if (!senderProfile || senderProfile.account_status !== 'active') {
      return {
        ok: false,
        code: 'ACCOUNT_RESTRICTED',
        message: 'Your account cannot send messages right now.',
      };
    }

    const conv = this.db
      .prepare(`SELECT * FROM conversations WHERE id = ?`)
      .get(input.conversationId) as Record<string, unknown> | undefined;
    if (!conv) return { ok: false, code: 'NOT_FOUND', message: 'Conversation not found.' };

    const membership = this.db
      .prepare(
        `SELECT role FROM conversation_members
         WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL AND removed_at IS NULL`,
      )
      .get(input.conversationId, senderId);
    if (!membership) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'You are no longer a member of this conversation.',
      };
    }

    if (conv.kind === 'direct') {
      const peer = this.db
        .prepare(
          `SELECT user_id FROM conversation_members WHERE conversation_id = ? AND user_id <> ?`,
        )
        .get(input.conversationId, senderId) as { user_id: string } | undefined;
      if (
        peer &&
        (this.isBlockedEitherWay(senderId, peer.user_id) ||
          !this.areFriends(senderId, peer.user_id))
      ) {
        return {
          ok: false,
          code: 'MESSAGE_BLOCKED',
          message: 'Cannot send messages in this conversation.',
        };
      }
    }

    const clientMsgId = (input.clientMsgId || crypto.randomUUID()).trim();
    // Idempotent deduplication check
    const existing = this.db
      .prepare(`SELECT id FROM messages WHERE sender_id = ? AND client_msg_id = ? LIMIT 1`)
      .get(senderId, clientMsgId) as { id: string } | undefined;
    if (existing) {
      const hydrated = this.getSingleMessageForViewer(senderId, existing.id);
      return { ok: true, data: hydrated ?? { id: existing.id } };
    }

    const kind = input.kind ?? 'text';
    const body = (input.body ?? '').trim().slice(0, 4000);
    if (kind === 'text' && !body && !input.ciphertextB64) {
      return { ok: false, code: 'EMPTY_MESSAGE', message: 'Message cannot be empty.' };
    }

    const effectiveVanish = (input.vanishModeOverride ?? (conv.vanish_mode as VanishMode)) || 'off';
    const expiresAt = computeVanishExpiresAt(effectiveVanish, nowMs);
    const nowIso = new Date(nowMs).toISOString();
    const msgId = crypto.randomUUID();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO messages (
             id, conversation_id, sender_id, client_msg_id, kind, body,
             ciphertext_b64, encryption_metadata_json, reply_to_id, vanish_mode, expires_at, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          msgId,
          input.conversationId,
          senderId,
          clientMsgId,
          kind,
          body,
          input.ciphertextB64 ?? null,
          input.encryptionMetadata ? JSON.stringify(input.encryptionMetadata) : null,
          input.replyToId ?? null,
          effectiveVanish,
          expiresAt,
          nowIso,
        );

      if (Array.isArray(input.attachmentAssetIds)) {
        const insAtt = this.db.prepare(
          `INSERT OR IGNORE INTO message_attachments (message_id, asset_id) VALUES (?, ?)`,
        );
        for (const aid of input.attachmentAssetIds) {
          insAtt.run(msgId, aid);
          if (expiresAt) {
            this.db
              .prepare(`UPDATE media_assets SET expires_at = ? WHERE id = ? AND owner_id = ?`)
              .run(expiresAt, aid, senderId);
          }
        }
      }

      this.db
        .prepare(`UPDATE conversations SET last_message_at = ? WHERE id = ?`)
        .run(nowIso, input.conversationId);

      // Initialize receipts & privacy-safe notifications for active recipients
      const recipients = this.getActiveConversationMemberIds(input.conversationId).filter(
        (id) => id !== senderId,
      );
      const insRec = this.db.prepare(
        `INSERT OR IGNORE INTO message_receipts (message_id, user_id, delivered_at) VALUES (?, ?, ?)`,
      );
      for (const rid of recipients) {
        insRec.run(msgId, rid, nowIso);
        const recPriv = this.getSettingsBundle(rid).privacySettings;
        this.createNotification(
          rid,
          senderId,
          'message',
          input.conversationId,
          'New Message',
          recPriv.hideNotificationPreviews ? 'Sent you a message on Frens.' : body.slice(0, 60),
        );
      }

      this.db.exec('COMMIT');
      return { ok: true, data: this.getSingleMessageForViewer(senderId, msgId) ?? { id: msgId } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getSingleMessageForViewer(viewerId: string, messageId: string): Record<string, unknown> | null {
    const nowIso = new Date().toISOString();
    const row = this.db
      .prepare(
        `SELECT m.*, p.username AS senderUsername, p.display_name AS senderDisplayName
         FROM messages m
         LEFT JOIN profiles p ON p.id = m.sender_id
         JOIN conversation_members cm ON cm.conversation_id = m.conversation_id AND cm.user_id = ?
         LEFT JOIN message_receipts mr_self ON mr_self.message_id = m.id AND mr_self.user_id = ?
         WHERE m.id = ?
           AND (m.expires_at IS NULL OR m.expires_at > ?)
           AND (cm.removed_at IS NULL OR m.created_at <= cm.removed_at)
           AND (cm.left_at IS NULL OR m.created_at <= cm.left_at)
           AND (cm.cleared_before_at IS NULL OR m.created_at > cm.cleared_before_at)
           AND mr_self.deleted_for_me_at IS NULL`,
      )
      .get(viewerId, viewerId, messageId, nowIso) as Record<string, unknown> | undefined;

    if (!row) return null;
    return this.hydrateMessageRow(viewerId, row);
  }

  private hydrateMessageRow(
    viewerId: string,
    row: Record<string, unknown>,
  ): Record<string, unknown> {
    const msgId = String(row.id);
    const attachments = (
      this.db
        .prepare(
          `SELECT ma.id, ma.mime_type FROM message_attachments matt
           JOIN media_assets ma ON ma.id = matt.asset_id
           WHERE matt.message_id = ? AND ma.deleted_at IS NULL`,
        )
        .all(msgId) as Array<{ id: string; mime_type: string }>
    ).map((a) => ({
      assetId: a.id,
      mimeType: a.mime_type,
      url: signMediaUrl(this.signingSecret, a.id, viewerId, 300).path,
    }));

    const reactions = this.db
      .prepare(`SELECT user_id AS userId, emoji FROM message_reactions WHERE message_id = ?`)
      .all(msgId) as Array<{ userId: string; emoji: string }>;

    const receipts = this.db
      .prepare(
        `SELECT mr.user_id AS userId, mr.delivered_at AS deliveredAt,
                CASE WHEN ps.send_read_receipts = 1 THEN mr.read_at ELSE NULL END AS readAt
         FROM message_receipts mr
         JOIN privacy_settings ps ON ps.user_id = mr.user_id
         WHERE mr.message_id = ?`,
      )
      .all(msgId) as Array<{ userId: string; deliveredAt: string | null; readAt: string | null }>;

    let dropInfo: Record<string, unknown> | null = null;
    if (row.kind === 'drop' && row.drop_id) {
      const d = this.db
        .prepare(
          `SELECT id, view_policy, view_duration_sec, caption, expires_at, sender_id FROM drops WHERE id = ?`,
        )
        .get(String(row.drop_id)) as Record<string, unknown> | undefined;
      if (d) {
        const rec = this.db
          .prepare(
            `SELECT status, opened_at FROM drop_recipients WHERE drop_id = ? AND recipient_id = ?`,
          )
          .get(String(d.id), viewerId) as { status: string; opened_at: string | null } | undefined;
        const senderSummary = this.db
          .prepare(`SELECT status FROM drop_recipients WHERE drop_id = ? LIMIT 1`)
          .get(String(d.id)) as { status: string } | undefined;
        dropInfo = {
          id: d.id,
          viewPolicy: d.view_policy,
          viewDurationSec: d.view_duration_sec,
          caption: d.caption,
          expiresAt: d.expires_at,
          myStatus:
            d.sender_id === viewerId
              ? (senderSummary?.status ?? 'sent')
              : (rec?.status ?? 'expired'),
        };
      }
    }

    const deletedEveryone = Boolean(row.deleted_for_everyone_at);
    return {
      id: msgId,
      conversationId: row.conversation_id,
      senderId: row.sender_id,
      senderUsername: row.senderUsername,
      senderDisplayName: row.senderDisplayName,
      clientMsgId: row.client_msg_id,
      kind: row.kind,
      body: deletedEveryone ? 'This message was deleted.' : row.body,
      deletedForEveryone: deletedEveryone,
      ciphertextB64: deletedEveryone ? null : row.ciphertext_b64,
      encryptionMetadata:
        !deletedEveryone && row.encryption_metadata_json
          ? JSON.parse(String(row.encryption_metadata_json))
          : null,
      replyToId: row.reply_to_id,
      vanishMode: row.vanish_mode,
      expiresAt: row.expires_at,
      editedAt: row.edited_at,
      createdAt: row.created_at,
      attachments: deletedEveryone ? [] : attachments,
      reactions,
      receipts,
      drop: dropInfo,
    };
  }

  listMessages(
    viewerId: string,
    conversationId: string,
    limit: number = 60,
  ): ValidationResult<{
    messages: Array<Record<string, unknown>>;
    pinnedMessageIds: string[];
    members: Array<Record<string, unknown>>;
    newlyReadCount: number;
  }> {
    this.purgeExpiredContent();
    const cm = this.db
      .prepare(`SELECT * FROM conversation_members WHERE conversation_id = ? AND user_id = ?`)
      .get(conversationId, viewerId) as Record<string, unknown> | undefined;
    if (!cm) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'You do not have access to this conversation.',
      };
    }

    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT m.*, p.username AS senderUsername, p.display_name AS senderDisplayName
         FROM messages m
         LEFT JOIN profiles p ON p.id = m.sender_id
         LEFT JOIN message_receipts mr_self ON mr_self.message_id = m.id AND mr_self.user_id = ?
         WHERE m.conversation_id = ?
           AND (m.expires_at IS NULL OR m.expires_at > ?)
           AND (? IS NULL OR m.created_at <= ?)
           AND (? IS NULL OR m.created_at <= ?)
           AND (? IS NULL OR m.created_at > ?)
           AND mr_self.deleted_for_me_at IS NULL
         ORDER BY m.created_at ASC
         LIMIT ?`,
      )
      .all(
        viewerId,
        conversationId,
        nowIso,
        cm.removed_at ?? null,
        cm.removed_at ?? null,
        cm.left_at ?? null,
        cm.left_at ?? null,
        cm.cleared_before_at ?? null,
        cm.cleared_before_at ?? null,
        Math.min(200, Math.max(1, limit)),
      ) as Array<Record<string, unknown>>;

    // Mark messages read for active members (only rows not yet read!)
    let newlyReadCount = 0;
    if (!cm.removed_at && !cm.left_at) {
      const upd = this.db
        .prepare(
          `UPDATE message_receipts SET read_at = ?, delivered_at = COALESCE(delivered_at, ?)
           WHERE user_id = ? AND read_at IS NULL AND message_id IN (SELECT id FROM messages WHERE conversation_id = ?)`,
        )
        .run(nowIso, nowIso, viewerId, conversationId);
      newlyReadCount = Number(upd.changes);
      this.db
        .prepare(
          `UPDATE conversation_settings SET marked_unread = 0 WHERE conversation_id = ? AND user_id = ?`,
        )
        .run(conversationId, viewerId);
    }

    const pinned = (
      this.db
        .prepare(`SELECT message_id FROM pinned_messages WHERE conversation_id = ?`)
        .all(conversationId) as Array<{ message_id: string }>
    ).map((p) => p.message_id);

    const members = this.db
      .prepare(
        `SELECT cm.user_id AS userId, cm.role, p.username, p.display_name AS displayName
         FROM conversation_members cm JOIN profiles p ON p.id = cm.user_id
         WHERE cm.conversation_id = ? AND cm.left_at IS NULL AND cm.removed_at IS NULL`,
      )
      .all(conversationId) as Array<Record<string, unknown>>;

    return {
      ok: true,
      data: {
        messages: rows.map((r) => this.hydrateMessageRow(viewerId, r)),
        pinnedMessageIds: pinned,
        members,
        newlyReadCount,
      },
    };
  }

  mutateMessage(
    actorId: string,
    messageId: string,
    action:
      | { type: 'react'; emoji: string }
      | { type: 'edit'; body: string }
      | { type: 'delete_me' }
      | { type: 'delete_everyone' }
      | { type: 'pin' },
  ): ValidationResult<{ conversationId: string }> {
    const msg = this.db.prepare(`SELECT * FROM messages WHERE id = ?`).get(messageId) as
      Record<string, unknown> | undefined;
    if (!msg) return { ok: false, code: 'NOT_FOUND', message: 'Message not found.' };
    const convId = String(msg.conversation_id);

    const active = this.db
      .prepare(
        `SELECT 1 FROM conversation_members
         WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL AND removed_at IS NULL`,
      )
      .get(convId, actorId);
    if (!active)
      return { ok: false, code: 'FORBIDDEN', message: 'Not an active conversation member.' };

    const nowIso = new Date().toISOString();
    if (action.type === 'react') {
      const emoji = action.emoji.trim().slice(0, 12);
      const exists = this.db
        .prepare(
          `SELECT 1 FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
        )
        .get(messageId, actorId, emoji);
      if (exists) {
        this.db
          .prepare(
            `DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`,
          )
          .run(messageId, actorId, emoji);
      } else {
        this.db
          .prepare(
            `INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)`,
          )
          .run(messageId, actorId, emoji, nowIso);
      }
    } else if (action.type === 'edit') {
      if (msg.sender_id !== actorId) {
        return { ok: false, code: 'FORBIDDEN', message: 'You can only edit your own messages.' };
      }
      this.db
        .prepare(`UPDATE messages SET body = ?, edited_at = ? WHERE id = ?`)
        .run(action.body.trim().slice(0, 4000), nowIso, messageId);
    } else if (action.type === 'delete_me') {
      this.db
        .prepare(
          `INSERT INTO message_receipts (message_id, user_id, deleted_for_me_at)
           VALUES (?, ?, ?)
           ON CONFLICT(message_id, user_id) DO UPDATE SET deleted_for_me_at = excluded.deleted_for_me_at`,
        )
        .run(messageId, actorId, nowIso);
    } else if (action.type === 'delete_everyone') {
      if (msg.sender_id !== actorId) {
        return {
          ok: false,
          code: 'FORBIDDEN',
          message: 'Only the sender can delete for everyone.',
        };
      }
      this.db
        .prepare(
          `UPDATE messages SET body = '', ciphertext_b64 = NULL, deleted_for_everyone_at = ? WHERE id = ?`,
        )
        .run(nowIso, messageId);
    } else if (action.type === 'pin') {
      const pinned = this.db
        .prepare(`SELECT 1 FROM pinned_messages WHERE conversation_id = ? AND message_id = ?`)
        .get(convId, messageId);
      if (pinned) {
        this.db
          .prepare(`DELETE FROM pinned_messages WHERE conversation_id = ? AND message_id = ?`)
          .run(convId, messageId);
      } else {
        this.db
          .prepare(
            `INSERT INTO pinned_messages (conversation_id, message_id, pinned_by, pinned_at) VALUES (?, ?, ?, ?)`,
          )
          .run(convId, messageId, actorId, nowIso);
      }
    }
    return { ok: true, data: { conversationId: convId } };
  }

  /* =========================================================================
     PRIVATE MEDIA STORAGE, DROPS, MOMENTS & MEMZ
     ========================================================================= */
  uploadMediaAsset(
    ownerId: string,
    bucketId: 'avatars' | 'chat-media' | 'drops' | 'moments' | 'memz' | 'posts' | 'voice-notes',
    rawBytes: Uint8Array,
    declaredMime: string,
    isEncrypted: boolean = false,
  ): ValidationResult<{ assetId: string; mimeType: string; byteSize: number }> {
    const maxBytes = declaredMime.startsWith('video/') ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
    if (rawBytes.byteLength > maxBytes) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        message: 'File exceeds allowed upload size limit.',
      };
    }

    let finalMime = declaredMime;
    let sanitizedBytes = rawBytes;
    if (!isEncrypted) {
      const magic = verifyMediaMagicBytes(rawBytes, declaredMime);
      if (!magic.ok) return magic;
      finalMime = magic.data.mime;
      if (finalMime === 'image/jpeg') {
        sanitizedBytes = stripJpegExifSegments(rawBytes);
      }
    }

    const assetId = crypto.randomUUID();
    const relPath = `${bucketId}/${assetId}`;
    const fullDir = path.join(this.storageRoot, bucketId);
    fs.mkdirSync(fullDir, { recursive: true });
    fs.writeFileSync(path.join(this.storageRoot, relPath), sanitizedBytes);

    this.db
      .prepare(
        `INSERT INTO media_assets (id, owner_id, bucket_id, object_path, mime_type, byte_size, is_encrypted, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        assetId,
        ownerId,
        bucketId,
        relPath,
        finalMime,
        sanitizedBytes.byteLength,
        isEncrypted ? 1 : 0,
        new Date().toISOString(),
      );

    return {
      ok: true,
      data: { assetId, mimeType: finalMime, byteSize: sanitizedBytes.byteLength },
    };
  }

  readAuthorizedMedia(
    viewerId: string,
    assetId: string,
    exp: number,
    sig: string,
    nowMs: number = Date.now(),
  ): ValidationResult<{ bytes: Buffer; mimeType: string }> {
    if (!verifySignedMediaUrl(this.signingSecret, assetId, viewerId, exp, sig, nowMs)) {
      return {
        ok: false,
        code: 'INVALID_OR_EXPIRED_SIGNATURE',
        message: 'Signed media URL has expired or is invalid.',
      };
    }
    const row = this.db
      .prepare(`SELECT * FROM media_assets WHERE id = ? AND deleted_at IS NULL`)
      .get(assetId) as Record<string, unknown> | undefined;
    if (!row) return { ok: false, code: 'MEDIA_NOT_FOUND', message: 'Media no longer exists.' };
    if (row.expires_at && isIsoExpired(String(row.expires_at), nowMs)) {
      return { ok: false, code: 'MEDIA_EXPIRED', message: 'Media has expired.' };
    }
    if (this.isBlockedEitherWay(viewerId, String(row.owner_id))) {
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
    }

    const fullPath = path.join(this.storageRoot, String(row.object_path));
    if (!fs.existsSync(fullPath)) {
      return { ok: false, code: 'MEDIA_NOT_FOUND', message: 'Storage object purged.' };
    }
    return {
      ok: true,
      data: { bytes: fs.readFileSync(fullPath), mimeType: String(row.mime_type) },
    };
  }

  sendDrop(
    senderId: string,
    input: {
      conversationId: string;
      assetId: string;
      viewPolicy: DropPolicy;
      viewDurationSec?: number;
      caption?: string;
    },
    nowMs: number = Date.now(),
  ): ValidationResult<Record<string, unknown>> {
    const asset = this.db
      .prepare(`SELECT id, owner_id FROM media_assets WHERE id = ? AND deleted_at IS NULL`)
      .get(input.assetId) as { id: string; owner_id: string } | undefined;
    if (!asset || asset.owner_id !== senderId) {
      return { ok: false, code: 'INVALID_ASSET', message: 'Media asset not owned by sender.' };
    }

    const memberIds = this.getActiveConversationMemberIds(input.conversationId);
    if (!memberIds.includes(senderId)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Not a member of target conversation.' };
    }
    const recipients = memberIds.filter(
      (id) => id !== senderId && !this.isBlockedEitherWay(senderId, id),
    );
    if (recipients.length === 0) {
      return { ok: false, code: 'NO_RECIPIENTS', message: 'No eligible recipients for Drop.' };
    }

    const dropId = crypto.randomUUID();
    const msgId = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();
    const expIso = new Date(nowMs + 7 * 86400 * 1000).toISOString();
    const dur = Math.max(1, Math.min(60, Number(input.viewDurationSec ?? 5)));

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO drops (id, sender_id, conversation_id, asset_id, view_policy, view_duration_sec, caption, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          dropId,
          senderId,
          input.conversationId,
          input.assetId,
          input.viewPolicy,
          dur,
          (input.caption ?? '').slice(0, 160),
          expIso,
          nowIso,
        );

      const insRec = this.db.prepare(
        `INSERT INTO drop_recipients (drop_id, recipient_id, status) VALUES (?, ?, 'sent')`,
      );
      for (const rid of recipients) {
        insRec.run(dropId, rid);
        this.createNotification(
          rid,
          senderId,
          'drop',
          input.conversationId,
          'New Instant Drop',
          'sent you a Drop.',
        );
      }

      this.db
        .prepare(
          `INSERT INTO messages (id, conversation_id, sender_id, client_msg_id, kind, body, drop_id, created_at)
           VALUES (?, ?, ?, ?, 'drop', ?, ?, ?)`,
        )
        .run(
          msgId,
          input.conversationId,
          senderId,
          crypto.randomUUID(),
          input.caption ?? '',
          dropId,
          nowIso,
        );

      this.db
        .prepare(`UPDATE conversations SET last_message_at = ? WHERE id = ?`)
        .run(nowIso, input.conversationId);
      this.db.exec('COMMIT');
      return {
        ok: true,
        data: this.getSingleMessageForViewer(senderId, msgId) ?? { id: msgId, dropId },
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  openDrop(
    viewerId: string,
    dropId: string,
    nowMs: number = Date.now(),
  ): ValidationResult<{
    signedUrl: string;
    viewDurationSec: number;
    caption: string;
    viewPolicy: string;
  }> {
    const drop = this.db.prepare(`SELECT * FROM drops WHERE id = ?`).get(dropId) as
      Record<string, unknown> | undefined;
    if (!drop || isIsoExpired(String(drop.expires_at), nowMs)) {
      return { ok: false, code: 'DROP_EXPIRED', message: 'This Drop has expired.' };
    }
    if (this.isBlockedEitherWay(viewerId, String(drop.sender_id))) {
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
    }

    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rec = this.db
        .prepare(`SELECT status FROM drop_recipients WHERE drop_id = ? AND recipient_id = ?`)
        .get(dropId, viewerId) as { status: string } | undefined;
      if (!rec) {
        this.db.exec('ROLLBACK');
        return { ok: false, code: 'FORBIDDEN', message: 'You are not a recipient of this Drop.' };
      }
      if (
        drop.view_policy === 'view_once' &&
        (rec.status === 'opened' || rec.status === 'expired')
      ) {
        this.db.exec('ROLLBACK');
        return {
          ok: false,
          code: 'DROP_EXPIRED',
          message: 'This View-Once Drop has already been opened.',
        };
      }
      if (drop.view_policy === 'timed' && rec.status === 'expired') {
        this.db.exec('ROLLBACK');
        return { ok: false, code: 'DROP_EXPIRED', message: 'This timed Drop has expired.' };
      }

      const nowIso = new Date(nowMs).toISOString();
      const nextStatus = drop.view_policy === 'view_once' ? 'expired' : 'opened';
      this.db
        .prepare(
          `UPDATE drop_recipients
           SET status = ?, opened_at = COALESCE(opened_at, ?), expired_at = CASE WHEN ? = 'expired' THEN ? ELSE expired_at END
           WHERE drop_id = ? AND recipient_id = ?`,
        )
        .run(nextStatus, nowIso, nextStatus, nowIso, dropId, viewerId);

      this.db.exec('COMMIT');
      const signed = signMediaUrl(this.signingSecret, String(drop.asset_id), viewerId, 60, nowMs);
      return {
        ok: true,
        data: {
          signedUrl: signed.path,
          viewDurationSec: Number(drop.view_duration_sec),
          caption: String(drop.caption),
          viewPolicy: String(drop.view_policy),
        },
      };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  createMoment(
    authorId: string,
    input: {
      assetId?: string;
      bgStyle?: string;
      caption: string;
      visibility?: MomentVisibility;
      allowedViewerIds?: string[];
    },
    nowMs: number = Date.now(),
  ): ValidationResult<Record<string, unknown>> {
    const caption = (input.caption ?? '').trim().slice(0, 280);
    if (!caption && !input.assetId) {
      return {
        ok: false,
        code: 'EMPTY_MOMENT',
        message: 'Add a photo or caption to share a Moment.',
      };
    }
    const vis =
      input.visibility ?? this.getSettingsBundle(authorId).privacySettings.momentVisibility;
    const momentId = crypto.randomUUID();
    const nowIso = new Date(nowMs).toISOString();
    const expIso = computeMomentExpiresAt(nowMs);

    this.db
      .prepare(
        `INSERT INTO moments (id, author_id, asset_id, bg_style, caption, visibility, allowed_viewers_json, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        momentId,
        authorId,
        input.assetId ?? null,
        (input.bgStyle ?? '#141414').slice(0, 32),
        caption,
        vis,
        JSON.stringify(input.allowedViewerIds ?? []),
        expIso,
        nowIso,
      );

    return { ok: true, data: { id: momentId, visibility: vis, expiresAt: expIso } };
  }

  listAuthorizedMoments(
    viewerId: string,
    nowMs: number = Date.now(),
  ): Array<Record<string, unknown>> {
    this.purgeExpiredContent(nowMs);
    const nowIso = new Date(nowMs).toISOString();
    const rows = this.db
      .prepare(
        `SELECT m.*, p.username, p.display_name AS displayName, p.accent_color AS accentColor
         FROM moments m JOIN profiles p ON p.id = m.author_id
         WHERE m.expires_at > ?
         ORDER BY m.created_at DESC LIMIT 100`,
      )
      .all(nowIso) as Array<Record<string, unknown>>;

    return rows
      .filter((m) => {
        const authorId = String(m.author_id);
        if (authorId === viewerId) return true;
        if (this.isBlockedEitherWay(viewerId, authorId)) return false;
        const vis = String(m.visibility);
        if (vis === 'only_me') return false;
        if (vis === 'friends') return this.areFriends(viewerId, authorId);
        if (vis === 'inner_circle') return this.isInInnerCircle(authorId, viewerId);
        if (vis === 'selected') {
          const allowed = JSON.parse(String(m.allowed_viewers_json || '[]')) as string[];
          return this.areFriends(viewerId, authorId) && allowed.includes(viewerId);
        }
        if (vis === 'public') return true;
        return false;
      })
      .map((m) => {
        const momentId = String(m.id);
        const isOwner = String(m.author_id) === viewerId;
        const viewers = isOwner
          ? (this.db
              .prepare(
                `SELECT mv.viewer_id AS viewerId, p.username, mv.viewed_at AS viewedAt
                 FROM moment_viewers mv JOIN profiles p ON p.id = mv.viewer_id
                 WHERE mv.moment_id = ? ORDER BY mv.viewed_at DESC`,
              )
              .all(momentId) as Array<Record<string, unknown>>)
          : [];
        const reactions = this.db
          .prepare(`SELECT viewer_id AS viewerId, emoji FROM moment_reactions WHERE moment_id = ?`)
          .all(momentId);

        return {
          id: momentId,
          authorId: m.author_id,
          username: m.username,
          displayName: m.displayName,
          accentColor: m.accentColor,
          bgStyle: m.bg_style,
          caption: m.caption,
          visibility: m.visibility,
          mediaUrl: m.asset_id
            ? signMediaUrl(this.signingSecret, String(m.asset_id), viewerId, 300, nowMs).path
            : null,
          expiresAt: m.expires_at,
          createdAt: m.created_at,
          viewers,
          reactions,
        };
      });
  }

  recordMomentInteraction(
    viewerId: string,
    momentId: string,
    emoji?: string,
  ): ValidationResult<{ recorded: true }> {
    const visible = this.listAuthorizedMoments(viewerId).find((m) => m.id === momentId);
    if (!visible)
      return { ok: false, code: 'FORBIDDEN', message: 'Moment is unavailable or expired.' };
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT OR IGNORE INTO moment_viewers (moment_id, viewer_id, viewed_at) VALUES (?, ?, ?)`,
      )
      .run(momentId, viewerId, nowIso);
    if (emoji) {
      this.db
        .prepare(
          `INSERT INTO moment_reactions (moment_id, viewer_id, emoji, created_at)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(moment_id, viewer_id) DO UPDATE SET emoji = excluded.emoji`,
        )
        .run(momentId, viewerId, emoji.slice(0, 12), nowIso);
    }
    return { ok: true, data: { recorded: true } };
  }

  saveToMemz(
    ownerId: string,
    input: {
      assetId: string;
      caption?: string;
      sourceType: 'frencam' | 'moment' | 'upload';
      albumTitle?: string;
    },
  ): ValidationResult<{ memoryId: string }> {
    const asset = this.db
      .prepare(`SELECT id, owner_id FROM media_assets WHERE id = ? AND deleted_at IS NULL`)
      .get(input.assetId) as { id: string; owner_id: string } | undefined;
    // Strictly prevent saving another user's media/Drop into personal Memz!
    if (!asset || asset.owner_id !== ownerId) {
      return {
        ok: false,
        code: 'OWNERSHIP_REQUIRED',
        message: 'Only your own captured photos, videos, and Moments can be saved to Memz.',
      };
    }

    const nowIso = new Date().toISOString();
    let albumId: string | null = null;
    if (input.albumTitle?.trim()) {
      albumId = crypto.randomUUID();
      this.db
        .prepare(`INSERT INTO memory_albums (id, owner_id, title, created_at) VALUES (?, ?, ?, ?)`)
        .run(albumId, ownerId, input.albumTitle.trim().slice(0, 80), nowIso);
    }

    const memoryId = crypto.randomUUID();
    this.db
      .prepare(
        `INSERT INTO memories (id, owner_id, asset_id, album_id, caption, source_type, captured_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        memoryId,
        ownerId,
        input.assetId,
        albumId,
        (input.caption ?? '').slice(0, 200),
        input.sourceType,
        nowIso,
        nowIso,
      );
    return { ok: true, data: { memoryId } };
  }

  listMemz(ownerId: string, query: string = ''): Array<Record<string, unknown>> {
    const q = query.trim().toLowerCase();
    const rows = this.db
      .prepare(
        `SELECT mem.*, ma.mime_type AS mimeType, alb.title AS albumTitle
         FROM memories mem
         JOIN media_assets ma ON ma.id = mem.asset_id
         LEFT JOIN memory_albums alb ON alb.id = mem.album_id
         WHERE mem.owner_id = ? AND ma.deleted_at IS NULL
           AND (? = '' OR LOWER(mem.caption) LIKE ? OR LOWER(COALESCE(alb.title,'')) LIKE ?)
         ORDER BY mem.captured_at DESC`,
      )
      .all(ownerId, q, `%${q}%`, `%${q}%`) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      assetId: r.asset_id,
      caption: r.caption,
      sourceType: r.source_type,
      albumTitle: r.albumTitle ?? null,
      capturedAt: r.captured_at,
      mediaUrl: signMediaUrl(this.signingSecret, String(r.asset_id), ownerId, 300).path,
    }));
  }

  purgeExpiredContent(nowMs: number = Date.now()): {
    purgedMessages: number;
    purgedAssets: number;
  } {
    const nowIso = new Date(nowMs).toISOString();
    const msgRes = this.db
      .prepare(`DELETE FROM messages WHERE expires_at IS NOT NULL AND expires_at <= ?`)
      .run(nowIso);

    // Purge media assets whose expiration passed OR whose view_once Drop has no remaining unopened recipients,
    // UNLESS saved in owner's private Memz vault!
    const expAssets = this.db
      .prepare(
        `SELECT ma.id, ma.object_path FROM media_assets ma
         WHERE ma.deleted_at IS NULL
           AND NOT EXISTS (SELECT 1 FROM memories mem WHERE mem.asset_id = ma.id)
           AND (
             (ma.expires_at IS NOT NULL AND ma.expires_at <= ?)
             OR EXISTS (
               SELECT 1 FROM drops d
               WHERE d.asset_id = ma.id
                 AND (
                   d.expires_at <= ?
                   OR (d.view_policy = 'view_once' AND NOT EXISTS (
                     SELECT 1 FROM drop_recipients dr WHERE dr.drop_id = d.id AND dr.status IN ('sent','delivered')
                   ))
                 )
             )
             OR EXISTS (
               SELECT 1 FROM moments mo WHERE mo.asset_id = ma.id AND mo.expires_at <= ?
             )
           )`,
      )
      .all(nowIso, nowIso, nowIso) as Array<{ id: string; object_path: string }>;

    for (const a of expAssets) {
      const p = path.join(this.storageRoot, a.object_path);
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // Ignore
      }
      this.db.prepare(`UPDATE media_assets SET deleted_at = ? WHERE id = ?`).run(nowIso, a.id);
    }

    this.db.prepare(`DELETE FROM moments WHERE expires_at <= ?`).run(nowIso);

    return { purgedMessages: Number(msgRes.changes), purgedAssets: expAssets.length };
  }

  /* =========================================================================
     NOTIFICATIONS, SAFETY REPORTS & RESTRICTED ADMINISTRATION PORTAL
     ========================================================================= */
  createNotification(
    recipientId: string,
    actorId: string,
    kind: string,
    entityId: string,
    safeTitle: string,
    safePreview: string,
  ): void {
    const prefs = this.getSettingsBundle(recipientId).notificationPreferences;
    if (prefs.dndEnabled) return;
    this.db
      .prepare(
        `INSERT INTO notifications (id, recipient_id, actor_id, kind, entity_id, safe_title, safe_preview, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        recipientId,
        actorId,
        kind,
        entityId,
        safeTitle,
        safePreview,
        new Date().toISOString(),
      );
  }

  listNotifications(userId: string): Array<Record<string, unknown>> {
    return this.db
      .prepare(
        `SELECT n.*, p.username AS actorUsername
         FROM notifications n LEFT JOIN profiles p ON p.id = n.actor_id
         WHERE n.recipient_id = ? ORDER BY n.created_at DESC LIMIT 40`,
      )
      .all(userId) as Array<Record<string, unknown>>;
  }

  markNotificationsRead(userId: string): void {
    this.db
      .prepare(`UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE recipient_id = ?`)
      .run(new Date().toISOString(), userId);
  }

  submitSafetyReport(
    reporterId: string,
    input: {
      reportedUserId?: string;
      targetType: 'account' | 'message' | 'post' | 'moment' | 'community' | 'group';
      targetId: string;
      category: ReportCategory;
      description: string;
      voluntaryEvidence?: Record<string, unknown>;
    },
  ): ValidationResult<{ reportId: string; caseId: string; acknowledgedAt: string }> {
    if (!(REPORT_CATEGORIES as readonly string[]).includes(input.category)) {
      return { ok: false, code: 'INVALID_CATEGORY', message: 'Invalid report category.' };
    }
    const nowIso = new Date().toISOString();
    const caseId = crypto.randomUUID();
    const reportId = crypto.randomUUID();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO moderation_cases (id, subject_user_id, status, created_at)
           VALUES (?, ?, 'open', ?)`,
        )
        .run(caseId, input.reportedUserId ?? null, nowIso);

      this.db
        .prepare(
          `INSERT INTO user_reports (
             id, reporter_id, reported_user_id, target_type, target_id, category,
             description, voluntary_evidence_json, case_id, status, acknowledged_at, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'acknowledged', ?, ?)`,
        )
        .run(
          reportId,
          reporterId,
          input.reportedUserId ?? null,
          input.targetType,
          input.targetId,
          input.category,
          (input.description ?? '').trim().slice(0, 2000),
          input.voluntaryEvidence ? JSON.stringify(input.voluntaryEvidence) : null,
          caseId,
          nowIso,
          nowIso,
        );
      this.db.exec('COMMIT');
      return { ok: true, data: { reportId, caseId, acknowledgedAt: nowIso } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getAdminDashboard(actorId: string): ValidationResult<Record<string, unknown>> {
    const role = this.getAdminRole(actorId);
    if (!role) {
      return {
        ok: false,
        code: 'ADMIN_FORBIDDEN',
        message: 'Administrative authorization required.',
      };
    }

    const totalUsers = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM profiles`).get() as { c: number }
    ).c;
    const activeUsers = (
      this.db
        .prepare(`SELECT COUNT(*) AS c FROM profiles WHERE account_status = 'active'`)
        .get() as {
        c: number;
      }
    ).c;
    const suspendedUsers = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM profiles WHERE account_status IN ('suspended','terminated')`,
        )
        .get() as { c: number }
    ).c;
    const pendingCases = (
      this.db
        .prepare(
          `SELECT COUNT(*) AS c FROM moderation_cases WHERE status IN ('open','assigned','investigating')`,
        )
        .get() as {
        c: number;
      }
    ).c;
    const totalReports = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM user_reports`).get() as { c: number }
    ).c;
    const storageBytes = (
      this.db
        .prepare(
          `SELECT COALESCE(SUM(byte_size),0) AS b FROM media_assets WHERE deleted_at IS NULL`,
        )
        .get() as {
        b: number;
      }
    ).b;

    const canSeeCases = ['super_admin', 'platform_admin', 'moderator', 'support_agent'].includes(
      role,
    );
    const cases = canSeeCases
      ? (this.db
          .prepare(
            `SELECT mc.id AS caseId, mc.status, mc.created_at AS createdAt, mc.resolution_summary AS resolutionSummary,
                    ur.id AS reportId, ur.category, ur.target_type AS targetType, ur.description,
                    ur.voluntary_evidence_json AS voluntaryEvidenceJson,
                    subj.id AS subjectUserId, subj.username AS subjectUsername, subj.account_status AS subjectStatus
             FROM moderation_cases mc
             LEFT JOIN user_reports ur ON ur.case_id = mc.id
             LEFT JOIN profiles subj ON subj.id = mc.subject_user_id
             ORDER BY mc.created_at DESC LIMIT 50`,
          )
          .all() as Array<Record<string, unknown>>)
      : [];

    const canSeeAudit = ['super_admin', 'platform_admin', 'read_only_analyst'].includes(role);
    const auditLogs = canSeeAudit
      ? (this.db
          .prepare(`SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT 50`)
          .all() as Array<Record<string, unknown>>)
      : [];

    const activeCommunities = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM communities WHERE is_approved = 1`).get() as {
        c: number;
      }
    ).c;

    const canSeeUsers = ['super_admin', 'platform_admin', 'moderator', 'support_agent'].includes(
      role,
    );
    const recentUsers = canSeeUsers
      ? (this.db
          .prepare(
            `SELECT id, username, display_name AS displayName, account_status AS accountStatus, created_at AS createdAt
             FROM profiles ORDER BY created_at DESC LIMIT 30`,
          )
          .all() as Array<Record<string, unknown>>)
      : [];

    return {
      ok: true,
      data: {
        actorRole: role,
        metrics: {
          totalUsers,
          activeUsers,
          suspendedUsers,
          activeCommunities,
          pendingCases,
          totalReports,
          storageBytes,
          privateMessageExposure: 0, // Architectural guarantee: never exposed
        },
        cases,
        auditLogs,
        users: recentUsers,
      },
    };
  }

  executeAdminModerationAction(
    actorId: string,
    input: {
      caseId: string;
      targetUserId?: string;
      actionType: 'dismiss' | 'content_remove' | 'restrict' | 'suspend' | 'terminate' | 'restore';
      reason: string;
    },
  ): ValidationResult<{ auditLogId: string }> {
    const role = this.getAdminRole(actorId);
    if (!role || !['super_admin', 'platform_admin', 'moderator'].includes(role)) {
      return { ok: false, code: 'ADMIN_FORBIDDEN', message: 'Moderator or Admin role required.' };
    }
    if (
      (input.actionType === 'terminate' || input.actionType === 'restore') &&
      !['super_admin', 'platform_admin'].includes(role)
    ) {
      return {
        ok: false,
        code: 'ELEVATED_ADMIN_REQUIRED',
        message:
          'Permanent termination and account restoration require Platform Admin or Super Admin.',
      };
    }
    const reason = (input.reason ?? '').trim();
    if (reason.length < 10) {
      return {
        ok: false,
        code: 'AUDIT_REASON_REQUIRED',
        message: 'Moderation reason must be at least 10 characters.',
      };
    }

    const nowIso = new Date().toISOString();
    const modActionId = crypto.randomUUID();
    const auditId = crypto.randomUUID();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO moderation_actions (id, case_id, actor_id, target_user_id, action_type, reason, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          modActionId,
          input.caseId,
          actorId,
          input.targetUserId ?? null,
          input.actionType,
          reason,
          nowIso,
        );

      this.db
        .prepare(
          `UPDATE moderation_cases SET status = 'resolved', resolution_summary = ?, resolved_at = ? WHERE id = ?`,
        )
        .run(`${input.actionType}: ${reason}`, nowIso, input.caseId);

      if (input.targetUserId) {
        const statusMap: Record<string, string | null> = {
          dismiss: null,
          content_remove: null,
          restrict: 'restricted',
          suspend: 'suspended',
          terminate: 'terminated',
          restore: 'active',
        };
        const nextStatus = statusMap[input.actionType];
        if (nextStatus) {
          this.db
            .prepare(`UPDATE profiles SET account_status = ?, updated_at = ? WHERE id = ?`)
            .run(nextStatus, nowIso, input.targetUserId);
          if (nextStatus === 'suspended' || nextStatus === 'terminated') {
            this.db
              .prepare(
                `UPDATE user_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`,
              )
              .run(nowIso, input.targetUserId);
          }
        }
      }

      this.db
        .prepare(
          `INSERT INTO admin_audit_logs (id, actor_id, actor_role, action, target_table, target_record_id, reason, metadata_json, created_at)
           VALUES (?, ?, ?, ?, 'moderation_cases', ?, ?, ?, ?)`,
        )
        .run(
          auditId,
          actorId,
          role,
          `moderation:${input.actionType}`,
          input.caseId,
          reason,
          JSON.stringify({ targetUserId: input.targetUserId ?? null }),
          nowIso,
        );

      this.db.exec('COMMIT');
      return { ok: true, data: { auditLogId: auditId } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  /* =========================================================================
     ITERATION 6 — SOCIAL FEED, POSTS, COMMENTS & DISCOVER COMMUNITIES
     ========================================================================= */
  createPost(
    authorId: string,
    input: {
      body: string;
      visibility?: 'friends' | 'public' | 'only_me';
      communityId?: string;
      assetIds?: string[];
    },
  ): ValidationResult<Record<string, unknown>> {
    const cleanBody = (input.body ?? '').trim().slice(0, 2000);
    const assetIds = Array.isArray(input.assetIds) ? input.assetIds : [];
    if (!cleanBody && assetIds.length === 0) {
      return { ok: false, code: 'EMPTY_POST', message: 'Post must include text or media.' };
    }

    const defaultVis = this.getSettingsBundle(authorId).privacySettings.postVisibility;
    const visibility = input.visibility ?? defaultVis;
    const postId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO posts (id, author_id, community_id, body, visibility, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(postId, authorId, input.communityId ?? null, cleanBody, visibility, nowIso);

      const insMedia = this.db.prepare(
        `INSERT OR IGNORE INTO post_media (post_id, asset_id, display_order) VALUES (?, ?, ?)`,
      );
      assetIds.forEach((aid, idx) => {
        insMedia.run(postId, aid, idx);
      });

      this.db.exec('COMMIT');
      return { ok: true, data: { id: postId, visibility, createdAt: nowIso } };
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listFeedPosts(
    viewerId: string,
    opts?: { filter?: 'friends' | 'public' | 'saved' | 'community'; communityId?: string },
  ): Array<Record<string, unknown>> {
    const filter = opts?.filter ?? 'friends';
    const rows = this.db
      .prepare(
        `SELECT p.*, pr.username, pr.display_name AS displayName, pr.accent_color AS accentColor, pr.vibe_preset AS vibePreset,
                c.name AS communityName, c.slug AS communitySlug
         FROM posts p
         JOIN profiles pr ON pr.id = p.author_id
         LEFT JOIN communities c ON c.id = p.community_id
         WHERE NOT EXISTS (SELECT 1 FROM hidden_posts hp WHERE hp.user_id = ? AND hp.post_id = p.id)
         ORDER BY p.created_at DESC
         LIMIT 60`,
      )
      .all(viewerId) as Array<Record<string, unknown>>;

    const savedSet = new Set(
      (
        this.db
          .prepare(`SELECT post_id FROM saved_posts WHERE user_id = ?`)
          .all(viewerId) as Array<{ post_id: string }>
      ).map((r) => r.post_id),
    );

    return rows
      .filter((p) => {
        const authorId = String(p.author_id);
        if (authorId !== viewerId && this.isBlockedEitherWay(viewerId, authorId)) return false;

        const vis = String(p.visibility);
        const authorized =
          authorId === viewerId ||
          vis === 'public' ||
          (vis === 'friends' && this.areFriends(viewerId, authorId));
        if (!authorized) return false;

        if (filter === 'saved') return savedSet.has(String(p.id));
        if (filter === 'community' && opts?.communityId) {
          return String(p.community_id) === opts.communityId;
        }
        if (filter === 'friends') {
          return authorId === viewerId || this.areFriends(viewerId, authorId);
        }
        return true;
      })
      .map((p) => {
        const postId = String(p.id);
        const media = (
          this.db
            .prepare(
              `SELECT pm.asset_id, ma.mime_type
               FROM post_media pm JOIN media_assets ma ON ma.id = pm.asset_id
               WHERE pm.post_id = ? AND ma.deleted_at IS NULL ORDER BY pm.display_order ASC`,
            )
            .all(postId) as Array<{ asset_id: string; mime_type: string }>
        ).map((m) => ({
          assetId: m.asset_id,
          mimeType: m.mime_type,
          url: signMediaUrl(this.signingSecret, m.asset_id, viewerId, 300).path,
        }));

        const reactions = this.db
          .prepare(`SELECT user_id AS userId, emoji FROM post_reactions WHERE post_id = ?`)
          .all(postId) as Array<{ userId: string; emoji: string }>;

        const comments = this.db
          .prepare(
            `SELECT cm.id, cm.author_id AS authorId, cm.parent_comment_id AS parentCommentId,
                    cm.body, cm.created_at AS createdAt, pr.username, pr.display_name AS displayName
             FROM comments cm JOIN profiles pr ON pr.id = cm.author_id
             WHERE cm.post_id = ? ORDER BY cm.created_at ASC`,
          )
          .all(postId)
          .filter(
            (cm) =>
              !this.isBlockedEitherWay(viewerId, String((cm as { authorId: string }).authorId)),
          );

        return {
          id: postId,
          authorId: p.author_id,
          username: p.username,
          displayName: p.displayName,
          accentColor: p.accentColor,
          vibePreset: p.vibePreset,
          communityId: p.community_id,
          communityName: p.communityName ?? null,
          body: p.body,
          visibility: p.visibility,
          editedAt: p.edited_at,
          createdAt: p.created_at,
          isSaved: savedSet.has(postId),
          media,
          reactions,
          comments,
        };
      });
  }

  mutatePost(
    actorId: string,
    postId: string,
    action:
      | { type: 'react'; emoji: string }
      | { type: 'comment'; body: string; parentCommentId?: string }
      | { type: 'save' }
      | { type: 'hide' }
      | { type: 'edit'; body: string }
      | { type: 'delete' },
  ): ValidationResult<{ postId: string }> {
    const post = this.db.prepare(`SELECT * FROM posts WHERE id = ?`).get(postId) as
      Record<string, unknown> | undefined;
    if (!post) return { ok: false, code: 'NOT_FOUND', message: 'Post not found.' };
    const authorId = String(post.author_id);
    if (authorId !== actorId && this.isBlockedEitherWay(actorId, authorId)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
    }

    const nowIso = new Date().toISOString();
    if (action.type === 'react') {
      const emoji = (action.emoji || '🔥').trim().slice(0, 12);
      const existing = this.db
        .prepare(`SELECT emoji FROM post_reactions WHERE post_id = ? AND user_id = ?`)
        .get(postId, actorId) as { emoji: string } | undefined;
      if (existing && existing.emoji === emoji) {
        this.db
          .prepare(`DELETE FROM post_reactions WHERE post_id = ? AND user_id = ?`)
          .run(postId, actorId);
      } else {
        this.db
          .prepare(
            `INSERT INTO post_reactions (post_id, user_id, emoji, created_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(post_id, user_id) DO UPDATE SET emoji = excluded.emoji`,
          )
          .run(postId, actorId, emoji, nowIso);
        if (authorId !== actorId) {
          this.createNotification(
            authorId,
            actorId,
            'post_reaction',
            postId,
            'Post Reaction',
            `reacted ${emoji} to your post.`,
          );
        }
      }
    } else if (action.type === 'comment') {
      const body = (action.body ?? '').trim().slice(0, 1000);
      if (!body) return { ok: false, code: 'EMPTY_COMMENT', message: 'Comment cannot be empty.' };
      this.db
        .prepare(
          `INSERT INTO comments (id, post_id, author_id, parent_comment_id, body, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(crypto.randomUUID(), postId, actorId, action.parentCommentId ?? null, body, nowIso);
      if (authorId !== actorId) {
        this.createNotification(
          authorId,
          actorId,
          'comment',
          postId,
          'New Comment',
          'commented on your post.',
        );
      }
    } else if (action.type === 'save') {
      const saved = this.db
        .prepare(`SELECT 1 FROM saved_posts WHERE user_id = ? AND post_id = ?`)
        .get(actorId, postId);
      if (saved) {
        this.db
          .prepare(`DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?`)
          .run(actorId, postId);
      } else {
        this.db
          .prepare(`INSERT INTO saved_posts (user_id, post_id, created_at) VALUES (?, ?, ?)`)
          .run(actorId, postId, nowIso);
      }
    } else if (action.type === 'hide') {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO hidden_posts (user_id, post_id, created_at) VALUES (?, ?, ?)`,
        )
        .run(actorId, postId, nowIso);
    } else if (action.type === 'edit') {
      if (authorId !== actorId) {
        return { ok: false, code: 'FORBIDDEN', message: 'You can only edit your own posts.' };
      }
      this.db
        .prepare(`UPDATE posts SET body = ?, edited_at = ? WHERE id = ?`)
        .run((action.body ?? '').trim().slice(0, 2000), nowIso, postId);
    } else if (action.type === 'delete') {
      if (authorId !== actorId) {
        return { ok: false, code: 'FORBIDDEN', message: 'You can only delete your own posts.' };
      }
      this.db.prepare(`DELETE FROM posts WHERE id = ?`).run(postId);
    }
    return { ok: true, data: { postId } };
  }

  listCommunities(viewerId: string, category?: string): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id) AS memberCount,
                EXISTS (SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = ?) AS isJoined
         FROM communities c
         WHERE c.is_approved = 1 AND (? IS NULL OR ? = '' OR c.category = ?)
         ORDER BY c.category ASC, c.name ASC`,
      )
      .all(viewerId, category ?? null, category ?? '', category ?? null) as Array<
      Record<string, unknown>
    >;

    return rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      category: c.category,
      description: c.description,
      memberCount: Number(c.memberCount ?? 0),
      isJoined: Boolean(c.isJoined),
    }));
  }

  toggleCommunityMembership(
    userId: string,
    communityId: string,
    join: boolean,
  ): ValidationResult<{ isJoined: boolean }> {
    const comm = this.db
      .prepare(`SELECT id FROM communities WHERE id = ? AND is_approved = 1`)
      .get(communityId);
    if (!comm) return { ok: false, code: 'NOT_FOUND', message: 'Approved community not found.' };

    if (join) {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO community_members (community_id, user_id, role, joined_at)
           VALUES (?, ?, 'member', ?)`,
        )
        .run(communityId, userId, new Date().toISOString());
    } else {
      this.db
        .prepare(`DELETE FROM community_members WHERE community_id = ? AND user_id = ?`)
        .run(communityId, userId);
    }
    return { ok: true, data: { isJoined: join } };
  }

  toggleFollowCreator(
    followerId: string,
    creatorId: string,
    follow: boolean,
  ): ValidationResult<{ following: boolean }> {
    if (followerId === creatorId || this.isBlockedEitherWay(followerId, creatorId)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Cannot follow this account.' };
    }
    const creatorPriv = this.getSettingsBundle(creatorId).privacySettings;
    if (creatorPriv.profileVisibility !== 'public' && !creatorPriv.allowDiscovery) {
      return {
        ok: false,
        code: 'CREATOR_PRIVATE',
        message: 'Only accounts with public discovery enabled can be followed.',
      };
    }
    if (follow) {
      this.db
        .prepare(
          `INSERT OR IGNORE INTO follows (follower_id, creator_id, created_at) VALUES (?, ?, ?)`,
        )
        .run(followerId, creatorId, new Date().toISOString());
    } else {
      this.db
        .prepare(`DELETE FROM follows WHERE follower_id = ? AND creator_id = ?`)
        .run(followerId, creatorId);
    }
    return { ok: true, data: { following: follow } };
  }

  /* =========================================================================
     ITERATION 8 — VOICE & VIDEO CALLS (WEBRTC SIGNALING & CALL HISTORY)
     ========================================================================= */
  startCallSession(
    callerId: string,
    conversationId: string,
    callType: 'voice' | 'video',
  ): ValidationResult<{ callId: string; calleeId: string; callType: string }> {
    const members = this.getActiveConversationMemberIds(conversationId);
    if (!members.includes(callerId)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Not a member of this conversation.' };
    }
    const calleeId = members.find((id) => id !== callerId);
    if (
      !calleeId ||
      this.isBlockedEitherWay(callerId, calleeId) ||
      !this.areFriends(callerId, calleeId)
    ) {
      return {
        ok: false,
        code: 'CALL_UNAVAILABLE',
        message: 'Cannot place a call in this conversation.',
      };
    }

    const callId = crypto.randomUUID();
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO call_sessions (id, conversation_id, caller_id, callee_id, call_type, status, started_at)
         VALUES (?, ?, ?, ?, ?, 'ringing', ?)`,
      )
      .run(callId, conversationId, callerId, calleeId, callType, nowIso);

    return { ok: true, data: { callId, calleeId, callType } };
  }

  updateCallSession(
    actorId: string,
    callId: string,
    decision: 'accept' | 'decline' | 'end' | 'missed',
  ): ValidationResult<Record<string, unknown>> {
    const call = this.db.prepare(`SELECT * FROM call_sessions WHERE id = ?`).get(callId) as
      Record<string, unknown> | undefined;
    if (!call) return { ok: false, code: 'NOT_FOUND', message: 'Call session not found.' };
    const callerId = String(call.caller_id);
    const calleeId = String(call.callee_id);
    if (actorId !== callerId && actorId !== calleeId) {
      return { ok: false, code: 'FORBIDDEN', message: 'Not a call participant.' };
    }

    const nowIso = new Date().toISOString();
    if (decision === 'accept') {
      this.db
        .prepare(`UPDATE call_sessions SET status = 'active', answered_at = ? WHERE id = ?`)
        .run(nowIso, callId);
    } else if (decision === 'decline' || decision === 'missed') {
      this.db
        .prepare(`UPDATE call_sessions SET status = ?, ended_at = ? WHERE id = ?`)
        .run(decision, nowIso, callId);
      this.createNotification(
        calleeId,
        callerId,
        'missed_call',
        String(call.conversation_id),
        'Missed Call',
        `placed a ${String(call.call_type)} call.`,
      );
    } else if (decision === 'end') {
      this.db
        .prepare(`UPDATE call_sessions SET status = 'ended', ended_at = ? WHERE id = ?`)
        .run(nowIso, callId);
    }

    const updated = this.db
      .prepare(`SELECT * FROM call_sessions WHERE id = ?`)
      .get(callId) as Record<string, unknown>;
    return {
      ok: true,
      data: {
        id: updated.id,
        conversationId: updated.conversation_id,
        callerId: updated.caller_id,
        calleeId: updated.callee_id,
        callType: updated.call_type,
        status: updated.status,
        startedAt: updated.started_at,
        answeredAt: updated.answered_at,
        endedAt: updated.ended_at,
      },
    };
  }

  listCallHistory(userId: string): Array<Record<string, unknown>> {
    const rows = this.db
      .prepare(
        `SELECT cs.*, p_caller.username AS callerUsername, p_caller.display_name AS callerDisplayName,
                p_callee.username AS calleeUsername, p_callee.display_name AS calleeDisplayName
         FROM call_sessions cs
         JOIN profiles p_caller ON p_caller.id = cs.caller_id
         JOIN profiles p_callee ON p_callee.id = cs.callee_id
         WHERE cs.caller_id = ? OR cs.callee_id = ?
         ORDER BY cs.started_at DESC LIMIT 30`,
      )
      .all(userId, userId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: r.id,
      conversationId: r.conversation_id,
      callerId: r.caller_id,
      callerUsername: r.callerUsername,
      callerDisplayName: r.callerDisplayName,
      calleeId: r.callee_id,
      calleeUsername: r.calleeUsername,
      calleeDisplayName: r.calleeDisplayName,
      callType: r.call_type,
      status: r.status,
      startedAt: r.started_at,
      answeredAt: r.answered_at,
      endedAt: r.ended_at,
    }));
  }

  /* =========================================================================
     SECTION 34 — GLOBAL AUTHORIZED SEARCH
     ========================================================================= */
  globalSearch(
    viewerId: string,
    rawQuery: string,
  ): {
    users: Array<Record<string, unknown>>;
    friends: Array<Record<string, unknown>>;
    conversations: Array<Record<string, unknown>>;
    publicPosts: Array<Record<string, unknown>>;
    communities: Array<Record<string, unknown>>;
    interests: string[];
    memories: Array<Record<string, unknown>>;
  } {
    const q = rawQuery.trim().toLowerCase();
    if (!q) {
      return {
        users: [],
        friends: [],
        conversations: [],
        publicPosts: [],
        communities: [],
        interests: [],
        memories: [],
      };
    }

    const users = this.searchUsers(viewerId, q);
    const friends = users.filter((u) => u.relationship === 'friends');

    // Authorized non-E2EE conversation & message search (E2EE ciphertext is never indexed server-side)
    const conversations = this.listConversations(viewerId).filter((c) => {
      if (String(c.title).toLowerCase().includes(q)) return true;
      if (
        !c.isE2ee &&
        c.lastMessage &&
        String((c.lastMessage as { preview: string }).preview)
          .toLowerCase()
          .includes(q)
      ) {
        return true;
      }
      return false;
    });

    const publicPosts = this.listFeedPosts(viewerId, { filter: 'public' }).filter((p) =>
      String(p.body).toLowerCase().includes(q),
    );

    const communities = this.listCommunities(viewerId).filter(
      (c) =>
        String(c.name).toLowerCase().includes(q) ||
        String(c.category).toLowerCase().includes(q) ||
        String(c.description).toLowerCase().includes(q),
    );

    const interestRows = this.db
      .prepare(
        `SELECT DISTINCT interest_slug FROM user_interests WHERE LOWER(interest_slug) LIKE ? LIMIT 15`,
      )
      .all(`%${q}%`) as Array<{ interest_slug: string }>;

    const memories = this.listMemz(viewerId, q);

    return {
      users,
      friends,
      conversations,
      publicPosts,
      communities,
      interests: interestRows.map((r) => r.interest_slug),
      memories,
    };
  }

  /* =========================================================================
     PHASE C — TOTP 2FA, ACTIVE DEVICE SESSIONS, NOTIFICATION CONTROLS & E2EE KEYS
     ========================================================================= */
  ensureUserEncryptionKey(userId: string): {
    publicKeyB64: string;
    keyFingerprint: string;
    createdAt: string;
  } {
    const existing = this.db
      .prepare(
        `SELECT public_key_b64 AS publicKeyB64, key_fingerprint AS keyFingerprint, created_at AS createdAt
         FROM public_encryption_keys WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC LIMIT 1`,
      )
      .get(userId) as
      { publicKeyB64: string; keyFingerprint: string; createdAt: string } | undefined;
    if (existing) return existing;

    const kp = generateE2eeIdentityKeyPair();
    this.publishEncryptionKey(userId, kp.publicKeyDerB64, kp.fingerprint);
    return {
      publicKeyB64: kp.publicKeyDerB64,
      keyFingerprint: kp.fingerprint,
      createdAt: new Date().toISOString(),
    };
  }

  getConversationKeyVerification(
    userId: string,
    conversationId: string,
  ): ValidationResult<{
    conversationId: string;
    isE2ee: boolean;
    myUsername: string;
    myFingerprint: string;
    peerUsername: string;
    peerFingerprint: string;
    safetyNumber: string;
  }> {
    const conv = this.db
      .prepare(`SELECT id, kind, is_e2ee FROM conversations WHERE id = ?`)
      .get(conversationId) as { id: string; kind: string; is_e2ee: number } | undefined;
    if (!conv || conv.kind !== 'direct') {
      return {
        ok: false,
        code: 'E2EE_DIRECT_ONLY',
        message: 'Prototype E2EE key verification is available for 1:1 direct FrenChats.',
      };
    }
    const members = this.getActiveConversationMemberIds(conversationId);
    if (!members.includes(userId)) {
      return { ok: false, code: 'FORBIDDEN', message: 'Not a member of this conversation.' };
    }
    const peerId = members.find((m) => m !== userId);
    if (!peerId) {
      return { ok: false, code: 'PEER_NOT_FOUND', message: 'Peer not found.' };
    }
    const myKey = this.ensureUserEncryptionKey(userId);
    const peerKey = this.ensureUserEncryptionKey(peerId);
    const myProf = this.getProfileForViewer(userId, userId);
    const peerProf = this.getProfileForViewer(userId, peerId);
    return {
      ok: true,
      data: {
        conversationId,
        isE2ee: Boolean(conv.is_e2ee),
        myUsername: String(myProf?.username ?? 'me'),
        myFingerprint: myKey.keyFingerprint,
        peerUsername: String(peerProf?.username ?? 'fren'),
        peerFingerprint: peerKey.keyFingerprint,
        safetyNumber: computeSafetyNumber(myKey.publicKeyB64, peerKey.publicKeyB64),
      },
    };
  }

  toggleConversationE2ee(
    userId: string,
    conversationId: string,
    enabled: boolean,
  ): ValidationResult<{ conversationId: string; isE2ee: boolean }> {
    const check = this.getConversationKeyVerification(userId, conversationId);
    if (!check.ok) return check;
    this.db
      .prepare(`UPDATE conversations SET is_e2ee = ? WHERE id = ?`)
      .run(enabled ? 1 : 0, conversationId);
    return { ok: true, data: { conversationId, isE2ee: enabled } };
  }

  listActiveSessions(
    userId: string,
    currentSessionId?: string,
  ): Array<{
    id: string;
    deviceLabel: string;
    createdAt: string;
    expiresAt: string;
    isCurrent: boolean;
  }> {
    const nowIso = new Date().toISOString();
    const rows = this.db
      .prepare(
        `SELECT us.id, COALESCE(ud.device_label, 'Web PWA') AS deviceLabel,
                us.created_at AS createdAt, us.expires_at AS expiresAt
         FROM user_sessions us
         LEFT JOIN user_devices ud ON ud.id = us.device_id
         WHERE us.user_id = ? AND us.revoked_at IS NULL AND us.expires_at > ?
         ORDER BY us.created_at DESC`,
      )
      .all(userId, nowIso) as Array<{
      id: string;
      deviceLabel: string;
      createdAt: string;
      expiresAt: string;
    }>;

    return rows.map((r) => ({
      ...r,
      isCurrent: r.id === currentSessionId,
    }));
  }

  revokeUserSession(
    userId: string,
    targetSessionId: string,
    currentSessionId?: string,
  ): ValidationResult<{ revokedCount: number }> {
    const nowIso = new Date().toISOString();
    if (targetSessionId === 'others' && currentSessionId) {
      const res = this.db
        .prepare(
          `UPDATE user_sessions SET revoked_at = ?
           WHERE user_id = ? AND id <> ? AND revoked_at IS NULL`,
        )
        .run(nowIso, userId, currentSessionId);
      return { ok: true, data: { revokedCount: Number(res.changes ?? 0) } };
    }
    const res = this.db
      .prepare(
        `UPDATE user_sessions SET revoked_at = ?
         WHERE user_id = ? AND id = ? AND revoked_at IS NULL`,
      )
      .run(nowIso, userId, targetSessionId);
    return { ok: true, data: { revokedCount: Number(res.changes ?? 0) } };
  }

  getTotpStatus(userId: string): { enabled: boolean; backupCodesCount: number } {
    const row = this.db
      .prepare(`SELECT enabled, backup_codes_json FROM user_totp WHERE user_id = ?`)
      .get(userId) as { enabled: number; backup_codes_json: string } | undefined;
    if (!row) return { enabled: false, backupCodesCount: 0 };
    let codes: string[] = [];
    try {
      codes = JSON.parse(row.backup_codes_json);
    } catch {
      codes = [];
    }
    return { enabled: Boolean(row.enabled), backupCodesCount: codes.length };
  }

  beginTotpEnrollment(userId: string): {
    secretBase32: string;
    otpauthUri: string;
    backupCodes: string[];
    currentCodePreview: string;
  } {
    const prof = this.getProfileForViewer(userId, userId);
    const username = String(prof?.username ?? 'user');
    const gen = generateTotpSecret(username);
    const nowIso = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO user_totp (user_id, secret_base32, enabled, backup_codes_json, updated_at)
         VALUES (?, ?, 0, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           secret_base32 = excluded.secret_base32,
           enabled = 0,
           backup_codes_json = excluded.backup_codes_json,
           updated_at = excluded.updated_at`,
      )
      .run(userId, gen.secretBase32, JSON.stringify(gen.backupCodes), nowIso);

    return {
      ...gen,
      currentCodePreview: computeTotpCode(gen.secretBase32),
    };
  }

  confirmTotpEnrollment(
    userId: string,
    code: string,
  ): ValidationResult<{ enabled: true; backupCodes: string[] }> {
    const row = this.db
      .prepare(`SELECT secret_base32, backup_codes_json FROM user_totp WHERE user_id = ?`)
      .get(userId) as { secret_base32: string; backup_codes_json: string } | undefined;
    if (!row) {
      return { ok: false, code: 'TOTP_NOT_STARTED', message: 'Start 2FA enrollment first.' };
    }
    if (!verifyTotpCode(row.secret_base32, code)) {
      return {
        ok: false,
        code: 'TOTP_INVALID_CODE',
        message: 'Invalid 6-digit authenticator code.',
      };
    }
    const nowIso = new Date().toISOString();
    this.db
      .prepare(`UPDATE user_totp SET enabled = 1, updated_at = ? WHERE user_id = ?`)
      .run(nowIso, userId);
    const backupCodes = JSON.parse(row.backup_codes_json) as string[];
    return { ok: true, data: { enabled: true, backupCodes } };
  }

  disableTotp(userId: string): { enabled: false } {
    this.db.prepare(`DELETE FROM user_totp WHERE user_id = ?`).run(userId);
    return { enabled: false };
  }

  updateNotificationSettings(
    userId: string,
    patch: {
      pushEnabled?: boolean;
      messagesEnabled?: boolean;
      socialEnabled?: boolean;
      friendRequestsEnabled?: boolean;
      momentsEnabled?: boolean;
      dropsEnabled?: boolean;
      dndEnabled?: boolean;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
    },
  ): Record<string, unknown> {
    const cur = this.getSettingsBundle(userId).notificationPreferences;
    const pushEnabled = patch.pushEnabled ?? Boolean(cur.pushEnabled);
    const messagesEnabled = patch.messagesEnabled ?? Boolean(cur.messagesEnabled);
    const socialEnabled =
      patch.socialEnabled ??
      patch.momentsEnabled ??
      patch.friendRequestsEnabled ??
      Boolean(cur.socialEnabled);
    const dndEnabled = patch.dndEnabled ?? Boolean(cur.dndEnabled);

    this.db
      .prepare(
        `UPDATE notification_preferences
         SET push_enabled = ?, messages_enabled = ?, social_enabled = ?,
             dnd_enabled = ?, quiet_hours_start = ?, quiet_hours_end = ?, updated_at = ?
         WHERE user_id = ?`,
      )
      .run(
        pushEnabled ? 1 : 0,
        messagesEnabled ? 1 : 0,
        socialEnabled ? 1 : 0,
        dndEnabled ? 1 : 0,
        patch.quietHoursStart ?? null,
        patch.quietHoursEnd ?? null,
        new Date().toISOString(),
        userId,
      );
    const updated = this.getSettingsBundle(userId).notificationPreferences;
    return {
      ...updated,
      momentsEnabled: updated.socialEnabled,
      friendRequestsEnabled: updated.socialEnabled,
      dropsEnabled: updated.messagesEnabled,
    };
  }
}
