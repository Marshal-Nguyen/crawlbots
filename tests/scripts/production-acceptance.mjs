import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const base=process.env.CRH_BASE_URL||'http://localhost:3533';
let checks=0;const ids={};
async function request(path,{cookie,method='GET',body,origin=process.env.CRH_APP_ORIGIN||base,authorization}={}){
 const headers={};if(cookie)headers.Cookie=cookie;if(authorization)headers.Authorization=`Bearer ${authorization}`;if(method!=='GET'){headers.Origin=origin;headers['Content-Type']='application/json';}
 const response=await fetch(base+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),redirect:'manual'});
 let data;try{data=await response.json();}catch{data=null;}return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0],headers:response.headers};
}
let result=await request('/api/products');assert.equal(result.status,401);checks++;
result=await request('/api/workspaces');assert.equal(result.status,401);checks++;
result=await request('/api/health/ready');assert.equal(result.status,200);checks++;
result=await request('/api/auth/login',{method:'POST',body:{email:process.env.CRH_BOOTSTRAP_EMAIL,password:'incorrect'}});assert.equal(result.status,401);checks++;
result=await request('/api/auth/login',{method:'POST',body:{email:process.env.CRH_BOOTSTRAP_EMAIL,password:process.env.CRH_BOOTSTRAP_PASSWORD}});assert.equal(result.status,200);assert.ok(result.cookie);const owner=result.cookie;checks++;
result=await request('/api/workspaces',{cookie:owner});assert.equal(result.status,200);assert.equal(result.data.data.length,0);checks++;
result=await request('/api/workspaces',{cookie:owner,method:'POST',body:{name:'Acceptance Workspace A',targetMarket:'US',reportingCurrency:'USD'}});assert.equal(result.status,201);const wsA=result.data.data.id;ids.wsA=wsA;checks++;
for(const type of ['products','stores','ads','experiments','jobs','scores','profit-calc']){result=await request(`/api/${type}?workspaceId=${wsA}`,{cookie:owner});assert.equal(result.status,200);const rows=type==='scores'?result.data.data.scorecards:result.data.data;assert.equal(rows.length,0);checks++;}
const password=randomBytes(24).toString('base64url');
for(const [email,role] of [['researcher@test.invalid','researcher'],['viewer@test.invalid','viewer']]){result=await request('/api/auth/members',{cookie:owner,method:'POST',body:{workspaceId:wsA,email,name:role,password,role}});assert.equal(result.status,200);checks++;}
result=await request('/api/auth/login',{method:'POST',body:{email:'researcher@test.invalid',password}});assert.equal(result.status,200);const researcher=result.cookie;checks++;
result=await request('/api/auth/login',{method:'POST',body:{email:'viewer@test.invalid',password}});assert.equal(result.status,200);const viewer=result.cookie;checks++;
result=await request('/api/workspaces',{cookie:researcher,method:'POST',body:{name:'Acceptance Workspace B',targetMarket:'GB',reportingCurrency:'GBP'}});assert.equal(result.status,201);const wsB=result.data.data.id;ids.wsB=wsB;checks++;
result=await request(`/api/products?workspaceId=${wsB}`,{cookie:owner});assert.equal(result.status,403);checks++;
// Being admin of a workspace you created must not grant control of the company-wide crawl allowlist.
result=await request('/api/system/collection',{cookie:researcher,method:'PUT',body:{workspaceId:wsB,hosts:['attacker-chosen.example']}});assert.equal(result.status,403);checks++;
result=await request('/api/products',{cookie:viewer,method:'POST',body:{workspaceId:wsA,title:'Must not save',url:'https://fixture.example/denied'}});assert.equal(result.status,403);checks++;
result=await request('/api/products',{cookie:owner,method:'POST',origin:'https://evil.example',body:{workspaceId:wsA,title:'CSRF',url:'https://fixture.example/csrf'}});assert.equal(result.status,403);checks++;
result=await request('/api/products',{cookie:owner,method:'POST',body:{workspaceId:wsA,title:'Not allowed',url:'https://fixture.example/demo',isDemo:true}});assert.equal(result.status,400);checks++;
const product={workspaceId:wsA,title:'Acceptance Product',url:'https://fixture.example/production?variant=one',salePrice:34.99,currency:'USD',market:'US'};
result=await request('/api/products',{cookie:owner,method:'POST',body:product});assert.equal(result.status,201);const productId=result.data.data.id;ids.productId=productId;checks++;
result=await request('/api/products',{cookie:owner,method:'POST',body:product});assert.equal(result.data.data.id,productId);checks++;
result=await request(`/api/products/${productId}?workspaceId=${wsB}`,{cookie:researcher});assert.equal(result.status,404);checks++;
result=await request(`/api/products/${productId}`,{cookie:researcher,method:'PATCH',body:{workspaceId:wsB,workflowState:'testing'}});assert.equal(result.status,404);checks++;
result=await request('/api/exports?type=products&workspaceId='+wsB,{cookie:owner});assert.equal(result.status,403);checks++;
result=await request('/api/auth/members?workspaceId='+wsA,{cookie:researcher});assert.equal(result.status,403);checks++;
result=await request('/api/auth/extension-token',{cookie:owner,method:'POST',body:{}});assert.equal(result.status,200);const token=result.data.data.token;checks++;
result=await request(`/api/products?workspaceId=${wsA}`,{authorization:token});assert.equal(result.status,200);checks++;
result=await request('/api/auth/extension-token',{cookie:owner,method:'DELETE',body:{}});assert.equal(result.status,200);checks++;
result=await request(`/api/products?workspaceId=${wsA}`,{authorization:token});assert.equal(result.status,401);checks++;
// A domain nobody approved must be refused at enqueue time, not left queued forever.
result=await request('/api/jobs',{cookie:owner,method:'POST',body:{workspaceId:wsA,targetUrl:'https://fixture.example/blocked-by-policy',kind:'product_scrape',market:'US'}});assert.ok([403,409].includes(result.status));assert.ok(['DOMAIN_NOT_ALLOWED','COLLECTION_DISABLED'].includes(result.data.error.code));checks++;
result=await request('/api/auth/logout',{cookie:viewer,method:'POST',body:{}});assert.equal(result.status,200);checks++;
result=await request('/api/products?workspaceId='+wsA,{cookie:viewer});assert.equal(result.status,401);checks++;
writeFileSync('.test-artifacts/production-http.json',JSON.stringify({checks,ids,testedAt:new Date().toISOString()},null,2));
writeFileSync('.test-artifacts/browser-auth.json',JSON.stringify({email:process.env.CRH_BOOTSTRAP_EMAIL,password:process.env.CRH_BOOTSTRAP_PASSWORD,workspaceId:wsA,productId}),{mode:0o600});
console.log(`${checks} production HTTP checks passed (real PostgreSQL, auth, RBAC, clean start).`);
