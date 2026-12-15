import { resolveCurrentRank, type RankObservationLike } from '@crh/shared';
import { pickShopifyRankCollections, type ShopifyCollectionSummary } from './shopify-json';

/**
 * Finds a Shopify store's sales list (R) and momentum list (TR) the same way for every caller
 * (store crawl, scheduled rank pulse, manual rank refresh). Fetching is injected so each caller
 * keeps its own politeness, allowlist and robots rules.
 */

export type RankFetchStatus = 'ok' | 'not_found' | 'rate_limited' | 'error';

export interface RankCollectionPage<T> {
  status: RankFetchStatus;
  items: T[];
  /** True when the page holds the whole collection (fewer items than the page size asked for). */
  complete: boolean;
}

export interface RankListResult<T> {
  /**
   * found: a list was read.
   * none: the store's collection index was read and has no list of this kind, so no product is in one.
   * unknown: the list could not be read; existing ranks must be left as they are.
   */
  status: 'found' | 'none' | 'unknown';
  handle: string | null;
  source: string | null;
  items: T[];
  /** Whether absence from `items` proves a product is not in the list. */
  complete: boolean;
}

export interface ShopifyRankDiscovery<T> {
  rateLimited: boolean;
  /** True when at least one index or collection fetch failed with an error (timeout, robots disallow, 5xx, parse error). */
  hadError?: boolean;
  sales: RankListResult<T>;
  trend: RankListResult<T>;
}

export const DEFAULT_SALES_HANDLES = ['best-sellers', 'best-selling', 'bestsellers', 'top-sellers'];
export const DEFAULT_TREND_HANDLES = ['trending', 'trending-now', 'viral', 'tiktok-viral', 'hot'];
const MAX_HANDLES_TRIED = 4;

const unknownList = <T>(): RankListResult<T> => ({ status: 'unknown', handle: null, source: null, items: [], complete: false });

export async function discoverShopifyRankLists<T>(deps: {
  fetchCollectionsIndex: () => Promise<{ status: RankFetchStatus; collections: ShopifyCollectionSummary[] }>;
  fetchCollection: (handle: string) => Promise<RankCollectionPage<T>>;
}): Promise<ShopifyRankDiscovery<T>> {
  const index = await deps.fetchCollectionsIndex().catch(() => ({ status: 'error' as const, collections: [] }));
  if (index.status === 'rate_limited') return { rateLimited: true, hadError: false, sales: unknownList(), trend: unknownList() };
  let hadError = index.status === 'error';

  // The public index lists up to 250 published collections per page. Only treat it as exhaustive when < 250;
  // on large POD stores with 250+ collections, a missing handle may live on page 2+ so we must NOT wipe existing ranks!
  const indexTruncated = index.status === 'ok' && index.collections.length >= 250;
  const indexAuthoritative = index.status === 'ok' && !indexTruncated;
  const picked = index.status === 'ok' ? pickShopifyRankCollections(index.collections) : null;
  const salesHandles =
    picked && picked.bestSellerHandles.length > 0
      ? picked.bestSellerHandles
      : indexAuthoritative
        ? []
        : DEFAULT_SALES_HANDLES;

  let rateLimited = false;
  const readList = async (handles: string[]): Promise<RankListResult<T>> => {
    let sawError = false;
    for (const handle of handles.slice(0, MAX_HANDLES_TRIED)) {
      const page = await deps.fetchCollection(handle).catch(() => ({ status: 'error' as const, items: [] as T[], complete: false }));
      if (page.status === 'rate_limited') {
        rateLimited = true;
        return unknownList();
      }
      if (page.status === 'error') {
        sawError = true;
        hadError = true;
      }
      if (page.status === 'ok' && page.items.length > 0) {
        return { status: 'found', handle, source: `shopify_collection:${handle}`, items: page.items, complete: page.complete };
      }
    }
    if (indexAuthoritative && !sawError) return { status: 'none', handle: null, source: null, items: [], complete: true };
    return unknownList();
  };

  const sales = await readList(salesHandles);
  if (rateLimited) return { rateLimited, hadError, sales: unknownList(), trend: unknownList() };
  const rawTrendHandles =
    picked && picked.trendingHandles.length > 0
      ? picked.trendingHandles
      : indexAuthoritative
        ? []
        : DEFAULT_TREND_HANDLES;
  const trendHandles = rawTrendHandles.filter((h) => h !== sales.handle);
  const trend = await readList(trendHandles);
  if (rateLimited) return { rateLimited, hadError, sales, trend: unknownList() };
  return { rateLimited: false, hadError, sales, trend };
}

