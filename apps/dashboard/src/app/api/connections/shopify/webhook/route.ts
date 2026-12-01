import { createHmac,timingSafeEqual } from 'node:crypto';
import { getSql } from '@crh/db';
import { validShop } from '../../../../../lib/shopify';
import { apiError } from '../../../../../lib/api-error';
export async function POST(req:Request){
 const secret=process.env.SHOPIFY_WEBHOOK_SECRET||process.env.SHOPIFY_API_SECRET;
 if(!secret)return apiError('WEBHOOK_NOT_CONFIGURED','Webhook chưa được cấu hình.',503);
 const reader=req.body?.getReader();if(!reader)return apiError('INVALID_BODY','Nội dung không hợp lệ.',400);
 const chunks:Uint8Array[]=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>1024*1024){await reader.cancel();return apiError('BODY_TOO_LARGE','Nội dung quá lớn.',413);}chunks.push(value);}
 const bytes=Buffer.concat(chunks),signature=Buffer.from(req.headers.get('x-shopify-hmac-sha256')||'','base64'),expected=createHmac('sha256',secret).update(bytes).digest();
 if(signature.length!==expected.length||!timingSafeEqual(signature,expected))return apiError('INVALID_SIGNATURE','Chữ ký không hợp lệ.',401);
 const shop=req.headers.get('x-shopify-shop-domain')||'',delivery=req.headers.get('x-shopify-webhook-id')||'',topic=req.headers.get('x-shopify-topic')||'';
 if(!validShop(shop)||!/^[a-zA-Z0-9-]{8,128}$/.test(delivery))return apiError('INVALID_WEBHOOK','Thông tin webhook không hợp lệ.',400);
 try{
  await getSql().begin(async(tx)=>{
   const first=await tx`INSERT INTO crh_webhooks(source,delivery_id) VALUES ('shopify',${delivery}) ON CONFLICT DO NOTHING RETURNING delivery_id`;
   if(!first.length)return;
   if(topic==='app/uninstalled')await tx`DELETE FROM crh_connections WHERE source='shopify' AND account=${shop}`;
   else await tx`UPDATE crh_connections SET error_code='SYNC_REQUIRED',sync_cursor=null,sync_phase='products' WHERE source='shopify' AND account=${shop}`;
  });return Response.json({success:true});
 }catch{return apiError('WEBHOOK_STORAGE_FAILED','Không thể lưu webhook. Hãy gửi lại.',503);}
}
