import { describe, it, expect, beforeEach } from 'vitest';
import {
  AdPlatform,
  CreativeFormat,
  DataMode,
  EvidenceStatus,
  ObservationStatus,
  RankSignalType,
  ResearchWorkflowState,
  experimentStatusToWorkflowState,
  isBackdatedManualRank,
  resolveCurrentRank,
  type Product,
  type Store,
} from '@crh/shared';
import { extractDualRankMetrics, matchesSmartNicheSubject } from '@crh/analysis';
import { CommerceResearchRepository } from '@crh/db';
import { buildStoreCatalogSummaries } from '../apps/dashboard/src/lib/store-catalog';

const WS_ID = 'w1111111-1111-1111-1111-111111111111';

const mkStore = (overrides: Partial<Store> & { id: string; name: string }): Store => ({
  workspaceId: WS_ID,
  domain: `${overrides.id}.example.com`,
  url: `https://${overrides.id}.example.com`,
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
  workspaceId: WS_ID,
  category: 'General',
  url: `https://example.com/products/${overrides.id}`,
  additionalImages: [],
  market: 'US',
  currency: 'USD',
  reviewCount: 0,
  reviewRating: 0,
  variants: [],
  observations: [],
  completenessScore: 85,
  workflowState: ResearchWorkflowState.DISCOVERED,
  isDemo: false,
  dataMode: 'observed',
  ...overrides,
});

describe('1. Archived stores in ProductsView store summaries', () => {
  it('excludes archived stores by default without dumping their products into Chưa gắn store', () => {
    const stores: Store[] = [
      mkStore({ id: 'st-active', name: 'Active Shop', isArchived: false }),
      mkStore({ id: 'st-arch-1', name: 'Archived 1', isArchived: true }),
      mkStore({ id: 'st-arch-2', name: 'Archived 2', isArchived: true }),
      mkStore({ id: 'st-arch-3', name: 'Archived 3', isArchived: true }),
    ];

    const entries = [
      { product: mkProduct({ id: 'p1', title: 'Active Item', storeId: 'st-active', salePrice: 25 }), discount: 0, hasRank: false, isWinning: false },
      { product: mkProduct({ id: 'p2', title: 'Old Archived Item', storeId: 'st-arch-1', salePrice: 30 }), discount: 0, hasRank: false, isWinning: false },
    ];

    const activeOnly = buildStoreCatalogSummaries(stores, entries, 'USD');
    expect(activeOnly.map((s) => s.id)).toEqual(['st-active']);
    expect(activeOnly.some((s) => s.isUnassigned)).toBe(false);

    const withArchived = buildStoreCatalogSummaries(stores, entries, 'USD', { includeArchived: true });
    expect(withArchived.map((s) => s.id)).toEqual(['st-active', 'st-arch-1', 'st-arch-2', 'st-arch-3']);
    expect(withArchived.find((s) => s.id === 'st-arch-1')?.isArchived).toBe(true);
    expect(withArchived.find((s) => s.id === 'st-arch-1')?.count).toBe(1);
  });
});

describe('2. Christmas and birthday niche matching (removed from stopwords)', () => {
  it('matches Christmas and Birthday niches specifically instead of matching every product', () => {
    expect(matchesSmartNicheSubject({ title: 'Personalized Christmas Ornament 2026', category: 'Gifts' }, 'Christmas Gift')).toBe(true);
    expect(matchesSmartNicheSubject({ title: 'Plain Stainless Steel Spatula', category: 'Kitchen' }, 'Christmas Gift')).toBe(false);

    expect(matchesSmartNicheSubject({ title: 'Happy 40th Birthday Coffee Mug', category: 'Gifts' }, 'Birthday Gift')).toBe(true);
    expect(matchesSmartNicheSubject({ title: 'Garden Hose Nozzle', category: 'Outdoor' }, 'Birthday Gift')).toBe(false);
  });

  it('keeps recipient-role mutual exclusion intact when combined with occasion words', () => {
    expect(
      matchesSmartNicheSubject(
        { title: 'To My Daughter Christmas Ornament', category: 'Gifts' },
        'Christmas Gift for Husband'
      )
    ).toBe(false);
    expect(
      matchesSmartNicheSubject(
        { title: 'To My Husband Christmas Leather Wallet', category: 'Gifts' },
        'Christmas Gift for Husband'
      )
    ).toBe(true);
  });
});

