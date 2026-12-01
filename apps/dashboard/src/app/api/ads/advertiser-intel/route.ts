import { NextResponse } from 'next/server';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { resolveWorkspaceIntegrationKey } from '../../../../lib/integration-keys';
import { analyzeGoogleAdvertiserIntel } from '../../../../lib/google-advertiser-intel';

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const query = String(body.query || body.domain || body.advertiserId || '').trim();
    const country = String(body.country || 'US').trim().toUpperCase();

    if (!workspaceId) {
      return apiError('VALIDATION_ERROR', 'Thiếu workspaceId.', 400);
    }
    if (!query || query.length < 3) {
      return apiError(
        'VALIDATION_ERROR',
        'Hãy nhập tên miền website (vd: pawsionate.com) hoặc mã nhà quảng cáo Google (AR...).',
        400
      );
    }

    const geminiApiKey = await resolveWorkspaceIntegrationKey(workspaceId, 'GEMINI_API_KEY');
    const dossier = await analyzeGoogleAdvertiserIntel({
      query,
      country,
      geminiApiKey,
    });

    return NextResponse.json({
      success: true,
      data: dossier,
    });
  } catch (err) {
    return apiError(
      'ADVERTISER_INTEL_ERROR',
      err instanceof Error ? err.message : 'Không thể phân tích hồ sơ nhà quảng cáo lúc này.',
      502
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
