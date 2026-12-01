import { NextResponse } from 'next/server';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import {
  disconnectAdPlatform,
  getAdConnections,
  verifyAndSaveAdConnection,
  type ManagedAdSource,
} from '../../../../lib/ad-platforms';

function parseSource(raw: unknown): ManagedAdSource | null {
  if (raw === 'meta_ads' || raw === 'meta') return 'meta_ads';
  if (raw === 'tiktok_ads' || raw === 'tiktok') return 'tiktok_ads';
  return null;
}

export const GET = withApi(
  async (req) => {
    const workspaceId = new URL(req.url).searchParams.get('workspaceId') || '';
    if (!workspaceId) return apiError('VALIDATION_ERROR', 'Thiếu workspaceId.', 400);
    const data = await getAdConnections(workspaceId);
    return NextResponse.json({ success: true, data });
  },
  { workspace: true }
);

export const POST = withApi(
  async (req) => {
    try {
      const body = await req.json();
      const source = parseSource(body.source || body.platform);
      if (!source) return apiError('VALIDATION_ERROR', 'Nền tảng không hợp lệ (chỉ hỗ trợ meta_ads hoặc tiktok_ads).', 400);
      const result = await verifyAndSaveAdConnection({
        workspaceId: String(body.workspaceId || ''),
        source,
        accountId: String(body.accountId || ''),
        accessToken: String(body.accessToken || ''),
      });
      return NextResponse.json({ success: true, data: result });
    } catch (err) {
      return apiError('AD_CONNECTION_ERROR', err instanceof Error ? err.message : 'Không thể xác minh tài khoản quảng cáo.', 400);
    }
  },
  { workspace: true, admin: true }
);

export const DELETE = withApi(
  async (req) => {
    const body = await req.json();
    const source = parseSource(body.source || body.platform);
    if (!source) return apiError('VALIDATION_ERROR', 'Nền tảng không hợp lệ.', 400);
    await disconnectAdPlatform(String(body.workspaceId || ''), source);
    return NextResponse.json({ success: true });
  },
  { workspace: true, admin: true }
);

export const OPTIONS = preflight;
