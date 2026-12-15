import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { HyperFormula } from 'hyperformula';
import {
  calculateUnitEconomics,
  getMarketProfitDefaults,
  roundMoney,
  calculateOpportunityScore,
  rankOpportunityCandidates,
  evaluateExperimentMetrics,
  classifyRankSignal,
  extractDualRankMetrics,
  clusterAdsByVelocity,
  buildWeeklySignals,
} from '@crh/analysis';
import {
  extractUnifiedProduct,
  parseHydrationProduct,
  parseJsonLd,
  parseLocalePrice,
  discoverShopifyRankLists,
} from '@crh/extraction';
import {
  DataMode,
  ProductSchema,
  ResearchWorkflowState,
  StoreSchema,
  type ProfitCalculatorInput,
} from '@crh/shared';
import { CommerceResearchRepository } from '../packages/db/src/repository';
import { loadPlanFor } from '../packages/db/src/postgres';
import { buildAnalysisWorkbook } from '../apps/dashboard/src/lib/analysis-workbook';

const WS = 'w1111111-1111-1111-1111-111111111111';

describe('Profit Calculator — Golden Cases & Mathematical Invariants', () => {
  it('fixes roundMoney half-away-from-zero for large values and negatives', () => {
    expect(roundMoney(267.555)).toBe(267.56);
    expect(roundMoney(-1.005)).toBe(-1.01);
    expect(roundMoney(0)).toBe(0);
    expect(roundMoney(NaN)).toBe(0);
  });

  it('handles exclusive US checkout sales tax (Stripe charges gateway % on tax-inclusive card capture)', () => {
    const res = calculateUnitEconomics({
      scenarioName: 'base',
      market: 'US',
      currency: 'USD',
      orderQuantity: 1,
      grossProductRevenue: 49.99,
      shippingChargedToCustomer: 0,
      discounts: 0,
      expectedRefundRatePercent: 5,
      taxRatePercent: 10,
      taxIncludedInGross: false,
      cogsPerUnit: 12,
      inboundShippingPerUnit: 0,
      fulfillmentFeePerOrder: 0,
      outboundShippingPerOrder: 5,
      packagingCostPerOrder: 0,
      paymentFeePercent: 2.9,
      paymentFeeFixed: 0.3,
      platformFeePercent: 0,
      otherVariableCost: 0,
      targetContributionMarginPercent: 20,
      expectedCPA: 15,
      isDemoOrTemplate: false,
      dataMode: DataMode.USER_ENTERED,
    });
    // Checkout card capture = 49.99 + 5.00 = 54.99 -> gateway fee = 54.99 * 2.9% + 0.30 = 1.89
    expect(res.paymentProcessingFee).toBe(1.89);
    expect(res.taxAmount).toBe(4.75);
    expect(res.netOrderRevenue).toBe(47.49);
    expect(res.preAdContribution).toBe(28.6);
    expect(res.postAdAtEnteredCPA).toBe(13.6);
    expect(res.isFeasible).toBe(true);
  });

  it('handles UK 20% VAT-inclusive pricing and exposes both Checkout & Net Sales ROAS', () => {
    const uk = getMarketProfitDefaults('GB');
    expect(uk).toMatchObject({ currency: 'GBP', taxIncludedInGross: true, taxRatePercent: 20, paymentFeePercent: 2.0, paymentFeeFixed: 0.25 });

    const res = calculateUnitEconomics({
      scenarioName: 'base',
      market: 'GB',
      currency: 'GBP',
      orderQuantity: 1,
      grossProductRevenue: 120,
      shippingChargedToCustomer: 0,
      discounts: 0,
      expectedRefundRatePercent: 0,
      taxRatePercent: 20,
      taxIncludedInGross: true,
      cogsPerUnit: 30,
      inboundShippingPerUnit: 0,
      fulfillmentFeePerOrder: 0,
      outboundShippingPerOrder: 5,
      packagingCostPerOrder: 0,
      paymentFeePercent: 2.0,
      paymentFeeFixed: 0.25,
      platformFeePercent: 0,
      otherVariableCost: 0,
      targetContributionMarginPercent: 20,
      isDemoOrTemplate: false,
      dataMode: DataMode.USER_ENTERED,
    });
    expect(res.taxAmount).toBe(20);
    expect(res.netOrderRevenue).toBe(100);
    expect(res.paymentProcessingFee).toBe(2.65); // 2% * 120 + 0.25
    expect(res.preAdContribution).toBe(62.35);
    expect(res.breakEvenROAS).toBe(1.92); // 120 / 62.35
    expect(res.breakEvenROASNetSales).toBe(1.6); // 100 / 62.35
    expect(res.estimatedProfitPerOrder).toBe(res.targetContributionProfit);
    expect(res.estimatedNetMarginPercent).toBe(res.contributionMarginPercent);
  });

  it('satisfies break-even self-consistency and monotonicity across parameter grid', () => {
    const prices = [29.99, 49.99, 89.0, 149.5];
    const cogsList = [6, 12, 22];
    const refunds = [0, 5, 12];
    for (const price of prices) {
      for (const cogs of cogsList) {
        for (const refund of refunds) {
          const baseInput = {
            scenarioName: 'base',
            market: 'US',
            currency: 'USD',
            orderQuantity: 1,
            grossProductRevenue: price,
            shippingChargedToCustomer: 4.99,
            discounts: 0,
            expectedRefundRatePercent: refund,
            taxRatePercent: 0,
            taxIncludedInGross: false,
            cogsPerUnit: cogs,
            inboundShippingPerUnit: 1,
            fulfillmentFeePerOrder: 1.5,
            outboundShippingPerOrder: 5,
            packagingCostPerOrder: 0.5,
            paymentFeePercent: 2.9,
            paymentFeeFixed: 0.3,
            platformFeePercent: 0,
            otherVariableCost: 0,
            targetContributionMarginPercent: 20,
            isDemoOrTemplate: false,
            dataMode: DataMode.USER_ENTERED,
          } as ProfitCalculatorInput;
          const r = calculateUnitEconomics(baseInput);
          expect(Number.isFinite(r.preAdContribution)).toBe(true);
          if (r.breakEvenCPA > 0) {
            const atBe = calculateUnitEconomics({ ...baseInput, expectedCPA: r.breakEvenCPA });
            expect(Math.abs(atBe.postAdAtEnteredCPA ?? 999)).toBeLessThanOrEqual(0.01);
          }
          // Monotonicity: raising price never lowers pre-ad contribution
          const higherPrice = calculateUnitEconomics({ ...baseInput, grossProductRevenue: price + 10 });
          expect(higherPrice.preAdContribution).toBeGreaterThanOrEqual(r.preAdContribution);
        }
      }
    }
  });

  it('never crashes on invalid currency and marks negative post-ad CPA as infeasible', () => {
    const safe = calculateUnitEconomics({
      scenarioName: 'base',
      market: 'US',
      currency: 'INVALID_CUR',
      orderQuantity: 1,
      grossProductRevenue: 50,
      cogsPerUnit: 10,
      expectedCPA: 45,
    } as any);
    expect(safe.viabilityLabel).toBe('infeasible');
    expect(safe.isFeasible).toBe(false);
    expect(safe.warnings.length).toBeGreaterThan(0);
  });
});

