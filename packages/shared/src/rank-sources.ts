/**
 * One standard for what a rank (R / TR) means, shared by the crawler, the rank pulses,
 * the repository and the analysis layer.
 *
 * - R (sales rank) is only trusted from a list the merchant orders by sales
 *   (a best-seller collection, Keepa, a manual entry). `products.json?sort_by=best-selling`
 *   is NOT one: Shopify ignores `sort_by` there and returns the default catalog order.
 * - TR (trending rank) is only trusted from a list that expresses momentum
 *   (trending / viral / hot / rising / TikTok).
 * - Trust is an allow-list. A position in our own Trend Hunter sort (`trend_hunter:*`) is not a
 *   rank, and a collection whose handle says nothing ("best", "nasa-capsule") is only trusted on
 *   observations written by the rank standard, whose picker classified it by title before using it.
 *   New-arrival and featured collections are ordered by recency or by hand, so a
 *   position in them says nothing about demand.
 * - A rank disappears when a successful pass of the same list no longer contains the
 *   product: the observation carries `salesRankChecked` / `trendingRankChecked` = true
 *   with a null rank. Without that, a product that was trending once stayed "trending" forever.
 */

export type RankSourceKind =
  | 'sales'
  | 'momentum'
  | 'search'
  | 'recency'
  | 'curated'
  | 'default_order'
  | 'manual'
  | 'import'
  | 'unknown';

const SALES_PATTERNS: RegExp[] = [
  /\bbest[-_\s]?sell(ers?|ing)\b/i,
  /\btop[-_\s]?sell(ers?|ing)\b/i,
  /\bmost[-_\s]?popular\b/i,
  /\b(fan|customer)[-_\s]?fav(ou?rites?)?\b/i,
  /\btop[-_\s]?rated\b/i,
  /\bpopular\b/i,
];

const MOMENTUM_PATTERNS: RegExp[] = [
  /\btrending([-_\s]?now)?\b/i,
  /\bviral\b/i,
  /\btiktok\b/i,
  /\bhot[-_\s]?(now|items?|picks?|products?|list|sellers?)?\b/i,
  /\brising\b/i,
];

const RECENCY_PATTERNS: RegExp[] = [
  // "new" alone is too broad ("new dad gifts", "new york"): only list-like phrases or a bare "new" handle.
  /\bnew[-_\s]?(arrivals?|releases?|drops?|in|products?|items?|collection|this[-_\s]?week)\b/i,
  /^\s*new\s*$/i,
  /\bnewest\b/i,
  /\bwhat.?s[-_\s]?new\b/i,
  /\bjust[-_\s]?(dropped|in|landed|arrived)\b/i,
  /\blatest\b/i,
  /^\s*arrivals?\s*$/i,
  /\bcoming[-_\s]?soon\b/i,
];

const CURATED_PATTERNS: RegExp[] = [/\bfeatured\b/i, /\bstaff[-_\s]?picks?\b/i, /\beditors?[-_\s]?picks?\b/i, /\bfrontpage\b/i];

/** Ordered patterns used to pick a store's sales (R) and momentum (TR) collections. */
export const SALES_RANK_COLLECTION_PATTERNS: readonly RegExp[] = SALES_PATTERNS;
export const TREND_RANK_COLLECTION_PATTERNS: readonly RegExp[] = MOMENTUM_PATTERNS;

/** Classifies a collection handle/title by what its ordering means. */
export function classifyCollectionKind(handleOrTitle: string): RankSourceKind {
  const text = handleOrTitle.replace(/[-_]+/g, ' ');
  // Recency/curated win over momentum words: "new and hot" is still a new-arrivals list.
  if (RECENCY_PATTERNS.some((re) => re.test(text))) return 'recency';
  if (CURATED_PATTERNS.some((re) => re.test(text))) return 'curated';
  if (SALES_PATTERNS.some((re) => re.test(text))) return 'sales';
  if (MOMENTUM_PATTERNS.some((re) => re.test(text))) return 'momentum';
  return 'unknown';
}

export function classifyRankSourceKind(source?: string | null): RankSourceKind {
  const s = (source || '').trim().toLowerCase();
  if (!s) return 'unknown';
  if (s === 'shopify_best_selling') return 'default_order';
  if (s.startsWith('shopify_collection:')) return classifyCollectionKind(s.slice('shopify_collection:'.length));
  if (s.startsWith('trend_hunter:')) return 'search';
  if (s === 'manual') return 'manual';
  if (s === 'csv_import') return 'import';
  if (s === 'keepa' || s.includes('bsr') || s.includes('best_seller')) return 'sales';
  return 'unknown';
}

