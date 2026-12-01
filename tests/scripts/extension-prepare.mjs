import {cpSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash,generateKeyPairSync} from 'node:crypto';
const directory='.test-artifacts/extension-build';cpSync('apps/extension/dist',directory,{recursive:true});
const keyPath='.test-artifacts/extension-public-key';
const key=existsSync(keyPath)?readFileSync(keyPath,'utf8'):generateKeyPairSync('rsa',{modulusLength:2048}).publicKey.export({type:'spki',format:'der'}).toString('base64');writeFileSync(keyPath,key);
const id=[...createHash('sha256').update(Buffer.from(key,'base64')).digest().subarray(0,16)].map(v=>String.fromCharCode(97+(v>>4),97+(v&15))).join('');
const manifest=JSON.parse(readFileSync(`${directory}/manifest.json`,'utf8'));manifest.key=key;manifest.host_permissions=['http://localhost:3533/*','https://fixture.example/*'];writeFileSync(`${directory}/manifest.json`,JSON.stringify(manifest,null,2));
const envPath='.test-artifacts/production.env';let env=readFileSync(envPath,'utf8').replace(/^ALLOWED_EXTENSION_IDS=.*\n?/m,'');env+=`\nALLOWED_EXTENSION_IDS=${id}\n`;writeFileSync(envPath,env,{mode:0o600});writeFileSync('.test-artifacts/extension-id',id);console.log('Isolated extension prepared with exact fixture/API grants; server allowlist updated.');
