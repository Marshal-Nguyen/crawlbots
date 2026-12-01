import { authenticate } from '@crh/db';
import { NextResponse } from 'next/server';
import { sessionToken, corsHeaders, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
export async function GET(req:Request){try{const user=await authenticate(sessionToken(req));return user?NextResponse.json({success:true,data:user},{headers:{...corsHeaders(req),'Cache-Control':'no-store'}}):apiError('UNAUTHENTICATED','Vui lòng đăng nhập.',401);}catch{return apiError('DATABASE_UNAVAILABLE','Dịch vụ chưa sẵn sàng.',503);}}
export const OPTIONS=preflight;