describe('3. Backdated manual R/TR entries are not trusted as live rank sources', () => {
  it('marks manual snapshots backdated >24h as backdated and ignores them in resolveCurrentRank & extractDualRankMetrics', async () => {
    const repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({ name: 'Test WS', industry: 'POD', targetMarket: 'US', reportingCurrency: 'USD', tags: [] });
    const prod = await repo.createProduct({
      workspaceId: ws.id,
      title: 'Custom Mug',
      category: 'Mugs',
      url: 'https://shop.example/products/custom-mug',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 24,
      reviewCount: 0,
      reviewRating: 0,
      variants: [],
      observations: [],
      completenessScore: 80,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.USER_ENTERED,
    });

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const updated = await repo.recordRankSnapshots(
      prod.id,
      [{ observedAt: sevenDaysAgo, salesRank: 3, trendingRank: 2, rankSource: 'manual', dataMode: DataMode.USER_ENTERED }],
      ws.id,
      'Tester'
    );

    expect(updated).not.toBeNull();
    const manualObs = updated!.observations.find((o) => o.rankSource === 'manual')!;
    expect(manualObs.backdated).toBe(true);
    expect(isBackdatedManualRank(manualObs)).toBe(true);
    expect(resolveCurrentRank(updated!.observations, 'salesRank').value).toBeNull();
    expect(resolveCurrentRank(updated!.observations, 'trendingRank').value).toBeNull();

    const metrics = extractDualRankMetrics(updated!);
    expect(metrics.rCurrent).toBeNull();
    expect(metrics.trCurrent).toBeNull();
    expect(metrics.signal).toBe(RankSignalType.UNTRACKED);
  });

  it('keeps same-day manual R/TR entries valid', async () => {
    const repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({ name: 'Test WS', industry: 'POD', targetMarket: 'US', reportingCurrency: 'USD', tags: [] });
    const prod = await repo.createProduct({
      workspaceId: ws.id,
      title: 'Today Mug',
      category: 'Mugs',
      url: 'https://shop.example/products/today-mug',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 24,
      reviewCount: 0,
      reviewRating: 0,
      variants: [],
      observations: [],
      completenessScore: 80,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.USER_ENTERED,
    });

    const updated = await repo.recordRankSnapshots(
      prod.id,
      [{ observedAt: new Date().toISOString(), salesRank: 5, trendingRank: 4, rankSource: 'manual', dataMode: DataMode.USER_ENTERED }],
      ws.id,
      'Tester'
    );

    expect(updated!.salesRank).toBe(5);
    expect(updated!.trendingRank).toBe(4);
    expect(extractDualRankMetrics(updated!).signal).toBe(RankSignalType.WINNING);
  });
});

