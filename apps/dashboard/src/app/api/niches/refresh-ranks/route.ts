import { lookup } from 'node:dns/promises';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import {
  isPathAllowedByRobots,
  isPrivateOrInternalIp,
  isSafeExternalUrl,
  parseShopifyCollectionsJson,
  parseShopifyProductsJson,
  pickShopifyRankCollections,
} from '@crh/extraction';
import { canonicalProductKey, classifyProductNiche } from '@crh/analysis';
import { withApi, currentUser, preflight } from '../../../../lib/auth';
import { apiError } from '../../../../lib/api-error';

const MAX_RESPONSE_BYTES = 2_000_000;

async function isDnsSafeHost(hostname: string): Promise<boolean> {
  const clean = hostname.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean || isPrivateOrInternalIp(clean)) return false;
  try {
    const records = await lookup(clean, { all: true });
    return records.length > 0 && records.every((r) => !isPrivateOrInternalIp(r.address));
  } catch {
    return false;
  }
}

async function readBoundedText(res: Response): Promise<string | null> {
  const cl = Number(res.headers.get('content-length') || 0);
  if (Number.isFinite(cl) && cl > MAX_RESPONSE_BYTES) return null;
  const reader = res.body?.getReader();
  if (!reader) return res.text().catch(() => null);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch {
    return null;
  }
}

interface SafeFetchOutcome {
  ok: boolean;
  status: number;
  finalUrl: string;
  text: string | null;
  error?: 'unsafe' | 'not_allowed' | 'timeout' | 'rate_limited' | 'http_error';
}

async function safeFetchWithAllowlist(
  url: string,
  accept: string,
  allowedBareHosts: Set<string>,
  timeoutMs = 5500
): Promise<SafeFetchOutcome> {
  let current = url;
  for (let hop = 0; hop <= 2; hop++) {
    if (!isSafeExternalUrl(current).safe) return { ok: false, status: 0, finalUrl: current, text: null, error: 'unsafe' };
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return { ok: false, status: 0, finalUrl: current, text: null, error: 'unsafe' };
    }
    const bare = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (!allowedBareHosts.has(bare)) {
      return { ok: false, status: 0, finalUrl: current, text: null, error: 'not_allowed' };
    }
    if (!(await isDnsSafeHost(parsed.hostname))) {
      return { ok: false, status: 0, finalUrl: current, text: null, error: 'unsafe' };
    }
    const res = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { Accept: accept, 'User-Agent': 'CommerceResearchHub/1.0' },
    }).catch(() => null);
    if (!res) return { ok: false, status: 0, finalUrl: current, text: null, error: 'timeout' };
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) return { ok: false, status: res.status, finalUrl: current, text: null, error: 'http_error' };
      try {
        current = new URL(loc, current).toString();
      } catch {
        return { ok: false, status: res.status, finalUrl: current, text: null, error: 'unsafe' };
      }
      continue;
    }
    if (res.status === 429) return { ok: false, status: 429, finalUrl: current, text: null, error: 'rate_limited' };
    if (!res.ok) return { ok: false, status: res.status, finalUrl: current, text: null, error: 'http_error' };
    const text = await readBoundedText(res);
    return { ok: text !== null, status: res.status, finalUrl: current, text };
  }
  return { ok: false, status: 0, finalUrl: current, text: null, error: 'http_error' };
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await worker(items[idx]!);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Lightweight Rank Pulse:
 * Refreshes ONLY dynamic Shopify Best-Sellers (`R`) & Trending/Viral (`TR`) collections
 * for ALL active allowlisted stores in the workspace (or selected niche), respecting
 * DNS SSRF checks, allowlist across redirects, and RFC 9309 fail-closed robots.txt.
 */
