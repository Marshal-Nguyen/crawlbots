import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  AdSchema,
  ExperimentSchema,
  JobState,
  ProductSchema,
  RankSignalType,
  StoreSchema,
  WorkspaceSchema,
} from '@crh/shared';
import {
  buildNicheRadar,
  canonicalProductKey,
  classifyProductNiche,
  classifyRankSignal,
  extractDualRankMetrics,
} from '@crh/analysis';
import { normalizeExternalProductRow } from '@crh/connectors';
import { parseShopifyCollectionsJson, pickShopifyRankCollections } from '@crh/extraction';
import { dbRepository } from '@crh/db';
import { cleanHost, extractStoreDomainsFromAds, scoreStoreRelevance } from '../apps/dashboard/src/lib/niche-discovery';
import { normalizeMetaCardCandidates } from '../apps/dashboard/src/lib/ad-library-collector';
import * as transport from '../apps/worker/src/safe-fetch';
import { processJob } from '../apps/worker/src/index';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-11-28T10:00:00.000Z');
const WS_ID = 'w1111111-1111-1111-1111-111111111111';

function makeObs(id: string, productId: string, daysAgo: number, salesRank: number | null, trendingRank: number | null) {
  return {
    id,
    productId,
    observedAt: new Date(NOW - daysAgo * DAY_MS).toISOString(),
    salePrice: 29.99,
    currency: 'USD',
    salesRank,
    trendingRank,
    rankScope: 'shop' as const,
    rankSource: 'manual',
    collectionMethod: 'manual' as const,
  };
}

describe('Niche classification ("Theo ngách")', () => {
  it('prefers explicit product niche, then store niche, then keyword taxonomy', () => {
    const cosmeticStore = StoreSchema.parse({
      id: 's1111111-1111-1111-1111-111111111111',
      workspaceId: WS_ID,
      name: 'GlowLab',
      domain: 'glowlab.example',
      url: 'https://glowlab.example',
      niche: 'Mỹ phẩm & Làm đẹp',
    });

    expect(
      classifyProductNiche({ title: 'Serum Vitamin C 20%', category: 'Skincare', brand: 'GlowLab', niche: 'Skincare Cao Cấp' }, cosmeticStore)
    ).toBe('Skincare Cao Cấp');

    expect(
      classifyProductNiche({ title: 'Mystery Gift Box', category: 'General', brand: 'GlowLab' }, cosmeticStore)
    ).toBe('Mỹ phẩm & Làm đẹp');

    expect(
      classifyProductNiche({ title: 'Kem chống nắng phổ rộng SPF50+', category: 'General', brand: 'SunCare' })
    ).toBe('Mỹ phẩm & Làm đẹp');

    expect(
      classifyProductNiche({ title: 'Personalized Dog Memorial Car Hanging Ornament', category: 'Gifts' })
    ).toBe('POD · Tưởng niệm (Memorial)');

    expect(
      classifyProductNiche({ title: 'Personalized Dog Mom Custom Coffee Mug', category: 'Gifts' })
    ).toBe('POD · Thú cưng (Pets)');

    expect(
      classifyProductNiche({ title: 'God Says I Am Custom Name Bible Verse Tumbler', category: 'Gifts' })
    ).toBe('POD · Công giáo & Đức tin');

    expect(
      classifyProductNiche({ title: 'Áo Polo Nam Cafe Bo Trơn', category: 'Apparel' })
    ).toBe('Thời trang & Phụ kiện');

    expect(classifyProductNiche({ title: 'Unclassified Item XYZ', category: 'General' })).toBe('Khác');
  });
});

