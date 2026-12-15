import type { Product, Store } from '@crh/shared';
import { resolveCurrentRank } from '@crh/shared';
import { computeProductFacets, OCCASION_LABELS, RECIPIENT_LABELS } from './product-facets';
import { isAddOnListing } from './product-group';

/*
 * What changed in the competitor set over the last week, and where several competitors are
 * launching into the same occasion / recipient / product type at once ("convergence").
 *
 * Honesty rules:
 * - A launch is the store-stated publish date (Shopify published_at); products without one are not
 *   launches (see launchTimestamp). The Overview "new products" tab uses the same rule.
 * - Rank changes use only trusted R/TR (resolveCurrentRank), evaluated as of each date from the
 *   observations recorded up to that date — never a rank written later about the past.
 */

const DAY = 24 * 3600 * 1000;

export interface RankMove {
  product: Product;
  storeName: string;
  field: 'salesRank' | 'trendingRank';
  from: number | null;
  to: number;
}

export interface ConvergenceRow {
  facet: 'occasion' | 'recipient' | 'type';
  key: string;
  label: string;
  /** Competitor store names that launched into this facet inside the window. */
  stores: string[];
  launches: number;
  /** Most recent launches first. */
  products: Product[];
}

export interface WeeklySignals {
  windowStart: string;
  windowEnd: string;
  /** Competitor launches in this window and the window before it (see launchTimestamp). */
  launches: { current: number; previous: number; products: Product[] };
  /**
   * Products that entered a trusted R/TR list inside the window: a pass of that list before the window
   * recorded them as absent. A product we simply had not tracked yet is not an entry.
   */
  rankEntries: RankMove[];
  /** Products whose trusted R/TR improved by at least `minClimb` positions inside the window. */
  climbers: RankMove[];
  convergence: ConvergenceRow[];
  /** Competitor stores with at least one dated launch; convergence needs at least two. */
  storesWithLaunchDates: number;
}

export interface WeeklySignalsOptions {
  now?: number;
  days?: number;
  /** Convergence looks further back than a week: launches for one season spread over a month or more. */
  convergenceDays?: number;
  minStores?: number;
  minClimb?: number;
}

/**
 * One launch-date rule for every screen: the store's own publish date (Shopify published_at).
 * "First seen by our crawler" is not used: a store's first full catalog crawl can land weeks after
 * a partial one, and then thousands of old products would look like launches.
 */
export function launchTimestamp(p: Product, now: number = Date.now()): number | null {
  const published = Date.parse(p.sourcePublishedAt || '');
  return Number.isFinite(published) && published <= now ? published : null;
}

const rankAt = (p: Product, field: 'salesRank' | 'trendingRank', at: number) =>
  resolveCurrentRank((p.observations || []).filter((o) => Date.parse(o.observedAt) <= at), field);

export function buildWeeklySignals(products: Product[], stores: Store[], options: WeeklySignalsOptions = {}): WeeklySignals {
  const now = options.now ?? Date.now();
  const days = options.days ?? 7;
  const start = now - days * DAY;
  const prevStart = start - days * DAY;
  const convStart = now - (options.convergenceDays ?? 30) * DAY;
  const minStores = options.minStores ?? 2;
  const minClimb = options.minClimb ?? 3;

  const excludedStoreIds = new Set(stores.filter((s) => s.isOwnStore || s.isArchived).map((s) => s.id));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const rival = products.filter(
    (p) => p.storeId && !excludedStoreIds.has(p.storeId) && !isAddOnListing(p.title, p.category)
  );

  const launchTs = (p: Product) => launchTimestamp(p, now);

  const launched = rival.filter((p) => (launchTs(p) ?? -Infinity) >= start);
  const previous = rival.filter((p) => {
    const t = launchTs(p);
    return t !== null && t >= prevStart && t < start;
  }).length;
  launched.sort((a, b) => launchTs(b)! - launchTs(a)!);

  const rankEntries: RankMove[] = [];
  const climbers: RankMove[] = [];
  for (const p of rival) {
    for (const field of ['salesRank', 'trendingRank'] as const) {
      const cur = rankAt(p, field, now);
      if (cur.value === null || !cur.observedAt || Date.parse(cur.observedAt) < start) continue;
      const before = rankAt(p, field, start - 1);
      const move = { product: p, storeName: storeName.get(p.storeId!) ?? '', field, from: before.value, to: cur.value };
      if (before.value === null) {
        if (before.dropped) rankEntries.push(move);
      }
      else if (before.value - cur.value >= minClimb) climbers.push(move);
    }
  }
  rankEntries.sort((a, b) => a.to - b.to);
  climbers.sort((a, b) => b.from! - b.to - (a.from! - a.to));

  // Convergence: group recent launches by facet, keep facets that several competitors launched into.
  const buckets = new Map<string, { facet: ConvergenceRow['facet']; key: string; label: string; stores: Set<string>; products: Product[] }>();
  const add = (facet: ConvergenceRow['facet'], key: string, label: string, p: Product) => {
    const id = `${facet}:${key}`;
    let b = buckets.get(id);
    if (!b) buckets.set(id, (b = { facet, key, label, stores: new Set(), products: [] }));
    b.stores.add(p.storeId!);
    b.products.push(p);
  };
  const recent = rival.filter((p) => (launchTs(p) ?? -Infinity) >= convStart).sort((a, b) => launchTs(b)! - launchTs(a)!);
  for (const p of recent) {
    const f = computeProductFacets(p);
    for (const o of f.occasions) add('occasion', o, OCCASION_LABELS[o], p);
    for (const r of f.recipients) add('recipient', r, RECIPIENT_LABELS[r], p);
    if (f.productType !== 'Khác') add('type', f.productType, f.productType, p);
  }
  const convergence: ConvergenceRow[] = [...buckets.values()]
    .filter((b) => b.stores.size >= minStores)
    .map((b) => ({
      facet: b.facet,
      key: b.key,
      label: b.label,
      stores: [...b.stores].map((id) => storeName.get(id) ?? id).sort(),
      launches: b.products.length,
      products: b.products,
    }))
    .sort((a, b) => b.stores.length - a.stores.length || b.launches - a.launches);

  const storesWithLaunchDates = new Set(rival.filter((p) => launchTs(p) !== null).map((p) => p.storeId)).size;

  return {
    windowStart: new Date(start).toISOString(),
    windowEnd: new Date(now).toISOString(),
    launches: { current: launched.length, previous, products: launched },
    rankEntries,
    climbers,
    convergence,
    storesWithLaunchDates,
  };
}