describe('Opportunity Score — Weight Validation & High-Risk Demotion', () => {
  const fullScores = { demand: 5, margin: 5, sourcing: 5, differentiation: 5, creative: 5, risk: 5 };

  it('rejects negative weights, 1%-as-100% trap, and >100% sums', () => {
    expect(
      calculateOpportunityScore(fullScores, { demand: 0, margin: 0, sourcing: 0, differentiation: 0, creative: 1, risk: 0 }).status
    ).toBe('invalid_weights');
    expect(
      calculateOpportunityScore(fullScores, { demand: -0.5, margin: 0.75, sourcing: 0.25, differentiation: 0.2, creative: 0.15, risk: 0.15 }).status
    ).toBe('invalid_weights');
    expect(
      calculateOpportunityScore(fullScores, { demand: 0.204, margin: 0.25, sourcing: 0.2, differentiation: 0.15, creative: 0.1, risk: 0.1 }).status
    ).toBe('invalid_weights');
  });

  it('treats Infinity as missing and demotes high_risk candidates below safe candidates', () => {
    const infRes = calculateOpportunityScore({ ...fullScores, demand: Infinity });
    expect(infRes.status).toBe('incomplete');
    expect(infRes.score).toBeNull();

    const pRisky = ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, title: 'IP Risky Product', url: 'https://a.test/1', market: 'US', currency: 'USD', completenessScore: 95 });
    const pSafe = ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, title: 'Safe Solid Product', url: 'https://a.test/2', market: 'US', currency: 'USD', completenessScore: 80 });
    const riskyScore = calculateOpportunityScore({ demand: 5, margin: 5, sourcing: 5, differentiation: 5, creative: 5, risk: 2.0 });
    const safeScore = calculateOpportunityScore({ demand: 4, margin: 4, sourcing: 4, differentiation: 4, creative: 4, risk: 4.0 });
    expect(riskyScore.recommendation).toBe('high_risk');

    const ranked = rankOpportunityCandidates([pRisky, pSafe], [
      { productId: pRisky.id, result: riskyScore, assessedBy: 'A', createdAt: '2026-12-01T00:00:00Z' },
      { productId: pSafe.id, result: safeScore, assessedBy: 'A', createdAt: '2026-12-01T00:00:00Z' },
    ]);
    expect(ranked.topCandidate?.productId).toBe(pSafe.id);
    expect(ranked.rankedCandidates[1]?.productId).toBe(pRisky.id);
  });
});

