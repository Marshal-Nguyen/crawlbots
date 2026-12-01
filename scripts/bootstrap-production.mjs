import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const values=Object.fromEntries(readFileSync('.crh/bootstrap.env','utf8').trim().split('\n').map(line=>{const at=line.indexOf('=');return [line.slice(0,at),line.slice(at+1)];}));
const result=spawnSync('docker',['compose','--env-file','.env.production','run','--rm','-e','CRH_BOOTSTRAP_EMAIL','-e','CRH_BOOTSTRAP_PASSWORD','-e','CRH_BOOTSTRAP_NAME','worker','node','packages/db/node_modules/tsx/dist/cli.mjs','packages/db/src/cli.ts','bootstrap'],{env:{...process.env,...values},stdio:'inherit'});
process.exit(result.status??1);
