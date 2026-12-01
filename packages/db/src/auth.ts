import { randomBytes, randomUUID, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getSql } from './postgres';

const scrypt = promisify(scryptCallback) as unknown as (password:string,salt:string,length:number,options:object)=>Promise<Buffer>;
const authLoad=globalThis as unknown as {crhPasswordChecks?:number};
const digest = (token: string) => createHash('sha256').update(token).digest('hex');
export type Role = 'admin' | 'researcher' | 'viewer';
export interface Principal { id: string; email: string; name: string; role: Role; sessionKind: 'browser' | 'extension'; memberships: { workspaceId: string; role: Role }[]; }
export async function hashPassword(password: string) {
  if (password.length < 12 || password.length > 256) throw new Error('PASSWORD_LENGTH');
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
  return `scrypt$${salt}$${key.toString('hex')}`;
}
async function verifyPassword(password: string, hash: string) {
  const [,salt,expected] = hash.split('$');
  if (!salt || !expected || expected.length !== 128) return false;
  const key = await scrypt(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }) as Buffer;
  return timingSafeEqual(Buffer.from(expected, 'hex'), key);
}
export async function bootstrapAdmin(email: string, name: string, password: string) {
  const sql = getSql();
  const passwordHash = await hashPassword(password);
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219003)`;
    if ((await tx`SELECT id FROM crh_users LIMIT 1`).length) throw new Error('BOOTSTRAP_ALREADY_COMPLETED');
    const id = randomUUID();
    await tx`INSERT INTO crh_users(id,email,name,password_hash,role) VALUES (${id},${email.trim().toLowerCase()},${name},${passwordHash},'admin')`;
    return id;
  });
}
export async function login(email: string, password: string) {
  const sql = getSql();
  const key = digest(email.trim().toLowerCase());
  const attempts = await sql`INSERT INTO crh_login_attempts(key,attempts,window_start) VALUES (${key},1,now()) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN crh_login_attempts.window_start < now()-interval '15 minutes' THEN 1 ELSE crh_login_attempts.attempts+1 END, window_start=CASE WHEN crh_login_attempts.window_start < now()-interval '15 minutes' THEN now() ELSE crh_login_attempts.window_start END RETURNING attempts`;
  if (attempts[0].attempts > 10) throw new Error('RATE_LIMITED');
  const [user] = await sql`SELECT * FROM crh_users WHERE email=${email.trim().toLowerCase()} AND disabled=false`;
  // A fixed-cost dummy derivation avoids a cheap account-existence timing oracle.
  if((authLoad.crhPasswordChecks||0)>=4)throw new Error('RATE_LIMITED');
  authLoad.crhPasswordChecks=(authLoad.crhPasswordChecks||0)+1;
  let valid=false;
  try{valid=user ? await verifyPassword(password,user.password_hash) : (await scrypt(password,'unregistered-account',64,{N:32768,maxmem:64*1024*1024}),false);}finally{authLoad.crhPasswordChecks!--;}
  if (!valid) return null;
  await sql`DELETE FROM crh_login_attempts WHERE key=${key}`;
  return createSession(user.id, 'browser');
}
export async function createSession(userId: string, kind: 'browser' | 'extension') {
  const token = randomBytes(32).toString('base64url');
  const hours = kind === 'browser' ? 12 : 24;
  await getSql()`INSERT INTO crh_sessions(token_hash,user_id,kind,expires_at) VALUES (${digest(token)},${userId},${kind},now()+${hours}*interval '1 hour')`;
  return token;
}
export async function revokeSession(token: string) { await getSql()`DELETE FROM crh_sessions WHERE token_hash=${digest(token)}`; }
export async function authenticate(token: string): Promise<Principal | null> {
  if (token.length < 32 || token.length > 128) return null;
  const sql = getSql();
  const [user] = await sql`SELECT u.id,u.email,u.name,u.role,s.kind FROM crh_sessions s JOIN crh_users u ON u.id=s.user_id WHERE s.token_hash=${digest(token)} AND s.expires_at>now() AND u.disabled=false`;
  if (!user) return null;
  const members = await sql`SELECT workspace_id,role FROM crh_members WHERE user_id=${user.id}`;
  return { id:user.id,email:user.email,name:user.name,role:user.role,sessionKind:user.kind,memberships:members.map((m) => ({workspaceId:m.workspace_id,role:m.role})) };
}
export async function createWorkspaceForUser(user: Principal, data: Record<string, unknown>) {
  if (user.role === 'viewer') throw new Error('FORBIDDEN');
  const id = randomUUID(), now = new Date().toISOString();
  const workspace = { ...data, id, createdAt:now, updatedAt:now };
  await getSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219002)`;
    await tx`INSERT INTO crh_records(kind,id,workspace_id,payload) VALUES ('workspaces',${id},${id},${tx.json(workspace)})`;
    await tx`INSERT INTO crh_members(workspace_id,user_id,role) VALUES (${id},${user.id},'admin')`;
  });
  return workspace;
}
export async function addUserToWorkspace(workspaceId: string, email: string, name: string, password: string, role: Role) {
  const hash = await hashPassword(password);
  await getSql().begin(async (tx) => {
    const existing = await tx`SELECT id FROM crh_users WHERE email=${email.trim().toLowerCase()}`;
    const id = existing[0]?.id || randomUUID();
    if (!existing.length) await tx`INSERT INTO crh_users(id,email,name,password_hash,role) VALUES (${id},${email.trim().toLowerCase()},${name},${hash},${role})`;
    await tx`INSERT INTO crh_members(workspace_id,user_id,role) VALUES (${workspaceId},${id},${role}) ON CONFLICT(workspace_id,user_id) DO UPDATE SET role=excluded.role`;
  });
}
/** Removes access to one workspace. The last admin cannot be removed, so a workspace is never left unmanaged. */
export async function removeUserFromWorkspace(workspaceId: string, userId: string) {
  await getSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219004)`;
    const [target] = await tx`SELECT role FROM crh_members WHERE workspace_id=${workspaceId} AND user_id=${userId}`;
    if (!target) throw new Error('MEMBER_NOT_FOUND');
    if (target.role === 'admin') {
      const [{ count }] = await tx`SELECT count(*)::int AS count FROM crh_members WHERE workspace_id=${workspaceId} AND role='admin'`;
      if (count <= 1) throw new Error('LAST_ADMIN');
    }
    await tx`DELETE FROM crh_members WHERE workspace_id=${workspaceId} AND user_id=${userId}`;
    // A person with no workspace left should not keep a live session or extension token.
    const [{ remaining }] = await tx`SELECT count(*)::int AS remaining FROM crh_members WHERE user_id=${userId}`;
    if (remaining === 0) await tx`DELETE FROM crh_sessions WHERE user_id=${userId}`;
  });
}
/** Self-service password change; signs out every other session of that user. */
export async function changePassword(userId: string, currentPassword: string, newPassword: string, keepToken: string) {
  const sql = getSql();
  const [user] = await sql`SELECT password_hash FROM crh_users WHERE id=${userId} AND disabled=false`;
  if (!user || !(await verifyPassword(currentPassword, user.password_hash))) throw new Error('INVALID_PASSWORD');
  const hash = await hashPassword(newPassword);
  await sql.begin(async (tx) => {
    await tx`UPDATE crh_users SET password_hash=${hash} WHERE id=${userId}`;
    await tx`DELETE FROM crh_sessions WHERE user_id=${userId} AND token_hash<>${digest(keepToken)}`;
  });
}