describe('Experiment Evaluator — Premature Scale Guard & Shopify Verification', () => {
  const baseExp = (overrides: Record<string, unknown>) =>
    ({
      id: crypto.randomUUID(),
      workspaceId: WS,
      hypothesis: 'Test angle',
      market: 'US',
      adPlatform: 'meta',
      maxBudget: 500,
      currency: 'USD',
      targetCPA: 15,
      targetROAS: 2.5,
      currentSpend: 30,
      currentOrders: 2,
      currentRevenue: 120,
      ...overrides,
    }) as any;

  it('never declares both_met (Scale) with only 2 orders even when spend >= 2x targetCPA', () => {
    const res = evaluateExperimentMetrics(baseExp({ currentSpend: 30, currentOrders: 2, currentRevenue: 120 }));
    expect(res.overallAssessment).toBe('insufficient_data');
    expect(res.confidenceStage).toBe('insufficient');
  });

  it('distinguishes early_signal (3-9 orders) from scale_ready (>=10 orders) and prefers Shopify verified numbers', () => {
    const early = evaluateExperimentMetrics(baseExp({ currentSpend: 45, currentOrders: 4, currentRevenue: 200 }));
    expect(early.overallAssessment).toBe('both_met');
    expect(early.confidenceStage).toBe('early_signal');

    const inflated = evaluateExperimentMetrics(
      baseExp({
        currentSpend: 200,
        currentOrders: 15,
        currentRevenue: 800,
        shopifyVerifiedOrders: 5,
        shopifyVerifiedRevenue: 250,
        stopLossCPA: 30,
      })
    );
    expect(inflated.dataBasis).toBe('shopify_verified');
    expect(inflated.actualCPA).toBe(40);
    expect(inflated.stopLossBreached).toBe(true);
    expect(inflated.overallAssessment).toBe('both_missed');
  });
});

