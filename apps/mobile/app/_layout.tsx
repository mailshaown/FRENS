/**
 * @frens/mobile — Expo Router Root Layout & Theme Provider
 * Shares @frens/ui Concept C Editorial Zine tokens and @frens/security helpers with apps/web.
 */
import { FRENS_BRAND } from '../../../packages/ui/src/index.ts';

export const mobileThemeConfig = {
  brand: FRENS_BRAND.wordmark,
  darkCanvas: FRENS_BRAND.colors.midnightBlack,
  lightCanvas: FRENS_BRAND.colors.cloudWhite,
  primaryAccent: FRENS_BRAND.colors.electricLime,
  secondaryAccent: FRENS_BRAND.colors.digitalViolet,
  ephemeralAccent: FRENS_BRAND.colors.coral,
  radii: FRENS_BRAND.radii,
};
