import { revokeSession } from '@crh/db';
import { NextResponse } from 'next/server';
import { withApi, sessionToken } from '../../../../lib/auth';
export const POST=withApi(async(req)=>{await revokeSession(sessionToken(req));const response=NextResponse.json({success:true});response.cookies.set('crh_session','',{httpOnly:true,path:'/',maxAge:0});return response;},{workspace:false});