/**
 * What a rank pass says about one product: its rank, an explicit "left the list", or nothing.
 * `undefined` means the pass proves nothing for that list (unread or incomplete).
 */
export function rankFromList<T>(list: RankListResult<T>, position: number | undefined): { rank: number | null; checked: boolean } | undefined {
  if (position !== undefined) return { rank: position, checked: true };
  if (list.status === 'none' || (list.status === 'found' && list.complete)) return { rank: null, checked: true };
  return undefined;
}

export interface RankSnapshotDraft {
  observedAt: string;
  salesRank?: number | null;
  trendingRank?: number | null;
  salesRankChecked?: boolean;
  trendingRankChecked?: boolean;
  trendingRankSource?: string;
  rankScope: 'shop';
  rankSource: string;
  notes: string;
  dataMode: 'observed';
}

/**
 * Turns one store's rank pass into snapshots for its known products: every ranked product (keeps the
 * daily series behind R/TR deltas) plus every product whose current rank just ended. Unranked products
 * with no rank to end are skipped so a daily pass does not write a row per catalog item.
 */
export function buildStoreRankSnapshots<T extends { url: string }>(
  storeProducts: Array<{ id: string; url: string; observations?: RankObservationLike[] }>,
  ranks: ShopifyRankDiscovery<T>,
  keyOf: (url: string) => string | null,
  observedAt: string,
  notes: string
): Array<{ productId: string; snapshots: RankSnapshotDraft[] }> {
  if (ranks.rateLimited) return [];
  const positions = (items: T[]) => {
    const m = new Map<string, number>();
    items.forEach((it, idx) => {
      const k = keyOf(it.url);
      if (k && !m.has(k)) m.set(k, idx + 1);
    });
    return m;
  };
  const salesPos = positions(ranks.sales.items);
  const trendPos = positions(ranks.trend.items);
  const out: Array<{ productId: string; snapshots: RankSnapshotDraft[] }> = [];
  for (const product of storeProducts) {
    const key = keyOf(product.url);
    if (!key) continue;
    const r = rankFromList(ranks.sales, salesPos.get(key));
    const tr = rankFromList(ranks.trend, trendPos.get(key));
    if (!r && !tr) continue;
    const ranked = r?.rank != null || tr?.rank != null;
    const leftR = r?.rank === null && resolveCurrentRank(product.observations, 'salesRank').value != null;
    const leftTR = tr?.rank === null && resolveCurrentRank(product.observations, 'trendingRank').value != null;
    if (!ranked && !leftR && !leftTR) continue;
    const snapshot: RankSnapshotDraft = {
      observedAt,
      rankScope: 'shop',
      rankSource: (r?.rank != null ? ranks.sales.source : null) || (tr?.rank != null ? ranks.trend.source : null) || 'shopify_rank_pulse',
      notes,
      dataMode: 'observed',
    };
    if (r) {
      snapshot.salesRank = r.rank;
      snapshot.salesRankChecked = true;
    }
    if (tr) {
      snapshot.trendingRank = tr.rank;
      snapshot.trendingRankChecked = true;
      if (tr.rank != null && ranks.trend.source) snapshot.trendingRankSource = ranks.trend.source;
    }
    out.push({ productId: product.id, snapshots: [snapshot] });
  }
  return out;
}
