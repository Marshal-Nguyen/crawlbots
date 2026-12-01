import { describe, it, expect } from 'vitest';
import { ProductSchema, StoreSchema } from '@crh/shared';
import { buildCompetitorInsights } from '../apps/dashboard/src/lib/competitor-insights';

// The dashboard answers "are competitors cheaper than us, where, and what changed this week".
const ws = 'w1111111-1111-1111-1111-111111111111';
const now = Date.parse('2026-11-16T00:00:00Z');
const day = 24 * 3600 * 1000;
const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: ws, name: 'Faithora', domain: 'faithora.co', url: 'https://faithora.co', isOwnStore: true, createdAt: '2026-11-01T00:00:00.000Z' });
const rivalA = StoreSchema.parse({ id: 's2222222-2222-2222-2222-222222222222', workspaceId: ws, name: 'Pawfect', domain: 'pawfect.com', url: 'https://pawfect.com', createdAt: '2026-11-02T00:00:00.000Z' });
const obs = (price: number, daysAgo: number) => ({ id: crypto.randomUUID(), productId: 'p', observedAt: new Date(now - daysAgo * day).toISOString(), salePrice: price, currency: 'USD' });
const product = (storeId: string, title: string, price: number, history: Array<[number, number]> = [[price, 30]], original: number | null = null) =>
  ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: ws, storeId, title, url: `https://x.example/${encodeURIComponent(title)}`, salePrice: price, originalPrice: original, currency: 'USD', market: 'US', observations: history.map(([p, d]) => obs(p, d)), createdAt: new Date(now - Math.max(...history.map(([, d]) => d)) * day).toISOString() });

const products = [
  product(own.id, 'Faith Mug', 20),
  product(own.id, 'Grace Mug', 30),
  product(rivalA.id, 'Dog Mug', 18, [[18, 2], [22, 10]], 25),
  product(rivalA.id, 'Cat Christmas Ornament', 15, [[15, 1]]),
];

describe('competitor insights', () => {
  const insights = buildCompetitorInsights(products, [own, rivalA], { now });

  it('compares competitor average price with the company', () => {
    // competitor mean (18+15)/2 = 16.5, company mean 25 → competitors 34% cheaper
    expect(insights.kpis.priceVsCompany).toBeCloseTo(16.5 / 25 - 1, 6);
    expect(insights.kpis.onSaleShare).toBe(0.5);
    expect(insights.kpis.competitorCount).toBe(1);
  });

  it('builds the same product-group comparison as the Excel file, company first', () => {
    const mug = insights.groups.find((g) => g.group === 'Mug & tumbler')!;
    expect(mug.series.map((s) => [s.name, s.count, s.avgPrice])).toEqual([['Công ty', 2, 25], ['Pawfect', 1, 18]]);
    const ornament = insights.groups.find((g) => g.group === 'Ornament')!;
    expect(ornament.series[0]).toMatchObject({ isOwn: true, count: 0, avgPrice: null });
  });

  it('lists only price changes inside the 7-day window, with direction', () => {
    expect(insights.changes).toHaveLength(1);
    expect(insights.changes[0]).toMatchObject({ from: 22, to: 18 });
    expect(insights.changes[0].changePct).toBeCloseTo(18 / 22 - 1, 6);
  });

  it('treats products that appear after the store was first crawled as new, ignoring the company store', () => {
    expect(insights.newProducts.map((p) => p.title)).toEqual(['Cat Christmas Ornament']);
  });

  it('does not call a whole catalog "new" when the store was crawled for the first time this week', () => {
    // Regression: the first crawl of a competitor listed all 300 of its products as new.
    const rivalB = StoreSchema.parse({ id: 's3333333-3333-3333-3333-333333333333', workspaceId: ws, name: 'Newcomer', domain: 'new.example', url: 'https://new.example' });
    const firstCrawl = [product(rivalB.id, 'Mug A', 10, [[10, 3]]), product(rivalB.id, 'Mug B', 12, [[12, 3]])];
    const later = product(rivalB.id, 'Mug C', 14, [[14, 1]]);
    const result = buildCompetitorInsights([...firstCrawl, later], [own, rivalB], { now });
    expect(result.newProducts.map((p) => p.title)).toEqual(['Mug C']);
  });

  it('has no comparison when no store is marked as the company', () => {
    const plain = buildCompetitorInsights(products, [{ ...own, isOwnStore: false }, rivalA], { now });
    expect(plain.hasOwnStore).toBe(false);
    expect(plain.kpis.priceVsCompany).toBeNull();
  });
});
