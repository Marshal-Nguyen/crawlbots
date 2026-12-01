import { createSession, getSql } from '@crh/db';
import { NextResponse } from 'next/server';
import { withApi, currentUser } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
export const POST=withApi(async()=>{const user=currentUser();if(user.sessionKind!=='browser')return apiError('BROWSER_REQUIRED','Tạo token từ phiên đăng nhập web.',403);const token=await createSession(user.id,'extension');return NextResponse.json({success:true,data:{token,expiresInHours:24}});},{workspace:false});

export const DELETE=withApi(async()=>{await getSql()`DELETE FROM crh_sessions WHERE user_id=${currentUser().id} AND kind='extension'`;return NextResponse.json({success:true});},{workspace:false});
