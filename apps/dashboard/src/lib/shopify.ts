import { createCipheriv,createDecipheriv,randomBytes,createHmac,timingSafeEqual,createHash } from 'node:crypto';
import { request } from 'node:https';
import { lookup } from 'node:dns/promises';
import { dbRepository,getSql,Principal } from '@crh/db';
import { DataMode,ProductSchema } from '@crh/shared';
import { isPrivateOrInternalIp } from '@crh/extraction';
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export function validShop(shop:string){return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop);}
function key(){const value=process.env.ENCRYPTION_KEY||'';if(!/^[0-9a-f]{64}$/i.test(value))throw new Error('ENCRYPTION_KEY_REQUIRED');return Buffer.from(value,'hex');}
export function encryptToken(token:string){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(),iv);const value=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);return [iv.toString('base64'),cipher.getAuthTag().toString('base64'),value.toString('base64')].join('.');}
export function decryptToken(value:string){const [iv,tag,data]=value.split('.').map(v=>Buffer.from(v,'base64'));const cipher=createDecipheriv('aes-256-gcm',key(),iv);cipher.setAuthTag(tag);return Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8');}
export function verifyOAuthHmac(params:URLSearchParams,secret:string){
 const supplied=params.get('hmac')||'';if(!/^[0-9a-f]{64}$/i.test(supplied))return false;
 const values=[...params.entries()].filter(([name])=>name!=='hmac'&&name!=='signature').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([name,value])=>`${name}=${value}`).join('&');
 const expected=createHmac('sha256',secret).update(values).digest();return timingSafeEqual(expected,Buffer.from(supplied,'hex'));
}
export async function shopifyRequest(shop:string,path:string,body:unknown,token?:string):Promise<any>{
 if(!validShop(shop)||!path.startsWith('/admin/')||path.includes('://'))throw new Error('INVALID_SHOP');
 return new Promise((resolve,reject)=>{
  let req:ReturnType<typeof request>|undefined,timedOut=false;
  const timer=setTimeout(()=>{timedOut=true;const error=new Error('SHOPIFY_TIMEOUT');req?.destroy(error);reject(error);},20000);
  const fail=(error:Error)=>{clearTimeout(timer);reject(error);};
  void lookup(shop,{all:true}).then(addresses=>{
   if(timedOut)return;
   if(!addresses.length||addresses.some(a=>isPrivateOrInternalIp(a.address)))throw new Error('UNSAFE_SHOP_ADDRESS');
   const pinned=addresses[0],encoded=JSON.stringify(body);
   req=request(`https://${shop}${path}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'X-Shopify-Access-Token':token}:{})},lookup:((_hostname:string,options:any,callback:any)=>options.all?callback(null,[pinned]):callback(null,pinned.address,pinned.family)) as any},response=>{
    if(response.statusCode!==200){response.resume();fail(new Error(response.statusCode===429?'SHOPIFY_RATE_LIMITED':response.statusCode===401||response.statusCode===403?'SHOPIFY_ACCESS_DENIED':'SHOPIFY_HTTP_ERROR'));return;}
    const chunks:Buffer[]=[];let size=0;
    response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>2*1024*1024)req?.destroy(new Error('SHOPIFY_RESPONSE_TOO_LARGE'));else chunks.push(chunk);});
    response.on('error',fail);response.on('end',()=>{clearTimeout(timer);try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(new Error('SHOPIFY_INVALID_JSON'));}});
   });req.on('error',fail);req.end(encoded);
  }).catch(fail);
 });
}
export async function beginShopifyOAuth(user:Principal,workspaceId:string,shop:string){
 const apiKey=process.env.SHOPIFY_API_KEY;if(!apiKey||!process.env.SHOPIFY_API_SECRET||!process.env.APP_BASE_URL)throw new Error('SHOPIFY_CONFIGURATION_REQUIRED');key();
 if(!validShop(shop))throw new Error('INVALID_SHOP');
 const state=randomBytes(32).toString('base64url');
 await getSql()`INSERT INTO crh_oauth_states(state_hash,user_id,workspace_id,shop,expires_at) VALUES (${hash(state)},${user.id},${workspaceId},${shop},now()+interval '10 minutes')`;
 const url=new URL(`https://${shop}/admin/oauth/authorize`);url.search=new URLSearchParams({client_id:apiKey,scope:'read_products,read_orders',redirect_uri:`${new URL(process.env.APP_BASE_URL).origin}/api/connections/shopify/callback`,state}).toString();return url.href;
}
export async function completeShopifyOAuth(user:Principal,params:URLSearchParams){
 const secret=process.env.SHOPIFY_API_SECRET||'',shop=params.get('shop')||'',code=params.get('code')||'',state=params.get('state')||'';
 if(!secret||!validShop(shop)||!code||!verifyOAuthHmac(params,secret)||!Number.isFinite(Number(params.get('timestamp')))||Math.abs(Date.now()/1000-Number(params.get('timestamp')))>300)throw new Error('INVALID_OAUTH_CALLBACK');
 const [saved]=await getSql()`DELETE FROM crh_oauth_states WHERE state_hash=${hash(state)} AND user_id=${user.id} AND shop=${shop} AND expires_at>now() RETURNING workspace_id`;
 if(!saved||!user.memberships.some(m=>m.workspaceId===saved.workspace_id&&m.role==='admin'))throw new Error('OAUTH_STATE_INVALID');
 const response=await shopifyRequest(shop,'/admin/oauth/access_token',{client_id:process.env.SHOPIFY_API_KEY,client_secret:secret,code});
 if(typeof response.access_token!=='string'||typeof response.scope!=='string'||!response.scope.split(',').includes('read_products'))throw new Error('SHOPIFY_SCOPE_REQUIRED');
 await getSql()`INSERT INTO crh_connections(workspace_id,source,account,encrypted_token,scopes) VALUES (${saved.workspace_id},'shopify',${shop},${encryptToken(response.access_token)},${response.scope}) ON CONFLICT(workspace_id,source) DO UPDATE SET account=excluded.account,encrypted_token=excluded.encrypted_token,scopes=excluded.scopes,last_success_at=null,error_code=null,sync_cursor=null,sync_phase='products'`;
 return saved.workspace_id as string;
}
export async function shopifyGraph(shop:string,token:string,query:string,variables:Record<string,unknown>={}){
 const version=process.env.SHOPIFY_API_VERSION||'2026-10';if(!/^\d{4}-(01|04|07|10)$/.test(version))throw new Error('SHOPIFY_VERSION_REQUIRED');
 const response=await shopifyRequest(shop,`/admin/api/${version}/graphql.json`,{query,variables},token);
 if(response.errors?.length)throw new Error(response.errors.some((e:any)=>e.extensions?.code==='THROTTLED')?'SHOPIFY_RATE_LIMITED':'SHOPIFY_GRAPHQL_ERROR');
 if(!response.data)throw new Error('SHOPIFY_DATA_MISSING');return response.data;
}
export async function syncShopify(workspaceId:string){
 const sql=getSql();const [connection]=await sql`SELECT * FROM crh_connections WHERE workspace_id=${workspaceId} AND source='shopify'`;if(!connection)throw new Error('SHOPIFY_NOT_CONNECTED');
 const token=decryptToken(connection.encrypted_token),shop=connection.account;
 const workspace=await dbRepository.getWorkspaceById(workspaceId);if(!workspace)throw new Error('WORKSPACE_NOT_FOUND');
 let phase=connection.sync_phase||'products',cursor=connection.sync_cursor||null,count=0;
 try{
  const shopData=await shopifyGraph(shop,token,'query { shop { currencyCode ianaTimezone } }');
  for(let page=0;page<5;page++){
   if(phase==='products'){
    const data=await shopifyGraph(shop,token,'query Products($after:String){ products(first:50,after:$after){ nodes { id title handle vendor productType description updatedAt onlineStoreUrl featuredImage {url} variants(first:50){nodes{id title sku price compareAtPrice}} } pageInfo {hasNextPage endCursor} } }',{after:cursor});
    for(const product of data.products.nodes){const variant=product.variants.nodes[0];const normalized=ProductSchema.omit({id:true,createdAt:true,updatedAt:true}).parse({workspaceId,title:product.title,brand:product.vendor,category:product.productType||'General',description:product.description,url:product.onlineStoreUrl||`https://${shop}/products/${product.handle}`,sourceId:`shopify:${shop}:${product.id}`,sourceUpdatedAt:product.updatedAt,imageUrl:product.featuredImage?.url||undefined,market:workspace.targetMarket,currency:shopData.shop.currencyCode,salePrice:variant?Number(variant.price):null,originalPrice:variant?.compareAtPrice?Number(variant.compareAtPrice):null,variants:product.variants.nodes.map((v:any)=>({id:v.id,title:v.title,sku:v.sku,salePrice:Number(v.price),currency:shopData.shop.currencyCode,isAvailable:null})),dataMode:DataMode.COMPANY_ACCOUNT});await dbRepository.syncCompanyProduct(workspaceId,normalized);count++;}
    cursor=data.products.pageInfo.hasNextPage?data.products.pageInfo.endCursor:null;
    if(!cursor){phase=connection.scopes.split(',').includes('read_orders')?'orders':'done';}
   }else if(phase==='orders'){
    const since=new Date(Date.now()-30*86400000).toISOString();
    const data=await shopifyGraph(shop,token,'query Orders($after:String,$query:String!){ orders(first:100,after:$after,query:$query,sortKey:CREATED_AT){nodes{id createdAt totalPriceSet{shopMoney{amount currencyCode}} totalRefundedSet{shopMoney{amount currencyCode}}} pageInfo{hasNextPage endCursor} } }',{after:cursor,query:`created_at:>=${since}`});
    for(const order of data.orders.nodes){const gross=order.totalPriceSet.shopMoney,refunded=order.totalRefundedSet.shopMoney;if(gross.currencyCode!==refunded.currencyCode||!/^\d+(\.\d+)?$/.test(gross.amount)||!/^\d+(\.\d+)?$/.test(refunded.amount))throw new Error('SHOPIFY_CURRENCY_MISMATCH');await sql`INSERT INTO crh_company_orders(workspace_id,source,external_id,created_at,currency,timezone,gross,refunded) VALUES (${workspaceId},'shopify',${order.id},${order.createdAt},${gross.currencyCode},${shopData.shop.ianaTimezone},${gross.amount},${refunded.amount}) ON CONFLICT(workspace_id,source,external_id) DO UPDATE SET gross=excluded.gross,refunded=excluded.refunded,updated_at=now()`;count++;}
    cursor=data.orders.pageInfo.hasNextPage?data.orders.pageInfo.endCursor:null;if(!cursor)phase='done';
   }
   await sql`UPDATE crh_connections SET sync_cursor=${cursor},sync_phase=${phase},error_code=null WHERE workspace_id=${workspaceId} AND source='shopify'`;
   if(phase==='done'){await sql`UPDATE crh_connections SET last_success_at=now(),sync_phase='products' WHERE workspace_id=${workspaceId} AND source='shopify'`;return {status:'succeeded',recordsProcessed:count,ordersIncluded:connection.scopes.split(',').includes('read_orders')};}
   await new Promise(resolve=>setTimeout(resolve,600));
  }
  return {status:'partial',recordsProcessed:count,continueAvailable:true};
 }catch(error){const code=error instanceof Error&&/^SHOPIFY_[A-Z_]+$/.test(error.message)?error.message:'SHOPIFY_SYNC_FAILED';await sql`UPDATE crh_connections SET error_code=${code} WHERE workspace_id=${workspaceId} AND source='shopify'`;throw new Error(code);}
}
