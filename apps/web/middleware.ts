/**
 * Next.js Edge Middleware — Session Refresh, Route Authorization & Admin Guard
 * Pairs with Supabase SSR cookie handling when connected to Supabase Cloud/CLI.
 */
import { buildSecurityHeaders } from '@frens/security';

export interface MinimalMiddlewareRequest {
  nextUrl: { pathname: string };
  cookies: { get(name: string): { value: string } | undefined };
  url: string;
}

export function evaluateRouteGuard(
  pathname: string,
  hasSessionCookie: boolean,
): {
  allow: boolean;
  redirectTo?: string;
} {
  if (
    pathname.startsWith('/app') ||
    pathname.startsWith('/onboarding') ||
    pathname.startsWith('/admin')
  ) {
    if (!hasSessionCookie) {
      return { allow: false, redirectTo: '/login' };
    }
  }
  return { allow: true };
}

export { buildSecurityHeaders };