describe('Dual-Rank (R & TR) window extraction and lower-is-better momentum', () => {
  it('extracts R14, R7, R3, R1, R0 and TR14, TR7, TR3, TR1, TR0 with positive delta when rank number drops', () => {
    const pid = 'p1111111-1111-1111-1111-111111111111';
    const product = ProductSchema.parse({
      id: pid,
      workspaceId: WS_ID,
      title: 'Vitamin C Brightening Serum',
      url: 'https://glow.example/products/vit-c',
      salePrice: 29.99,
      currency: 'USD',
      market: 'US',
      observations: [
        makeObs('o14', pid, 14, 180, 140),
        makeObs('o7', pid, 7, 72, 48),
        makeObs('o3', pid, 3, 28, 19),
        makeObs('o1', pid, 1, 14, 9),
        makeObs('o0', pid, 0.1, 9, 5),
      ],
    });

    const m = extractDualRankMetrics(product, { nowMs: NOW });
    expect(m.r14).toBe(180);
    expect(m.r7).toBe(72);
    expect(m.r3).toBe(28);
    expect(m.r1).toBe(14);
    expect(m.rCurrent).toBe(9);
    // Lower rank is better: going from 180 -> 9 is +171 positions gained
    expect(m.rDelta14d).toBe(171);
    expect(m.rDelta7d).toBe(63);
    expect(m.rDelta3d).toBe(19);
    expect(m.rDelta1d).toBe(5);
    expect(m.rDirection).toBe('improving');

    expect(m.tr14).toBe(140);
    expect(m.tr7).toBe(48);
    expect(m.tr3).toBe(19);
    expect(m.tr1).toBe(9);
    expect(m.trCurrent).toBe(5);
    expect(m.trDelta7d).toBe(43);
    expect(m.trDirection).toBe('improving');
    expect(m.signal).toBe(RankSignalType.WINNING);
  });

  it('reports negative delta when rank worsens (number increases) and never creates fake 0 delta from a single point', () => {
    const pid = 'p2222222-2222-2222-2222-222222222222';
    const declining = ProductSchema.parse({
      id: pid,
      workspaceId: WS_ID,
      title: 'Fading Lip Tint',
      url: 'https://glow.example/products/tint',
      salePrice: 18,
      currency: 'USD',
      market: 'US',
      observations: [
        makeObs('o7', pid, 7, 12, 15),
        makeObs('o0', pid, 0.05, 95, 110),
      ],
    });
    const m = extractDualRankMetrics(declining, { nowMs: NOW });
    expect(m.rDelta7d).toBe(-83);
    expect(m.rDirection).toBe('declining');
    expect(m.trDelta7d).toBe(-95);
    expect(m.signal).toBe(RankSignalType.WATCHLIST);

    // Single observation taken yesterday: R1 == current, so delta1d must be null (not fake 0)
    const single = ProductSchema.parse({
      id: 'p3333333-3333-3333-3333-333333333333',
      workspaceId: WS_ID,
      title: 'Yesterday Snapshot Only',
      url: 'https://glow.example/products/single',
      salePrice: 25,
      currency: 'USD',
      market: 'US',
      observations: [makeObs('o1', 'p3333333-3333-3333-3333-333333333333', 1, 20, 8)],
    });
    const mSingle = extractDualRankMetrics(single, { nowMs: NOW });
    expect(mSingle.r1).toBe(20);
    expect(mSingle.rCurrent).toBe(20);
    expect(mSingle.rDelta1d).toBeNull();
  });
});

describe('4-Quadrant Signal Classification (Win vs Design/Creative Trend vs Evergreen)', () => {
  it('classifies low TR + high R as EARLY_TREND (NOT Winning), matching exact domain rule', () => {
    const earlyWithHighR = classifyRankSignal({
      rCurrent: 240,
      trCurrent: 6,
      rDelta3d: null,
      rDelta7d: null,
      trDelta7d: 40,
    });
    expect(earlyWithHighR.signal).toBe(RankSignalType.EARLY_TREND);

    const earlyWithoutR = classifyRankSignal({
      rCurrent: null,
      trCurrent: 12,
      rDelta3d: null,
      rDelta7d: null,
      trDelta7d: null,
    });
    expect(earlyWithoutR.signal).toBe(RankSignalType.EARLY_TREND);
  });

  it('classifies low TR + low R as WINNING, low R + high TR as EVERGREEN, and missing data as UNTRACKED', () => {
    expect(
      classifyRankSignal({ rCurrent: 15, trCurrent: 8, rDelta3d: 5, rDelta7d: 20, trDelta7d: 18 }).signal
    ).toBe(RankSignalType.WINNING);

    expect(
      classifyRankSignal({ rCurrent: 11, trCurrent: 180, rDelta3d: 0, rDelta7d: 2, trDelta7d: -50 }).signal
    ).toBe(RankSignalType.EVERGREEN);

    expect(
      classifyRankSignal({ rCurrent: 210, trCurrent: 195, rDelta3d: null, rDelta7d: null, trDelta7d: null }).signal
    ).toBe(RankSignalType.WATCHLIST);

    expect(
      classifyRankSignal({ rCurrent: null, trCurrent: null, rDelta3d: null, rDelta7d: null, trDelta7d: null }).signal
    ).toBe(RankSignalType.UNTRACKED);
  });

  it('respects configurable Top R / Top TR thresholds', () => {
    // At default 50, R=30 & TR=30 is WINNING; at stricter Top 20, both are > 20 -> WATCHLIST
    expect(
      classifyRankSignal(
        { rCurrent: 30, trCurrent: 30, rDelta3d: null, rDelta7d: null, trDelta7d: null },
        { topRankThreshold: 50, topTrendingThreshold: 50 }
      ).signal
    ).toBe(RankSignalType.WINNING);

    expect(
      classifyRankSignal(
        { rCurrent: 30, trCurrent: 30, rDelta3d: null, rDelta7d: null, trDelta7d: null },
        { topRankThreshold: 20, topTrendingThreshold: 20 }
      ).signal
    ).toBe(RankSignalType.WATCHLIST);
  });
});

