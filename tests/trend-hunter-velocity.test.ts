import { describe, expect, it } from 'vitest';
import { CommerceResearchRepository } from '../packages/db/src/repository';
import { DataMode, ResearchWorkflowState } from '../packages/shared/src/enums';
import { NicheTrendIntelSchema } from '../packages/shared/src/schemas';
import { clusterAdsByVelocity, extractAdConceptTokens } from '../packages/analysis/src/ad-velocity';
import {
  detectProductTrendPlatform,
  isMultiPlatformTrendProduct,
  matchesSmartNicheSubject,
} from '../packages/analysis/src/niche-ranking';
import { PLUGGABLE_PROVIDERS, normalizeExternalProductRow } from '../packages/connectors/src/tool-presets';
import { isAllowedIntegrationKey } from '../apps/dashboard/src/lib/integration-keys';
import {
  buildHeuristicTrendBrief,
  classifyBreakoutIntent,
  cleanProductTitle,
  isShoppingItemRelevantToKeyword,
  parsePriceFromSnippet,
  scoreTrendProduct,
  type DiscoveredTrendProduct,
} from '../apps/dashboard/src/lib/trend-product-hunter';
import { cleanHost } from '../apps/dashboard/src/lib/niche-discovery';
import { normalizeApifyMetaAdItems } from '../apps/dashboard/src/lib/ad-library-collector';

