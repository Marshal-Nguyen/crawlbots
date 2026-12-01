import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
const key=Buffer.from(readFileSync(process.env.CRH_BACKUP_KEY_FILE||'.crh/backup.key','utf8').trim(),'hex');
if(key.length!==32)throw new Error('A 32-byte hexadecimal backup key is required.');
const command=['compose','--env-file',process.env.CRH_COMPOSE_ENV_FILE||'.env.production',...(process.env.CRH_COMPOSE_FILE?['-f',process.env.CRH_COMPOSE_FILE]:[]),...(process.env.CRH_COMPOSE_PROJECT?['-p',process.env.CRH_COMPOSE_PROJECT]:[]),'exec','-T','postgres'];
const magic=Buffer.from('CRH_BACKUP_V1\n');
if(process.argv[2]==='restore'){
 const [file,target]=process.argv.slice(3);if(!file||!/^crh_restore_[a-z0-9_]+$/.test(target||''))throw new Error('Use restore FILE crh_restore_NAME. Restore always creates a separate new database.');
 const payload=readFileSync(file);if(!payload.subarray(0,magic.length).equals(magic))throw new Error('Unsupported backup format.');
 const nonce=payload.subarray(magic.length,magic.length+12),tag=payload.subarray(-16),encrypted=payload.subarray(magic.length+12,-16),decipher=createDecipheriv('aes-256-gcm',key,nonce);decipher.setAuthTag(tag);const plain=Buffer.concat([decipher.update(encrypted),decipher.final()]);
 execFileSync('docker',[...command,'sh','-ec','createdb -U "$POSTGRES_USER" "$1"','restore',target],{stdio:['ignore','pipe','pipe']});
 execFileSync('docker',[...command,'sh','-ec','pg_restore --no-owner -U "$POSTGRES_USER" -d "$1"','restore',target],{input:plain,maxBuffer:128*1024*1024});
 console.log('Backup authenticated and restored to a separate database. Switch DATABASE_URL only after verification.');
}else{
 const plain=execFileSync('docker',[...command,'sh','-ec','pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"'],{maxBuffer:128*1024*1024});
 const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce),encrypted=Buffer.concat([cipher.update(plain),cipher.final()]);
 mkdirSync('.crh/backups',{recursive:true,mode:0o700});const file=resolve('.crh/backups',`postgres-${new Date().toISOString().replace(/[:.]/g,'-')}.crhenc`);
 writeFileSync(file,Buffer.concat([magic,nonce,encrypted,cipher.getAuthTag()]),{mode:0o600,flag:'wx'});console.log(`Encrypted backup created: ${file}`);
}