async function POSTHandler(req: Request) {
  try {
    const body = await req.json();
    const workspaceId = String(body.workspaceId || '').trim();
    const nicheName = typeof body.nicheName === 'string' && body.nicheName !== 'ALL' ? body.nicheName.trim() : '';
    const storeIds: string[] = Array.isArray(body.storeIds) ? body.storeIds.map(String) : [];

    if (!workspaceId) return apiError('WORKSPACE_REQUIRED', 'Chọn workspace để tiếp tục.', 400);
    if (process.env.CRH_COLLECTION_ENABLED !== 'true') {
      return apiError('COLLECTION_DISABLED', 'Thu thập tự động đang tắt trên máy chủ (CRH_COLLECTION_ENABLED).', 409);
    }

    const user = currentUser();
    const envHosts = (process.env.CRH_ALLOWED_COLLECTION_HOSTS || '')
      .split(',')
      .map((h) => h.trim().toLowerCase().replace(/^www\./, ''))
      .filter(Boolean);
    const dbHosts = (await dbRepository.getCollectionHosts()).map((h) => h.trim().toLowerCase().replace(/^www\./, ''));
    const allowedBareHosts = new Set([...envHosts, ...dbHosts]);

    const [allStores, allProducts, customNiches] = await Promise.all([
      dbRepository.getStores(workspaceId),
      dbRepository.getProducts(workspaceId),
      dbRepository.getNiches(workspaceId),
    ]);
    const activeStores = allStores.filter((s) => !s.isArchived && !s.isDemo);
    const storeById = new Map(activeStores.map((s) => [s.id, s]));

    // When filtering by nicheName, match BOTH store.niche AND any store owning products classified in that niche
    const storeIdsInNiche = new Set<string>();
    if (nicheName) {
      const lowerNiche = nicheName.toLowerCase();
      for (const s of activeStores) {
        if ((s.niche || '').trim().toLowerCase() === lowerNiche) storeIdsInNiche.add(s.id);
      }
      for (const p of allProducts) {
        if (!p.storeId) continue;
        const st = storeById.get(p.storeId);
        if (classifyProductNiche(p, st, customNiches).toLowerCase() === lowerNiche) {
          storeIdsInNiche.add(p.storeId);
        }
      }
    }

    const targetStores = activeStores
      .filter((s) => {
        if (storeIds.length > 0) return storeIds.includes(s.id);
        if (nicheName) return storeIdsInNiche.has(s.id);
        return true;
      })
      .filter((s) => allowedBareHosts.has(s.domain.toLowerCase().replace(/^www\./, '')));

    if (targetStores.length === 0) {
      return NextResponse.json({
        success: true,
        data: { storesRefreshed: 0, storesWithRanks: 0, storesFailed: 0, productsUpdated: 0, rCount: 0, trCount: 0, details: [] },
      });
    }

    const productByKey = new Map<string, (typeof allProducts)[number]>();
    for (const p of allProducts) {
      const k = canonicalProductKey(p.url);
      if (k) productByKey.set(k, p);
    }

    const nowIso = new Date().toISOString();

    const perStoreResults = await mapWithConcurrency(targetStores, 4, async (store) => {
      let origin = store.url.replace(/\/+$/, '');
      if (!isSafeExternalUrl(origin).safe) {
        return { storeName: store.name, domain: store.domain, status: 'blocked' as const, rHandle: null, trHandle: null, batch: [], rCount: 0, trCount: 0 };
      }

      // RFC 9309 fail-closed robots.txt check: 200 -> enforce rules; 404/410 -> allow; 429/5xx/timeout -> skip store safely
      const robotsRes = await safeFetchWithAllowlist(`${origin}/robots.txt`, 'text/plain', allowedBareHosts, 4000);
      if (!robotsRes.ok && robotsRes.status !== 404 && robotsRes.status !== 410) {
        return {
          storeName: store.name,
          domain: store.domain,
          status: (robotsRes.error === 'rate_limited' ? 'rate_limited' : 'robots_unavailable') as 'rate_limited' | 'robots_unavailable',
          rHandle: null,
          trHandle: null,
          batch: [],
          rCount: 0,
          trCount: 0,
        };
      }
      // Follow post-redirect origin (e.g. bare domain -> www.domain)
      try {
        origin = new URL(robotsRes.finalUrl).origin;
      } catch {
        // keep original origin
      }
      const robotsTxt = robotsRes.ok ? robotsRes.text : null;
      const canFetchPath = (path: string) => !robotsTxt || isPathAllowedByRobots(robotsTxt, path, 'CommerceResearchHub');

      let bsHandles = ['best-sellers', 'best-selling', 'bestsellers', 'top-sellers'];
      let trHandles = ['trending', 'trending-now', 'viral', 'tiktok-viral', 'hot', 'new-arrivals', '2026-trending'];

      if (canFetchPath('/collections.json?limit=250')) {
        const colRes = await safeFetchWithAllowlist(`${origin}/collections.json?limit=250`, 'application/json', allowedBareHosts, 4500);
        if (colRes.error === 'rate_limited') {
          return { storeName: store.name, domain: store.domain, status: 'rate_limited' as const, rHandle: null, trHandle: null, batch: [], rCount: 0, trCount: 0 };
        }
        if (colRes.ok && colRes.text) {
          try {
            const picked = pickShopifyRankCollections(parseShopifyCollectionsJson(JSON.parse(colRes.text)));
            if (picked.bestSellerHandles.length) bsHandles = Array.from(new Set([...picked.bestSellerHandles.slice(0, 4), ...bsHandles]));
            if (picked.trendingHandles.length) trHandles = Array.from(new Set([...picked.trendingHandles.slice(0, 4), ...trHandles]));
          } catch {
            // Non-JSON /collections.json — continue with default handles
          }
        }
      }

      const rByProductId = new Map<string, { rank: number; source: string; handle: string }>();
      let matchedRHandle: string | null = null;
      let rateLimited = false;
      const rCandidates = [
        ...bsHandles.slice(0, 4).map((h) => ({
          path: `/collections/${encodeURIComponent(h)}/products.json?limit=250&page=1`,
          handle: h,
          source: `shopify_collection:${h}`,
        })),
        {
          path: '/collections/all/products.json?sort_by=best-selling&limit=250&page=1',
          handle: 'all:best-selling',
          source: 'shopify_best_selling',
        },
      ];
      for (const cand of rCandidates) {
        if (!canFetchPath(cand.path)) continue;
        let res = await safeFetchWithAllowlist(`${origin}${cand.path}`, 'application/json', allowedBareHosts, 5500);
        // Large POD stores exceed 2 MB at limit=250; retry with limit=60 to still capture Top 50 R cleanly
        if (!res.ok && res.status === 200 && res.text === null && cand.path.includes('limit=250')) {
          const smallerPath = cand.path.replace('limit=250', 'limit=60');
          if (canFetchPath(smallerPath)) {
            res = await safeFetchWithAllowlist(`${origin}${smallerPath}`, 'application/json', allowedBareHosts, 5500);
          }
        }
        if (res.error === 'rate_limited') {
          rateLimited = true;
          break;
        }
        if (!res.ok || !res.text) continue;
        let parsed: ReturnType<typeof parseShopifyProductsJson> = [];
        try {
          parsed = parseShopifyProductsJson(JSON.parse(res.text), new URL(res.finalUrl).origin);
        } catch {
          continue;
        }
        if (parsed.length === 0) continue;
        matchedRHandle = cand.handle;
        parsed.forEach((item, idx) => {
          const k = canonicalProductKey(item.url);
          const prod = k ? productByKey.get(k) : undefined;
          if (prod && !rByProductId.has(prod.id)) {
            rByProductId.set(prod.id, { rank: idx + 1, source: cand.source, handle: cand.handle });
          }
        });
        break;
      }

      const trByProductId = new Map<string, { rank: number; source: string; handle: string }>();
      let matchedTrHandle: string | null = null;
      if (!rateLimited) {
        for (const h of trHandles.filter((x) => x !== matchedRHandle).slice(0, 4)) {
          const path = `/collections/${encodeURIComponent(h)}/products.json?limit=250&page=1`;
          if (!canFetchPath(path)) continue;
          let res = await safeFetchWithAllowlist(`${origin}${path}`, 'application/json', allowedBareHosts, 5500);
          if (!res.ok && res.status === 200 && res.text === null) {
            const smallerPath = path.replace('limit=250', 'limit=60');
            if (canFetchPath(smallerPath)) {
              res = await safeFetchWithAllowlist(`${origin}${smallerPath}`, 'application/json', allowedBareHosts, 5500);
            }
          }
          if (res.error === 'rate_limited') {
            rateLimited = true;
            break;
          }
          if (!res.ok || !res.text) continue;
          let parsed: ReturnType<typeof parseShopifyProductsJson> = [];
          try {
            parsed = parseShopifyProductsJson(JSON.parse(res.text), new URL(res.finalUrl).origin);
          } catch {
            continue;
          }
          if (parsed.length === 0) continue;
          matchedTrHandle = h;
          parsed.forEach((item, idx) => {
            const k = canonicalProductKey(item.url);
            const prod = k ? productByKey.get(k) : undefined;
            if (prod && !trByProductId.has(prod.id)) {
              trByProductId.set(prod.id, { rank: idx + 1, source: `shopify_collection:${h}`, handle: h });
            }
          });
          break;
        }
      }

      const touchedIds = new Set([...rByProductId.keys(), ...trByProductId.keys()]);
      const batch: Array<{ productId: string; snapshots: any[] }> = [];
      let storeR = 0;
      let storeTR = 0;
      for (const pid of touchedIds) {
        const rInfo = rByProductId.get(pid);
        const trInfo = trByProductId.get(pid);
        const rankSource = rInfo?.source || trInfo?.source || 'shopify_rank_pulse';
        batch.push({
          productId: pid,
          snapshots: [
            {
              observedAt: nowIso,
              salesRank: rInfo ? rInfo.rank : undefined,
              trendingRank: trInfo ? trInfo.rank : undefined,
              rankScope: 'shop',
              rankSource,
              notes: `Rank Pulse (${[rInfo ? `R#${rInfo.rank} [${rInfo.handle}]` : '', trInfo ? `TR#${trInfo.rank} [${trInfo.handle}]` : ''].filter(Boolean).join(' · ')})`,
              dataMode: 'observed',
            },
          ],
        });
        if (rInfo) storeR++;
        if (trInfo) storeTR++;
      }

      return {
        storeName: store.name,
        domain: store.domain,
        status: (rateLimited ? 'rate_limited' : batch.length > 0 ? 'ok' : 'no_public_collection') as 'ok' | 'no_public_collection' | 'rate_limited',
        rHandle: matchedRHandle,
        trHandle: matchedTrHandle,
        batch,
        rCount: storeR,
        trCount: storeTR,
      };
    });

    const batchItems = perStoreResults.flatMap((r) => r.batch);
    const rCount = perStoreResults.reduce((acc, r) => acc + r.rCount, 0);
    const trCount = perStoreResults.reduce((acc, r) => acc + r.trCount, 0);
    const storesWithRanks = perStoreResults.filter((r) => r.batch.length > 0).length;
    const storesFailed = perStoreResults.filter((r) => ['rate_limited', 'robots_unavailable', 'blocked'].includes(r.status)).length;
    const details = perStoreResults.map((r) => ({
      storeName: r.storeName,
      domain: r.domain,
      status: r.status,
      rHandle: r.rHandle,
      trHandle: r.trHandle,
      updated: r.batch.length,
    }));

    const { updatedCount: productsUpdated } = batchItems.length
      ? await dbRepository.recordRankSnapshotsBatch(batchItems, workspaceId, user.name || 'Rank Pulse')
      : { updatedCount: 0 };

    return NextResponse.json({
      success: true,
      data: {
        storesRefreshed: details.length,
        storesWithRanks,
        storesFailed,
        productsUpdated,
        rCount,
        trCount,
        details,
      },
    });
  } catch (err) {
    console.error('[api/niches/refresh-ranks] error:', err);
    return apiError(
      'RANK_PULSE_ERROR',
      err instanceof Error ? err.message : 'Không thể chụp lại Rank R/TR.',
      500
    );
  }
}

export const POST = withApi(POSTHandler, { workspace: true });
export const OPTIONS = preflight;
