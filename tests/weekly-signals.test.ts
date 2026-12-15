import { describe, it, expect } from 'vitest';
import { ProductSchema, StoreSchema } from '@crh/shared';
import { buildWeeklySignals } from '@crh/analysis';

// The weekly view answers "what did competitors do since last week, and where are several of them
// moving at once" — it must not count catalog backfill as launches or late-entered ranks as moves.
const ws = 'w1111111-1111-1111-1111-111111111111';
const now = Date.parse('2026-12-15T00:00:00Z');
const day = 24 * 3600 * 1000;
const ago = (d: number) => new Date(now - d * day).toISOString();
const store = (id: string, name: string, isOwnStore = false) =>
  StoreSchema.parse({ id, workspaceId: ws, name, domain: `${name}.com`, url: `https://${name}.com`, isOwnStore, createdAt: ago(60) });
const own = store('s0000000-0000-0000-0000-000000000000', 'ours', true);
const a = store('s1111111-1111-1111-1111-111111111111', 'alpha');
const b = store('s2222222-2222-2222-2222-222222222222', 'beta');
const c = store('s3333333-3333-3333-3333-333333333333', 'gamma');

let n = 0;
const product = (storeId: string, title: string, extra: Record<string, unknown> = {}) =>
  ProductSchema.parse({
    id: crypto.randomUUID(),
    workspaceId: ws,
    storeId,
    title,
    url: `https://x.example/${n++}`,
    salePrice: 20,
    currency: 'USD',
    market: 'US',
    createdAt: ago(20),
    ...extra,
  });
const rankObs = (daysAgo: number, salesRank: number | null) => ({
  id: crypto.randomUUID(),
  productId: 'p',
  observedAt: ago(daysAgo),
  salesRank,
  rankSource: 'shopify_collection:best-sellers',
  salesRankChecked: true,
});

describe('weekly signals', () => {
  const products = [
    product(a.id, 'Personalized Christmas Ornament for Mom', { sourcePublishedAt: ago(2) }),
    product(b.id, 'Christmas Family Ornament', { sourcePublishedAt: ago(10) }),
    product(c.id, 'Dog Dad Christmas Mug', { sourcePublishedAt: ago(40) }), // outside the 30-day convergence window
    product(own.id, 'Our Christmas Ornament', { sourcePublishedAt: ago(1) }), // the company is not a competitor
    product(a.id, 'Backfilled catalog item'), // no publish date and seen in the store's first crawl: catalog, not a launch
    product(a.id, 'Entered Best Sellers', { observations: [rankObs(12, null), rankObs(3, 5)] }),
    product(a.id, 'First tracked this week', { observations: [rankObs(3, 2)] }), // list not watched before: not an entry
    product(b.id, 'Climbed Best Sellers', { observations: [rankObs(20, 30), rankObs(2, 4)] }),
    product(b.id, 'Steady Best Seller', { observations: [rankObs(20, 6), rankObs(2, 5)] }),
  ];
  const w = buildWeeklySignals(products, [own, a, b, c], { now });

  it('counts competitor launches (not first-crawl catalog) against the previous week', () => {
    expect(w.launches.current).toBe(1);
    expect(w.launches.previous).toBe(1);
    expect(w.launches.products[0].title).toContain('Personalized Christmas Ornament');
  });

  it('reports rank entries and real climbs, not small wobbles', () => {
    expect(w.rankEntries.map((m) => [m.product.title, m.from, m.to])).toEqual([['Entered Best Sellers', null, 5]]);
    expect(w.climbers.map((m) => [m.product.title, m.from, m.to])).toEqual([['Climbed Best Sellers', 30, 4]]);
  });

  it('flags a facet only when at least two competitors launched into it within the window', () => {
    const christmas = w.convergence.find((r) => r.facet === 'occasion' && r.key === 'christmas')!;
    expect(christmas.stores).toEqual(['alpha', 'beta']);
    expect(christmas.launches).toBe(2);
    expect(w.convergence.find((r) => r.facet === 'recipient' && r.key === 'mom')).toBeUndefined();
    expect(w.storesWithLaunchDates).toBe(3);
  });
});

describe('weekly digest', () => {
  it('states the same counts as the Overview, with last week for comparison', async () => {
    const { buildWeeklyDigest } = await import('../apps/dashboard/src/lib/weekly-digest');
    const products = [
      product(a.id, 'Christmas Ornament A', { sourcePublishedAt: ago(1) }),
      product(b.id, 'Christmas Ornament B', { sourcePublishedAt: ago(3) }),
      product(b.id, 'Old Launch', { sourcePublishedAt: ago(9) }),
    ];
    const weekly = buildWeeklySignals(products, [a, b], { now });
    const md = buildWeeklyDigest({ workspaceName: 'Huy', weekly, priceChanges: [], occasions: [] });
    expect(md).toContain('Đối thủ ra mắt: 2 sản phẩm (tuần trước: 1)');
    expect(md).toMatch(/Christmas: 2 store \(alpha, beta\)/);
  });
});
