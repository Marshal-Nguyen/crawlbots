import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { isSafeExternalUrl } from '@crh/extraction';
import { AdSchema, JobState, ShopifyDetectionStatus, StoreSchema, getMarketInfo } from '@crh/shared';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { cleanHost, deriveStoreName } from '../../../../lib/niche-discovery';
import { candidateToAdInput, type DiscoveredAdCandidate } from '../../../../lib/ad-library-collector';

const STRICT_PUBLIC_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

/**
 * 1-Click Niche Ingest:
 * Creates/updates a custom Niche, auto-allowlists selected store domains (ONLY if global admin),
 * creates/updates Store records tagged with the Niche, saves discovered Ads, and enqueues
 * full store_check crawl jobs so the worker immediately pulls products + R / TR.
 */
async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const nicheName = String(body.nicheName || '').trim();
    const market = String(body.market || 'US').toUpperCase();
    const keywords: string[] = Array.isArray(body.keywords)
      ? body.keywords.map((k: unknown) => String(k).trim()).filter(Boolean)
      : typeof body.keywords === 'string'
        ? body.keywords.split(/[,;\n]+/).map((s: string) => s.trim()).filter(Boolean)
        : [];
    const rawStores: Array<{ domain?: string; url?: string; storeName?: string; name?: string; isShopify?: boolean }> = Array.isArray(body.stores)
      ? body.stores
      : [];
    const rawAds: DiscoveredAdCandidate[] = Array.isArray(body.ads) ? body.ads : [];
    const autoCrawl = body.autoCrawl !== false;

    if (!nicheName) return apiError('VALIDATION_ERROR', 'Tên ngách không được để trống.', 400);
    if (!(await dbRepository.getWorkspaceById(workspaceId))) {
      return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    }

    const user = currentUser();
    // Global admin ONLY may mutate the company-wide collection allowlist (never workspace-scoped admin)
    const isGlobalAdmin = user.role === 'admin';
    const warnings: string[] = [];

    // 1. Save or update custom Niche
    const niche = await dbRepository.createNiche({
      workspaceId,
      name: nicheName,
      description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : undefined,
      keywords: keywords.length ? keywords : [nicheName],
      targetMarkets: [market],
    });

    // 2. Validate, deduplicate, and SSRF-check store domains
    const dedupedStores = new Map<string, { domain: string; storeName: string; isShopify: boolean }>();
    for (const s of rawStores) {
      const domain = cleanHost(s?.domain || s?.url || '');
      if (!domain || !STRICT_PUBLIC_HOST.test(domain)) continue;
      if (!isSafeExternalUrl(`https://${domain}`).safe) continue;
      if (!dedupedStores.has(domain)) {
        const label = (s?.storeName || s?.name || '').trim();
        dedupedStores.set(domain, {
          domain,
          storeName: label || deriveStoreName(domain),
          isShopify: !!s?.isShopify,
        });
      }
    }
    const validStores = [...dedupedStores.values()];

    if (isGlobalAdmin && validStores.length > 0) {
      const currentHosts = await dbRepository.getCollectionHosts();
      const toAdd = validStores.flatMap((s) => [s.domain, `www.${s.domain}`]);
      const merged = Array.from(new Set([...currentHosts, ...toAdd])).slice(0, 200);
      await dbRepository.setCollectionHosts(merged);
    }

    // Hoist allowlist lookup once outside the store loop
    const envHosts = (process.env.CRH_ALLOWED_COLLECTION_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase().replace(/^www\./, ''))
      .filter(Boolean);
    const dbHosts = (await dbRepository.getCollectionHosts()).map((h) => h.trim().toLowerCase().replace(/^www\./, ''));
    const allowedHosts = new Set([...envHosts, ...dbHosts]);
    const collectionEnabled = process.env.CRH_COLLECTION_ENABLED === 'true';

    // 3. Create or reuse Store records & enqueue crawl jobs
    const existingStores = await dbRepository.getStores(workspaceId);
    const currency = getMarketInfo(market)?.defaultCurrency || 'USD';
    const createdStores = [];
    const updatedStores = [];
    const enqueuedJobs = [];
    const storeIdByDomain = new Map<string, string>();
    let skippedNotAllowed = 0;

    for (const s of validStores) {
      let record = existingStores.find((st) => st.domain.toLowerCase().replace(/^www\./, '') === s.domain);
      if (!record) {
        const parsedStore = StoreSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({
          workspaceId,
          name: s.storeName,
          domain: s.domain,
          url: `https://${s.domain}`,
          niche: niche.name,
          currency,
          targetMarkets: [market],
          shopifyStatus: s.isShopify ? ShopifyDetectionStatus.CONFIRMED : ShopifyDetectionStatus.UNKNOWN,
          shopifyConfidence: s.isShopify ? 0.95 : 0,
          shopifyEvidence: [s.isShopify ? 'Xác nhận Shopify qua Niche Hunter' : 'Phát hiện qua Niche Hunter'],
          tags: [market, niche.name],
          isArchived: false,
          isOwnStore: false,
        });
        if (!parsedStore.success) {
          warnings.push(`Bỏ qua store không hợp lệ (${s.domain}).`);
          continue;
        }
        record = await dbRepository.createStore(parsedStore.data);
        existingStores.push(record);
        createdStores.push(record);
      } else if (!record.niche) {
        const updated = await dbRepository.updateStore(record.id, { niche: niche.name });
        if (updated) {
          record = updated;
          updatedStores.push(updated);
        }
      }
      storeIdByDomain.set(s.domain, record.id);

      if (autoCrawl) {
        if (!collectionEnabled) {
          continue;
        }
        if (!allowedHosts.has(s.domain)) {
          skippedNotAllowed++;
          continue;
        }
        try {
          const job = await dbRepository.createJob({
            workspaceId,
            targetUrl: record.url,
            domain: s.domain,
            kind: 'store_check',
            market,
            state: JobState.QUEUED,
            priority: 1,
            attemptCount: 0,
            maxAttempts: 3,
            isDemo: false,
            storeId: record.id,
          });
          enqueuedJobs.push(job);
        } catch (jobErr) {
          console.error('[api/niches/ingest] enqueue job failed:', s.domain, jobErr);
          warnings.push(`Không thể xếp crawl cho ${s.domain}: ${jobErr instanceof Error ? jobErr.message : 'QUEUE_ERROR'}.`);
        }
      }
    }

    if (autoCrawl && validStores.length > 0 && !collectionEnabled) {
      warnings.push('Thu thập tự động đang tắt trên máy chủ (CRH_COLLECTION_ENABLED) — đã lưu Ngách & Store nhưng chưa chạy Worker crawl.');
    } else if (skippedNotAllowed > 0) {
      warnings.push(`${skippedNotAllowed} domain chưa được quản trị viên toàn hệ thống cấp phép thu thập nên chưa tự chạy crawl.`);
    }

    // 4. Save discovered Ads linked to stores where domain matches (isolated per ad so 1 bad row never breaks ingest)
    let savedAdsCount = 0;
    let failedAdsCount = 0;
    for (const adCandidate of rawAds.slice(0, 20)) {
      const adHost = adCandidate.landingUrl ? cleanHost(adCandidate.landingUrl) : null;
      const storeId = adHost ? storeIdByDomain.get(adHost) : undefined;
      const rawInput = candidateToAdInput(adCandidate, { workspaceId, storeId });
      const parsedAd = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(rawInput);
      if (!parsedAd.success) {
        failedAdsCount++;
        continue;
      }
      try {
        await dbRepository.upsertObservedAd(parsedAd.data, user.name || 'Niche Hunter');
        savedAdsCount++;
      } catch (adErr) {
        failedAdsCount++;
        console.error('[api/niches/ingest] upsertObservedAd failed:', adErr);
      }
    }
    if (failedAdsCount > 0) {
      warnings.push(`${failedAdsCount} mẫu quảng cáo không đủ dữ liệu hợp lệ nên đã được bỏ qua.`);
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          niche,
          createdStores,
          updatedStores,
          enqueuedJobs,
          savedAdsCount,
          warnings,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error('[api/niches/ingest] error:', err);
    return apiError(
      'NICHE_INGEST_ERROR',
      err instanceof Error ? err.message : 'Không thể lưu ngách và bắt đầu crawl.',
      500
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
