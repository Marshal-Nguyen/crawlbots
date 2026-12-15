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
    const validAds = [];

    for (const candidate of result.candidates) {
      const rawInput = candidateToAdInput(candidate, { workspaceId, storeId, productId });
      const parsed = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(rawInput);
      if (!parsed.success) continue;
      validAds.push(parsed.data);
    }

    let created = 0;
    let updated = 0;
    let savedAds: Awaited<ReturnType<typeof dbRepository.getAds>> = [];

    if (validAds.length > 0) {
      const batchRes = await dbRepository.upsertObservedAdsBatch(validAds, actor);
      created = batchRes.created;
      updated = batchRes.updated;
      savedAds = batchRes.ads;
      try {
        const relinked = await dbRepository.relinkAdsToProducts(workspaceId, actor);
        if (relinked.linkedProducts > 0 || relinked.linkedStores > 0) {
          const savedIds = new Set(savedAds.map((a) => a.id));
          const freshAds = await dbRepository.getAds(workspaceId);
          savedAds = freshAds.filter((a) => savedIds.has(a.id));
        }
      } catch (relinkErr) {
        console.error('[api/ads/discover] relinkAdsToProducts failed:', relinkErr);
      }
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
