import { CommerceResearchRepository } from '../../packages/db/src/repository';
import { SEED_USERS,SEED_WORKSPACES,SEED_STORES,SEED_PRODUCTS,SEED_ADS,SEED_EXPERIMENTS,SEED_COLLECTION_JOBS,SEED_COST_SCENARIOS } from './seed-data';
import { calculateOpportunityScore,calculateThreeScenarios } from '@crh/analysis';
import { randomUUID } from 'node:crypto';

export function createFixtureRepository(){
  const repo=new CommerceResearchRepository();
  const scores=[
    {productId:'p1111111-1111-1111-1111-111111111111',input:{demand:4.8,margin:4.5,sourcing:4,differentiation:4.2,creative:4.6,risk:4},assessedBy:'Trần Mai Anh'},
    {productId:'p2222222-2222-2222-2222-222222222222',input:{demand:4.5,margin:4.7,sourcing:4.5,differentiation:3.8,creative:4.9,risk:4.2},assessedBy:'Nguyễn Hải Đăng'},
    {productId:'p3333333-3333-3333-3333-333333333333',input:{demand:3.9,margin:null,sourcing:null,differentiation:4,creative:3.5,risk:4.2},assessedBy:'Trần Mai Anh'},
  ].map(entry=>{const row={...entry,id:randomUUID(),workspaceId:SEED_WORKSPACES[0].id,version:1,result:calculateOpportunityScore(entry.input),dataMode:'demo',createdAt:'2026-11-11T00:00:00Z',updatedAt:'2026-11-11T00:00:00Z'};return {...row,history:[row]};});
  Object.assign(repo,structuredClone({users:SEED_USERS,workspaces:SEED_WORKSPACES,stores:SEED_STORES,products:SEED_PRODUCTS,ads:SEED_ADS,experiments:SEED_EXPERIMENTS,jobs:SEED_COLLECTION_JOBS.map(job=>({...job,isDemo:true})),scorecards:scores,costScenarios:SEED_COST_SCENARIOS.map(raw=>({...raw,scenarios:calculateThreeScenarios(raw as any)}))}));
  return repo;
}
