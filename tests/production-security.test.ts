import {describe,it,expect,vi,afterEach} from 'vitest';
import {createHmac,randomUUID} from 'node:crypto';
import {mkdtempSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const {DatabaseSync}=createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');
import {CommerceResearchRepository} from '@crh/db';
import {encryptToken,decryptToken,verifyOAuthHmac,validShop} from '../apps/dashboard/src/lib/shopify';

afterEach(()=>vi.unstubAllEnvs());
describe('Production starts without invented research data',()=>{
 it('has no bootstrap research entities in the runtime repository',async()=>{const repo=new CommerceResearchRepository();for(const method of ['getWorkspaces','getProducts','getStores','getAds','getExperiments','getJobs','getScorecards','getCostScenarios','getUsers'] as const)expect(await repo[method]()).toEqual([]);});
 it('backs up before demo removal and preserves real UUIDs beginning a/e and user observations',()=>{
  const filename=join(mkdtempSync(join(tmpdir(),'crh-clean-')),'local.sqlite'),workspaceId=randomUUID();
  const database=new DatabaseSync(filename);database.exec('CREATE TABLE repository_state(id INTEGER PRIMARY KEY,payload TEXT)');
  const realA={id:'a0123456-1234-4123-8123-123456789012',workspaceId,title:'User entered',observations:[{id:randomUUID(),dataMode:'user_entered'}]},realE={...realA,id:'e0123456-1234-4123-8123-123456789012'};
  const state={products:[realA,realE,{id:'p1111111-1111-1111-1111-111111111111',workspaceId,isDemo:true}],stores:[],ads:[],experiments:[],jobs:[],workspaces:[{id:workspaceId,name:'Real Workspace'}],scorecards:[],costScenarios:[],users:[],auditEvents:[]};
  database.prepare('INSERT INTO repository_state VALUES(1,?)').run(JSON.stringify(state));database.close();
  const result=JSON.parse(execFileSync(process.execPath,[resolve('scripts/clean-local-demo.mjs'),filename],{encoding:'utf8'}));expect(existsSync(result.backup)).toBe(true);
  const cleaned=new DatabaseSync(filename);const payload=JSON.parse(cleaned.prepare('SELECT payload FROM repository_state').get()!.payload as string);cleaned.close();expect(payload.products.map((p:any)=>p.id)).toEqual([realA.id,realE.id]);expect(payload.products[0].observations).toHaveLength(1);
 });
});
describe('Shopify credentials and signed callbacks',()=>{
 it('encrypts credentials with randomized nonces and authenticates ciphertext',()=>{
  vi.stubEnv('ENCRYPTION_KEY','af'.repeat(32));const one=encryptToken('unit-test-only-token'),two=encryptToken('unit-test-only-token');expect(one).not.toContain('unit-test-only-token');expect(one).not.toBe(two);expect(decryptToken(one)).toBe('unit-test-only-token');const pieces=one.split('.');pieces[1]=Buffer.alloc(16).toString('base64');expect(()=>decryptToken(pieces.join('.'))).toThrow();
 });
 it('rejects callback tampering and unsupported shop addresses',()=>{
  const params=new URLSearchParams({code:'unit-code',shop:'authorized-store.myshopify.com',state:'unit-state',timestamp:'1794440000'});
  const message=[...params.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>`${k}=${v}`).join('&');params.set('hmac',createHmac('sha256','unit-test-secret').update(message).digest('hex'));expect(verifyOAuthHmac(params,'unit-test-secret')).toBe(true);params.set('shop','attacker.myshopify.com');expect(verifyOAuthHmac(params,'unit-test-secret')).toBe(false);for(const address of ['localhost','127.0.0.1','shop.myshopify.com.evil.example','user@shop.myshopify.com'])expect(validShop(address)).toBe(false);
 });
});
