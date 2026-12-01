import { defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@crh/shared': resolve(__dirname, 'packages/shared/src'),
      '@crh/extraction': resolve(__dirname, 'packages/extraction/src'),
      '@crh/analysis': resolve(__dirname, 'packages/analysis/src'),
      '@crh/connectors': resolve(__dirname, 'packages/connectors/src'),
      '@crh/db': resolve(__dirname, 'packages/db/src'),
    },
  },
  test: {
    globals: true,
    setupFiles: ['./tests/setup.ts'],
    environment: 'node',
  },
});

