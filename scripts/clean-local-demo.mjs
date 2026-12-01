import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,chmodSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
const filename=resolve(process.argv[2]||'.crh/local.sqlite');
if(!existsSync(filename)){console.log('No local database found; nothing changed.');process.exit(0);}
const database=new DatabaseSync(filename);
const backupDirectory=resolve(dirname(filename),'backups');mkdirSync(backupDirectory,{recursive:true,mode:0o700});
const backup=resolve(backupDirectory,`before-demo-removal-${new Date().toISOString().replace(/[:.]/g,'-')}.sqlite`);
database.prepare('VACUUM INTO ?').run(backup);chmodSync(backup,0o600);
database.exec('BEGIN IMMEDIATE');
try{
 const row=database.prepare('SELECT payload FROM repository_state WHERE id=1').get();
 const state=JSON.parse(row.payload),removed={};
 const isSample=entry=>entry.isDemo===true||entry.dataMode==='demo'||/^[psj][0-9a-f]{7}-[0-9a-f-]+$/i.test(entry.id||'')||/^[ae]([123])\1{6}-\1{4}-\1{4}-\1{4}-\1{12}$/.test(entry.id||'');
 const keep=(kind,predicate)=>{const before=state[kind]||[];state[kind]=before.filter(predicate);removed[kind]=before.length-state[kind].length;};
 for(const kind of ['products','stores','ads','experiments','jobs'])keep(kind,entry=>!isSample(entry));
 const products=new Set(state.products.map(p=>p.id)),stores=new Set(state.stores.map(s=>s.id));
 for(const kind of ['scorecards','costScenarios'])keep(kind,entry=>!isSample(entry)&&products.has(entry.productId));
 for(const product of state.products){if(product.storeId&&!stores.has(product.storeId)){delete product.storeId;delete product.storeName;}product.observations=(product.observations||[]).filter(entry=>!isSample(entry));}
 for(const entry of [...state.ads,...state.experiments]){if(entry.productId&&!products.has(entry.productId))delete entry.productId;if(entry.storeId&&!stores.has(entry.storeId))delete entry.storeId;}
 const used=new Set(['products','stores','ads','experiments','jobs','scorecards','costScenarios'].flatMap(kind=>state[kind].map(entry=>entry.workspaceId)));
 keep('workspaces',workspace=>!/^[w][0-9a-f]{7}-/.test(workspace.id)||used.has(workspace.id));
 for(const workspace of state.workspaces){if(/^w[0-9a-f]{7}-/.test(workspace.id)){workspace.name=`Nghiên cứu ${workspace.targetMarket}`;workspace.objective='';workspace.industry='General E-commerce';workspace.tags=[];delete workspace.leadOwner;}}
 keep('users',entry=>!['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333'].includes(entry.id));
 const retained=new Set(['products','stores','ads','experiments','jobs','workspaces'].flatMap(kind=>state[kind].map(entry=>entry.id)));
 keep('auditEvents',entry=>entry.entityId&&retained.has(entry.entityId)&&entry.action!=='BOOTSTRAP_WORKSPACE');
 state.adVerificationHistory={};state.domainLastAccess={};state.workerHeartbeatAt=null;
 database.prepare('UPDATE repository_state SET payload=? WHERE id=1').run(JSON.stringify(state));database.exec('COMMIT');
 console.log(JSON.stringify({backup,removed,userEnteredProductsRetained:state.products.length}));
}catch(error){database.exec('ROLLBACK');throw error;}finally{database.close();}
