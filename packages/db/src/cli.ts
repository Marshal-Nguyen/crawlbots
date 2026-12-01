import { migrateDatabase, getSql } from './postgres';
import { bootstrapAdmin } from './auth';
async function main() {
  const command = process.argv[2];
  if (command === 'migrate') { await migrateDatabase(); console.log('Database migration complete; no research data seeded.'); }
  else if (command === 'bootstrap') {
    const { CRH_BOOTSTRAP_EMAIL:email, CRH_BOOTSTRAP_PASSWORD:password, CRH_BOOTSTRAP_NAME:name } = process.env;
    if (!email || !password || !name) throw new Error('BOOTSTRAP_CONFIGURATION_REQUIRED');
    await bootstrapAdmin(email,name,password); console.log('Administrator created; credentials were not logged.');
  } else throw new Error('Use migrate or bootstrap');
}
main().catch((e) => { console.error(e instanceof Error && /^[A-Z_]+$/.test(e.message) ? e.message : 'DATABASE_COMMAND_FAILED');process.exitCode=1; }).finally(() => getSql().end());