describe('4. Completeness separation, Experiment-Product sync, Ad relinking, and Server Pagination', () => {
  let repo: CommerceResearchRepository;
  let wsId: string;

  beforeEach(async () => {
    repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({ name: 'Audit WS', industry: 'POD', targetMarket: 'US', reportingCurrency: 'USD', tags: [] });
    wsId = ws.id;
  });

  it('saveScorecard does not overwrite product.completenessScore', async () => {
    const prod = await repo.createProduct({
      workspaceId: wsId,
      title: 'Serum Bottle',
      category: 'Skincare',
      url: 'https://brand.example/products/serum',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 35,
      reviewCount: 10,
      reviewRating: 4.8,
      variants: [],
      observations: [],
      completenessScore: 90,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });

    await repo.saveScorecard(
      wsId,
      prod.id,
      { demand: 4, margin: null, sourcing: null, differentiation: null, creative: null, risk: null },
      'Analyst'
    );

    const reloaded = await repo.getProductById(prod.id, wsId);
    expect(reloaded?.completenessScore).toBe(90);
  });

  it('synchronizes product workflowState and logs decisionLog when experiments are created or updated', async () => {
    expect(experimentStatusToWorkflowState('draft', ResearchWorkflowState.TESTING)).toBeNull();
    expect(experimentStatusToWorkflowState('draft', ResearchWorkflowState.DISCOVERED)).toBe(ResearchWorkflowState.PROPOSED);

    const prod = await repo.createProduct({
      workspaceId: wsId,
      title: 'Canvas Print',
      category: 'Decor',
      url: 'https://brand.example/products/canvas',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 49,
      reviewCount: 0,
      reviewRating: 0,
      variants: [],
      observations: [],
      completenessScore: 80,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });

    const exp = await repo.createExperiment({
      workspaceId: wsId,
      productId: prod.id,
      productTitle: prod.title,
      campaignName: 'Test Canvas Q4',
      hypothesis: 'Strong gift hook drives <$18 CPA',
      market: 'US',
      adPlatform: AdPlatform.META,
      maxBudget: 300,
      currency: 'USD',
      targetCPA: 18,
      targetROAS: 2.2,
      currentSpend: 0,
      currentOrders: 0,
      currentRevenue: 0,
      attributionWindow: '7-day click / 1-day view',
      status: 'testing',
      owner: 'Media Buyer',
      isDemo: false,
      dataMode: DataMode.USER_ENTERED,
    });

    let synced = await repo.getProductById(prod.id, wsId);
    expect(synced?.workflowState).toBe(ResearchWorkflowState.TESTING);
    expect(synced?.decisionLog?.at(-1)?.to).toBe(ResearchWorkflowState.TESTING);

    await repo.updateExperiment(exp.id, { status: 'continue', owner: 'Media Buyer' }, prod.id);
    synced = await repo.getProductById(prod.id, wsId);
    expect(synced?.workflowState).toBe(ResearchWorkflowState.CONTINUE);

    await repo.updateExperiment(exp.id, { status: 'paused', owner: 'Media Buyer' }, prod.id);
    synced = await repo.getProductById(prod.id, wsId);
    expect(synced?.workflowState).toBe(ResearchWorkflowState.PAUSE);

    await repo.updateExperiment(exp.id, { status: 'rejected', owner: 'Media Buyer' }, prod.id);
    synced = await repo.getProductById(prod.id, wsId);
    expect(synced?.workflowState).toBe(ResearchWorkflowState.REJECT);
  });

  it('auto-links ads to products and stores using canonical landingUrl keys', async () => {
    const store = await repo.createStore({
      workspaceId: wsId,
      name: 'GiftShop',
      domain: 'giftshop.example',
      url: 'https://giftshop.example',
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
      dataMode: DataMode.OBSERVED,
    });

    // Create ad BEFORE product exists (0 linked initially)
    const ad = await repo.createAd({
      workspaceId: wsId,
      platform: AdPlatform.META,
      advertiserName: 'GiftShop',
      format: CreativeFormat.VIDEO,
      sourceUrl: 'https://www.facebook.com/ads/library/?id=999111',
      landingUrl: 'https://www.giftshop.example/products/dog-mug?utm_source=fb&fbclid=abc',
      country: 'US',
      status: ObservationStatus.OBSERVED_ACTIVE,
      evidenceStatus: EvidenceStatus.UNVERIFIED,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });
    expect(ad.storeId).toBe(store.id);
    expect(ad.productId).toBeUndefined();

    // Crawl product later, then relink
    const prod = await repo.createProduct({
      workspaceId: wsId,
      storeId: store.id,
      title: 'Dog Mug',
      category: 'Mugs',
      url: 'https://giftshop.example/products/dog-mug',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 22,
      reviewCount: 0,
      reviewRating: 0,
      variants: [],
      observations: [],
      completenessScore: 80,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });

    const relink = await repo.relinkAdsToProducts(wsId, 'Tester');
    expect(relink.linkedProducts).toBe(1);
    const refreshedAd = await repo.getAdById(ad.id, wsId);
    expect(refreshedAd?.productId).toBe(prod.id);
  });

  it('paginates, filters, excludes archived stores, and sorts products via getProductsPage', async () => {
    const activeStore = await repo.createStore({
      workspaceId: wsId,
      name: 'Active',
      domain: 'active.example',
      url: 'https://active.example',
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
      dataMode: DataMode.OBSERVED,
    });
    const archivedStore = await repo.createStore({
      workspaceId: wsId,
      name: 'Archived',
      domain: 'archived.example',
      url: 'https://archived.example',
      shopifyStatus: 'confirmed',
      shopifyConfidence: 1,
      shopifyEvidence: [],
      targetMarkets: ['US'],
      currency: 'USD',
      socialChannels: {},
      tags: [],
      isArchived: true,
      isOwnStore: false,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });

    const prices = [40, 15, 30, 55, 20];
    for (let i = 0; i < prices.length; i++) {
      await repo.createProduct({
        workspaceId: wsId,
        storeId: activeStore.id,
        title: `Active Item ${i + 1}`,
        category: 'Gifts',
        url: `https://active.example/products/item-${i + 1}`,
        additionalImages: [],
        market: 'US',
        currency: 'USD',
        salePrice: prices[i]!,
        originalPrice: i === 0 ? 60 : null,
        reviewCount: 0,
        reviewRating: 0,
        variants: [],
        observations: [],
        completenessScore: 80,
        workflowState: i === 0 ? ResearchWorkflowState.RESEARCHING : ResearchWorkflowState.DISCOVERED,
        isDemo: false,
        dataMode: DataMode.OBSERVED,
      });
    }
    await repo.createProduct({
      workspaceId: wsId,
      storeId: archivedStore.id,
      title: 'Archived Hidden Item',
      category: 'Gifts',
      url: 'https://archived.example/products/hidden',
      additionalImages: [],
      market: 'US',
      currency: 'USD',
      salePrice: 10,
      reviewCount: 0,
      reviewRating: 0,
      variants: [],
      observations: [],
      completenessScore: 80,
      workflowState: ResearchWorkflowState.DISCOVERED,
      isDemo: false,
      dataMode: DataMode.OBSERVED,
    });

    const page1 = await repo.getProductsPage(wsId, {
      page: 1,
      limit: 2,
      excludeStoreIds: [archivedStore.id],
      sort: 'price_asc',
    });
    expect(page1.total).toBe(5);
    expect(page1.totalPages).toBe(3);
    expect(page1.items.map((p) => p.salePrice)).toEqual([15, 20]);

    const page2 = await repo.getProductsPage(wsId, {
      page: 2,
      limit: 2,
      excludeStoreIds: [archivedStore.id],
      sort: 'price_asc',
    });
    expect(page2.items.map((p) => p.salePrice)).toEqual([30, 40]);

    const shortlistOnly = await repo.getProductsPage(wsId, {
      page: 1,
      limit: 10,
      onlyShortlist: true,
    });
    expect(shortlistOnly.total).toBe(1);
    expect(shortlistOnly.items[0]?.title).toBe('Active Item 1');
  });
});
