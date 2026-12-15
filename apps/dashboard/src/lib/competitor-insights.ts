import type { Product, Store } from '@crh/shared';
import { classifyProductGroup, launchTimestamp } from '@crh/analysis';

/*
 * Numbers behind the competitor dashboard. Pure functions over the workspace data so they can be tested
 * and so the dashboard, the Excel file and the product table agree on what "average price" means:
 * mean of current sale prices, products without a price left out.
 */

export interface StoreSeries { storeId: string; name: string; isOwn: boolean; count: number; avgPrice: number | null }
export interface GroupRow { group: string; total: number; series: StoreSeries[] }
export interface PriceChange { product: Product; storeName: string; from: number; to: number; changePct: number; at: string }

const mean = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);

/**
 * `currency` limits every average to prices in that currency: averaging USD with VND gives a number in no currency.
 * Without it, all prices are used (single-currency workspaces).
 */
export function buildCompetitorInsights(products: Product[], stores: Store[], options: { now?: number; days?: number; maxCompetitors?: number; maxGroups?: number; currency?: string } = {}) {
  const now = options.now ?? Date.now();
  const cur = options.currency?.toUpperCase();
  const prices = (rows: Product[]) =>
    rows
      .filter((p) => !cur || (p.currency || '').toUpperCase() === cur)
      .map((p) => p.salePrice)
      .filter((v): v is number => v != null);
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

  // Classify once per product; the per-group, per-store breakdown below reuses it.
  const groupOf = new Map<Product, string>();
  const byGroup = new Map<string, Product[]>();
  for (const p of [...own, ...rival]) {
    const g = classifyProductGroup(p.title, p.category);
    groupOf.set(p, g);
    const list = byGroup.get(g);
    if (list) list.push(p);
    else byGroup.set(g, [p]);
  }
  const groups: GroupRow[] = [...byGroup.entries()]
    .map(([group, rows]) => ({
      group,
      total: rows.length,
      series: seriesStores.map((s) => {
        const inGroup = s.rows.filter((p) => groupOf.get(p) === group);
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

  // Same launch rule as the weekly signals: the store's own publish date only.
  const launchedAt = (p: Product) => launchTimestamp(p, now);
  const newProducts = rival
    .filter((p) => (launchedAt(p) ?? -Infinity) >= windowStart)
    .sort((a, b) => launchedAt(b)! - launchedAt(a)!);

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
