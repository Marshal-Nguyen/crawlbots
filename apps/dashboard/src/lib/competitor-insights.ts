import type { Product, Store } from '@crh/shared';
import { classifyProductGroup } from '@crh/analysis';

/*
 * Numbers behind the competitor dashboard. Pure functions over the workspace data so they can be tested
 * and so the dashboard, the Excel file and the product table agree on what "average price" means:
 * mean of current sale prices, products without a price left out.
 */

export interface StoreSeries { storeId: string; name: string; isOwn: boolean; count: number; avgPrice: number | null }
export interface GroupRow { group: string; total: number; series: StoreSeries[] }
export interface PriceChange { product: Product; storeName: string; from: number; to: number; changePct: number; at: string }

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const prices = (rows: Product[]) => rows.map((p) => p.salePrice).filter((v): v is number => v != null);

export function buildCompetitorInsights(products: Product[], stores: Store[], options: { now?: number; days?: number; maxCompetitors?: number; maxGroups?: number } = {}) {
  const now = options.now ?? Date.now();
  const windowStart = now - (options.days ?? 7) * 24 * 3600 * 1000;
  const ownIds = new Set(stores.filter((s) => s.isOwnStore).map((s) => s.id));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));
  const own = products.filter((p) => p.storeId && ownIds.has(p.storeId));
  const rival = products.filter((p) => p.storeId && !ownIds.has(p.storeId));

  const ownAvg = mean(prices(own));
  const rivalAvg = mean(prices(rival));
  const onSale = rival.filter((p) => p.originalPrice != null && p.salePrice != null && p.originalPrice > p.salePrice).length;
  const lastCrawl = stores.map((s) => s.lastCollectedAt).filter(Boolean).sort().at(-1) ?? null;

  // Competitors with the most products first; the chart keeps the company plus the largest few.
  const competitorStores = stores
    .filter((s) => !s.isOwnStore)
    .map((s) => ({ store: s, count: rival.filter((p) => p.storeId === s.id).length }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);
  const shown = competitorStores.slice(0, options.maxCompetitors ?? 4).map((s) => s.store);
  const seriesStores = [
    ...(own.length ? [{ storeId: 'own', name: 'Công ty', isOwn: true, rows: own }] : []),
    ...shown.map((s) => ({ storeId: s.id, name: s.name, isOwn: false, rows: rival.filter((p) => p.storeId === s.id) })),
  ];

  const byGroup = new Map<string, Product[]>();
  for (const p of [...own, ...rival]) {
    const g = classifyProductGroup(p.title, p.category);
    byGroup.set(g, [...(byGroup.get(g) ?? []), p]);
  }
  const groups: GroupRow[] = [...byGroup.entries()]
    .map(([group, rows]) => ({
      group,
      total: rows.length,
      series: seriesStores.map((s) => {
        const inGroup = s.rows.filter((p) => classifyProductGroup(p.title, p.category) === group);
        return { storeId: s.storeId, name: s.name, isOwn: s.isOwn, count: inGroup.length, avgPrice: mean(prices(inGroup)) };
      }),
    }))
    .filter((g) => g.group !== 'Khác')
    .sort((a, b) => b.total - a.total)
    .slice(0, options.maxGroups ?? 8);

  // A price change is two consecutive observations of a competitor product with different prices,
  // the newer one inside the window.
  const changes: PriceChange[] = [];
  for (const p of rival) {
    const obs = [...(p.observations || [])].filter((o) => o.salePrice != null).sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
    for (let i = 0; i + 1 < obs.length; i++) {
      const newer = obs[i], older = obs[i + 1];
      if (Date.parse(newer.observedAt) < windowStart) break;
      if (newer.salePrice !== older.salePrice && older.salePrice) {
        changes.push({ product: p, storeName: storeName.get(p.storeId!) ?? '', from: older.salePrice!, to: newer.salePrice!, changePct: newer.salePrice! / older.salePrice! - 1, at: newer.observedAt });
        break;
      }
    }
  }
  changes.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || Math.abs(b.changePct) - Math.abs(a.changePct));

  const firstSeen = (p: Product) => Math.min(...(p.observations || []).map((o) => Date.parse(o.observedAt)).filter(Number.isFinite), Date.parse(p.createdAt || '') || Infinity);
  // "New" means launched after we started watching: products from a store's first crawl are its
  // existing catalog, so a product only counts if it appeared at least 12 hours after that first crawl.
  const firstCrawlOf = new Map<string, number>();
  for (const p of rival) firstCrawlOf.set(p.storeId!, Math.min(firstCrawlOf.get(p.storeId!) ?? Infinity, firstSeen(p)));
  const newProducts = rival
    .filter((p) => firstSeen(p) >= windowStart && firstSeen(p) > (firstCrawlOf.get(p.storeId!) ?? 0) + 12 * 3600 * 1000)
    .sort((a, b) => firstSeen(b) - firstSeen(a));

  return {
    kpis: {
      competitorCount: competitorStores.length,
      competitorProducts: rival.length,
      ownProducts: own.length,
      onSaleShare: rival.length ? onSale / rival.length : null,
      priceVsCompany: ownAvg != null && rivalAvg != null && ownAvg > 0 ? rivalAvg / ownAvg - 1 : null,
      lastCrawl,
    },
    hasOwnStore: ownIds.size > 0,
    groups,
    hiddenCompetitors: Math.max(0, competitorStores.length - shown.length),
    changes,
    newProducts,
  };
}
