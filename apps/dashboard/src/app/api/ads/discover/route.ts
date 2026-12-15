import { NextResponse } from 'next/server';
import { dbRepository, getSql } from '@crh/db';
import { AdSchema } from '@crh/shared';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { decryptAdToken } from '../../../../lib/ad-platforms';
import { resolveWorkspaceIntegrationKey } from '../../../../lib/integration-keys';
import { candidateToAdInput, discoverCompetitorAds } from '../../../../lib/ad-library-collector';

async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const query = String(body.query || '').trim();
    const platform = body.platform === 'google' ? 'google' : 'meta';
    const country = String(body.country || 'VN').toUpperCase();
    const storeId = body.storeId ? String(body.storeId) : undefined;
    const productId = body.productId ? String(body.productId) : undefined;
    const limit = Number(body.limit) || 12;

    if (!workspaceId) return apiError('VALIDATION_ERROR', 'Thiếu workspaceId.', 400);
    if (!query || query.length < 2) {
      return apiError('VALIDATION_ERROR', 'Nhập tên thương hiệu, domain hoặc từ khóa sản phẩm (>= 2 ký tự).', 400);
    }

    // Reuse workspace's UI-saved Meta Ad Library token, Apify token, or connected Meta Ads token if present
    let [metaAccessToken, apifyApiToken] = await Promise.all([
      platform === 'meta'
        ? resolveWorkspaceIntegrationKey(workspaceId, 'META_AD_LIBRARY_ACCESS_TOKEN')
        : Promise.resolve(null),
      platform === 'meta'
        ? resolveWorkspaceIntegrationKey(workspaceId, 'APIFY_API_TOKEN')
        : Promise.resolve(null),
    ]);
    if (!metaAccessToken && platform === 'meta') {
      try {
        const [conn] = await getSql()`SELECT encrypted_token FROM crh_connections WHERE workspace_id=${workspaceId} AND source='meta_ads'`;
        if (conn?.encrypted_token) {
          metaAccessToken = decryptAdToken(conn.encrypted_token);
        }
      } catch {
        // Fallback cleanly to Apify or public Playwright collector
      }
    }

    const result = await discoverCompetitorAds({
      query,
      platform,
      country,
      limit,
      metaAccessToken,
      apifyApiToken,
    });

    const actor = currentUser()?.name || 'Ad Discovery Collector';
    let created = 0;
    let updated = 0;
    const savedAds = [];

    for (const candidate of result.candidates) {
      const rawInput = candidateToAdInput(candidate, { workspaceId, storeId, productId });
      const parsed = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(rawInput);
      if (!parsed.success) continue;
      const upserted = await dbRepository.upsertObservedAd(parsed.data, actor);
      if (upserted.created) created++;
      else updated++;
      savedAds.push(upserted.ad);
    }

    if (savedAds.length > 0) {
      await dbRepository.relinkAdsToProducts(workspaceId, actor).catch(() => null);
    }

    return NextResponse.json({
      success: true,
      data: {
        source: result.source,
        blocked: result.blocked,
        fallbackUrl: result.fallbackUrl,
        message: result.message,
        discovered: result.candidates.length,
        created,
        updated,
        ads: savedAds,
      },
    });
  } catch (err) {
    return apiError(
      'AD_DISCOVERY_ERROR',
      err instanceof Error ? err.message : 'Không thể quét quảng cáo đối thủ.',
      500
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
