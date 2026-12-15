import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import { isSafeExternalUrl } from '@crh/extraction';
import { AdSchema, DataMode, JobState, NicheTrendIntelSchema, ProductSchema, ResearchWorkflowState, ShopifyDetectionStatus, StoreSchema, getMarketInfo } from '@crh/shared';
import { OCCASION_LABELS, type OccasionId } from '@crh/analysis';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';
import { cleanHost, deriveStoreName } from '../../../../lib/niche-discovery';
import { candidateToAdInput, type DiscoveredAdCandidate } from '../../../../lib/ad-library-collector';
import type { DiscoveredTrendProduct } from '../../../../lib/trend-product-hunter';

const STRICT_PUBLIC_HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function safeSliceUtf(raw: string, maxLen: number): string {
  const sliced = raw.slice(0, maxLen);
  return sliced.isWellFormed() ? sliced : sliced.toWellFormed().replace(/\uFFFD/g, '').trim();
}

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
    const rawTrendProducts: DiscoveredTrendProduct[] = Array.isArray(body.products) ? body.products : [];
    const autoCrawl = body.autoCrawl !== false;
    const saveAsNiche = body.saveAsNiche !== false;
    const rawOccasionId = typeof body.occasionId === 'string' ? body.occasionId.trim() : '';
    const occasionId: OccasionId | undefined =
      rawOccasionId && Object.prototype.hasOwnProperty.call(OCCASION_LABELS, rawOccasionId)
        ? (rawOccasionId as OccasionId)
        : undefined;
    const explicitProductNiche =
      typeof body.productNiche === 'string' && body.productNiche.trim() ? body.productNiche.trim().slice(0, 120) : undefined;

    if (!nicheName && !occasionId) return apiError('VALIDATION_ERROR', 'Tên ngách không được để trống.', 400);
    if (!(await dbRepository.getWorkspaceById(workspaceId))) {
      return apiError('WORKSPACE_NOT_FOUND', 'Workspace không tồn tại.', 404);
    }

    const user = currentUser();
    // Global admin ONLY may mutate the company-wide collection allowlist (never workspace-scoped admin)
    const isGlobalAdmin = user.role === 'admin';
    const warnings: string[] = [];

    // 1. Save or update custom Niche ONLY when saveAsNiche is true (occasion hunts opt out so Radar customNiches stays clean)
    const parsedTrendIntel = body.trendIntel !== undefined ? NicheTrendIntelSchema.safeParse(body.trendIntel) : null;
    if (parsedTrendIntel && !parsedTrendIntel.success) {
      warnings.push('Bỏ qua dữ liệu tóm tắt Google Trends không đúng định dạng.');
    }
    const niche = saveAsNiche
      ? await dbRepository.createNiche({
          workspaceId,
          name: nicheName || OCCASION_LABELS[occasionId!],
          description: typeof body.description === 'string' ? body.description.trim().slice(0, 400) : undefined,
          keywords: keywords.length ? keywords : [nicheName || OCCASION_LABELS[occasionId!]],
          targetMarkets: [market],
          trendIntel: parsedTrendIntel?.success ? parsedTrendIntel.data : undefined,
        })
      : null;
    const assignedNicheLabel = niche?.name || explicitProductNiche;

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
      // Store bare hostnames cleanly (worker normalizes www. automatically) to avoid halving the 200-host cap.
      const toAdd = validStores.map((s) => s.domain);
      const union = Array.from(new Set([...currentHosts, ...toAdd]));
      const merged = union.slice(0, 200);
      if (union.length > 200) {
        const dropped = union.slice(200);
        warnings.push(`Danh sách tên miền cấp phép toàn hệ thống đã chạm giới hạn 200 (${dropped.length} domain mới chưa được thêm: ${dropped.slice(0, 3).join(', ')}).`);
      }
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
    const existingActiveStoreJobDomains = new Set(
      (await dbRepository.getJobs(workspaceId))
        .filter((j) => j.kind === 'store_check' && (j.state === JobState.QUEUED || j.state === JobState.RUNNING || j.state === JobState.RETRY_SCHEDULED))
        .map((j) => j.domain.toLowerCase().replace(/^www\./, ''))
    );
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
          niche: assignedNicheLabel,
          currency,
          targetMarkets: [market],
          shopifyStatus: s.isShopify ? ShopifyDetectionStatus.CONFIRMED : ShopifyDetectionStatus.UNKNOWN,
          shopifyConfidence: s.isShopify ? 0.95 : 0,
          shopifyEvidence: [s.isShopify ? 'Xác nhận Shopify qua Niche Hunter' : 'Phát hiện qua Niche Hunter'],
          tags: [market, ...(assignedNicheLabel ? [assignedNicheLabel] : []), ...(occasionId ? [OCCASION_LABELS[occasionId]] : [])],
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
      } else if (!record.niche && assignedNicheLabel) {
        const updated = await dbRepository.updateStore(record.id, { niche: assignedNicheLabel });
        if (updated) {
          record = updated;
          updatedStores.push(updated);
        }
      }
      storeIdByDomain.set(s.domain, record.id);

      // A store the team archived stays archived: rediscovery must not quietly put it back on the crawl list.
      if (autoCrawl && !record.isArchived) {
        if (!collectionEnabled) {
          continue;
        }
        if (!allowedHosts.has(s.domain)) {
          skippedNotAllowed++;
          continue;
        }
        if (existingActiveStoreJobDomains.has(s.domain)) {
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
          existingActiveStoreJobDomains.add(s.domain);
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

    // 4. Save selected Product-First Trending Products in a single batched DB transaction
    let savedProducts: Awaited<ReturnType<typeof dbRepository.getProducts>> = [];
    let failedProductsCount = 0;
    for (const existingSt of existingStores) {
      const bare = existingSt.domain.toLowerCase().replace(/^www\./, '');
      if (bare && !storeIdByDomain.has(bare)) {
        storeIdByDomain.set(bare, existingSt.id);
      }
    }

    const sortedTrendCandidates = [...rawTrendProducts]
      .slice(0, 40)
      .sort((a, b) => (Number(b?.trendScore) || 0) - (Number(a?.trendScore) || 0));

    const validProductBatch: Parameters<typeof dbRepository.upsertTrendProductsBatch>[1] = [];
    for (const tp of sortedTrendCandidates) {
      if (!tp || typeof tp !== 'object') {
        failedProductsCount++;
        continue;
      }
      const rawUrl = String(tp.url || '').trim();
      const rawTitle = String(tp.title || '').trim();
      if (!rawTitle || !/^https?:\/\//i.test(rawUrl) || !isSafeExternalUrl(rawUrl).safe) {
        failedProductsCount++;
        continue;
      }

      const reasonText = typeof tp.reasonVi === 'string' ? tp.reasonVi.trim() : String(tp.reasonVi ?? '').trim();
      const badgeList = Array.isArray(tp.badges)
        ? tp.badges.map((b: unknown) => String(b || '').trim()).filter(Boolean)
        : [];
      const prodCurrency = String(tp.currency || currency).toUpperCase();
      const salePrice =
        typeof tp.salePrice === 'number' && Number.isFinite(tp.salePrice) && tp.salePrice >= 0 ? tp.salePrice : null;
      const originalPrice =
        typeof tp.originalPrice === 'number' && Number.isFinite(tp.originalPrice) && tp.originalPrice >= 0
          ? tp.originalPrice
          : null;
      const imageUrl =
        typeof tp.imageUrl === 'string' && /^https?:\/\//i.test(tp.imageUrl) && isSafeExternalUrl(tp.imageUrl).safe
          ? tp.imageUrl
          : undefined;
      const prodDomain = (() => {
        try {
          return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
        } catch {
          return String(tp.domain || '').toLowerCase().replace(/^www\./, '');
        }
      })();
      const linkedStoreId = prodDomain ? storeIdByDomain.get(prodDomain) : undefined;
      // Position in our own trendScore sort: kept as a note, never stored as a trending rank (TR).
      const huntPosition = validProductBatch.length + 1;

      let completeness = 35;
      if (salePrice !== null) completeness += 20;
      if (imageUrl) completeness += 15;
      if (typeof tp.reviewCount === 'number' && tp.reviewCount > 0) completeness += 15;
      if (tp.category) completeness += 10;

      const parsedProd = ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse({
        workspaceId,
        storeId: linkedStoreId,
        storeName: safeSliceUtf(String(tp.storeName || prodDomain || 'Trend Discovery'), 120),
        title: safeSliceUtf(rawTitle, 240),
        description: safeSliceUtf(
          [reasonText, badgeList.length ? `Tín hiệu: ${badgeList.join(', ')}` : ''].filter(Boolean).join(' · '),
          800
        ),
        niche: assignedNicheLabel,
        occasions: occasionId ? [occasionId] : undefined,
        category: safeSliceUtf(String(tp.category || 'General'), 100),
        brand: tp.brand ? safeSliceUtf(String(tp.brand), 100) : undefined,
        url: rawUrl,
        canonicalUrl: rawUrl,
        imageUrl,
        additionalImages: [],
        market,
        currency: prodCurrency,
        originalPrice,
        salePrice,
        reviewCount: typeof tp.reviewCount === 'number' && tp.reviewCount >= 0 ? Math.round(tp.reviewCount) : 0,
        reviewRating: typeof tp.rating === 'number' && tp.rating >= 0 && tp.rating <= 5 ? tp.rating : 0,
        trendingRank: null,
        salesRank: null,
        variants: [],
        observations: [],
        completenessScore: Math.min(95, completeness),
        workflowState: ResearchWorkflowState.DISCOVERED,
        isDemo: false,
        dataMode: DataMode.OBSERVED,
      });

      if (!parsedProd.success) {
        failedProductsCount++;
        continue;
      }

      const platformSlug = String(tp.sourcePlatform || 'web').replace(/[^a-z0-9_-]/gi, '').slice(0, 32) || 'web';
      validProductBatch.push({
        product: parsedProd.data,
        trendingRank: null,
        rankSource: `trend_hunter:${platformSlug}`,
        notes: reasonText ? `Trend Hunter #${huntPosition} theo điểm xu hướng (${safeSliceUtf(reasonText, 160)})` : `Trend Hunter #${huntPosition} theo điểm xu hướng`,
      });
    }

    if (failedProductsCount > 0) {
      warnings.push(`${failedProductsCount} sản phẩm trend không đủ URL hợp lệ nên đã được bỏ qua.`);
    }
    if (validProductBatch.length > 0) {
      try {
        savedProducts = await dbRepository.upsertTrendProductsBatch(
          workspaceId,
          validProductBatch,
          user.name || 'Trend Hunter'
        );
      } catch (prodErr) {
        console.error('[api/niches/ingest] upsertTrendProductsBatch failed:', prodErr);
        warnings.push(
          `Không thể lưu lô ${validProductBatch.length} sản phẩm trend vào cơ sở dữ liệu (${prodErr instanceof Error ? prodErr.message : 'DB_ERROR'}).`
        );
      }
    }

    // 5. Save discovered Ads in a single batched DB transaction with SSRF URL hygiene
    let savedAdsCount = 0;
    let failedAdsCount = 0;
    const validAdsBatch: Parameters<typeof dbRepository.upsertObservedAdsBatch>[0] = [];
    for (const adCandidate of rawAds.slice(0, 20)) {
      if (!adCandidate || typeof adCandidate !== 'object') {
        failedAdsCount++;
        continue;
      }
      if (!adCandidate.sourceUrl || !isSafeExternalUrl(String(adCandidate.sourceUrl)).safe) {
        failedAdsCount++;
        continue;
      }
      const safeLanding =
        adCandidate.landingUrl && isSafeExternalUrl(String(adCandidate.landingUrl)).safe
          ? adCandidate.landingUrl
          : undefined;
      const safeMedia =
        adCandidate.creativeMediaUrl &&
        /^https?:\/\//i.test(String(adCandidate.creativeMediaUrl)) &&
        isSafeExternalUrl(String(adCandidate.creativeMediaUrl)).safe
          ? adCandidate.creativeMediaUrl
          : undefined;

      const adHost = safeLanding ? cleanHost(safeLanding) : null;
      const storeId = adHost ? storeIdByDomain.get(adHost) : undefined;
      const rawInput = candidateToAdInput(
        { ...adCandidate, landingUrl: safeLanding, creativeMediaUrl: safeMedia },
        { workspaceId, storeId }
      );
      const parsedAd = AdSchema.omit({ id: true, createdAt: true, updatedAt: true }).safeParse(rawInput);
      if (!parsedAd.success) {
        failedAdsCount++;
        continue;
      }
      validAdsBatch.push(parsedAd.data);
    }
    if (validAdsBatch.length > 0) {
      try {
        const batchRes = await dbRepository.upsertObservedAdsBatch(validAdsBatch, user.name || 'Niche Hunter');
        savedAdsCount = batchRes.ads.length;
        try {
          await dbRepository.relinkAdsToProducts(workspaceId, user.name || 'Niche Hunter');
        } catch (relinkErr) {
          console.error('[api/niches/ingest] relinkAdsToProducts failed:', relinkErr);
          warnings.push('Đã lưu quảng cáo nhưng bước tự động liên kết với sản phẩm tạm thời gặp lỗi — có thể bấm "Liên kết lại Ads" trong tab Quảng cáo.');
        }
      } catch (adErr) {
        console.error('[api/niches/ingest] upsertObservedAdsBatch failed:', adErr);
        warnings.push(`Lưu ${validAdsBatch.length} mẫu quảng cáo vào CSDL thất bại (các ngách/store/SP khác đã được lưu).`);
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
          occasionId: occasionId || undefined,
          createdStores,
          updatedStores,
          enqueuedJobs,
          savedProducts,
          savedProductsCount: savedProducts.length,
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