describe('Niche Radar cross-store aggregation', () => {
  it('groups products, stores, ads and experiments by niche and sorts Win -> Early Trend -> Evergreen', () => {
    const s1 = StoreSchema.parse({
      id: 's1111111-1111-1111-1111-111111111111',
      workspaceId: WS_ID,
      name: 'GlowLab',
      domain: 'glowlab.example',
      url: 'https://glowlab.example',
      niche: 'Mỹ phẩm & Làm đẹp',
    });
    const s2 = StoreSchema.parse({
      id: 's2222222-2222-2222-2222-222222222222',
      workspaceId: WS_ID,
      name: 'DermaPure',
      domain: 'dermapure.example',
      url: 'https://dermapure.example',
      niche: 'Mỹ phẩm & Làm đẹp',
    });

    const pWin = ProductSchema.parse({
      id: 'p1111111-1111-1111-1111-111111111111',
      workspaceId: WS_ID,
      storeId: s1.id,
      title: 'Retinol Night Serum',
      url: 'https://glowlab.example/products/retinol',
      salePrice: 34,
      currency: 'USD',
      market: 'US',
      salesRank: 12,
      trendingRank: 4,
    });
    const pCreative = ProductSchema.parse({
      id: 'p2222222-2222-2222-2222-222222222222',
      workspaceId: WS_ID,
      storeId: s2.id,
      title: 'Glass Skin Jelly Mask',
      url: 'https://dermapure.example/products/jelly-mask',
      salePrice: 28,
      currency: 'USD',
      market: 'US',
      salesRank: 310,
      trendingRank: 7,
    });
    const pEvergreen = ProductSchema.parse({
      id: 'p3333333-3333-3333-3333-333333333333',
      workspaceId: WS_ID,
      storeId: s2.id,
      title: 'Gentle Daily Cleanser',
      url: 'https://dermapure.example/products/cleanser',
      salePrice: 19,
      currency: 'USD',
      market: 'US',
      salesRank: 9,
      trendingRank: 145,
    });

    const ad = AdSchema.parse({
      id: 'a1111111-1111-1111-1111-111111111111',
      workspaceId: WS_ID,
      storeId: s1.id,
      productId: pWin.id,
      platform: 'meta',
      advertiserName: 'GlowLab',
      sourceUrl: 'https://www.facebook.com/ads/library/?id=123',
      status: 'observed_active',
    });
    const exp = ExperimentSchema.parse({
      id: 'e1111111-1111-1111-1111-111111111111',
      workspaceId: WS_ID,
      productId: pWin.id,
      hypothesis: 'Test UGC hook for Retinol Serum',
      adPlatform: 'meta',
      maxBudget: 500,
      targetCPA: 18,
    });

    const radar = buildNicheRadar([pEvergreen, pCreative, pWin], [s1, s2], [ad], [exp], { nowMs: NOW });
    expect(radar.niches).toHaveLength(1);
    expect(radar.niches[0]!.niche).toBe('Mỹ phẩm & Làm đẹp');
    expect(radar.niches[0]!.storeCount).toBe(2);
    expect(radar.niches[0]!.winningCount).toBe(1);
    expect(radar.niches[0]!.earlyTrendCount).toBe(1);
    expect(radar.niches[0]!.evergreenCount).toBe(1);
    expect(radar.niches[0]!.adsCount).toBe(1);
    expect(radar.niches[0]!.experimentsCount).toBe(1);

    // Priority order: Winning -> Early Trend -> Evergreen
    expect(radar.entries.map((e) => e.product.id)).toEqual([pWin.id, pCreative.id, pEvergreen.id]);
    expect(radar.entries[0]!.linkedAdsCount).toBe(1);
    expect(radar.entries[0]!.linkedExperimentsCount).toBe(1);
  });
});

