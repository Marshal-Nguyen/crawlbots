import { getSql } from '@crh/db';
export async function GET(){try{const rows=await getSql()`SELECT version FROM crh_migrations WHERE version >= 4`;if(!rows.length)throw new Error('MIGRATION_REQUIRED');return Response.json({status:'ready'},{headers:{'Cache-Control':'no-store'}});}catch{return Response.json({status:'unavailable'},{status:503});}}
