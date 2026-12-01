import { vi } from 'vitest';
vi.mock('@crh/db',async(importOriginal)=>{
  const original=await importOriginal<typeof import('@crh/db')>();
  const {createFixtureRepository}=await import('./fixtures/repository');
  return {...original,dbRepository:createFixtureRepository()};
});
