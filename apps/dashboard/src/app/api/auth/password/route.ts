import { changePassword } from '@crh/db';
import { NextResponse } from 'next/server';
import { withApi, currentUser, sessionToken } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

export const POST = withApi(async (req) => {
  const body = await req.json();
  if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string' || body.newPassword.length < 12 || body.newPassword.length > 256) {
    return apiError('INVALID_PASSWORD', 'Mật khẩu mới cần từ 12 đến 256 ký tự.', 400);
  }
  try {
    await changePassword(currentUser().id, body.currentPassword, body.newPassword, sessionToken(req));
  } catch (e) {
    if (e instanceof Error && e.message === 'INVALID_PASSWORD') return apiError('INVALID_PASSWORD', 'Mật khẩu hiện tại không đúng.', 400);
    throw e;
  }
  return NextResponse.json({ success: true });
}, { workspace: false });