describe('Trend Product Hunter & Ad Velocity Upgrade', () => {
  it('registers pluggable API keys for Etsy, SerpApi Google Trends, and Apify cleanly', () => {
    const allKeys = PLUGGABLE_PROVIDERS.flatMap((p) => p.envKeys);
    expect(allKeys).toContain('ETSY_API_KEY');
    expect(allKeys).toContain('SERPAPI_API_KEY');
    expect(allKeys).toContain('APIFY_API_TOKEN');

    expect(isAllowedIntegrationKey('ETSY_API_KEY')).toBe(true);
    expect(isAllowedIntegrationKey('SERPAPI_API_KEY')).toBe(true);
    expect(isAllowedIntegrationKey('APIFY_API_TOKEN')).toBe(true);
    expect(isAllowedIntegrationKey('RANDOM_UNTRUSTED_ENV')).toBe(false);

    const etsyRow = normalizeExternalProductRow(
      {
        'Listing Title': 'Personalized Leather Wallet Gift For Husband',
        'Listing URL': 'https://www.etsy.com/listing/4357269329/personalized-wallet',
        'Shop Name': 'CustomLeatherCo',
        Price: '$34.95',
        Reviews: '218',
        Rating: '4.9',
        'Trend Rank': '2',
      },
      { preset: 'etsy_trend', defaultNiche: 'Gift for Husband' }
    );
    expect(etsyRow.title).toBe('Personalized Leather Wallet Gift For Husband');
    expect(etsyRow.url).toBe('https://www.etsy.com/listing/4357269329/personalized-wallet');
    expect(etsyRow.salePrice).toBe(34.95);
    expect(etsyRow.reviewCount).toBe(218);
    expect(etsyRow.trendingRank).toBe(2);
    expect(etsyRow.niche).toBe('Gift for Husband');
  });

  it('clusters multi-store ad waves and 7-day creative bursts accurately', () => {
    const ads = [
      {
        id: 'ad-1',
        advertiserName: 'Sentimental Gifts Co',
        headline: 'To My Husband Engraved Leather Wallet - Anniversary Gift',
        hookText: 'To my husband: never forget how much I love you engraved leather wallet',
        landingUrl: 'https://sentimentalgifts.example.com/products/husband-leather-wallet',
        activeDays: 3,
      },
      {
        id: 'ad-2',
        advertiserName: 'Forever Couple Store',
        headline: 'Engraved Leather Wallet For Husband Anniversary Gift',
        hookText: 'Never forget how much I love you - custom leather wallet for husband',
        landingUrl: 'https://forevercouple.example.com/products/custom-husband-leather-wallet',
        activeDays: 5,
      },
      {
        id: 'ad-3',
        advertiserName: 'Whiskey Heritage',
        headline: 'Custom Whiskey Decanter Set for Husband',
        hookText: 'Upgrade his home bar with an engraved whiskey decanter set',
        landingUrl: 'https://whiskeyheritage.example.com/products/whiskey-decanter',
        activeDays: 28,
      },
    ];

    const tokens = extractAdConceptTokens(ads[0]!);
    expect(tokens).toContain('husband');
    expect(tokens).toContain('leather');
    expect(tokens).toContain('wallet');

    const clusters = clusterAdsByVelocity(ads);
    expect(clusters.length).toBe(2);

    const wave = clusters[0]!;
    expect(wave.velocityTier).toBe('multi_store_wave');
    expect(wave.totalAds).toBe(2);
    expect(wave.uniqueAdvertisers).toBe(2);
    expect(wave.newAds7d).toBe(2);

    const evergreen = clusters[1]!;
    expect(evergreen.velocityTier).toBe('evergreen_proven');
    expect(evergreen.provenAds14dPlus).toBe(1);
    expect(evergreen.maxActiveDays).toBe(28);

    // Prepending an unrelated ad must keep existing clusterIds deterministic/stable
    const clustersAfterPrepend = clusterAdsByVelocity([
      {
        id: 'ad-new',
        advertiserName: 'Golf Gear Shop',
        headline: 'Personalized Golf Ball Marker Gift',
        hookText: 'Custom golf ball marker for tournament players',
        landingUrl: 'https://golfgear.example.com/products/golf-marker',
        activeDays: 2,
      },
      ...ads,
    ]);
    const waveAfter = clustersAfterPrepend.find((c) => c.totalAds === 2)!;
    expect(waveAfter.clusterId).toBe(wave.clusterId);
  });

  it('upserts trend products in a single batch with contiguous Niche TR rank and no duplicate observations', async () => {
    const repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({
      name: 'Gift Trend Test WS',
      industry: 'Gifts & POD',
      targetMarket: 'US',
      reportingCurrency: 'USD',
      tags: [],
    });

    const saved = await repo.upsertTrendProductsBatch(
      ws.id,
      [
        {
          product: {
            workspaceId: ws.id,
            storeName: 'Etsy',
            title: 'Personalized Husband Leather Wallet',
            category: 'Accessories',
            niche: 'Gift for Husband',
            url: 'https://www.etsy.com/listing/4357269329/wallet',
            additionalImages: [],
            market: 'US',
            currency: 'USD',
            salePrice: 32.5,
            originalPrice: null,
            reviewCount: 217,
            reviewRating: 4.9,
            trendingRank: 1,
            salesRank: null,
            variants: [],
            observations: [],
            completenessScore: 85,
            workflowState: ResearchWorkflowState.DISCOVERED,
            isDemo: false,
            dataMode: DataMode.OBSERVED,
          },
          trendingRank: 1,
          rankSource: 'trend_hunter:etsy',
          notes: 'Trend Hunter TR#1',
        },
      ],
      'Tester'
    );

    expect(saved).toHaveLength(1);
    expect(saved[0]!.trendingRank).toBe(1);
    expect(saved[0]!.observations).toHaveLength(1);
    expect(saved[0]!.observations[0]!.rankScope).toBe('niche');
    expect(saved[0]!.observations[0]!.rankSource).toBe('trend_hunter:etsy');
  });

  it('parses multi-currency snippet prices without inventing fake numbers and builds deterministic trend brief', () => {
    expect(parsePriceFromSnippet('Funny Husband T-Shirt $24.98 Free shipping', 'USD')).toEqual({
      amount: 24.98,
      currency: 'USD',
    });
    expect(parsePriceFromSnippet('Luxury Watch Box £49.50 in stock', 'USD')).toEqual({
      amount: 49.5,
      currency: 'GBP',
    });
    expect(parsePriceFromSnippet('Set Quà Cao Cấp €1.250,99 Freeship', 'USD')).toEqual({
      amount: 1250.99,
      currency: 'EUR',
    });
    expect(parsePriceFromSnippet('No price disclosed in this TikTok video', 'USD')).toEqual({
      amount: null,
      currency: 'USD',
    });

    expect(classifyBreakoutIntent('personalized gift for husband')).toBe('Cá nhân hóa / POD');
    expect(classifyBreakoutIntent('gift for husband christmas')).toBe('Dịp lễ / Mùa vụ');
    expect(classifyBreakoutIntent('funny gag gift for husband')).toBe('Góc hài hước (Viral)');

    expect(isShoppingItemRelevantToKeyword("Old Navy Women's V-Neck T-Shirt", 'gift for husband')).toBe(false);
    expect(isShoppingItemRelevantToKeyword("Matching Couple Hoodies for Husband and Women's Fit", 'gift for husband')).toBe(true);
    expect(isShoppingItemRelevantToKeyword('Duluth Leather Bi-Fold Wallet', 'gift for husband')).toBe(true);

    expect(cleanHost('https://www.theknot.com/content/gifts-for-husband')).toBeNull();
    expect(cleanHost('https://www.womansday.com/life/gifts/')).toBeNull();
    // Ensure UTF-16 emoji slicing at boundary 180 never leaves a lone surrogate (PostgreSQL JSONB 22P02 protection)
    const boundaryEmojiTitle = `${'A'.repeat(179)}👟 Extra trailing text`;
    const cleanedEmojiTitle = cleanProductTitle(boundaryEmojiTitle);
    expect(cleanedEmojiTitle.isWellFormed()).toBe(true);
    expect(cleanedEmojiTitle).toBe('A'.repeat(179));

    const scored = scoreTrendProduct({
      sourcePlatform: 'etsy',
      isRecent30d: true,
      rating: 4.9,
      reviewCount: 217,
      hasBestsellerBadge: true,
      hasVelocityBadge: true,
      position: 1,
    });
    expect(scored.trendScore).toBeGreaterThanOrEqual(80);
    expect(scored.trendTier).toBe('hot_winning');

    const sampleProducts: DiscoveredTrendProduct[] = [
      {
        id: 'tp-1',
        title: 'Personalized Engraved Leather Wallet for Husband',
        url: 'https://www.etsy.com/listing/123456789/wallet',
        domain: 'etsy.com',
        storeName: 'Etsy',
        sourcePlatform: 'etsy',
        salePrice: 29.99,
        originalPrice: null,
        currency: 'USD',
        rating: 4.9,
        reviewCount: 410,
        badges: ['Etsy Bestseller'],
        trendScore: 88,
        trendTier: 'hot_winning',
        reasonVi: 'Top Etsy #1',
      },
      {
        id: 'tp-2',
        title: 'Funny Whiskey Glass Gift for Husband',
        url: 'https://www.amazon.com/dp/B09ABCDEFG',
        domain: 'amazon.com',
        storeName: 'Amazon',
        sourcePlatform: 'amazon',
        salePrice: 19.99,
        originalPrice: null,
        currency: 'USD',
        rating: 4.8,
        reviewCount: 1200,
        badges: ['1K+ bought in past month'],
        trendScore: 86,
        trendTier: 'hot_winning',
        reasonVi: '1K+ bought in past month',
      },
    ];

    const brief = buildHeuristicTrendBrief({
      keyword: 'gift for husband',
      country: 'US',
      defaultCurrency: 'USD',
      products: sampleProducts,
      breakoutKeywords: [
        {
          query: 'personalized gift for husband',
          growthLabel: 'Breakout 🔥',
          intentTag: 'Cá nhân hóa / POD',
          source: 'google_autocomplete',
          score: 92,
        },
      ],
      adClusters: [],
    });

    expect(brief.priceSweetSpot.min).toBe(19.99);
    expect(brief.priceSweetSpot.max).toBe(29.99);
    expect(brief.priceSweetSpot.median).toBe(24.99);
    expect(brief.topProductFormats.length).toBeGreaterThanOrEqual(2);
    expect(brief.winningAngles.length).toBe(3);
  });

  it('normalizes Apify Meta Ad Library items accurately for US commercial ads', () => {
    const normalized = normalizeApifyMetaAdItems(
      [
        {
          adArchiveID: '1915756822226714',
          pageName: 'Sugar Spring',
          isActive: true,
          startDateFormatted: '2026-12-01T07:00:00.000Z',
          endDateFormatted: '2026-12-15T08:00:00.000Z',
          snapshot: {
            title: 'Special Engraved Gift For Your Husband',
            ctaText: 'Shop now',
            displayFormat: 'VIDEO',
            caption: 'sugarspring.co',
            linkUrl: 'https://sugarspring.co/products/to-my-husband-gift-set',
            body: { text: 'Order this sentimental gift set today for your husband!' },
            videos: [{ videoPreviewImageUrl: 'https://scontent.example.com/preview.jpg' }],
          },
        },
      ],
      'gift for husband',
      'US'
    );

    expect(normalized).toHaveLength(1);
    expect(normalized[0]!.externalAdId).toBe('1915756822226714');
    expect(normalized[0]!.advertiserName).toBe('Sugar Spring');
    expect(normalized[0]!.format).toBe('video');
    expect(normalized[0]!.landingUrl).toBe('https://sugarspring.co/products/to-my-husband-gift-set');
    expect(normalized[0]!.creativeMediaUrl).toBe('https://scontent.example.com/preview.jpg');
    expect(normalized[0]!.status).toBe('observed_active');
    expect(normalized[0]!.activeDays).toBeGreaterThanOrEqual(10);
  });

  it('separates multi-platform trend products, filters off-niche store catalog items, and persists niche trendIntel', async () => {
    expect(
      detectProductTrendPlatform(
        { url: 'https://www.etsy.com/listing/12345/husband-wallet', observations: [] },
        'trend_hunter:etsy'
      )
    ).toBe('etsy');
    expect(
      detectProductTrendPlatform(
        { url: 'https://www.tiktok.com/@creator/video/987654321', observations: [] },
        'trend_hunter:tiktok'
      )
    ).toBe('tiktok');
    expect(
      detectProductTrendPlatform(
        { url: 'https://faithcorner.com/products/pocket-hug', observations: [] },
        'trend_hunter:shopify_d2c'
      )
    ).toBe('shopify_d2c');
    expect(
      isMultiPlatformTrendProduct(
        { url: 'https://sugarspring.co/products/to-my-daughter-necklace', observations: [] },
        'shopify_collection:trending-products-of-the-month'
      )
    ).toBe(false);

    const kw = ['gift for husband', 'personalized gift for husband', 'husband anniversary gift'];
    expect(
      matchesSmartNicheSubject(
        { title: 'To My Husband - Never Forget That I Love You - Luxury Necklace', category: 'Jewelry' },
        'Gift for Husband',
        kw
      )
    ).toBe(true);
    expect(
      matchesSmartNicheSubject(
        { title: 'Custom Name Anniversary Mug - Gift For Couple, Wife/Husband', category: 'Mugs' },
        'Gift for Husband',
        kw
      )
    ).toBe(true);
    expect(
      matchesSmartNicheSubject(
        { title: 'To My Daughter - Love Dad - Interlocking Hearts Necklace', category: 'Jewelry' },
        'Gift for Husband',
        kw
      )
    ).toBe(false);
    expect(
      matchesSmartNicheSubject(
        { title: 'Dear Mom - Thank You For Everything Blanket', category: 'Blanket' },
        'Gift for Husband',
        kw
      )
    ).toBe(false);
    expect(
      matchesSmartNicheSubject(
        { title: 'MagicMani Nail Art Pens For Kids', category: 'Toys' },
        'Gift for Husband',
        kw
      )
    ).toBe(false);
    expect(
      matchesSmartNicheSubject(
        { title: 'Carbon Fiber Pickleball Paddle Pro 16mm', category: 'Sports' },
        'Pickleball Paddle',
        ['pickleball paddle']
      )
    ).toBe(true);

    const repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({
      name: 'Gift For Husband WS',
      slug: 'gift-for-husband-ws',
      targetMarket: 'US',
      reportingCurrency: 'USD',
      objective: 'Test trendIntel persistence',
      leadOwner: 'Tester',
      tags: ['test'],
      isDemo: false,
      dataMode: DataMode.USER_ENTERED,
    });
    const createdNiche = await repo.createNiche({
      workspaceId: ws.id,
      name: 'Gift for Husband',
      keywords: kw,
      targetMarkets: ['US'],
      trendIntel: {
        updatedAt: '2026-12-15T02:00:00.000Z',
        breakoutKeywords: [{ query: 'personalized gift for husband', growthLabel: '+250%' }],
        topProductFormats: ['Pocket Hug'],
        winningAngles: ['Sentimental message'],
        priceSweetSpot: { min: 19.99, median: 29.95, max: 59.99, currency: 'USD', sampleSize: 8 },
        recommendedActionVi: 'Test 3 top items',
      },
    });
    expect(createdNiche.trendIntel?.breakoutKeywords[0]?.growthLabel).toBe('+250%');
    expect(createdNiche.trendIntel?.priceSweetSpot?.median).toBe(29.95);

    // Oversized AI brief items clamp safely without schema failure
    const parsedLongIntel = NicheTrendIntelSchema.safeParse({
      breakoutKeywords: [{ query: 'personalized gift for husband', growthLabel: '+250%' }],
      topProductFormats: ['X'.repeat(400), '   '],
      winningAngles: ['Y'.repeat(500)],
      recommendedActionVi: 'Z'.repeat(2500),
    });
    expect(parsedLongIntel.success).toBe(true);
    if (parsedLongIntel.success) {
      expect(parsedLongIntel.data.topProductFormats).toHaveLength(1);
      expect(parsedLongIntel.data.topProductFormats[0]!.length).toBe(220);
      expect(parsedLongIntel.data.winningAngles[0]!.length).toBe(360);
    }

    // Multi-day Keepa salesRank timeline stays in catalog tab for R14->R1 sparkline inspection
    expect(
      detectProductTrendPlatform(
        {
          url: 'https://www.amazon.com/dp/B09KEEPATEST',
          observations: [
            { observedAt: '2026-12-08T00:00:00.000Z', salesRank: 45, rankSource: 'keepa', dataMode: DataMode.OBSERVED },
            { observedAt: '2026-12-15T00:00:00.000Z', salesRank: 12, rankSource: 'keepa', dataMode: DataMode.OBSERVED },
          ] as any,
        },
        'keepa'
      )
    ).toBe('catalog');

    // Meta DPA {{product.name}} placeholders strip cleanly in Ad Velocity clusters
    const dpaClusters = clusterAdsByVelocity([
      {
        id: 'dpa-1',
        advertiserName: 'Historic Newspaper US',
        headline: '{{product.name}}',
        adCopy: 'Original Birthday Newspaper Book Gift For Husband',
        landingUrl: 'https://historic-newspapers.com/products/birthday-newspaper-book',
        activeDays: 21,
      },
    ]);
    expect(dpaClusters[0]!.conceptTitle).not.toContain('{{');
    expect(dpaClusters[0]!.conceptTitle).toContain('Original Birthday Newspaper Book');
  });
});
