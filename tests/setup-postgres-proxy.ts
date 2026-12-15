import { vi } from 'vitest';
vi.mock('@crh/db', async (importOriginal) => {
  const original = await importOriginal<typeof import('@crh/db')>();
  const { createProxiedFixtureRepository } = await import('./fixtures/postgres-proxy-repository');
  return { ...original, dbRepository: createProxiedFixtureRepository() };
});
