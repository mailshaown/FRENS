/**
 * @frens/types — Shared Domain Models, Constants & Runtime Input Validators
 * Used identically across Web PWA, Server Actions/API, and future React Native / Expo apps.
 */

export const VIBE_PRESETS = [
  "Vibin'",
  'Lowkey',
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
