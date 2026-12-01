import { dbRepository,getSql } from '@crh/db';
import { withApi } from '../../../lib/auth';
export const GET=withApi(async()=>{await getSql()`SELECT 1`;return Response.json({success:true,data:{database:'connected',worker:await dbRepository.getWorkerHealth(),collectorEnabled:process.env.CRH_COLLECTION_ENABLED==='true'}});});