describe('Excel Workbook Parity — Null Prices, Zero Company Avg & Wildcard URLs', () => {
  async function evaluateWorkbook(buffer: Buffer) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheets: Record<string, (string | number | boolean | null)[][]> = {};
    wb.eachSheet((sheet) => {
      const rows: (string | number | boolean | null)[][] = [];
      sheet.eachRow({ includeEmpty: true }, (row, r) => {
        const cells: (string | number | boolean | null)[] = [];
        for (let c = 1; c <= sheet.columnCount; c++) {
          const v = row.getCell(c).value as any;
          cells.push(v == null ? null : typeof v === 'object' && 'formula' in v ? `=${v.formula}` : typeof v === 'object' && 'text' in v ? v.text : v instanceof Date ? v.getTime() : v);
        }
        rows[r - 1] = cells;
      });
      sheets[sheet.name] = Array.from(rows, (row) => row ?? []);
    });
    const hf = HyperFormula.buildFromSheets(sheets, { licenseKey: 'gpl-v3' });
    const value = (sheet: string, a1: string) => hf.getCellValue(hf.simpleCellAddressFromString(a1, hf.getSheetId(sheet)!)!);
    return { wb, value, sheets };
  }

  it('prevents phantom 100% discount, #DIV/0!, wildcard URL collision, and EUR-vs-USD comparison', async () => {
    const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: WS, name: 'OwnZero', domain: 'own.test', url: 'https://own.test', isOwnStore: true });
    const rival = StoreSchema.parse({ id: 's2222222-2222-2222-2222-222222222222', workspaceId: WS, name: 'RivalShop', domain: 'rival.test', url: 'https://rival.test' });
    const euroRival = StoreSchema.parse({ id: 's3333333-3333-3333-3333-333333333333', workspaceId: WS, name: 'EuroShop', domain: 'euro.test', url: 'https://euro.test' });

    const items = [
      ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: own.id, title: 'Free Promo Mug', url: 'https://own.test/p/1', salePrice: 0, originalPrice: null, currency: 'USD', market: 'US' }),
      ProductSchema.parse({
        id: crypto.randomUUID(),
        workspaceId: WS,
        storeId: rival.id,
        title: 'Null Price Mug',
        url: 'https://rival.test/p/mug?v=1',
        salePrice: null,
        originalPrice: 25,
        currency: 'USD',
        market: 'US',
        variants: [{ title: 'A', salePrice: null, currency: 'USD', isAvailable: true }],
      }),
      ProductSchema.parse({
        id: crypto.randomUUID(),
        workspaceId: WS,
        storeId: rival.id,
        title: 'Wildcard Neighbor Mug',
        url: 'https://rival.test/p/mugXv=1',
        salePrice: 20,
        originalPrice: 25,
        currency: 'USD',
        market: 'US',
        variants: [{ title: 'M', salePrice: 20, currency: 'USD', isAvailable: true }, { title: 'L', salePrice: 24, currency: 'USD', isAvailable: true }],
      }),
      ProductSchema.parse({
        id: crypto.randomUUID(),
        workspaceId: WS,
        storeId: euroRival.id,
        title: 'Euro Mug',
        url: 'https://euro.test/p/1',
        salePrice: 25,
        originalPrice: null,
        currency: 'EUR',
        market: 'DE',
      }),
    ];

    const buffer = await buildAnalysisWorkbook({ workspaceName: 'Parity', products: items, stores: [own, rival, euroRival] });
    const { wb, value, sheets } = await evaluateWorkbook(buffer);

    // 1. Null salePrice + originalPrice 25 must NOT be 100% discount, and variantMin/Max of null-only variants must be ''
    const nullRow = sheets['Sản phẩm'].findIndex((r) => r[3] === 'Null Price Mug') + 1;
    expect(value('Sản phẩm', `I${nullRow}`)).toBe('');
    expect(value('Sản phẩm', `J${nullRow}`)).toBe('');
    expect(value('Sản phẩm', `L${nullRow}`)).toBe(1); // Not 3 (no wildcard match with mugXv=1!)

    // 2. Company avg = 0 must produce '' for vsOwn (not #DIV/0!)
    const rivalRow = sheets['Tổng quan store'].findIndex((r) => r[0] === 'RivalShop') + 1;
    expect(value('Tổng quan store', `L${rivalRow}`)).toBe('');
    expect(value('Tổng quan store', `G${rivalRow}`)).toBe(1); // Only Wildcard Neighbor Mug is on sale

    // 3. Every cached <v> in XML matches HyperFormula evaluation exactly
    const zip = await JSZip.loadAsync(buffer);
    for (const [index, sheet] of wb.worksheets.entries()) {
      const xml = await zip.file(`xl/worksheets/sheet${index + 1}.xml`)!.async('string');
      for (const cell of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*)><f>[\s\S]*?<\/f>(?:<v>([\s\S]*?)<\/v>|<v\/>)?<\/c>/g)) {
        const [, address, , stored] = cell;
        const evaluated = value(sheet.name, address);
        if (typeof evaluated === 'number') expect(Number(stored), `${sheet.name}!${address}`).toBeCloseTo(evaluated, 9);
        else expect(stored, `${sheet.name}!${address}`).toBe(String(evaluated));
      }
    }
  });

  it('blocks EUR-vs-USD comparison on BOTH Tổng quan store AND Theo nhóm sản phẩm (with HyperFormula parity)', async () => {
    const own = StoreSchema.parse({ id: 's1111111-1111-1111-1111-111111111111', workspaceId: WS, name: 'OwnUSD', domain: 'own.test', url: 'https://own.test', isOwnStore: true });
    const usdRival = StoreSchema.parse({ id: 's2222222-2222-2222-2222-222222222222', workspaceId: WS, name: 'RivalUSD', domain: 'rival.test', url: 'https://rival.test' });
    const euroRival = StoreSchema.parse({ id: 's3333333-3333-3333-3333-333333333333', workspaceId: WS, name: 'EuroShop', domain: 'euro.test', url: 'https://euro.test' });

    const items = [
      ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: own.id, title: 'Own Ceramic Mug', url: 'https://own.test/p/1', salePrice: 20, currency: 'USD', market: 'US' }),
      ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: usdRival.id, title: 'Rival Ceramic Mug', url: 'https://rival.test/p/1', salePrice: 25, currency: 'USD', market: 'US' }),
      ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: euroRival.id, title: 'Euro Ceramic Mug', url: 'https://euro.test/p/1', salePrice: 18, currency: 'EUR', market: 'DE' }),
    ];

    const buffer = await buildAnalysisWorkbook({ workspaceName: 'CurrencyParity', products: items, stores: [own, usdRival, euroRival] });
    const { wb, value, sheets } = await evaluateWorkbook(buffer);

    const summaryUsdRow = sheets['Tổng quan store'].findIndex((r) => r[0] === 'RivalUSD') + 1;
    const summaryEurRow = sheets['Tổng quan store'].findIndex((r) => r[0] === 'EuroShop') + 1;
    expect(value('Tổng quan store', `L${summaryUsdRow}`)).toBeCloseTo(0.25, 6);
    expect(value('Tổng quan store', `L${summaryEurRow}`)).toBe('');

    const groupHeaderRow = sheets['Theo nhóm sản phẩm'][0]!;
    const mugRowIdx = sheets['Theo nhóm sản phẩm'].findIndex((r) => String(r[0] || '') === 'Mug & tumbler') + 1;
    expect(mugRowIdx).toBeGreaterThan(2);
    const usdColIdx = groupHeaderRow.findIndex((h) => h === 'RivalUSD');
    const eurColIdx = groupHeaderRow.findIndex((h) => h === 'EuroShop');
    const colLetter = (idx: number) => wb.getWorksheet('Theo nhóm sản phẩm')!.getColumn(idx + 1).letter;
    expect(value('Theo nhóm sản phẩm', `${colLetter(usdColIdx + 2)}${mugRowIdx}`)).toBeCloseTo(0.25, 6);
    expect(value('Theo nhóm sản phẩm', `${colLetter(eurColIdx + 2)}${mugRowIdx}`)).toBe('');

    // Verify XML cached values match HyperFormula 100%
    const zip = await JSZip.loadAsync(buffer);
    for (const [index, sheet] of wb.worksheets.entries()) {
      const xml = await zip.file(`xl/worksheets/sheet${index + 1}.xml`)!.async('string');
      for (const cell of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*)><f>[\s\S]*?<\/f>(?:<v>([\s\S]*?)<\/v>|<v\/>)?<\/c>/g)) {
        const [, address, , stored] = cell;
        const evaluated = value(sheet.name, address);
        if (typeof evaluated === 'number') expect(Number(stored), `${sheet.name}!${address}`).toBeCloseTo(evaluated, 9);
        else expect(stored, `${sheet.name}!${address}`).toBe(String(evaluated));
      }
    }
  });
});

