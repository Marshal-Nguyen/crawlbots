import { authenticate, Principal } from '@crh/db';
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { apiError } from './api-error';

export const requestPrincipal = new AsyncLocalStorage<Principal>();
export function currentUser() { const user=requestPrincipal.getStore(); if(!user) throw new Error('UNAUTHENTICATED'); return user; }
export function sessionToken(req: Request) {
  const authorization=req.headers.get('authorization');
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7);
  return req.headers.get('cookie')?.split(';').map((part)=>part.trim()).find((part)=>part.startsWith('crh_session='))?.slice('crh_session='.length) || '';
}
function readActiveTunnelOrigin(): string | null {
  if (process.env.NODE_ENV === 'production') return null;
  for (const candidate of [
    resolve(process.cwd(), '.crh/tunnel-origin'),
    resolve(process.cwd(), '../../.crh/tunnel-origin'),
  ]) {
    try {
      if (!existsSync(candidate)) continue;
      const raw = readFileSync(candidate, 'utf8').trim();
      if (/^https:\/\/[a-z0-9.-]+$/i.test(raw)) return new URL(raw).origin;
    } catch {
      // Ignore unreadable tunnel marker
    }
  }
  return null;
}
export function allowedOrigin(req: Request) {
  const origin=req.headers.get('origin');
  const app=process.env.APP_BASE_URL;
  if (!app) return false;
  if (origin===new URL(app).origin) return true;
  if (origin) {
    const extra = (process.env.CRH_ADDITIONAL_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const item of extra) {
      try {
        if (origin === new URL(item).origin) return true;
      } catch {
        // Skip invalid origin entry
      }
    }
    const tunnelOrigin = readActiveTunnelOrigin();
    if (tunnelOrigin && origin === tunnelOrigin) return true;
  }
  if ((req.method==='OPTIONS'||req.headers.get('authorization')?.startsWith('Bearer ')) && origin) {
    return (process.env.ALLOWED_EXTENSION_IDS || '').split(',').filter(Boolean).some((id)=>origin===`chrome-extension://${id.trim()}`);
  }
  return false;
}
export function corsHeaders(req: Request): Record<string,string> {
  return allowedOrigin(req) && req.headers.get('origin') ? { 'Access-Control-Allow-Origin':req.headers.get('origin')!, 'Vary':'Origin', 'Access-Control-Allow-Headers':'Authorization,Content-Type', 'Access-Control-Allow-Methods':'GET,POST,PATCH,DELETE,OPTIONS' } : {};
}
export async function readJsonBody(req: Request, max=2*1024*1024) {
  const reader=req.body?.getReader(); if(!reader) return {};
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw new Error('BODY_TOO_LARGE');}chunks.push(value);}
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function withApi(handler: (req: Request, context?: any)=>Promise<Response>, options: { workspace?: boolean; admin?: boolean } = {workspace:true}) {
  return async (req: Request, context?: any) => {
    const headers=corsHeaders(req);
    try {
      const principal=await authenticate(sessionToken(req));
      if(!principal) return apiError('UNAUTHENTICATED','Vui lòng đăng nhập.',401);
      if(req.headers.get('authorization') && principal.sessionKind!=='extension') return apiError('INVALID_TOKEN_KIND','Token không hợp lệ.',401);
      const mutating=!['GET','HEAD'].includes(req.method);
      if(mutating && !allowedOrigin(req)) return apiError('ORIGIN_REJECTED','Nguồn yêu cầu không được phép.',403);
      let body:any = mutating ? await readJsonBody(req) : null;
      if(mutating && (!body || typeof body!=='object' || Array.isArray(body))) return apiError('INVALID_JSON','Nội dung yêu cầu phải là JSON object hợp lệ.',400);
      if(body && (body.isDemo===true || body.isDemoOrTemplate===true || body.dataMode==='demo' || body.dataMode==='company_account')) return apiError('INVALID_DATA_MODE','Không chấp nhận dữ liệu mẫu.',400);
      const url=new URL(req.url);
      if(options.workspace!==false){
        const workspaceId=mutating?body.workspaceId:url.searchParams.get('workspaceId');
        if(typeof workspaceId!=='string' || !workspaceId) return apiError('WORKSPACE_REQUIRED','Chọn workspace để tiếp tục.',400);
        const membership=principal.memberships.find((member)=>member.workspaceId===workspaceId);
        if(!membership) return apiError('FORBIDDEN','Bạn không có quyền truy cập workspace này.',403);
        if(mutating && (membership.role==='viewer'||principal.role==='viewer')) return apiError('READ_ONLY','Tài khoản chỉ có quyền xem.',403);
        if(options.admin && membership.role!=='admin') return apiError('ADMIN_REQUIRED','Cần quyền quản trị workspace.',403);
        if(!await dbRepository.getWorkspaceById(workspaceId)) return apiError('WORKSPACE_NOT_FOUND','Workspace không tồn tại.',404);
        if(body?.productId && !await dbRepository.getProductById(body.productId,workspaceId)) return apiError('PRODUCT_NOT_FOUND','Sản phẩm không thuộc workspace.',404);
        if(body?.storeId && !await dbRepository.getStoreById(body.storeId,workspaceId)) return apiError('STORE_NOT_FOUND','Store không thuộc workspace.',404);
      }
      if(body){body={...body,actor:principal.name,recordedBy:principal.name,assessedBy:principal.name,verifiedBy:principal.name,owner:principal.name,isDemo:false};req=new Request(req.url,{method:req.method,headers:req.headers,body:JSON.stringify(body)});}
      let result=await requestPrincipal.run(principal,()=>handler(req,context));
      if(result.status===500){
        console.error('[withApi] 500 response on', req.method, url.pathname);
        result=apiError('INTERNAL_ERROR','Không thể xử lý yêu cầu. Vui lòng thử lại.',result.status);
      }
      const response=new Response(result.body,{status:result.status,headers:result.headers});
      response.headers.set('Cache-Control','no-store');
      for(const [key,value] of Object.entries(headers)) response.headers.set(key,value);
      return response;
    } catch(error){
      const code=error instanceof Error?error.message:'';
      if (code !== 'BODY_TOO_LARGE' && !(error instanceof SyntaxError)) {
        console.error('[withApi] Unhandled error on', req.method, req.url, error);
      }
      return apiError(code==='BODY_TOO_LARGE'?'BODY_TOO_LARGE':error instanceof SyntaxError?'INVALID_JSON':'REQUEST_FAILED',code==='BODY_TOO_LARGE'?'Nội dung quá lớn.':error instanceof SyntaxError?'Dữ liệu JSON không hợp lệ.':'Không thể xử lý yêu cầu.',code==='BODY_TOO_LARGE'?413:error instanceof SyntaxError?400:503);
    }
  };
}
export function preflight(req:Request){ return allowedOrigin(req)?new NextResponse(null,{status:204,headers:corsHeaders(req)}):apiError('ORIGIN_REJECTED','Nguồn yêu cầu không được phép.',403); }