describe('Repository persistence, CSV historical R/TR import & Shopify best-selling crawl', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('imports CSV rows with niche and R14/R7/R3/R1 + TR14/TR7/TR3/TR1 checkpoints and preserves rank metrics', async () => {
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Cosmetics Research',
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    const imported = await dbRepository.importRecords(ws.id, 'products', [
      {
        title: 'Peptide Lip Balm',
        brand: 'GlowLab',
        niche: 'Mỹ phẩm & Làm đẹp',
        salePrice: 22,
        originalPrice: 28,
        url: 'https://glowlab-import.example/products/peptide-lip-balm',
        category: 'Skincare',
        salesRank: 11,
        trendingRank: 5,
        r1: 16,
        r3: 32,
        r7: 78,
        r14: 190,
        tr1: 7,
        tr3: 18,
        tr7: 49,
        tr14: 120,
      },
    ]);
    expect(imported.importedCount).toBe(1);
    const [prod] = await dbRepository.getProducts(ws.id);
    expect(prod.niche).toBe('Mỹ phẩm & Làm đẹp');
    expect(prod.salesRank).toBe(11);
    expect(prod.trendingRank).toBe(5);

    const metrics = extractDualRankMetrics(prod);
    expect(metrics.rCurrent).toBe(11);
    expect(metrics.r1).toBe(16);
    expect(metrics.r3).toBe(32);
    expect(metrics.r7).toBe(78);
    expect(metrics.r14).toBe(190);
    expect(metrics.trCurrent).toBe(5);
    expect(metrics.tr7).toBe(49);
    expect(metrics.rDelta7d).toBe(67);
    expect(metrics.signal).toBe(RankSignalType.WINNING);
  });

  it('records and updates dual-rank snapshots via recordRankSnapshots without creating fake price changes', async () => {
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Rank Snapshots WS',
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    const prod = await dbRepository.createProduct(
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Snail Mucin Essence',
        url: 'https://kbeauty.example/products/snail-mucin',
        salePrice: 24,
        currency: 'USD',
        market: 'US',
      })
    );

    const nowMs = Date.now();
    const updated = await dbRepository.recordRankSnapshots(
      prod.id,
      [
        { observedAt: new Date(nowMs - 7 * DAY_MS).toISOString(), salesRank: 210, trendingRank: 45, rankScope: 'shop', rankSource: 'manual' },
        { observedAt: new Date(nowMs - 1 * DAY_MS).toISOString(), salesRank: 180, trendingRank: 9, rankScope: 'shop', rankSource: 'manual' },
        { observedAt: new Date(nowMs).toISOString(), salesRank: 165, trendingRank: 6, rankScope: 'shop', rankSource: 'manual' },
      ],
      ws.id,
      'Analyst'
    );
    expect(updated).not.toBeNull();
    expect(updated!.salesRank).toBe(165);
    expect(updated!.trendingRank).toBe(6);
    // Every observation keeps the same price (24), so no fake price movement is introduced
    expect(updated!.observations.every((o) => o.salePrice === 24)).toBe(true);
    const m = extractDualRankMetrics(updated!, { nowMs: nowMs + 1000 });
    expect(m.signal).toBe(RankSignalType.EARLY_TREND);
    expect(m.trDelta7d).toBe(39);
  });

  // Shopify ignores `sort_by` on products.json (verified live 2026-12-15: identical order with and without it),
  // so R must come from the merchant's own best-seller collection, never from `?sort_by=best-selling`.
  it('captures salesRank from the store best-seller collection during store_check, never from sort_by', async () => {
    const domain = 'bestrank-shop.example';
    vi.stubEnv('CRH_COLLECTION_ENABLED', 'true');
    vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', domain);
    vi.stubEnv('CRH_DOMAIN_GAP_MS', '0');

    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Shopify Rank Crawl',
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    await dbRepository.createStore(
      StoreSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        name: 'BestRank Beauty',
        domain,
        url: `https://${domain}`,
        niche: 'Mỹ phẩm & Làm đẹp',
      })
    );

    const pA = { id: 101, handle: 'cleanser-a', title: 'Cleanser A', vendor: 'BestRank', product_type: 'Skincare', variants: [{ title: 'Default', price: '25.00', compare_at_price: null, available: true }] };
    const pB = { id: 102, handle: 'serum-b', title: 'Serum B', vendor: 'BestRank', product_type: 'Skincare', variants: [{ title: 'Default', price: '39.00', compare_at_price: null, available: true }] };

    const fetched: string[] = [];
    vi.spyOn(transport, 'safeFetch').mockImplementation(async (url: string) => {
      fetched.push(url);
      if (url === `https://${domain}/robots.txt`) return { status: 200, html: 'User-agent: *\nDisallow:', url };
      if (url === `https://${domain}/`) {
        return {
          status: 200,
          html: '<html><script>window.Shopify={};Shopify.currency={"active":"USD","rate":"1.0"};</script></html>',
          url,
        };
      }
      if (url === `https://${domain}/products.json?limit=250&page=1`) {
        return { status: 200, html: JSON.stringify({ products: [pA, pB] }), url };
      }
      if (url === `https://${domain}/collections.json?limit=250`) {
        return { status: 200, html: JSON.stringify({ collections: [{ handle: 'best-sellers', title: 'Best Sellers', products_count: 2 }] }), url };
      }
      if (url === `https://${domain}/collections/best-sellers/products.json?limit=250&page=1`) {
        // Serum B is #1 best-selling, Cleanser A is #2
        return { status: 200, html: JSON.stringify({ products: [pB, pA] }), url };
      }
      return { status: 404, html: 'not found', url };
    });

    const created = await dbRepository.createJob({
      workspaceId: ws.id,
      targetUrl: `https://${domain}`,
      domain,
      kind: 'store_check',
      market: 'US',
      state: JobState.QUEUED,
      priority: 1,
      attemptCount: 0,
      maxAttempts: 3,
      isDemo: false,
    });
    await processJob(created.id);

    const prods = await dbRepository.getProducts(ws.id);
    const serum = prods.find((p) => p.url.endsWith('/serum-b'))!;
    const cleanser = prods.find((p) => p.url.endsWith('/cleanser-a'))!;
    expect(serum.salesRank).toBe(1);
    expect(serum.niche).toBeUndefined();
    expect(classifyProductNiche(serum, { niche: 'Mỹ phẩm & Làm đẹp', tags: [], name: 'BestRank Beauty' })).toBe('Mỹ phẩm & Làm đẹp');
    expect(serum.observations[0]!.rankSource).toBe('shopify_collection:best-sellers');
    expect(cleanser.salesRank).toBe(2);
    expect(fetched.some((u) => u.includes('sort_by'))).toBe(false);
  });
});

