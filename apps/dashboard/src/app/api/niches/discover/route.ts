import { NextResponse } from 'next/server';
import { getSql } from '@crh/db';
import { withApi, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { decryptAdToken } from '../../../../lib/ad-platforms';
import { resolveWorkspaceIntegrationKey } from '../../../../lib/integration-keys';
import { discoverNicheLandscape } from '../../../../lib/niche-discovery';

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const keyword = String(body.keyword || '').trim();
    const keywords: string[] = Array.isArray(body.keywords)
      ? body.keywords.map((s: unknown) => String(s).trim()).filter(Boolean)
      : typeof body.keywords === 'string'
        ? body.keywords.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean)
        : [];
    const matchMode = body.matchMode === 'exact' ? 'exact' : 'broad';
    const country = String(body.country || 'US').toUpperCase();
    const scanMetaAds = body.scanMetaAds !== false;
    const scanTrendProducts = body.scanTrendProducts !== false;
    const seedUrls: string[] = Array.isArray(body.seedUrls)
      ? body.seedUrls.map((s: unknown) => String(s).trim()).filter(Boolean)
      : typeof body.seedUrls === 'string'
        ? body.seedUrls.split(/[\s,;\n]+/).map((s: string) => s.trim()).filter(Boolean)
        : [];

    if (!keyword || keyword.length < 2) {
      return apiError('VALIDATION_ERROR', 'Nhập tên ngách hoặc từ khóa nghiên cứu (>= 2 ký tự).', 400);
    }

    let metaAccessToken: string | null = await resolveWorkspaceIntegrationKey(
      workspaceId,
      'META_AD_LIBRARY_ACCESS_TOKEN'
    );
    if (!metaAccessToken && scanMetaAds && workspaceId) {
      try {
        const [conn] = await getSql()`SELECT encrypted_token FROM crh_connections WHERE workspace_id=${workspaceId} AND source='meta_ads'`;
        if (conn?.encrypted_token) metaAccessToken = decryptAdToken(conn.encrypted_token);
      } catch {
        // Optional connected Meta token; fall back gracefully
      }
    }

    const [serperApiKey, tavilyApiKey, geminiApiKey, etsyApiKey, serpApiKey, apifyApiToken] = await Promise.all([
      resolveWorkspaceIntegrationKey(workspaceId, 'SERPER_API_KEY'),
      resolveWorkspaceIntegrationKey(workspaceId, 'TAVILY_API_KEY'),
      resolveWorkspaceIntegrationKey(workspaceId, 'GEMINI_API_KEY'),
      resolveWorkspaceIntegrationKey(workspaceId, 'ETSY_API_KEY'),
      resolveWorkspaceIntegrationKey(workspaceId, 'SERPAPI_API_KEY'),
      resolveWorkspaceIntegrationKey(workspaceId, 'APIFY_API_TOKEN'),
    ]);

    const result = await discoverNicheLandscape({
      keyword,
      keywords,
      matchMode,
      country,
      seedUrls,
      scanMetaAds,
      scanTrendProducts,
      metaAccessToken,
      serperApiKey,
      tavilyApiKey,
      geminiApiKey,
      etsyApiKey,
      serpApiKey,
      apifyApiToken,
    });

    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return apiError(
      'NICHE_DISCOVERY_ERROR',
      err instanceof Error ? err.message : 'Không thể quét dữ liệu khám phá ngách.',
      500
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
