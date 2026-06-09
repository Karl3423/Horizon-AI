import type { NextConfig } from 'next';

const config: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@horizon/shared-types'],
  webpack: (cfg) => {
    cfg.watchOptions = {
      ...cfg.watchOptions,
      ignored: ['**/node_modules/**', '**/.git/**', '**/.next/**'],
    };
    return cfg;
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/:path*`,
      },
    ];
  },
};

export default config;