describe('Universal Custom Niches & External Tool CSV Presets (Industry-Agnostic)', () => {
  it('supports arbitrary user-defined niches via keywords and surfaces empty custom niches in radar', async () => {
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Multi-Niche Freedom WS',
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    const pickleball = await dbRepository.createNiche({
      workspaceId: ws.id,
      name: 'Pickleball Gear',
      keywords: ['pickleball', 'carbon paddle', 'court'],
      targetMarkets: ['US'],
    });
    const matcha = await dbRepository.createNiche({
      workspaceId: ws.id,
      name: 'Matcha Ceremonial',
      keywords: ['matcha', 'chasen', 'ceremonial'],
      targetMarkets: ['US'],
    });
    const niches = await dbRepository.getNiches(ws.id);
    expect(niches).toHaveLength(2);

    const paddle = ProductSchema.parse({
      id: 'p9999999-9999-9999-9999-999999999999',
      workspaceId: ws.id,
      title: 'Pro T700 Raw Carbon Pickleball Paddle',
      url: 'https://pbshop.example/products/pro-paddle',
      salePrice: 129,
      currency: 'USD',
      market: 'US',
      salesRank: 8,
      trendingRank: 3,
    });
    expect(classifyProductNiche(paddle, null, niches)).toBe('Pickleball Gear');

    const radar = buildNicheRadar([paddle], [], [], [], { customNiches: niches });
    // Both custom niches appear even though Matcha has 0 products yet
    expect(radar.niches.map((n) => n.niche)).toContain(pickleball.name);
    expect(radar.niches.map((n) => n.niche)).toContain(matcha.name);
    const pbSummary = radar.niches.find((n) => n.niche === 'Pickleball Gear')!;
    expect(pbSummary.isCustom).toBe(true);
    expect(pbSummary.winningCount).toBe(1);
    expect(pbSummary.avgPrice).toBe(129);
  });

  it('normalizes CSV rows from ShopHunter, Kalodata/FastMoss, and Helium 10/Keepa automatically', () => {
    const shophunter = normalizeExternalProductRow({
      'Product Name': 'Snail Mucin Serum',
      'Product URL': 'https://kbeauty.example/products/snail',
      Store: 'KBeauty Lab',
      Price: '$24.50',
      'Best Seller Rank': '#12',
      'Trend Rank': '#4',
      '30d Sales': '1,250',
      '30d Revenue': '$30,625',
    }, { defaultNiche: 'Korean Skincare' });
    expect(shophunter).toMatchObject({
      title: 'Snail Mucin Serum',
      url: 'https://kbeauty.example/products/snail',
      storeName: 'KBeauty Lab',
      salePrice: 24.5,
      salesRank: 12,
      trendingRank: 4,
      estimatedMonthlySales: 1250,
      estimatedMonthlyRevenue: 30625,
      niche: 'Korean Skincare',
    });

    const helium = normalizeExternalProductRow({
      Title: 'Ceramic Matcha Whisk Set',
      URL: 'https://zenmatcha.example/products/whisk',
      Price: '39.99',
      BSR: '45',
      'BSR 7d': '120',
      'BSR 14d': '310',
    });
    expect(helium).toMatchObject({
      title: 'Ceramic Matcha Whisk Set',
      salesRank: 45,
      r7: 120,
      r14: 310,
    });
  });

  it('extracts clean competitor domains from Meta Ads landing URLs, unwraps l.facebook.com shims, and filters out social wrappers', () => {
    expect(cleanHost('https://www.glossier.com/products/balm')).toBe('glossier.com');
    expect(
      cleanHost('https://l.facebook.com/l.php?u=https%3A%2F%2Ffindersseekers.com%2Fbogo%2F&h=AT123')
    ).toBe('findersseekers.com');
    expect(cleanHost('https://metastatus.com/ads-transparency')).toBeNull();
    expect(cleanHost('https://www.facebook.com/ads/library/')).toBeNull();
    expect(cleanHost('http://127.0.0.1:3333')).toBeNull();

    const domains = extractStoreDomainsFromAds([
      { platform: 'meta', advertiserName: 'A', format: 'video', headline: 'H', adCopy: 'C', hookText: 'H', cta: 'Shop', landingUrl: 'https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.gemloader.com%2Fproducts%2Fbox&h=abc', sourceUrl: 'https://facebook.com/ads/library/?id=1', country: 'US', status: 'observed_active' },
      { platform: 'meta', advertiserName: 'A', format: 'video', headline: 'H2', adCopy: 'C2', hookText: 'H2', cta: 'Shop', landingUrl: 'https://gemloader.com/products/case', sourceUrl: 'https://facebook.com/ads/library/?id=2', country: 'US', status: 'observed_active' },
      { platform: 'meta', advertiserName: 'C', format: 'image', headline: 'Retro Game Box', adCopy: 'Shop now at retrocity.net', hookText: 'Retro', cta: 'Shop', sourceUrl: 'https://facebook.com/ads/library/?id=4', country: 'US', status: 'observed_active' },
      { platform: 'meta', advertiserName: 'B', format: 'video', headline: 'H3', adCopy: 'C3', hookText: 'H3', cta: 'Shop', landingUrl: 'https://linktr.ee/brand', sourceUrl: 'https://facebook.com/ads/library/?id=3', country: 'US', status: 'observed_active' },
    ]);
    expect(domains.get('gemloader.com')).toBe(2);
    expect(domains.get('retrocity.net')).toBe(1);
    expect(domains.has('linktr.ee')).toBe(false);
  });

  it('scores store relevance accurately and marks off-niche Meta Ads noise as low relevance', () => {
    const match = scoreStoreRelevance(
      {
        domain: 'retrocity.net',
        storeName: 'Retrocity',
        foundVia: 'meta_ads',
        sampleTitles: ['Retro Kid Handheld Game Box 10000 Games', 'Retro Controller Pro'],
      },
      ['game box', 'retro console']
    );
    expect(match.relevanceLevel).toBe('high');
    expect(match.relevanceScore).toBeGreaterThanOrEqual(45);

    const noise = scoreStoreRelevance(
      {
        domain: 'shop.pipitea.com',
        storeName: 'Pipitea',
        foundVia: 'meta_ads',
        sampleTitles: ['Organic Herbal Cholesterol Tea', 'Blood Pressure Support Pack'],
      },
      ['game box'],
      [
        {
          platform: 'meta',
          advertiserName: 'Cholesterol Relief Community',
          format: 'video',
          headline: 'Lower cholesterol naturally',
          adCopy: 'Unbox your daily wellness tea',
          hookText: 'Lower cholesterol',
          cta: 'Learn More',
          sourceUrl: 'https://facebook.com/ads/library/?id=9',
          country: 'US',
          status: 'observed_active',
        },
      ]
    );
    expect(noise.relevanceLevel).toBe('low');
    expect(noise.relevanceScore).toBeLessThan(20);
  });

  // New-arrival lists are ordered by date and featured lists by hand: a position there says nothing about demand.
  it('dynamically picks Shopify best-sellers (R) and momentum (TR) collection handles, never new-arrivals or featured', () => {
    const parsed = parseShopifyCollectionsJson({
      collections: [
        { handle: 'all', title: 'All Products', products_count: 500 },
        { handle: 'empty-viral', title: 'Viral Picks', products_count: 0 },
        { handle: 'bestsellers', title: 'Customer Best Sellers', products_count: 42 },
        { handle: 'tiktok-viral', title: 'TikTok Viral Hits', products_count: 18 },
        { handle: 'new-arrivals', title: 'New Arrivals', products_count: 35 },
        { handle: 'groovy-new-arrivals', title: 'Hot New Arrivals', products_count: 40 },
        { handle: 'featured', title: 'Featured', products_count: 12 },
        { handle: 'new-dad-gifts', title: 'Hot New Dad Gifts', products_count: 20 },
      ],
    });
    const picked = pickShopifyRankCollections(parsed);
    expect(picked.bestSellerHandles[0]).toBe('bestsellers');
    expect(picked.trendingHandles[0]).toBe('tiktok-viral');
    expect(picked.trendingHandles).not.toContain('new-arrivals');
    expect(picked.trendingHandles).not.toContain('groovy-new-arrivals');
    expect(picked.trendingHandles).not.toContain('featured');
    // "new dad" is a theme, not a recency list: the momentum word in the title still counts.
    expect(picked.trendingHandles).toContain('new-dad-gifts');
    expect(picked.trendingHandles).not.toContain('empty-viral');
    expect(picked.trendingHandles).not.toContain('bestsellers');
  });

  it('auto-links Ads to Products by canonical URL, computes maxAdActiveDays, and flags strict keyword matches', () => {
    expect(canonicalProductKey('https://www.retrocity.net/products/retrokid/?utm_source=fb')).toBe(
      'retrocity.net/products/retrokid'
    );

    const store = StoreSchema.parse({
      id: 's9999999-9999-4999-8999-999999999991',
      workspaceId: WS_ID,
      name: 'HeyWondr',
      domain: 'heywondr.com',
      url: 'https://heywondr.com',
      niche: 'Game Box',
    });
    const onNicheProd = ProductSchema.parse({
      id: 'p9999999-9999-4999-8999-999999999991',
      workspaceId: WS_ID,
      storeId: store.id,
      title: 'FamilyStick Retro Game Box Console',
      url: 'https://heywondr.com/products/familystick',
      salePrice: 49,
      currency: 'USD',
      market: 'US',
      salesRank: 8,
      trendingRank: 3,
    });
    const offNicheProd = ProductSchema.parse({
      id: 'p9999999-9999-4999-8999-999999999992',
      workspaceId: WS_ID,
      storeId: store.id,
      title: 'WarmWalk Stroller Gloves',
      url: 'https://heywondr.com/products/stroller-gloves',
      salePrice: 29,
      currency: 'USD',
      market: 'US',
      salesRank: 25,
    });
    const ad = AdSchema.parse({
      id: 'a9999999-9999-4999-8999-999999999991',
      workspaceId: WS_ID,
      storeId: store.id,
      platform: 'meta',
      advertiserName: 'HeyWondr',
      headline: 'FamilyStick Game Box',
      landingUrl: 'https://www.heywondr.com/products/familystick?utm_campaign=scale',
      sourceUrl: 'https://facebook.com/ads/library/?id=1875599653605198',
      status: 'observed_active',
      activeDays: 29,
    });
    const customNiches = [
      { id: 'c1111111-1111-4111-8111-111111111111', workspaceId: WS_ID, name: 'Game Box', keywords: ['game box', 'console', 'retro'], targetMarkets: ['US'] },
    ];

    const radar = buildNicheRadar([onNicheProd, offNicheProd], [store], [ad], [], { nowMs: NOW, customNiches });
    const eOn = radar.entries.find((e) => e.product.id === onNicheProd.id)!;
    const eOff = radar.entries.find((e) => e.product.id === offNicheProd.id)!;
    expect(eOn.linkedAdsCount).toBe(1);
    expect(eOn.maxAdActiveDays).toBe(29);
    expect(eOn.matchesNicheKeywords).toBe(true);
    expect(eOff.linkedAdsCount).toBe(0);
    expect(eOff.storeAdsCount).toBe(1);
    expect(eOff.matchesNicheKeywords).toBe(false);
  });

  it('strips zero-width characters, Meta UI chrome, and date-range noise when normalizing Meta Ad cards', () => {
    const cleaned = normalizeMetaCardCandidates(
      [
        {
          libraryId: '111111111111',
          advertiserName: '\u200b',
          text: '1 Jun 2026 - 14 Nov 2026\nSearch by keyword or advertiser',
          headline: '1 Jun 2026 - 14 Nov 2026',
          landingUrl: '',
        },
        {
          libraryId: '222222222222',
          advertiserName: '\u200bRetroCity\u200b',
          text: 'Search by keyword or advertiser\nPlay 10,000 classic retro games on one pocket game box!',
          headline: '1 Jun 2026 - 14 Nov 2026',
          cta: 'Shop Now',
          landingUrl: 'https://retrocity.net/products/retrokid/',
          startedText: 'Started running on Nov 10, 2026',
        },
      ],
      'game box',
      'US'
    );
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].advertiserName).toBe('RetroCity');
    expect(cleaned[0].headline).toContain('10,000 classic retro games');
    expect(cleaned[0].adCopy).not.toContain('Search by keyword');
  });

  it('rejects internal/SSRF hostnames in cleanHost, preserves R on TR-only snapshot, and parses EU/currency prices', async () => {
    expect(cleanHost('metadata.google.internal')).toBeNull();
    expect(cleanHost('service.local')).toBeNull();
    expect(cleanHost('http://[::ffff:127.0.0.1]/admin')).toBeNull();

    const parsedEu = normalizeExternalProductRow({
      Title: 'Espresso Scale',
      URL: 'https://coffee.example/products/scale',
      Price: '24,99 EUR',
      originalPrice: 'N/A',
      BSR: '14',
    });
    expect(parsedEu.salePrice).toBe(24.99);
    expect(parsedEu.originalPrice).toBeUndefined();
    expect(parsedEu.salesRank).toBe(14);

    // Ensure TR-only snapshot within 6h does not wipe existing R on the same manual snapshot
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Preserve R on TR Update WS',
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    const prod = await dbRepository.createProduct(
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Smart Tumbler',
        url: 'https://tumbler.example/products/smart',
        salePrice: 39,
        currency: 'USD',
        market: 'US',
      })
    );
    const nowIso = new Date().toISOString();
    await dbRepository.recordRankSnapshots(prod.id, [{ observedAt: nowIso, salesRank: 12, rankSource: 'manual' }], ws.id, 'A');
    const afterTr = await dbRepository.recordRankSnapshots(prod.id, [{ observedAt: nowIso, trendingRank: 4, rankSource: 'manual' }], ws.id, 'A');
    expect(afterTr?.salesRank).toBe(12);
    expect(afterTr?.trendingRank).toBe(4);
  });
});
