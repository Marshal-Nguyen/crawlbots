import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config';

/** Same suites, but dbRepository goes through the Postgres persistence proxy (see tests/fixtures/postgres-proxy-repository.ts). */
export default mergeConfig(
  base,
  defineConfig({
    test: {
      setupFiles: ['./tests/setup-postgres-proxy.ts'],
      // updateWorkspace/deleteWorkspace bypass the proxy with direct SQL; they need a real database.
      exclude: ['**/node_modules/**', 'tests/workspace-management.test.ts'],
    },
  })
);
