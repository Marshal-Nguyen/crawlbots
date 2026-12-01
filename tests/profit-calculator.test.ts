import { describe, it, expect } from 'vitest';
import { calculateUnitEconomics, calculateThreeScenarios } from '@crh/analysis';
import { ProfitCalculatorInput } from '@crh/shared';

describe('Unit Economics & Profit Calculator Engine', () => {
  it('calculates net revenue, pre-ad contribution, break-even CPA and ROAS accurately', () => {
    const input: ProfitCalculatorInput = <ProfitCalculatorInput>{
      scenarioName: 'base',
      market: 'US',
      currency: 'USD',
      orderQuantity: 1,
      grossProductRevenue: 100.0,
      shippingChargedToCustomer: 10.0,
      discounts: 10.0,
      // orderValueBeforeRefunds = 100 + 10 - 10 = 100
      expectedRefundRatePercent: 5.0, // 5% of 100 = 5.00
      taxRatePercent: 0,
      // netOrderRevenue = 100 - 5 = 95.00

      cogsPerUnit: 20.0,
      inboundShippingPerUnit: 3.0,
      fulfillmentFeePerOrder: 5.0,
      outboundShippingPerOrder: 7.0,
      packagingCostPerOrder: 2.0,
      paymentFeePercent: 2.9, // 2.9% of 100 = 2.90
      paymentFeeFixed: 0.30, // 2.90 + 0.30 = 3.20
      platformFeePercent: 0,
      otherVariableCost: 0,
      // totalVariableCosts = 20 + 3 + 5 + 7 + 2 + 3.20 = 40.20

      // preAdContribution = 95.00 - 40.20 = 54.80
      targetNetProfitMarginPercent: 20, // 20% of 95.00 = 19.00
      // targetCPA = 54.80 - 19.00 = 35.80
    };

    const result = calculateUnitEconomics(input);
    expect(result.isFeasible).toBe(true);
    expect(result.netOrderRevenue).toBe(95.0);
    expect(result.totalVariableCosts).toBe(40.2);
    expect(result.preAdContribution).toBe(54.8);
    expect(result.breakEvenCPA).toBe(54.8);
    expect(result.targetCPA).toBe(35.8);
    // breakEvenROAS = 100 / 54.8 = 1.82
    expect(result.breakEvenROAS).toBe(1.82);
    // targetROAS = 100 / 35.8 = 2.79
    expect(result.targetROAS).toBe(2.79);
  });

  it('detects unfeasible scenarios when variable costs exceed net revenue', () => {
    const input: ProfitCalculatorInput = <ProfitCalculatorInput>{
      scenarioName: 'base',
      market: 'US',
      currency: 'USD',
      orderQuantity: 1,
      grossProductRevenue: 30.0,
      shippingChargedToCustomer: 0,
      discounts: 0,
      expectedRefundRatePercent: 0,
      taxRatePercent: 0,
      // netOrderRevenue = 30.00

      cogsPerUnit: 25.0,
      inboundShippingPerUnit: 5.0,
      fulfillmentFeePerOrder: 5.0,
      outboundShippingPerOrder: 8.0,
      packagingCostPerOrder: 2.0,
      paymentFeePercent: 3.0,
      paymentFeeFixed: 0.3,
      platformFeePercent: 0,
      otherVariableCost: 0,
      // total costs = 25+5+5+8+2+1.2 = 46.20 > 30.00
      targetNetProfitMarginPercent: 20,
    };

    const result = calculateUnitEconomics(input);
    expect(result.isFeasible).toBe(false);
    expect(result.preAdContribution).toBeLessThan(0);
    expect(result.breakEvenROAS).toBeNull(); // Does not generate negative or fake ROAS
    expect(result.statusMessage).toContain('Không khả thi');
  });

  it('generates 3 scenarios with expected risk gradations', () => {
    const input: ProfitCalculatorInput = <ProfitCalculatorInput>{
      scenarioName: 'base',
      market: 'US',
      currency: 'USD',
      orderQuantity: 1,
      grossProductRevenue: 80.0,
      shippingChargedToCustomer: 0,
      discounts: 0,
      expectedRefundRatePercent: 3.0,
      taxRatePercent: 0,
      cogsPerUnit: 15.0,
      inboundShippingPerUnit: 2.0,
      fulfillmentFeePerOrder: 3.0,
      outboundShippingPerOrder: 6.0,
      packagingCostPerOrder: 1.0,
      paymentFeePercent: 2.9,
      paymentFeeFixed: 0.3,
      platformFeePercent: 0,
      otherVariableCost: 0,
      targetNetProfitMarginPercent: 20,
    };

    const { conservative, base, optimistic } = calculateThreeScenarios(input);
    expect(conservative.preAdContribution).toBeLessThan(base.preAdContribution);
    expect(optimistic.preAdContribution).toBeGreaterThan(base.preAdContribution);
  });
});

