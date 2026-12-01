import { describe, it, expect } from 'vitest';
import { calculateThreeScenarios } from '@crh/analysis';

// Researchers read the badge, not the numbers: it must never say "viable" when the inputs say otherwise.
const base = { sellingPrice: 64.99, currency: 'USD', market: 'US', inboundFreightPerUnit: 3, warehouseFulfillmentFee: 2.5, outboundShippingCost: 7.5, packagingCost: 1.2, paymentGatewayFeePercent: 2.9, paymentGatewayFixedFee: 0.3, expectedRefundRatePercent: 3, targetContributionMarginPercent: 15 } as any;

describe('viability labels', () => {
  it('reports missing COGS in every scenario instead of a 96% margin computed with COGS = 0', () => {
    const r = calculateThreeScenarios({ ...base, productCostCOGS: undefined });
    for (const s of [r.conservative, r.base, r.optimistic]) expect(s.viabilityLabel).toBe('invalid_input');
    expect(r.base.statusMessage).toContain('giá vốn');
  });
  it('flags a loss at the CPA the researcher expects even if a lower target CPA would be profitable', () => {
    const r = calculateThreeScenarios({ ...base, productCostCOGS: 18, expectedCPA: 35 });
    expect(r.base.postAdAtEnteredCPA).toBeLessThan(0);
    expect(r.base.viabilityLabel).toBe('infeasible');
  });
  it('marks a small profit below the target margin as below target, not viable', () => {
    const r = calculateThreeScenarios({ ...base, productCostCOGS: 18, expectedCPA: 22 });
    expect(r.base.postAdAtEnteredCPA).toBeCloseTo(6.66, 2);
    expect(r.base.viabilityLabel).toBe('target_unmet');
    expect(r.conservative.viabilityLabel).toBe('target_unmet');
  });
  it('keeps "feasible" when the expected CPA still meets the target', () => {
    expect(calculateThreeScenarios({ ...base, productCostCOGS: 18, expectedCPA: 15 }).base.viabilityLabel).toBe('feasible');
  });
});
