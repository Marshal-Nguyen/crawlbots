import { login } from '@crh/db';
import { NextResponse } from 'next/server';
import { allowedOrigin, readJsonBody } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
export async function POST(req:Request){
  if(!allowedOrigin(req)) return apiError('ORIGIN_REJECTED','Nguồn yêu cầu không được phép.',403);
  try{
    const body=await readJsonBody(req,4096);
    if(typeof body.email!=='string'||body.email.length>254||typeof body.password!=='string'||body.password.length>256) return apiError('INVALID_CREDENTIALS','Email hoặc mật khẩu không đúng.',401);
    const token=await login(body.email,body.password);
    if(!token)return apiError('INVALID_CREDENTIALS','Email hoặc mật khẩu không đúng.',401);
    const response=NextResponse.json({success:true});
    const allowInsecureLanHttp = process.env.CRH_ALLOW_INSECURE_LAN_HTTP === '1';
    const isHttps =
      req.headers.get('x-forwarded-proto') === 'https' ||
      (process.env.NODE_ENV === 'production' && !allowInsecureLanHttp);
    response.cookies.set('crh_session',token,{httpOnly:true,secure:isHttps,sameSite:'lax',path:'/',maxAge:12*3600});
    response.headers.set('Cache-Control','no-store');return response;
  }catch(e){return apiError(e instanceof Error&&e.message==='RATE_LIMITED'?'RATE_LIMITED':'LOGIN_FAILED','Không thể đăng nhập. Vui lòng thử lại sau.',e instanceof Error&&e.message==='RATE_LIMITED'?429:503);}
}
