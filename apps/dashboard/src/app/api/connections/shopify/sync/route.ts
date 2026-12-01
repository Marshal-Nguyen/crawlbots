import { randomUUID } from 'node:crypto';
import { getSql } from '@crh/db';
import { withApi } from '../../../../../lib/auth';
import { syncShopify } from '../../../../../lib/shopify';
import { apiError } from '../../../../../lib/api-error';
export const POST=withApi(async(req)=>{
 const {workspaceId}=await req.json(),sql=getSql(),token=randomUUID(),key=`sync-lock/shopify/${workspaceId}`;
 const lock=await sql`INSERT INTO crh_runtime(key,value) VALUES (${key},jsonb_build_object('token',${token}::text,'expiresAt',now()+interval '3 minutes')) ON CONFLICT(key) DO UPDATE SET value=excluded.value WHERE (crh_runtime.value->>'expiresAt')::timestamptz<now() RETURNING key`;
 if(!lock.length)return apiError('SYNC_RUNNING','Một lần đồng bộ đang chạy. Vui lòng chờ.',409);
 try{return Response.json({success:true,data:await syncShopify(workspaceId)});}catch(e){return apiError(e instanceof Error?e.message:'SHOPIFY_SYNC_FAILED','Chưa thể đồng bộ. Kiểm tra quyền truy cập hoặc thử lại sau; dữ liệu cũ được giữ nguyên.',503);}finally{await sql`DELETE FROM crh_runtime WHERE key=${key} AND value->>'token'=${token}`;}
},{workspace:true,admin:true});
