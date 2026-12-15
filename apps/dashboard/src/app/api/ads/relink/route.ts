import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    if (!workspaceId) return apiError('VALIDATION_ERROR', 'Thiếu workspaceId.', 400);
    const actor = currentUser()?.name || 'Researcher';
    const summary = await dbRepository.relinkAdsToProducts(workspaceId, actor);
    const ads = await dbRepository.getAds(workspaceId);
    return NextResponse.json({
      success: true,
      data: {
        ...summary,
        ads,
      },
    });
  } catch (err) {
    return apiError(
      'AD_RELINK_ERROR',
      err instanceof Error ? err.message : 'Không thể tự động liên kết quảng cáo với sản phẩm.',
      500
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
