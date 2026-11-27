import { buildSecurityHeaders } from '@frens/security';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@frens/ui', '@frens/types', '@frens/utils', '@frens/security'],
  async headers() {
    const sec = buildSecurityHeaders(undefined, process.env.NODE_ENV === 'production');
    return [
      {
        source: '/(.*)',
        headers: Object.entries(sec).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};

export default nextConfig;