/**
 * A Shopify collection the standard picked by its title although the handle is unclassifiable.
 * `standardized` = the observation carries the *RankChecked flag, i.e. it was written by the rank standard.
 */
function isTitleVettedCollection(source: string | null | undefined, standardized: boolean): boolean {
  return standardized && (source || '').trim().toLowerCase().startsWith('shopify_collection:');
}

/** Whether a rank from this source may stand as a sales rank (R). */
export function isTrustedSalesRankSource(source?: string | null, standardized = false): boolean {
  const kind = classifyRankSourceKind(source);
  if (kind === 'sales' || kind === 'manual' || kind === 'import') return true;
  return kind === 'unknown' && isTitleVettedCollection(source, standardized);
}

/**
 * Whether a rank from this source may stand as a trending rank (TR).
 * A 'sales' source is allowed: older observations that carry both R and TR only record R's list.
 */
export function isTrustedTrendRankSource(source?: string | null, standardized = false): boolean {
  const kind = classifyRankSourceKind(source);
  if (kind === 'momentum' || kind === 'sales' || kind === 'manual' || kind === 'import') return true;
  return kind === 'unknown' && isTitleVettedCollection(source, standardized);
}

export interface RankObservationLike {
  observedAt: string;
  recordedAt?: string | null;
  backdated?: boolean | null;
  salesRank?: number | null;
  trendingRank?: number | null;
  rankSource?: string | null;
  /** Rank source of the TR value when it differs from `rankSource` (R and TR found in different lists). */
  trendingRankSource?: string | null;
  salesRankChecked?: boolean | null;
  trendingRankChecked?: boolean | null;
}

const BACKDATE_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Manual R/TR entries backdated into the past (>24h before recordedAt) are kept only as
 * historical notes and are NOT trusted as verified rank evidence.
 */
export function isBackdatedManualRank(obs: RankObservationLike, field?: 'salesRank' | 'trendingRank'): boolean {
  if (obs.backdated === true) return true;
  const source =
    field === 'trendingRank'
      ? obs.trendingRankSource || obs.rankSource
      : field === 'salesRank'
        ? obs.rankSource
        : obs.rankSource || obs.trendingRankSource;
  if (classifyRankSourceKind(source) !== 'manual') return false;
  if (!obs.recordedAt) return false;
  const observedTs = Date.parse(obs.observedAt);
  const recordedTs = Date.parse(obs.recordedAt);
  if (!Number.isFinite(observedTs) || !Number.isFinite(recordedTs)) return false;
  return recordedTs - observedTs > BACKDATE_GRACE_MS;
}

export interface CurrentRank {
  value: number | null;
  observedAt: string | null;
  source: string | null;
  /** True when the latest decisive observation says the product left the list. */
  dropped: boolean;
}

function positiveRank(value: unknown): number | null {
  const n = typeof value === 'number' ? value : value == null || value === '' ? NaN : Number(value);
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= 1 ? r : null;
}

/**
 * The current R or TR of a product: the newest observation that either carries a trusted rank,
 * or records that a successful pass of the list no longer contained the product.
 * Observations must not need to be pre-sorted.
 */
export function resolveCurrentRank(observations: readonly RankObservationLike[] | undefined, field: 'salesRank' | 'trendingRank'): CurrentRank {
  const sorted = [...(observations || [])]
    .map((o) => ({ o, ts: Date.parse(o.observedAt) }))
    .filter((x) => Number.isFinite(x.ts))
    .sort((a, b) => b.ts - a.ts);
  for (const { o } of sorted) {
    const value = positiveRank(o[field]);
    const source = field === 'trendingRank' ? o.trendingRankSource || o.rankSource || null : o.rankSource || null;
    const trusted =
      !isBackdatedManualRank(o, field) &&
      (field === 'salesRank'
        ? isTrustedSalesRankSource(source, typeof o.salesRankChecked === 'boolean')
        : isTrustedTrendRankSource(source, typeof o.trendingRankChecked === 'boolean'));
    if (value !== null && trusted) return { value, observedAt: o.observedAt, source, dropped: false };
    const checked = field === 'salesRank' ? o.salesRankChecked : o.trendingRankChecked;
    if (checked && value === null) return { value: null, observedAt: o.observedAt, source, dropped: true };
  }
  return { value: null, observedAt: null, source: null, dropped: false };
}
