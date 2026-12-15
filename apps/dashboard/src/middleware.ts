import { NextRequest, NextResponse } from 'next/server';
export function middleware(request:NextRequest){
  const nonce=btoa(crypto.randomUUID());
  const policy=`default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${process.env.NODE_ENV==='development'?" 'unsafe-eval'":''}; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`;
  const headers=new Headers(request.headers);headers.set('x-nonce',nonce);headers.set('Content-Security-Policy',policy);
  const response=NextResponse.next({request:{headers}});
  response.headers.set('Content-Security-Policy',policy);response.headers.set('X-Content-Type-Options','nosniff');response.headers.set('Referrer-Policy','strict-origin-when-cross-origin');response.headers.set('X-Frame-Options','DENY');response.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  const origin=request.headers.get('origin');
  if(origin&&(process.env.ALLOWED_EXTENSION_IDS||'').split(',').some(id=>origin===`chrome-extension://${id.trim()}`)){response.headers.set('Access-Control-Allow-Origin',origin);response.headers.set('Vary','Origin');}
  if(process.env.NODE_ENV==='production' && process.env.CRH_ALLOW_INSECURE_LAN_HTTP!=='1')response.headers.set('Strict-Transport-Security','max-age=31536000; includeSubDomains');
  return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico).*)']};
