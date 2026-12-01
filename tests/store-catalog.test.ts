import { describe, it, expect } from 'vitest';
import { buildStoreCatalogSummaries } from '../apps/dashboard/src/lib/store-catalog';
import type { Product, Store } from '@crh/shared';

const mkStore = (overrides: Partial<Store> & { id: string; name: string }): Store => ({
  workspaceId: 'w1111111-1111-1111-1111-111111111111',
  domain: `${overrides.id}.example`,
  url: `https://${overrides.id}.example`,
  shopifyStatus: 'confirmed',
  shopifyConfidence: 1,
  shopifyEvidence: [],
  targetMarkets: ['US'],
  currency: 'USD',
  socialChannels: {},
  tags: [],
  isArchived: false,
  isOwnStore: false,
  isDemo: false,
  dataMode: 'observed',
  ...overrides,
});

const mkProduct = (overrides: Partial<Product> & { id: string; title: string }): Product => ({
  workspaceId: 'w1111111-1111-1111-1111-111111111111',
  category: 'General',
  url: `https://example.com/${overrides.id}`,
  additionalImages: [],
  market: 'US',
  currency: 'USD',
  reviewCount: 0,
  reviewRating: 0,
  variants: [],
  observations: [],
  completenessScore: 80,
  workflowState: 'discovered',
  isDemo: false,
  dataMode: 'observed',
  ...overrides,
});

describe('Store Catalog Grouping & KPI Summaries', () => {
  it('orders company store first, then by SKU count descending, with unassigned bucket last', () => {
    const stores: Store[] = [
      mkStore({ id: 'st-small', name: 'Small Comp' }),
      mkStore({ id: 'st-big', name: 'Big Comp' }),
      mkStore({ id: 'st-own', name: 'My Company', isOwnStore: true }),
    ];

    const entries = [
      { product: mkProduct({ id: 'p1', title: 'Own 1', storeId: 'st-own', salePrice: 40 }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p2', title: 'Big 1', storeId: 'st-big', salePrice: 20, originalPrice: 30 }), discount: 0.33, hasRank: true, isWinning: true },
      { product: mkProduct({ id: 'p3', title: 'Big 2', storeId: 'st-big', salePrice: 50 }), discount: 0, hasRank: true, isWinning: false },
      { product: mkProduct({ id: 'p4', title: 'Big 3', storeId: 'st-big', salePrice: 80 }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p5', title: 'Small 1', storeId: 'st-small', salePrice: 25 }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p6', title: 'Orphan', storeId: undefined, salePrice: 15 }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p7', title: 'Archived Store Ref', storeId: 'missing-store', salePrice: 35 }), discount: 0.1, hasRank: false, isWinning: false },
    ];

    const summaries = buildStoreCatalogSummaries(stores, entries, 'USD');
    expect(summaries.map((s) => s.id)).toEqual(['st-own', 'st-big', 'st-small', 'NONE']);

    const big = summaries.find((s) => s.id === 'st-big')!;
    expect(big.count).toBe(3);
    expect(big.avgPrice).toBe(50);
    expect(big.minPrice).toBe(20);
    expect(big.maxPrice).toBe(80);
    expect(big.discountedCount).toBe(1);
    expect(big.rankedCount).toBe(2);
    expect(big.winningCount).toBe(1);

    const unassigned = summaries.find((s) => s.id === 'NONE')!;
    expect(unassigned.isUnassigned).toBe(true);
    expect(unassigned.count).toBe(2);
    expect(unassigned.avgPrice).toBe(25);
  });

  it('computes price stats using dominant currency per store and handles unpriced stores safely', () => {
    const stores: Store[] = [
      mkStore({ id: 'st-uk', name: 'UK Shop', currency: 'GBP' }),
      mkStore({ id: 'st-empty', name: 'Empty Shop', currency: 'EUR' }),
    ];

    const entries = [
      { product: mkProduct({ id: 'p1', title: 'Item 1', storeId: 'st-uk', salePrice: 30, currency: 'GBP' }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p2', title: 'Item 2', storeId: 'st-uk', salePrice: 50, currency: 'GBP' }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p3', title: 'Item USD', storeId: 'st-uk', salePrice: 999, currency: 'USD' }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p4', title: 'Unpriced', storeId: 'st-uk', salePrice: null, currency: 'GBP' }), discount: 0, hasRank: false, isWinning: false },
    ];

    const summaries = buildStoreCatalogSummaries(stores, entries, 'USD');
    const uk = summaries.find((s) => s.id === 'st-uk')!;
    expect(uk.currency).toBe('GBP');
    expect(uk.count).toBe(4);
    expect(uk.pricedCount).toBe(2);
    expect(uk.avgPrice).toBe(40);
    expect(uk.minPrice).toBe(30);
    expect(uk.maxPrice).toBe(50);

    const empty = summaries.find((s) => s.id === 'st-empty')!;
    expect(empty.count).toBe(0);
    expect(empty.avgPrice).toBeNull();
    expect(empty.currency).toBe('EUR');
  });
});
