import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  async redirects() {
    return [
      { source: '/categories', destination: '/organize', permanent: true },
      { source: '/workspaces', destination: '/books', permanent: true },
    ];
  },
};

export default withNextIntl(nextConfig);
