import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.CRH_NEXT_DIST_DIR || '.next',
  transpilePackages: ['@crh/shared', '@crh/extraction', '@crh/analysis', '@crh/connectors', '@crh/db'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default nextConfig;

