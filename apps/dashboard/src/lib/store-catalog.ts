import type { Product, Store } from '@crh/shared';

export interface StoreCatalogSummary {
  id: string;
  name: string;
  domain?: string;
  url?: string;
  niche?: string;
  isOwnStore: boolean;
  isArchived: boolean;
  isUnassigned: boolean;
  count: number;
  pricedCount: number;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  currency: string;
  discountedCount: number;
  rankedCount: number;
  winningCount: number;
}

export interface ProductCatalogEntry {
  product: Product;
  discount: number;
  hasRank: boolean;
  isWinning: boolean;
}

/**
 * Computes per-store KPIs (SKU count, avg/min/max price in dominant currency,
 * discount count, ranked/winning count) in a single O(N) pass.
 * Orders company store(s) first, then active stores by SKU count descending,
 * archived stores (when included), and unassigned products last.
 * Archived stores are excluded by default so they do not inflate active store counts,
 * and their products are not misattributed to the "Chưa gắn store" bucket.
 */
export function buildStoreCatalogSummaries(
  stores: Store[],
  entries: ProductCatalogEntry[],
  fallbackCurrency = 'USD',
  options?: { includeArchived?: boolean }
): StoreCatalogSummary[] {
  const includeArchived = options?.includeArchived ?? false;
  const archivedStoreIds = new Set<string>();
  const storeMap = new Map<string, Store>();
  for (const s of stores) {
    if (s.isArchived) {
      archivedStoreIds.add(s.id);
      if (!includeArchived) continue;
    }
    storeMap.set(s.id, s);
  }

  interface Acc {
    id: string;
    name: string;
    domain?: string;
    url?: string;
    niche?: string;
    isOwnStore: boolean;
    isArchived: boolean;
    isUnassigned: boolean;
    count: number;
    pricesByCurrency: Map<string, number[]>;
    discountedCount: number;
    rankedCount: number;
    winningCount: number;
    defaultCurrency: string;
  }

  const accById = new Map<string, Acc>();

  for (const s of storeMap.values()) {
    accById.set(s.id, {
      id: s.id,
      name: s.name,
      domain: s.domain,
      url: s.url,
      niche: s.niche,
      isOwnStore: !!s.isOwnStore,
      isArchived: !!s.isArchived,
      isUnassigned: false,
      count: 0,
      pricesByCurrency: new Map(),
      discountedCount: 0,
      rankedCount: 0,
      winningCount: 0,
      defaultCurrency: (s.currency || fallbackCurrency).toUpperCase(),
    });
  }

  for (const entry of entries) {
    const { product } = entry;
    if (!includeArchived && product.storeId && archivedStoreIds.has(product.storeId)) {
      continue;
    }
    const key = product.storeId && storeMap.has(product.storeId) ? product.storeId : 'NONE';
    let acc = accById.get(key);
    if (!acc) {
      acc = {
        id: 'NONE',
        name: 'Chưa gắn store',
        isOwnStore: false,
        isArchived: false,
        isUnassigned: true,
        count: 0,
        pricesByCurrency: new Map(),
        discountedCount: 0,
        rankedCount: 0,
        winningCount: 0,
        defaultCurrency: fallbackCurrency.toUpperCase(),
      };
      accById.set(key, acc);
    }

    acc.count += 1;
    if (entry.discount > 0) acc.discountedCount += 1;
    if (entry.hasRank) acc.rankedCount += 1;
    if (entry.isWinning) acc.winningCount += 1;

    if (product.salePrice != null && Number.isFinite(product.salePrice)) {
      const cur = (product.currency || acc.defaultCurrency).toUpperCase();
      let list = acc.pricesByCurrency.get(cur);
      if (!list) {
        list = [];
        acc.pricesByCurrency.set(cur, list);
      }
      list.push(product.salePrice);
    }
  }

  const summaries: StoreCatalogSummary[] = [];
  for (const acc of accById.values()) {
    let dominantCurrency = acc.defaultCurrency;
    let dominantPrices: number[] = [];
    for (const [cur, list] of acc.pricesByCurrency.entries()) {
      if (list.length > dominantPrices.length) {
        dominantPrices = list;
        dominantCurrency = cur;
      }
    }

    let avgPrice: number | null = null;
    let minPrice: number | null = null;
    let maxPrice: number | null = null;
    if (dominantPrices.length > 0) {
      let sum = 0;
      let min = Infinity;
      let max = -Infinity;
      for (const price of dominantPrices) {
        sum += price;
        if (price < min) min = price;
        if (price > max) max = price;
      }
      avgPrice = sum / dominantPrices.length;
      minPrice = min;
      maxPrice = max;
    }

    summaries.push({
      id: acc.id,
      name: acc.name,
      domain: acc.domain,
      url: acc.url,
      niche: acc.niche,
      isOwnStore: acc.isOwnStore,
      isArchived: acc.isArchived,
      isUnassigned: acc.isUnassigned,
      count: acc.count,
      pricedCount: dominantPrices.length,
      avgPrice,
      minPrice,
      maxPrice,
      currency: dominantCurrency,
      discountedCount: acc.discountedCount,
      rankedCount: acc.rankedCount,
      winningCount: acc.winningCount,
    });
  }

  summaries.sort((a, b) => {
    if (a.isUnassigned !== b.isUnassigned) return a.isUnassigned ? 1 : -1;
    if (a.isArchived !== b.isArchived) return a.isArchived ? 1 : -1;
    if (a.isOwnStore !== b.isOwnStore) return a.isOwnStore ? -1 : 1;
    if (b.count !== a.count) return b.count - a.count;
    return a.name.localeCompare(b.name, 'vi');
  });

  return summaries;
}
