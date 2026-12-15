import { lookup } from 'node:dns/promises';
import { NextResponse } from 'next/server';
import { dbRepository } from '@crh/db';
import {
  buildStoreRankSnapshots,
  discoverShopifyRankLists,
  isPathAllowedByRobots,
  isPrivateOrInternalIp,
  isSafeExternalUrl,
  parseShopifyCollectionsJson,
  parseShopifyProductsJson,
  type RankFetchStatus,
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

      const readJson = async (path: string): Promise<{ status: RankFetchStatus; text: string | null; finalUrl: string }> => {
        if (!canFetchPath(path)) return { status: 'error', text: null, finalUrl: origin };
        const res = await safeFetchWithAllowlist(`${origin}${path}`, 'application/json', allowedBareHosts, 5500);
        if (res.error === 'rate_limited') return { status: 'rate_limited', text: null, finalUrl: res.finalUrl };
        if (res.status === 404) return { status: 'not_found', text: null, finalUrl: res.finalUrl };
        if (!res.ok || !res.text) return { status: 'error', text: null, finalUrl: res.finalUrl };
        return { status: 'ok', text: res.text, finalUrl: res.finalUrl };
      };
      const ranks = await discoverShopifyRankLists({
        fetchCollectionsIndex: async () => {
          const res = await readJson('/collections.json?limit=250');
          if (res.status !== 'ok' || !res.text) return { status: res.status, collections: [] };
          try {
            return { status: 'ok' as const, collections: parseShopifyCollectionsJson(JSON.parse(res.text)) };
          } catch {
            return { status: 'error' as const, collections: [] };
          }
        },
        fetchCollection: async (handle) => {
          // Large POD stores exceed 2 MB at limit=250; retry with limit=60 to still read the top of the list.
          for (const limit of [250, 60]) {
            const res = await readJson(`/collections/${encodeURIComponent(handle)}/products.json?limit=${limit}&page=1`);
            if (res.status === 'error' && limit === 250) continue;
            if (res.status !== 'ok' || !res.text) return { status: res.status, items: [], complete: res.status === 'not_found' };
            try {
              const items = parseShopifyProductsJson(JSON.parse(res.text), new URL(res.finalUrl).origin);
              return { status: 'ok' as const, items, complete: items.length < limit };
            } catch {
              return { status: 'error' as const, items: [], complete: false };
            }
          }
          return { status: 'error' as const, items: [], complete: false };
        },
      });
      const rateLimited = ranks.rateLimited;
      const storeHost = store.domain.toLowerCase().replace(/^www\./, '');
      const storeProducts = allProducts.filter((p) => (canonicalProductKey(p.url) || '').split('/')[0] === storeHost);
      const batch = buildStoreRankSnapshots(
        storeProducts,
        ranks,
        canonicalProductKey,
        nowIso,
        `Rank Pulse (R: ${ranks.sales.handle ?? '—'} · TR: ${ranks.trend.handle ?? '—'})`
      );
      const storeR = batch.filter((b) => b.snapshots[0]!.salesRank != null).length;
      const storeTR = batch.filter((b) => b.snapshots[0]!.trendingRank != null).length;
      const matchedRHandle = ranks.sales.handle;
      const matchedTrHandle = ranks.trend.handle;

      const storeStatus = (
        rateLimited
          ? 'rate_limited'
          : batch.length > 0
            ? 'ok'
            : ranks.hadError && ranks.sales.status === 'unknown' && ranks.trend.status === 'unknown'
              ? 'error'
              : 'no_public_collection'
      ) as 'ok' | 'no_public_collection' | 'rate_limited' | 'error';

      return {
        storeName: store.name,
        domain: store.domain,
        status: storeStatus,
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
    const storesFailed = perStoreResults.filter((r) => ['rate_limited', 'robots_unavailable', 'blocked', 'error'].includes(r.status)).length;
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
