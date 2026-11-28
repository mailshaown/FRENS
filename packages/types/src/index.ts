/**
 * @frens/types — Shared Domain Models, Constants & Runtime Input Validators
 * Used identically across Web PWA, Server Actions/API, and future React Native / Expo apps.
 */

export const VIBE_PRESETS = [
  "Vibin'",
  'Locked In',
  'Lowkey',
  'Just Vibing',
  'AFK',
  'Touching Grass',
  'In My Era',
  'Down to Hang',
  'Do Not Disturb',
  'Custom Vibe',
  'Busy',
  'Available',
  'In my era',
  'Chilling',
  'On a mission',
  'Do not disturb',
  'Touching grass',
  'Offline',
] as const;

export type VibePreset = (typeof VIBE_PRESETS)[number];

export const PHASE2_INTEREST_TOPICS = [
  'Gaming',
  'Music',
  'Technology',
  'Artificial Intelligence',
  'Sports',
  'Fashion',
  'Travel',
  'Food',
  'Entrepreneurship',
  'Education',
  'Photography',
  'Entertainment',
  'Memes',
  'Anime',
  'Fitness',
  'Personal Development',
] as const;
export type InterestTopic = (typeof PHASE2_INTEREST_TOPICS)[number];

export const CREW_VISIBILITIES = ['private', 'request_to_join', 'public'] as const;
export type CrewVisibility = (typeof CREW_VISIBILITIES)[number];

export const CREW_ROLES = ['crew_lead', 'admin', 'moderator', 'member'] as const;
export type CrewRole = (typeof CREW_ROLES)[number];

export const SIDEQUEST_ROLES = ['quest_lead', 'admin', 'member'] as const;
export type SideQuestRole = (typeof SIDEQUEST_ROLES)[number];

export const SHARING_DESTINATIONS = ['crew', 'sidequest', 'loop_public', 'dm'] as const;
export type SharingDestinationType = (typeof SHARING_DESTINATIONS)[number];

export const LOOP_FEED_VIEWS = [
  'for_your_vibe',
  'following',
  'my_frens',
  'my_crews',
  'explore',
] as const;
export type LoopFeedView = (typeof LOOP_FEED_VIEWS)[number];

export const SPARK_VISIBILITIES = ['private', 'request_to_join', 'public'] as const;
export type SparkVisibility = (typeof SPARK_VISIBILITIES)[number];

export const SPARK_ACTIVITIES = ['discussion', 'poll', 'hangout', 'activity', 'plan'] as const;
export type SparkActivityType = (typeof SPARK_ACTIVITIES)[number];

export const FRENS_VOCABULARY: Record<string, string> = {
  Frens: 'Friends and personal connections',
  'Profile Vibes': 'Personal user profile and digital identity',
  Crew: 'A main social group or community',
  SideQuest: 'An independently controlled, invite-only branch of a Crew',
  Spark: 'Content or an idea transformed into a conversation or activity',
  'The Loop': 'Personalized social and interest-based discovery feed',
  OP: 'Original Poster and content-sharing authority',
  Threads: 'Focused discussions',
  DMs: 'Direct private messages',
  'Crew Lead': 'Owner of a Crew',
  'Quest Lead': 'Owner of a SideQuest',
  'Vibe Check': 'Optional contextual Gen Z language and slang assistant',
};

export const VANISH_MODES = ['off', 'view_once', '30s', '1m', '5m', '1h', '24h', '7d'] as const;
export type VanishMode = (typeof VANISH_MODES)[number];

export const DROP_POLICIES = ['view_once', 'timed', 'keep'] as const;
export type DropPolicy = (typeof DROP_POLICIES)[number];

export const DROP_STATUSES = [
  'sending',
  'sent',
  'delivered',
  'opened',
  'expired',
  'failed',
] as const;
export type DropStatus = (typeof DROP_STATUSES)[number];

export const MOMENT_VISIBILITIES = [
  'friends',
  'inner_circle',
  'selected',
  'only_me',
  'public',
] as const;
export type MomentVisibility = (typeof MOMENT_VISIBILITIES)[number];

export const PROFILE_VISIBILITIES = ['friends', 'public', 'only_me'] as const;
export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];

export const REPORT_CATEGORIES = [
  'spam',
  'harassment',
  'bullying',
  'impersonation',
  'fraud',
  'threats',
  'inappropriate_content',
  'exploitation',
  'privacy_violation',
  'other',
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const ADMIN_ROLES = [
  'super_admin',
  'platform_admin',
  'moderator',
  'support_agent',
  'read_only_analyst',
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const COMMUNITY_CATEGORIES = [
  'Gaming',
  'Technology',
  'Music',
  'Travel',
  'Food',
  'Photography',
  'Art',
  'Sports',
  'Education',
  'Lifestyle',
] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export const CALL_TYPES = ['voice', 'video'] as const;
export type CallType = (typeof CALL_TYPES)[number];

export const CALL_STATUSES = ['ringing', 'active', 'ended', 'declined', 'missed'] as const;
export type CallStatus = (typeof CALL_STATUSES)[number];

export type FriendshipStatus =
  'not_connected' | 'request_sent' | 'request_received' | 'friends' | 'blocked';

export interface PublicProfileDTO {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  accentColor: string;
  pronouns: string;
  interests: string[];
  vibePreset: string;
  vibeCustom: string;
  vibeExpiresAt: string | null;
  onboardingStep: number;
  onboardingCompleted: boolean;
  accountStatus: 'active' | 'restricted' | 'suspended' | 'terminated';
  createdAt: string;
}

export interface PrivacySettingsDTO {
  profileVisibility: ProfileVisibility;
  friendListVisibility: 'friends' | 'mutuals' | 'only_me';
  momentVisibility: MomentVisibility;
  postVisibility: ProfileVisibility;
  whoCanRequest: 'everyone' | 'frencode_only' | 'no_one';
  whoCanMessage: 'friends' | 'no_one';
  showOnlineStatus: boolean;
  showLastActive: boolean;
  sendReadReceipts: boolean;
  sendTypingIndicators: boolean;
  allowDiscovery: boolean;
  hideNotificationPreviews: boolean;
}

export interface RegisterInput {
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  displayName: string;
  username: string;
  email: string;
  password: string;
  acceptedTerms: boolean;
  acknowledgedPrivacy: boolean;
}

export type ValidationResult<T> =
  { ok: true; data: T } | { ok: false; code: string; message: string };

export function validateEmailFormat(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return (
    trimmed.length >= 5 && trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)
  );
}

export function validatePasswordStrength(password: string): ValidationResult<string> {
  if (typeof password !== 'string' || password.length < 10) {
    return {
      ok: false,
      code: 'WEAK_PASSWORD',
      message: 'Password must be at least 10 characters long.',
    };
  }
  if (password.length > 128) {
    return {
      ok: false,
      code: 'PASSWORD_TOO_LONG',
      message: 'Password must not exceed 128 characters.',
    };
  }
  return { ok: true, data: password };
}

export function validateHexAccent(hex: string): boolean {
  return /^#[0-9A-Fa-f]{6}$/.test(hex);
}
