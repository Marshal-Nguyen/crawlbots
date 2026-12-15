import { describe, it, expect } from 'vitest';
import { classifyRankSourceKind, resolveCurrentRank, RankSignalType } from '@crh/shared';
import { extractDualRankMetrics } from '@crh/analysis';
import { rankFromList } from '@crh/extraction';

/*
 * One rule decides a product's current R/TR everywhere (crawler, rank pulse, repository, radar, overview).
 * These tests pin the business meaning: ranks only from lists that mean sales or momentum, and a rank ends
 * when a complete read of its list no longer contains the product.
 */
const at = (iso: string, fields: Record<string, unknown>) => ({ observedAt: iso, ...fields });

describe('rank source kinds', () => {
  it('treats Shopify sort_by output as default catalog order, not sales', () => {
    expect(classifyRankSourceKind('shopify_best_selling')).toBe('default_order');
  });
  it('classifies collections by what their order means', () => {
    expect(classifyRankSourceKind('shopify_collection:best-sellers')).toBe('sales');
    expect(classifyRankSourceKind('shopify_collection:tiktok-viral')).toBe('momentum');
    expect(classifyRankSourceKind('shopify_collection:groovy-new-arrivals')).toBe('recency');
    expect(classifyRankSourceKind('shopify_collection:featured')).toBe('curated');
    expect(classifyRankSourceKind('trend_hunter:etsy')).toBe('search');
  });
});

describe('resolveCurrentRank', () => {
  it('ends a TR once a newer complete pass records the product as absent', () => {
    const obs = [
      at('2026-12-10T00:00:00Z', { trendingRank: 3, rankSource: 'shopify_collection:trending' }),
      at('2026-12-12T00:00:00Z', { trendingRank: null, trendingRankChecked: true }),
    ];
    expect(resolveCurrentRank(obs, 'trendingRank')).toMatchObject({ value: null, dropped: true });
  });
  it('ignores price-only snapshots that say nothing about ranks', () => {
    const obs = [
      at('2026-12-10T00:00:00Z', { salesRank: 7, rankSource: 'shopify_collection:best-sellers' }),
      at('2026-12-12T00:00:00Z', { salesRank: null }),
    ];
    expect(resolveCurrentRank(obs, 'salesRank').value).toBe(7);
  });
  it('ignores ranks from new-arrival lists and from sort_by default order', () => {
    expect(resolveCurrentRank([at('2026-12-10T00:00:00Z', { trendingRank: 1, rankSource: 'shopify_collection:new-arrivals' })], 'trendingRank').value).toBeNull();
    expect(resolveCurrentRank([at('2026-12-10T00:00:00Z', { salesRank: 1, rankSource: 'shopify_best_selling' })], 'salesRank').value).toBeNull();
  });
  it('keeps manual entries (a researcher typed them)', () => {
    expect(resolveCurrentRank([at('2026-12-10T00:00:00Z', { salesRank: 4, rankSource: 'manual' })], 'salesRank').value).toBe(4);
  });
});

describe('rankFromList', () => {
  const found = (complete: boolean) => ({ status: 'found' as const, handle: 'trending', source: 'shopify_collection:trending', items: [], complete });
  it('proves absence only from a list read in full', () => {
    expect(rankFromList(found(true), undefined)).toEqual({ rank: null, checked: true });
    // A page cut down to 10 items (oversized response) cannot prove product #15 left the list.
    expect(rankFromList(found(false), undefined)).toBeUndefined();
    expect(rankFromList({ status: 'unknown', handle: null, source: null, items: [], complete: false }, undefined)).toBeUndefined();
  });
  it('a store without any list of that kind has no product in it', () => {
    expect(rankFromList({ status: 'none', handle: null, source: null, items: [], complete: true }, undefined)).toEqual({ rank: null, checked: true });
  });
});

describe('signals follow the current rank', () => {
  it('a product that left the trending list is no longer Early Trend', () => {
    const product = {
      salesRank: null,
      trendingRank: 2,
      updatedAt: '2026-12-12T00:00:00Z',
      observations: [
        { id: 'a', observedAt: '2026-12-10T00:00:00Z', trendingRank: 2, rankSource: 'shopify_collection:trending' },
        { id: 'b', observedAt: '2026-12-12T00:00:00Z', trendingRank: null, trendingRankChecked: true },
      ] as any,
    };
    const m = extractDualRankMetrics(product, { nowMs: Date.parse('2026-12-13T00:00:00Z') });
    expect(m.trCurrent).toBeNull();
    expect(m.signal).toBe(RankSignalType.UNTRACKED);
  });
});

describe('rank trust is an allow-list', () => {
  it('never treats a Trend Hunter position as TR: it is our own score sort, not a marketplace list', () => {
    const obs = [at('2026-12-10T00:00:00Z', { trendingRank: 2, rankSource: 'trend_hunter:etsy' })];
    expect(resolveCurrentRank(obs, 'trendingRank').value).toBeNull();
  });
  it('rejects legacy ranks from collections whose handle says nothing about sales or momentum', () => {
    // e.g. a product collection the old picker grabbed ("...-copy", "nasa-capsule"): position = merchant's hand order
    const obs = [at('2026-12-10T00:00:00Z', { salesRank: 4, rankSource: 'shopify_collection:nasa-capsule' })];
    expect(resolveCurrentRank(obs, 'salesRank').value).toBeNull();
  });
  it('trusts such a handle once the rank standard vetted the collection by its title (checked flag present)', () => {
    // The picker only uses an unclassifiable handle when the title said "Best Sellers"; it then writes salesRankChecked.
    const obs = [at('2026-12-10T00:00:00Z', { salesRank: 4, rankSource: 'shopify_collection:best', salesRankChecked: true })];
    expect(resolveCurrentRank(obs, 'salesRank').value).toBe(4);
  });
  it('treats a bare "arrivals" collection as recency', () => {
    expect(classifyRankSourceKind('shopify_collection:arrivals')).toBe('recency');
  });
});
