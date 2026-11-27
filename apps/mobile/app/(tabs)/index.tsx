/**
 * @frens/mobile — 5-Tab Mobile Navigation Contract (Chats, Frens, FrenCam, Discover, Profile)
 * Reuses @frens/types and @frens/utils validators identically to the Web PWA.
 */
import {
  VIBE_PRESETS,
  VANISH_MODES,
  COMMUNITY_CATEGORIES,
} from '../../../../packages/types/src/index.ts';
import { validateUsername, isEligibleAdult18Plus } from '../../../../packages/utils/src/index.ts';

export const MOBILE_TABS = [
  { name: 'chats', label: 'Chats', icon: 'message-square' },
  { name: 'frens', label: 'Frens', icon: 'users' },
  { name: 'camera', label: 'Camera', icon: 'camera', isCentralElevated: true },
  { name: 'discover', label: 'Discover', icon: 'sparkles' },
  { name: 'profile', label: 'Profile', icon: 'user' },
] as const;

export const sharedMobileValidators = {
  validateUsername,
  isEligibleAdult18Plus,
  vibes: VIBE_PRESETS,
  vanishModes: VANISH_MODES,
  communityCategories: COMMUNITY_CATEGORIES,
};
