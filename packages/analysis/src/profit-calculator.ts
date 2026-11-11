import { ProfitCalculatorInput } from '@crh/shared';

export interface ProfitCalculationOutput {
  scenarioName: string;
  market: string;
  currency: string;
  
  // Revenue breakdown
  grossRevenue: number;
  shippingRevenue: number;
  discounts: number;
  expectedRefunds: number;
  taxAmount: number;
  netOrderRevenue: number;

  // Variable Costs breakdown
  totalCogs: number;
  inboundShipping: number;
  fulfillmentFee: number;
  outboundShipping: number;
  packagingCost: number;
  paymentProcessingFee: number;
  platformFee: number;
  otherVariableCost: number;
  totalVariableCosts: number;

  // Metrics
  preAdContribution: number;
  contributionMarginPercent: number;
  targetNetProfit: number;
  breakEvenCPA: number;
  targetCPA: number;
  breakEvenROAS: number | null;
  targetROAS: number | null;
  
  // Viability Flag
  isFeasible: boolean;
  statusMessage: string;
}

export function calculateUnitEconomics(input: ProfitCalculatorInput): ProfitCalculationOutput {
  const {
    scenarioName = 'base',
    market = 'US',
    currency = 'USD',
    orderQuantity = 1,
    grossProductRevenue,
    shippingChargedToCustomer = 0,
    discounts = 0,
    expectedRefundRatePercent = 3.0,
    taxRatePercent = 0,
    cogsPerUnit,
    inboundShippingPerUnit = 0,
    fulfillmentFeePerOrder = 0,
    outboundShippingPerOrder = 0,
    packagingCostPerOrder = 0,
    paymentFeePercent = 2.9,
    paymentFeeFixed = 0.30,
    platformFeePercent = 0,
    otherVariableCost = 0,
    targetNetProfitMarginPercent = 20,
  } = input;

  const orderValueBeforeRefunds = Math.max(0, grossProductRevenue + shippingChargedToCustomer - discounts);
  const expectedRefunds = Math.round(orderValueBeforeRefunds * (expectedRefundRatePercent / 100) * 100) / 100;
  const taxAmount = Math.round(orderValueBeforeRefunds * (taxRatePercent / 100) * 100) / 100;

  // net_order_revenue = gross_product_revenue + shipping_charged - discounts - expected_refunds - excluded_tax
  const netOrderRevenue = Math.round((orderValueBeforeRefunds - expectedRefunds - taxAmount) * 100) / 100;

  // Variable costs
  const totalCogs = Math.round(cogsPerUnit * orderQuantity * 100) / 100;
  const inboundShipping = Math.round(inboundShippingPerUnit * orderQuantity * 100) / 100;
  const paymentProcessingFee = Math.round(((orderValueBeforeRefunds * (paymentFeePercent / 100)) + paymentFeeFixed) * 100) / 100;
  const platformFee = Math.round(grossProductRevenue * (platformFeePercent / 100) * 100) / 100;

  const totalVariableCosts = Math.round(
    (totalCogs +
      inboundShipping +
      fulfillmentFeePerOrder +
      outboundShippingPerOrder +
      packagingCostPerOrder +
      paymentProcessingFee +
      platformFee +
      otherVariableCost) *
      100
  ) / 100;

  // pre_ad_contribution = net_order_revenue - variable_costs
  const preAdContribution = Math.round((netOrderRevenue - totalVariableCosts) * 100) / 100;
  const contributionMarginPercent = netOrderRevenue > 0
    ? Math.round((preAdContribution / netOrderRevenue) * 10000) / 100
    : 0;

  const targetNetProfit = Math.round(netOrderRevenue * (targetNetProfitMarginPercent / 100) * 100) / 100;

  // CPA and ROAS
  const breakEvenCPA = preAdContribution;
  const targetCPA = Math.round((preAdContribution - targetNetProfit) * 100) / 100;

  const isFeasible = preAdContribution > 0;

  let breakEvenROAS: number | null = null;
  let targetROAS: number | null = null;
  let statusMessage = '';

  if (!isFeasible) {
    statusMessage = 'Không khả thi ở giả định hiện tại: Lợi nhuận trước quảng cáo (Pre-ad contribution) âm hoặc bằng 0. Không thể chạy ads có lãi!';
  } else {
    breakEvenROAS = Math.round((grossProductRevenue / breakEvenCPA) * 100) / 100;
    if (targetCPA > 0) {
      targetROAS = Math.round((grossProductRevenue / targetCPA) * 100) / 100;
    }
    statusMessage = `Khả thi: Ngưỡng hòa vốn CPA tối đa là ${breakEvenCPA} ${currency} (Break-even ROAS: ${breakEvenROAS}x).`;
  }

  return {
    scenarioName,
    market,
    currency,
    grossRevenue: grossProductRevenue,
    shippingRevenue: shippingChargedToCustomer,
    discounts,
    expectedRefunds,
    taxAmount,
    netOrderRevenue,
    totalCogs,
    inboundShipping,
    fulfillmentFee: fulfillmentFeePerOrder,
    outboundShipping: outboundShippingPerOrder,
    packagingCost: packagingCostPerOrder,
    paymentProcessingFee,
    platformFee,
    otherVariableCost,
    totalVariableCosts,
    preAdContribution,
    contributionMarginPercent,
    targetNetProfit,
    breakEvenCPA,
    targetCPA,
    breakEvenROAS,
    targetROAS,
    isFeasible,
    statusMessage,
  };
}

export function calculateThreeScenarios(baseInput: ProfitCalculatorInput) {
  // Conservative (Thận trọng): +15% COGS, +25% shipping, higher refund rate, lower selling price
  const conservative: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'conservative',
    grossProductRevenue: Math.round(baseInput.grossProductRevenue * 0.95 * 100) / 100,
    cogsPerUnit: Math.round(baseInput.cogsPerUnit * 1.15 * 100) / 100,
    outboundShippingPerOrder: Math.round(baseInput.outboundShippingPerOrder * 1.25 * 100) / 100,
    expectedRefundRatePercent: Math.min(100, baseInput.expectedRefundRatePercent + 3.0),
  };

  // Base (Cơ sở)
  const base: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'base',
  };

  // Optimistic (Tích cực): -10% COGS (bulk order), lower refund rate, optimized shipping
  const optimistic: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'optimistic',
    grossProductRevenue: Math.round(baseInput.grossProductRevenue * 1.05 * 100) / 100,
    cogsPerUnit: Math.round(baseInput.cogsPerUnit * 0.90 * 100) / 100,
    outboundShippingPerOrder: Math.round(baseInput.outboundShippingPerOrder * 0.90 * 100) / 100,
    expectedRefundRatePercent: Math.max(0.5, baseInput.expectedRefundRatePercent - 1.5),
  };

  return {
    conservative: calculateUnitEconomics(conservative),
    base: calculateUnitEconomics(base),
    optimistic: calculateUnitEconomics(optimistic),
  };
}