describe('Extraction, Ranking, Ad Velocity & Persistence Invariants', () => {
  it('parses Shopify Liquid integer-cents JSON, WooCommerce <del>/<ins>, JSON-LD offers, and locale prices safely', () => {
    expect(Number.isNaN(parseLocalePrice('-10.00'))).toBe(true);
    expect(parseLocalePrice('$19.99 - $29.99')).toBe(19.99);

    const shopifyCentsHtml = `<html><head><script type="application/json" id="ProductJson">{"handle":"dad-mug","title":"Dad Ceramic Mug","published_at":"2026-11-01T00:00:00Z","price":2999,"compare_at_price":3999,"variants":[{"id":1,"title":"11oz","price":2999,"compare_at_price":3999,"available":true}]}</script></head></html>`;
    const hyd = parseHydrationProduct(shopifyCentsHtml);
    expect(hyd?.salePrice).toBe(29.99);
    expect(hyd?.originalPrice).toBe(39.99);

    const wooHtml = `<html><body><main><h1>Leather Wallet</h1><p class="price"><del>$69.99</del> <ins>$49.99</ins></p></main></body></html>`;
    const woo = extractUnifiedProduct(wooHtml, 'https://woo.test/product/wallet');
    expect(woo.salePrice).toBe(49.99);
    expect(woo.originalPrice).toBe(69.99);

    const jsonLdHtml = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'Product',
      name: 'Travel Tumbler',
      offers: [
        { '@type': 'Offer', price: '40.00', priceCurrency: 'USD', availability: 'https://schema.org/OutOfStock' },
        {
          '@type': 'Offer',
          availability: 'https://schema.org/InStock',
          priceCurrency: 'USD',
          priceSpecification: [
            { price: '45.00' },
            { price: '32.00', priceType: 'https://schema.org/SalePrice' },
          ],
        },
        { '@type': 'Offer', price: '99.00', priceCurrency: 'CAD', availability: 'https://schema.org/InStock' },
      ],
    })}</script></head></html>`;
    const ld = parseJsonLd(jsonLdHtml);
    expect(ld?.salePrice).toBe(32);
    expect(ld?.originalPrice).toBe(45);
    expect(ld?.currency).toBe('USD');
  });

  it('protects Shopify ranks when /collections.json hits the 250-collection cap', async () => {
    const fake250 = Array.from({ length: 250 }, (_, i) => ({ id: i + 1, handle: `cat-${i}`, title: `Category ${i}` }));
    const res = await discoverShopifyRankLists({
      fetchCollectionsIndex: async () => ({ status: 'ok', collections: fake250 }),
      fetchCollection: async () => ({ status: 'not_found', items: [], complete: true }),
    });
    expect(res.sales.status).toBe('unknown');
    expect(res.sales.complete).toBe(false);
  });

  it('detects 3-day rank reversal and wires trDelta7d breakout in classifyRankSignal', () => {
    const sig = classifyRankSignal({ rCurrent: 120, trCurrent: 60, rDelta3d: null, rDelta7d: null, trDelta7d: 25 });
    expect(sig.signal).toBe('early_trend');

    const now = Date.parse('2026-12-15T00:00:00Z');
    const day = 86400000;
    const m = extractDualRankMetrics(
      {
        salesRank: 90,
        trendingRank: null,
        updatedAt: new Date(now).toISOString(),
        observations: [
          { id: '1', productId: 'p', observedAt: new Date(now - 8 * day).toISOString(), salesRank: 100, rankSource: 'shopify_collection:best-sellers' },
          { id: '2', productId: 'p', observedAt: new Date(now - 3 * day).toISOString(), salesRank: 40, rankSource: 'shopify_collection:best-sellers' },
          { id: '3', productId: 'p', observedAt: new Date(now).toISOString(), salesRank: 90, rankSource: 'shopify_collection:best-sellers' },
        ] as any,
      },
      { nowMs: now }
    );
    expect(m.rDelta7d).toBe(10);
    expect(m.rDelta3d).toBe(-50);
    expect(m.rDirection).toBe('declining');
  });

  it('filters inactive ads from clusterAdsByVelocity and keeps Day-1 2-ad tests as early_test', () => {
    const clusters = clusterAdsByVelocity([
      { id: '1', advertiserName: 'ShopA', landingUrl: 'https://a.test/p/1', activeDays: 1, status: 'observed_active' },
      { id: '2', advertiserName: 'ShopA', landingUrl: 'https://a.test/p/1', activeDays: 1, status: 'observed_active' },
      { id: '3', advertiserName: 'ShopB', landingUrl: 'https://a.test/p/1', activeDays: 30, status: 'observed_inactive' },
    ]);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]!.totalAds).toBe(2);
    expect(clusters[0]!.velocityTier).toBe('early_test');
  });

  it('excludes archived stores and add-ons from buildWeeklySignals', () => {
    const now = Date.parse('2026-12-15T00:00:00Z');
    const archived = StoreSchema.parse({ id: 's9999999-9999-9999-9999-999999999999', workspaceId: WS, name: 'OldStore', domain: 'old.test', url: 'https://old.test', isArchived: true });
    const active = StoreSchema.parse({ id: 's8888888-8888-8888-8888-888888888888', workspaceId: WS, name: 'LiveStore', domain: 'live.test', url: 'https://live.test' });
    const w = buildWeeklySignals(
      [
        ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: archived.id, title: 'Archived Mug', url: 'https://old.test/1', sourcePublishedAt: '2026-12-14T00:00:00Z' }),
        ProductSchema.parse({ id: crypto.randomUUID(), workspaceId: WS, storeId: active.id, title: 'Shipping Protection', url: 'https://live.test/2', sourcePublishedAt: '2026-12-14T00:00:00Z' }),
      ],
      [archived, active],
      { now }
    );
    expect(w.launches.current).toBe(0);
  });

  it('loads workspace stores & products for Postgres ad auto-linking and preserves history on syncCompanyProduct', async () => {
    expect((loadPlanFor('createAd').kinds as any).products).toBeDefined();
    expect((loadPlanFor('createAd').kinds as any).stores).toBeDefined();
    expect((loadPlanFor('upsertObservedAdsBatch').kinds as any).products).toEqual({ workspace: [0, 'workspaceId'] });

    const repo = new CommerceResearchRepository();
    const ws = await repo.createWorkspace({ name: 'Sync Test', industry: 'POD', targetMarket: 'US', reportingCurrency: 'USD' });
    const first = await repo.syncCompanyProduct(
      ws.id,
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Company Mug v1',
        url: 'https://myshop.test/products/mug',
        sourceId: 'shopify:myshop:1',
        sourceUpdatedAt: '2026-12-01T00:00:00Z',
        salePrice: 25,
        currency: 'USD',
        market: 'US',
        completenessScore: 85,
        dataMode: DataMode.COMPANY_ACCOUNT,
      })
    );
    await repo.updateProduct(first.id, { workflowState: ResearchWorkflowState.SHORTLISTED, decisionReason: 'Strong margin' }, 'Analyst');
    const second = await repo.syncCompanyProduct(
      ws.id,
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Company Mug v2',
        url: 'https://myshop.test/products/mug',
        sourceId: 'shopify:myshop:1',
        sourceUpdatedAt: '2026-12-10T00:00:00Z',
        salePrice: 28,
        currency: 'USD',
        market: 'US',
        dataMode: DataMode.COMPANY_ACCOUNT,
      })
    );
    expect(second.title).toBe('Company Mug v2');
    expect(second.workflowState).toBe(ResearchWorkflowState.SHORTLISTED);
    expect(second.completenessScore).toBe(85);
    expect(second.observations.length).toBeGreaterThanOrEqual(2);

    // Pre-existing observed product at same URL is promoted to COMPANY_ACCOUNT instead of silent no-op
    const observed = await repo.createProduct(
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Crawled Company Hoodie',
        url: 'https://myshop.test/products/hoodie',
        salePrice: 40,
        currency: 'USD',
        market: 'US',
        dataMode: DataMode.OBSERVED,
      }),
      'crawler',
      'Worker'
    );
    const promoted = await repo.syncCompanyProduct(
      ws.id,
      ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId: ws.id,
        title: 'Official Shopify Hoodie',
        url: 'https://myshop.test/products/hoodie',
        sourceId: 'shopify:myshop:99',
        sourceUpdatedAt: '2026-12-12T00:00:00Z',
        salePrice: 44,
        currency: 'USD',
        market: 'US',
        dataMode: DataMode.COMPANY_ACCOUNT,
      })
    );
    expect(promoted.id).toBe(observed.id);
    expect(promoted.dataMode).toBe(DataMode.COMPANY_ACCOUNT);
    expect(promoted.sourceId).toBe('shopify:myshop:99');
    expect(promoted.title).toBe('Official Shopify Hoodie');
    expect(promoted.salePrice).toBe(44);
  });

  it('flags hadError in discoverShopifyRankLists when upstream fetches error out', async () => {
    const res = await discoverShopifyRankLists({
      fetchCollectionsIndex: async () => ({ status: 'error', collections: [] }),
      fetchCollection: async () => ({ status: 'error', items: [], complete: false }),
    });
    expect(res.rateLimited).toBe(false);
    expect(res.hadError).toBe(true);
    expect(res.sales.status).toBe('unknown');
    expect(res.trend.status).toBe('unknown');
  });
});
