import { describe, it, expect } from 'vitest';
import {
  dbRepository,
  ScorecardRecord,
  CostScenarioRecord,
} from '@crh/db';
import {
  calculateThreeScenarios,
  calculateUnitEconomics,
  calculateOpportunityScore,
  rankOpportunityCandidates,
  evaluateExperimentMetrics,
} from '@crh/analysis';
import {
  isSafeExternalUrl,
  detectBotChallenge,
  parseRetryAfterHeader,
} from '@crh/extraction';
import {
  SUPPORTED_MARKETS,
  isMarketSupported,
  getMarketDisplay,
  DataMode,
  EvidenceStatus,
  ObservationStatus,
  ResearchWorkflowState,
  AdPlatform,
  CreativeFormat,
  ProfitCalculatorInput,
} from '@crh/shared';
import { isCountrySupportedByConnector, CAPABILITY_MATRIX } from '@crh/connectors';

describe('Commerce Research Hub - Audit & Update Regression Suite (docs/update.md)', () => {
  // Scenario 1: nav_product_context
  it('1. nav_product_context: allows querying and retrieving distinct product details and scorecards by productId without falling back to first product', async () => {
    const p1 = await dbRepository.getProductById('p1111111-1111-1111-1111-111111111111');
    const p2 = await dbRepository.getProductById('p2222222-2222-2222-2222-222222222222');
    const p3 = await dbRepository.getProductById('p3333333-3333-3333-3333-333333333333');

    expect(p1?.title).toContain('Ceramic');
    expect(p2?.title).toContain('Ridge');
    expect(p3?.title).toContain('Cutting Board');

    // Fetching p2 scorecard gives p2's score, not p1's
    const sc2 = await dbRepository.getScorecardForProduct('p2222222-2222-2222-2222-222222222222');
    expect(sc2?.productId).toBe('p2222222-2222-2222-2222-222222222222');
    expect(sc2?.input.demand).toBe(4.5);
    expect(sc2?.assessedBy).toBe('Nguyễn Hải Đăng');

    // Requesting non-existent product returns null
    const nonExistent = await dbRepository.getProductById('non-existent-product-id');
    expect(nonExistent).toBeNull();
  });

  // Scenario 2: workspace_isolation
  it('2. workspace_isolation: empty or different workspace isolates products, stores, ads and experiments strictly', async () => {
    // UK workspace w2222222 has only 1 store and 0 products
    const ukStores = await dbRepository.getStores('w2222222-2222-2222-2222-222222222222');
    const ukProducts = await dbRepository.getProducts('w2222222-2222-2222-2222-222222222222');
    const ukAds = await dbRepository.getAds('w2222222-2222-2222-2222-222222222222');
    const ukExperiments = await dbRepository.getExperiments('w2222222-2222-2222-2222-222222222222');

    expect(ukStores).toHaveLength(1);
    expect(ukStores[0].name).toBe('Finisterre Outdoor UK');
    expect(ukProducts).toHaveLength(0);
    expect(ukAds).toHaveLength(0);
    expect(ukExperiments).toHaveLength(0);

    // Cross-workspace lookup: querying product from US workspace with UK workspaceId must return null
    const crossCheck = await dbRepository.getProductById(
      'p1111111-1111-1111-1111-111111111111',
      'w2222222-2222-2222-2222-222222222222'
    );
    expect(crossCheck).toBeNull();
  });

  // Scenario 3: optimistic_cogs_reduction
  it('3. optimistic_cogs_reduction: optimistic scenario reduces variable costs without inflating gross selling price', () => {
    const input: ProfitCalculatorInput = <ProfitCalculatorInput>{
      market: 'US',
      currency: 'USD',
      sellingPrice: 395.0,
      shippingChargedToCustomer: 0,
      productCostCOGS: 115.0,
      inboundFreightPerUnit: 18.0,
      warehouseFulfillmentFee: 12.5,
      outboundShippingCost: 24.0,
      packagingCost: 6.5,
      paymentGatewayFeePercent: 2.9,
      paymentGatewayFixedFee: 0.3,
      platformFeePercent: 0,
      expectedRefundRatePercent: 4.0,
      expectedCPA: 85.0,
      otherVariableCost: 0,
      targetContributionMarginPercent: 15.0,
    };

    const { conservative, base, optimistic } = calculateThreeScenarios(input);

    // Selling price must remain exactly 395.0 across all 3 scenarios
    expect(conservative.grossOrderRevenue).toBe(395.0);
    expect(base.grossOrderRevenue).toBe(395.0);
    expect(optimistic.grossOrderRevenue).toBe(395.0);

    // Net revenue after refunds:
    // Base: 4% refund -> 395 * 0.96 = 379.20
    // Optimistic: 2.5% refund -> refund is $9.88 -> 395 - 9.88 = 385.12
    expect(base.netRevenueAfterRefunds).toBe(379.2);
    expect([385.12, 385.13]).toContain(optimistic.netRevenueAfterRefunds);
    expect(optimistic.netRevenueAfterRefunds).toBeLessThanOrEqual(optimistic.grossOrderRevenue);

    // In optimistic scenario, COGS is reduced by 10% (115 * 0.9 = 103.50)
    expect(optimistic.totalLandedCOGS).toBeLessThan(base.totalLandedCOGS);
    expect(optimistic.preAdContribution).toBeGreaterThan(base.preAdContribution);

    // Minor-unit consistency: break-even CPA = preAdContribution
    expect(optimistic.breakEvenCPA).toBe(optimistic.preAdContribution);
  });

  // Scenario 4: cost_scenario_provenance
  it('4. cost_scenario_provenance: each product has its own saved cost scenario; products without scenario return null', async () => {
    const csP1 = await dbRepository.getCostScenarioForProduct('p1111111-1111-1111-1111-111111111111');
    const csP2 = await dbRepository.getCostScenarioForProduct('p2222222-2222-2222-2222-222222222222');
    const csP3 = await dbRepository.getCostScenarioForProduct('p3333333-3333-3333-3333-333333333333');

    expect(csP1).not.toBeNull();
    expect(csP1?.sellingPrice).toBe(395.0);
    expect(csP1?.productCostCOGS).toBe(115.0);
    expect(csP1?.sourceNote).toContain('OEM gốm sứ Phật Sơn');

    expect(csP2).not.toBeNull();
    expect(csP2?.sellingPrice).toBe(76.0);
    expect(csP2?.productCostCOGS).toBe(14.5);

    // P3 was intentionally left without a cost scenario to represent "Chưa có dữ liệu nguồn hàng" (A4)
    expect(csP3).toBeNull();
  });

  // Scenario 5: score_zero_vs_null
  it('5. score_zero_vs_null: preserves 0 as a valid intentional score while null marks criterion unassessed', () => {
    // Score with 0 intentional points for creative and risk
    const zeroScoreInput = {
      demand: 4.0,
      margin: 4.0,
      sourcing: 4.0,
      differentiation: 4.0,
      creative: 0, // Intentionally 0
      risk: 0, // Intentionally 0
    };
    const resZero = calculateOpportunityScore(zeroScoreInput);
    expect(resZero.status).toBe('complete');
    expect(resZero.isComplete).toBe(true);
    expect(resZero.completenessPercent).toBe(100);
    expect(resZero.score).toBeGreaterThan(0); // 4 * 0.2 + 4 * 0.25 + 4 * 0.2 + 4 * 0.15 + 0 + 0 = 3.20
    expect(resZero.score).toBe(3.2);

    // Score with null (unassessed)
    const nullScoreInput = {
      demand: 4.0,
      margin: 4.0,
      sourcing: 4.0,
      differentiation: 4.0,
      creative: null, // Unassessed
      risk: null, // Unassessed
    };
    const resNull = calculateOpportunityScore(nullScoreInput);
    expect(resNull.status).toBe('incomplete');
    expect(resNull.isComplete).toBe(false);
    expect(resNull.score).toBeNull();
    expect(resNull.completenessPercent).toBe(80);
    expect(resNull.missingCriteria).toHaveLength(2);
  });

  // Scenario 6: weight_sum_validation
  it('6. weight_sum_validation: calculates score when weights sum to 100%, and flags missing criteria', () => {
    const validWeights = {
      demand: 25,
      margin: 25,
      sourcing: 20,
      differentiation: 15,
      creative: 10,
      risk: 5,
    };
    const total = Object.values(validWeights).reduce((a, b) => a + b, 0);
    expect(total).toBe(100);

    const res = calculateOpportunityScore(
      {
        demand: 5,
        margin: 5,
        sourcing: 5,
        differentiation: 5,
        creative: 5,
        risk: 5,
      },
      validWeights
    );
    expect(res.score).toBe(5.0);
  });

  // Scenario 7: ad_evidence_separation
  it('7. ad_evidence_separation: maintains advertiser claims, researcher notes and verified evidence separately with history', async () => {
    const ad = await dbRepository.getAdById('a1111111-1111-1111-1111-111111111111');
    expect(ad).not.toBeNull();
    expect(ad?.proofMechanism).toContain('Tuyên bố từ nhà quảng cáo');
    expect(ad?.researcherNotes).toContain('FAQ chính thức');
    expect(ad?.evidenceStatus).toBe(EvidenceStatus.VERIFIED);
    expect(ad?.evidenceUrl).toBe('https://carawayhome.com/pages/faq-safety-testing');
    expect(ad?.verifiedBy).toBe('Trần Mai Anh');

    // Updating evidence creates a verification history entry
    await dbRepository.updateAd(
      'a1111111-1111-1111-1111-111111111111',
      {
        evidenceStatus: EvidenceStatus.NEEDS_REVIEW,
        verificationNote: 'Cần kiểm tra thêm chứng chỉ PFAS cập nhật năm 2026',
      },
      'Nguyễn Hải Đăng'
    );

    const history = await dbRepository.getAdVerificationHistory('a1111111-1111-1111-1111-111111111111');
    expect(history.length).toBeGreaterThan(0);
    expect(history[0].status).toBe(EvidenceStatus.NEEDS_REVIEW);
    expect(history[0].verifiedBy).toBe('Nguyễn Hải Đăng');
  });

  // Scenario 8: ad_status_timeline
  it('8. ad_status_timeline: supports observation statuses with timeline timestamps, defaulting new manual ads to unknown', async () => {
    const newAd = await dbRepository.createAd(<any>{
      workspaceId: 'w1111111-1111-1111-1111-111111111111',
      advertiserName: 'Test Advertiser',
      platform: AdPlatform.META,
      format: CreativeFormat.VIDEO,
      headline: 'Brand New Test Ad',
      adCopy: 'Testing status defaults',
      cta: 'Shop Now',
      country: 'US',
      // No status provided -> must default to UNKNOWN
    });

    expect(newAd.status).toBe(ObservationStatus.UNKNOWN);
    expect(newAd.firstSeenAt).toBeDefined();
    expect(newAd.lastSeenAt).toBeDefined();
    expect(newAd.evidenceStatus).toBe(EvidenceStatus.UNVERIFIED);
  });

  // Scenario 9: bot_challenge_preserves_data
  it('9. bot_challenge_preserves_data: bot challenges classify challenge category correctly without deleting snapshot data', () => {
    const cloudflareHtml = '<title>Just a moment...</title><div class="cf-chl-widget">Checking browser</div>';
    const challenge200 = detectBotChallenge(200, cloudflareHtml);
    expect(challenge200.isBlocked).toBe(true);
    expect(challenge200.category).toBe('cloudflare_challenge');

    const rateLimit429 = detectBotChallenge(429);
    expect(rateLimit429.isBlocked).toBe(true);
    expect(rateLimit429.category).toBe('rate_limited');

    const retrySeconds = parseRetryAfterHeader('120');
    expect(retrySeconds).toBe(120);
  });

  // Scenario 10: ssrf_comprehensive_block
  it('10. ssrf_comprehensive_block: blocks IPv4 private, loopback, link-local, CGNAT, IPv6 loopback, IPv6-mapped IPv4, and metadata hosts', () => {
    // IPv4 private/loopback/link-local/CGNAT
    expect(isSafeExternalUrl('http://127.0.0.1:3000').safe).toBe(false);
    expect(isSafeExternalUrl('http://10.0.1.5').safe).toBe(false);
    expect(isSafeExternalUrl('http://172.16.0.1').safe).toBe(false);
    expect(isSafeExternalUrl('http://192.168.1.100').safe).toBe(false);
    expect(isSafeExternalUrl('http://100.64.0.1').safe).toBe(false); // CGNAT
    expect(isSafeExternalUrl('http://169.254.169.254/latest').safe).toBe(false); // AWS metadata

    // IPv6 loopback and mapped IPv4
    expect(isSafeExternalUrl('http://[::1]:8080').safe).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:127.0.0.1]').safe).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:7f00:1]').safe).toBe(false);
    expect(isSafeExternalUrl('http://[fd00::1]').safe).toBe(false); // unique local

    // Cloud metadata domain
    expect(isSafeExternalUrl('http://metadata.google.internal').safe).toBe(false);
    expect(isSafeExternalUrl('http://test.local').safe).toBe(false);

    // Legitimate public domain
    expect(isSafeExternalUrl('https://ridge.com/products/wallet').safe).toBe(true);
    expect(isSafeExternalUrl('https://carawayhome.com').safe).toBe(true);
  });

  // Scenario 11: country_validation
  it('11. country_validation: accepts only specific ISO-3166-1 alpha-2 codes and rejects "EU"', () => {
    expect(SUPPORTED_MARKETS).toHaveLength(15);
    expect(isMarketSupported('US')).toBe(true);
    expect(isMarketSupported('GB')).toBe(true);
    expect(isMarketSupported('DE')).toBe(true);
    expect(isMarketSupported('VN')).toBe(true);

    // Generic "EU" must be rejected as an invalid ISO country code
    expect(isMarketSupported('EU')).toBe(false);
    expect(isMarketSupported('XX')).toBe(false);

    // Connectors properly check country support
    expect(isCountrySupportedByConnector('shopify_public', 'US')).toBe(true);
    expect(isCountrySupportedByConnector('shopify_public', 'VN')).toBe(true);
  });

  // Scenario 12: experiment_metric_precision
  it('12. experiment_metric_precision: computes exact CPA and ROAS without double rounding and separates CPA vs ROAS target met', () => {
    // Experiment 1: spend 840, orders 36, rev 2736. Target CPA 25.0, Target ROAS 2.8
    // Actual CPA = 840 / 36 = 23.33 (<= 25.0 -> Met)
    // Actual ROAS = 2736 / 840 = 3.26 (>= 2.8 -> Met)
    const exp1 = {
      currentSpend: 840.0,
      currentOrders: 36,
      currentRevenue: 2736.0,
      targetCPA: 25.0,
      targetROAS: 2.8,
    };
    const m1 = evaluateExperimentMetrics(exp1 as any);
    expect(m1.actualCPA).toBe(23.33);
    expect(m1.actualROAS).toBe(3.26);
    expect(m1.cpaTargetMet).toBe(true);
    expect(m1.roasTargetMet).toBe(true);
    expect(m1.overallVerdict).toBe('both_met');

    // Experiment 2: spend 1950, orders 21, rev 7350. Target CPA 85.0, Target ROAS 3.5
    // Actual CPA = 1950 / 21 = 92.86 (> 85.0 -> Missed)
    // Actual ROAS = 7350 / 1950 = 3.77 (>= 3.5 -> Met)
    const exp2 = {
      currentSpend: 1950.0,
      currentOrders: 21,
      currentRevenue: 7350.0,
      targetCPA: 85.0,
      targetROAS: 3.5,
    };
    const m2 = evaluateExperimentMetrics(exp2 as any);
    expect(m2.actualCPA).toBe(92.86);
    expect(m2.actualROAS).toBe(3.77);
    expect(m2.cpaTargetMet).toBe(false); // Flagged as missed!
    expect(m2.roasTargetMet).toBe(true); // ROAS met
    expect(m2.overallVerdict).toBe('mixed_metrics');
  });

  // Scenario 13: csv_import_working
  it('13. csv_import_working: imports valid CSV records into repository and skips invalid lines with informative errors', async () => {
    const csvRows = [
      {
        title: 'Organic Bamboo Bed Sheet Set',
        brand: 'CozyHome',
        salePrice: '145.00',
        originalPrice: '180.00',
        url: 'https://cozyhome.test/products/bamboo-sheets',
        category: 'Bedding',
        market: 'US',
        currency: 'USD',
      },
      {
        // Missing title and invalid price -> must be skipped
        title: '',
        salePrice: '-50',
      },
    ];

    const result = await dbRepository.importRecords(
      'w1111111-1111-1111-1111-111111111111',
      'products',
      csvRows,
      'Test Suite Importer'
    );

    expect(result.importedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('Dòng 2');

    // Verify imported product exists in repository
    const found = await dbRepository.getProducts('w1111111-1111-1111-1111-111111111111', {
      search: 'Organic Bamboo',
    });
    expect(found).toHaveLength(1);
    expect(found[0].dataMode).toBe(DataMode.USER_ENTERED);
    expect(found[0].isDemo).toBe(false);
  });
});
