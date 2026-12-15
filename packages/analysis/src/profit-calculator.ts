import { ProfitCalculatorInput } from '@crh/shared';

export interface ScenarioAssumptions {
  cogsMultiplier: number;
  outboundShippingMultiplier: number;
  refundRateDeltaPercent: number;
  revenueMultiplier?: number; // Default 1.0 (never changes revenue unless explicitly set)
}

export interface ProfitCalculationOutput {
  scenarioName: string;
  market: string;
  currency: string;
  orderQuantity: number;
  isDemoOrTemplate: boolean;
  assumptionsSummary: string[];
  formulaExplanation: {
    revenueBasis: string;
    refundPolicy: string;
    roasBasis: string;
  };

  // Revenue breakdown
  grossRevenue: number;
  grossOrderRevenue: number; // Alias for grossRevenue / orderValueBeforeRefunds
  shippingRevenue: number;
  discounts: number;
  orderValueBeforeRefunds: number;
  expectedRefunds: number;
  taxAmount: number;
  netOrderRevenue: number;
  netRevenueAfterRefunds: number; // Alias for netOrderRevenue

  // Variable Costs breakdown
  totalCogs: number;
  totalLandedCOGS: number; // Alias for landed COGS (product cost + inbound freight)
  inboundShipping: number;
  fulfillmentFee: number;
  outboundShipping: number;
  packagingCost: number;
  paymentProcessingFee: number;
  platformFee: number;
  otherVariableCost: number;
  totalVariableCosts: number;

  // Contribution & Ad Metrics
  refundReserve: number; // Alias for expectedRefunds
  preAdContribution: number;
  preAdMarginPercent: number; // Alias for contributionMarginPercent
  contributionMarginPercent: number;
  postAdAtEnteredCPA: number | null;
  postAdMarginPercent: number | null;
  targetContributionProfit: number;
  targetNetProfit: number; // Alias for backward compatibility
  estimatedProfitPerOrder: number; // Alias for targetContributionProfit
  estimatedNetMarginPercent: number; // Alias for contributionMarginPercent
  totalFulfillmentAndShipping: number;
  totalPaymentAndPlatformFees: number;
  breakEvenCPA: number;
  targetCPA: number;
  breakEvenROAS: number | null;
  targetROAS: number | null;
  /** Ex-VAT/ex-refund Net Sales basis ROAS (= 1 / contributionMargin), matching TrueProfit & Triple Whale. */
  breakEvenROASNetSales: number | null;
  targetROASNetSales: number | null;

  // Viability Flag
  isFeasible: boolean;
  viabilityLabel: 'feasible' | 'demo_estimate' | 'target_unmet' | 'infeasible' | 'invalid_input';
  statusMessage: string;
  warnings: string[];
}

export interface MarketProfitDefaults {
  market: string;
  currency: string;
  taxIncludedInGross: boolean;
  taxRatePercent: number;
  paymentFeePercent: number;
  paymentFeeFixed: number;
}

const MARKET_PROFIT_DEFAULTS: Record<string, MarketProfitDefaults> = {
  US: { market: 'US', currency: 'USD', taxIncludedInGross: false, taxRatePercent: 0, paymentFeePercent: 2.9, paymentFeeFixed: 0.3 },
  GB: { market: 'GB', currency: 'GBP', taxIncludedInGross: true, taxRatePercent: 20, paymentFeePercent: 2.0, paymentFeeFixed: 0.25 },
  UK: { market: 'GB', currency: 'GBP', taxIncludedInGross: true, taxRatePercent: 20, paymentFeePercent: 2.0, paymentFeeFixed: 0.25 },
  AU: { market: 'AU', currency: 'AUD', taxIncludedInGross: true, taxRatePercent: 10, paymentFeePercent: 1.7, paymentFeeFixed: 0.3 },
  CA: { market: 'CA', currency: 'CAD', taxIncludedInGross: false, taxRatePercent: 0, paymentFeePercent: 2.8, paymentFeeFixed: 0.3 },
  DE: { market: 'DE', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 19, paymentFeePercent: 2.1, paymentFeeFixed: 0.3 },
  FR: { market: 'FR', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 20, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  IT: { market: 'IT', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 22, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  ES: { market: 'ES', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 21, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  NL: { market: 'NL', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 21, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  BE: { market: 'BE', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 21, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  AT: { market: 'AT', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 20, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  IE: { market: 'IE', currency: 'EUR', taxIncludedInGross: true, taxRatePercent: 23, paymentFeePercent: 2.1, paymentFeeFixed: 0.25 },
  SE: { market: 'SE', currency: 'SEK', taxIncludedInGross: true, taxRatePercent: 25, paymentFeePercent: 2.1, paymentFeeFixed: 3.0 },
  PL: { market: 'PL', currency: 'PLN', taxIncludedInGross: true, taxRatePercent: 23, paymentFeePercent: 2.1, paymentFeeFixed: 1.2 },
  VN: { market: 'VN', currency: 'VND', taxIncludedInGross: true, taxRatePercent: 8, paymentFeePercent: 2.5, paymentFeeFixed: 0 },
};

export function getMarketProfitDefaults(market = 'US', currencyOverride?: string): MarketProfitDefaults {
  const key = (market || 'US').toUpperCase();
  const base = MARKET_PROFIT_DEFAULTS[key] || MARKET_PROFIT_DEFAULTS.US!;
  return currencyOverride ? { ...base, currency: currencyOverride.toUpperCase() } : { ...base };
}

function currencyDigitsOf(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/**
 * Minor-unit (cents) half-away-from-zero rounding helper without large-magnitude EPSILON drift.
 */
export function roundMoney(val: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** digits;
  const sign = val < 0 ? -1 : 1;
  const rounded = (sign * Math.round(Math.abs(val) * factor + 1e-9)) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function normalizeProfitInput(input: any): ProfitCalculatorInput {
  return {
    ...input,
    grossProductRevenue: input.grossProductRevenue ?? input.sellingPrice ?? 0,
    cogsPerUnit: input.cogsPerUnit ?? input.productCostCOGS ?? 0,
    inboundShippingPerUnit: input.inboundShippingPerUnit ?? input.inboundFreightPerUnit ?? 0,
    fulfillmentFeePerOrder: input.fulfillmentFeePerOrder ?? input.warehouseFulfillmentFee ?? 0,
    outboundShippingPerOrder: input.outboundShippingPerOrder ?? input.outboundShippingCost ?? 0,
    packagingCostPerOrder: input.packagingCostPerOrder ?? input.packagingCost ?? 0,
    paymentFeePercent: input.paymentFeePercent ?? input.paymentGatewayFeePercent ?? 2.9,
    paymentFeeFixed: input.paymentFeeFixed ?? input.paymentGatewayFixedFee ?? 0.30,
    targetContributionMarginPercent:
      input.targetContributionMarginPercent ?? input.targetNetProfitMarginPercent ?? 20,
    expectedRefundRatePercent: input.expectedRefundRatePercent ?? 3.0,
  };
}

export function calculateUnitEconomics(
  rawInput: ProfitCalculatorInput,
  assumptionsSummary: string[] = ['Giữ nguyên thông số đầu vào cơ sở']
): ProfitCalculationOutput {
  const input = normalizeProfitInput(rawInput);
  const {
    scenarioName = 'base',
    market = 'US',
    currency = 'USD',
    orderQuantity = 1,
    grossProductRevenue = 0,
    shippingChargedToCustomer = 0,
    discounts = 0,
    expectedRefundRatePercent = 3.0,
    taxRatePercent = 0,
    cogsPerUnit = 0,
    inboundShippingPerUnit = 0,
    fulfillmentFeePerOrder = 0,
    outboundShippingPerOrder = 0,
    packagingCostPerOrder = 0,
    paymentFeePercent = 2.9,
    paymentFeeFixed = 0.30,
    platformFeePercent = 0,
    otherVariableCost = 0,
    isDemoOrTemplate = false,
  } = input;

  const digits = currencyDigitsOf(currency);
  const scale = 10 ** digits;
  const toCents = (value: number) => {
    if (!Number.isFinite(value) || Math.abs(value * scale) > Number.MAX_SAFE_INTEGER) return 0;
    const sign = value < 0 ? -1 : 1;
    return sign * Math.round(Math.abs(value) * scale + 1e-9);
  };
  const fromCents = (value: number) => (Number.isFinite(value) ? value / scale : 0);
  const missingCogs = rawInput.cogsPerUnit == null && rawInput.productCostCOGS == null;
  const targetMarginPct =
    input.targetContributionMarginPercent ?? input.targetNetProfitMarginPercent ?? 20;

  // Validate against negative or out-of-range numbers
  const hasInvalidNegative =
    missingCogs ||
    Object.values(input).some((v) => typeof v === 'number' && (!Number.isFinite(v) || Math.abs(v * scale) > Number.MAX_SAFE_INTEGER)) ||
    (input.expectedCPA != null && input.expectedCPA < 0) ||
    grossProductRevenue <= 0 ||
    orderQuantity <= 0 ||
    shippingChargedToCustomer < 0 ||
    discounts < 0 ||
    expectedRefundRatePercent < 0 ||
    expectedRefundRatePercent > 100 ||
    taxRatePercent < 0 ||
    taxRatePercent > 100 ||
    targetMarginPct < 0 ||
    targetMarginPct >= 100 ||
    cogsPerUnit < 0 ||
    inboundShippingPerUnit < 0 ||
    fulfillmentFeePerOrder < 0 ||
    outboundShippingPerOrder < 0 ||
    packagingCostPerOrder < 0 ||
    paymentFeePercent < 0 ||
    paymentFeePercent > 100 ||
    paymentFeeFixed < 0 ||
    platformFeePercent < 0 ||
    platformFeePercent > 100 ||
    otherVariableCost < 0;

  const grossCents = toCents(grossProductRevenue);
  const shippingRevCents = toCents(shippingChargedToCustomer);
  const discountCents = toCents(discounts);

  // Order value collected from customer after discount (before exclusive tax, if any)
  const orderValueBeforeRefundsCents = Math.max(0, grossCents + shippingRevCents - discountCents);
  const orderValueBeforeRefunds = fromCents(orderValueBeforeRefundsCents);

  // Refunds apply to customer-paid order value (after discounts)
  const expectedRefundsCents = toCents(orderValueBeforeRefunds * (expectedRefundRatePercent / 100));
  const netBeforeTax = orderValueBeforeRefunds - fromCents(expectedRefundsCents);
  // Inclusive tax (UK/EU/AU VAT/GST): stripped out of orderValueBeforeRefunds.
  // Exclusive tax (US/CA sales tax added at checkout): remitted separately, does not reduce netOrderRevenue,
  // but DOES increase the card capture total that payment gateways charge % fees on.
  const exclusiveTaxAtCheckoutCents =
    !input.taxIncludedInGross && taxRatePercent > 0
      ? toCents(orderValueBeforeRefunds * (taxRatePercent / 100))
      : 0;
  const taxAmountCents = input.taxIncludedInGross
    ? toCents((netBeforeTax * taxRatePercent) / (100 + taxRatePercent))
    : toCents(netBeforeTax * (taxRatePercent / 100));

  // net_order_revenue = orderValueBeforeRefunds - expected_refunds - (included_tax only)
  const netOrderRevenueCents =
    orderValueBeforeRefundsCents - expectedRefundsCents - (input.taxIncludedInGross ? taxAmountCents : 0);
  const netOrderRevenue = fromCents(netOrderRevenueCents);

  // Variable costs in minor units (non-recoverable upon order fulfillment)
  const totalCogsCents = toCents(cogsPerUnit * orderQuantity);
  const inboundShippingCents = toCents(inboundShippingPerUnit * orderQuantity);
  const fulfillmentCents = toCents(fulfillmentFeePerOrder);
  const outboundCents = toCents(outboundShippingPerOrder);
  const packagingCents = toCents(packagingCostPerOrder);
  // Payment processing fee applies to total card capture (including exclusive sales tax) and is not refunded by Stripe/Shopify Payments
  const cardCaptureAmount = fromCents(orderValueBeforeRefundsCents + exclusiveTaxAtCheckoutCents);
  const paymentProcessingFeeCents = toCents(
    cardCaptureAmount * (paymentFeePercent / 100) + paymentFeeFixed
  );
  // Platform fee applies to product revenue after discount
  const discountedProductRev = Math.max(0, fromCents(grossCents - discountCents));
  const platformFeeCents = toCents(discountedProductRev * (platformFeePercent / 100));
  const otherVarCents = toCents(otherVariableCost);

  const totalVariableCostsCents =
    totalCogsCents +
    inboundShippingCents +
    fulfillmentCents +
    outboundCents +
    packagingCents +
    paymentProcessingFeeCents +
    platformFeeCents +
    otherVarCents;

  const totalVariableCosts = fromCents(totalVariableCostsCents);

  // pre_ad_contribution = net_order_revenue - variable_costs
  const preAdContributionCents = netOrderRevenueCents - totalVariableCostsCents;
  const preAdContribution = fromCents(preAdContributionCents);

  const contributionMarginPercent =
    netOrderRevenue > 0 ? roundMoney((preAdContribution / netOrderRevenue) * 100) : 0;

  // Target contribution profit after ad spend (based on netOrderRevenue)
  const targetContributionProfitCents = toCents(netOrderRevenue * (targetMarginPct / 100));
  const targetContributionProfit = fromCents(targetContributionProfitCents);

  const postAdAtEnteredCPA = input.expectedCPA == null ? null : fromCents(preAdContributionCents - toCents(input.expectedCPA));
  const postAdMarginPercent = postAdAtEnteredCPA == null || netOrderRevenue <= 0 ? null : roundMoney(postAdAtEnteredCPA / netOrderRevenue * 100);

  // Break-even CPA & Target CPA
  const breakEvenCPA = preAdContribution;
  const targetCPA = fromCents(preAdContributionCents - targetContributionProfitCents);

  // Ad-attributed revenue basis: discounted product revenue + shipping charged (customer checkout value before refunds)
  // For standard D2C ROAS comparability, ad platforms report gross checkout value (or gross product revenue when shipping=0, discount=0)
  const adAttributedRevenueBasis = orderValueBeforeRefunds;

  const preAdFeasible = !hasInvalidNegative && preAdContribution > 0 && adAttributedRevenueBasis > 0;
  let isFeasible = preAdFeasible;

  let breakEvenROAS: number | null = null;
  let targetROAS: number | null = null;
  let breakEvenROASNetSales: number | null = null;
  let targetROASNetSales: number | null = null;
  let viabilityLabel: ProfitCalculationOutput['viabilityLabel'] = 'feasible';
  let statusMessage = '';
  const warnings: string[] = [];

  if (missingCogs) {
    viabilityLabel = 'invalid_input';
    statusMessage = 'Chưa nhập giá vốn (COGS); chưa thể đánh giá lợi nhuận.';
  } else if (hasInvalidNegative) {
    viabilityLabel = 'invalid_input';
    statusMessage = 'Dữ liệu đầu vào không hợp lệ (giá bán phải > 0, tỷ lệ phần trăm trong 0–100% và chi phí không được âm).';
  } else if (!preAdFeasible) {
    viabilityLabel = 'infeasible';
    statusMessage =
      'Không khả thi theo giả định hiện tại: Lợi nhuận đóng góp trước quảng cáo (Pre-ad contribution) ≤ 0. Không thể chạy quảng cáo có lãi.';
    warnings.push('Pre-ad contribution âm hoặc bằng 0 — không thể chạy quảng cáo có lãi.');
  } else {
    breakEvenROAS = roundMoney(adAttributedRevenueBasis / breakEvenCPA);
    breakEvenROASNetSales = netOrderRevenue > 0 ? roundMoney(netOrderRevenue / breakEvenCPA) : null;
    if (targetCPA > 0) {
      targetROAS = roundMoney(adAttributedRevenueBasis / targetCPA);
      targetROASNetSales = netOrderRevenue > 0 ? roundMoney(netOrderRevenue / targetCPA) : null;
    }

    if (isDemoOrTemplate) {
      viabilityLabel = 'demo_estimate';
      statusMessage = `Ước tính trên giả định mẫu (Demo): CPA hòa vốn ${breakEvenCPA} ${currency} (ROAS hòa vốn ${breakEvenROAS}x). Cần thay bằng báo giá thực tế.`;
      warnings.push('Dữ liệu tính toán đang dựa trên giả định mẫu (Demo), chưa có báo giá xưởng thực tế.');
    } else if (targetCPA <= 0) {
      viabilityLabel = 'target_unmet';
      statusMessage = `Có lãi trước quảng cáo (${breakEvenCPA} ${currency}), nhưng biên đóng góp (${contributionMarginPercent}%) thấp hơn mức mục tiêu ${targetMarginPct}%.`;
    } else {
      viabilityLabel = 'feasible';
      statusMessage = `Khả thi theo giả định: Ngưỡng CPA hòa vốn tối đa ${breakEvenCPA} ${currency} (Break-even ROAS: ${breakEvenROAS}x, Target CPA: ${targetCPA} ${currency}).`;
    }
    // A CPA the researcher actually expects overrides the "could be viable" reading of the target CPA.
    if (!isDemoOrTemplate && postAdAtEnteredCPA != null && (input.expectedCPA ?? 0) > 0) {
      if (postAdAtEnteredCPA < 0) {
        isFeasible = false;
        viabilityLabel = 'infeasible';
        statusMessage = `Lỗ ${Math.abs(postAdAtEnteredCPA)} ${currency}/đơn với CPA dự kiến ${input.expectedCPA} ${currency} (CPA hòa vốn ${breakEvenCPA} ${currency}).`;
        warnings.push(`CPA dự kiến (${input.expectedCPA} ${currency}) vượt quá CPA hòa vốn (${breakEvenCPA} ${currency}).`);
      } else if (postAdAtEnteredCPA < targetContributionProfit) {
        viabilityLabel = 'target_unmet';
        statusMessage = `Còn lãi ${postAdAtEnteredCPA} ${currency}/đơn với CPA dự kiến, thấp hơn mục tiêu ${targetContributionProfit} ${currency} (cần CPA ≤ ${targetCPA} ${currency}).`;
      } else {
        statusMessage = `Đạt mục tiêu lợi nhuận: Lãi ${postAdAtEnteredCPA} ${currency}/đơn (${postAdMarginPercent}%) với CPA dự kiến ${input.expectedCPA} ${currency}.`;
      }
    }
  }

  return {
    scenarioName,
    market,
    currency,
    orderQuantity,
    isDemoOrTemplate,
    assumptionsSummary,
    formulaExplanation: {
      revenueBasis: `Doanh thu đơn hàng trước hoàn trả = Giá bán (${roundMoney(grossProductRevenue, digits)}) + Ship thu khách (${roundMoney(shippingChargedToCustomer, digits)}) - Giảm giá (${roundMoney(discounts, digits)}) = ${orderValueBeforeRefunds} ${currency}. Không tự động cộng thêm doanh thu ở các kịch bản chi phí.`,
      refundPolicy: `Dự phòng hoàn trả (${expectedRefundRatePercent}%) tính trên giá trị thanh toán của khách (${orderValueBeforeRefunds} ${currency}); phí cổng thanh toán (${cardCaptureAmount} ${currency}) và giá vốn/vận chuyển chiều đi không hoàn lại.`,
      roasBasis: `ROAS Checkout tính trên giá trị thanh toán (${adAttributedRevenueBasis} ${currency}) chia cho CPA; ROAS Net Sales tính trên doanh thu thuần sau VAT & hoàn trả (${netOrderRevenue} ${currency}) chia cho CPA.`,
    },
    grossRevenue: roundMoney(grossProductRevenue, digits),
    grossOrderRevenue: orderValueBeforeRefunds,
    shippingRevenue: roundMoney(shippingChargedToCustomer, digits),
    discounts: roundMoney(discounts, digits),
    orderValueBeforeRefunds,
    expectedRefunds: fromCents(expectedRefundsCents),
    taxAmount: fromCents(taxAmountCents),
    netOrderRevenue,
    netRevenueAfterRefunds: netOrderRevenue,
    totalCogs: fromCents(totalCogsCents),
    totalLandedCOGS: fromCents(totalCogsCents + inboundShippingCents),
    inboundShipping: fromCents(inboundShippingCents),
    fulfillmentFee: fromCents(fulfillmentCents),
    outboundShipping: fromCents(outboundCents),
    packagingCost: fromCents(packagingCents),
    paymentProcessingFee: fromCents(paymentProcessingFeeCents),
    platformFee: fromCents(platformFeeCents),
    otherVariableCost: fromCents(otherVarCents),
    totalVariableCosts,
    refundReserve: fromCents(expectedRefundsCents),
    preAdContribution,
    preAdMarginPercent: contributionMarginPercent,
    contributionMarginPercent,
    postAdAtEnteredCPA,
    postAdMarginPercent,
    targetContributionProfit,
    targetNetProfit: targetContributionProfit,
    estimatedProfitPerOrder: postAdAtEnteredCPA ?? targetContributionProfit,
    estimatedNetMarginPercent: postAdMarginPercent ?? contributionMarginPercent,
    totalFulfillmentAndShipping: fromCents(fulfillmentCents + outboundCents + packagingCents),
    totalPaymentAndPlatformFees: fromCents(paymentProcessingFeeCents + platformFeeCents),
    breakEvenCPA,
    targetCPA,
    breakEvenROAS,
    targetROAS,
    breakEvenROASNetSales,
    targetROASNetSales,
    isFeasible,
    viabilityLabel,
    statusMessage,
    warnings,
  };
}

export function calculateThreeScenarios(
  rawBaseInput: ProfitCalculatorInput,
  customMultipliers?: {
    conservative?: Partial<ScenarioAssumptions>;
    optimistic?: Partial<ScenarioAssumptions>;
  }
) {
  const baseInput = normalizeProfitInput(rawBaseInput);
  const digits = currencyDigitsOf(baseInput.currency || 'USD');
  const curLabel = baseInput.currency || 'USD';
  // Normalization turns a blank COGS into 0; keep it blank so every scenario reports missing cost instead of a fake margin.
  const cogsMissing = rawBaseInput.cogsPerUnit == null && rawBaseInput.productCostCOGS == null;
  const consCogsMult = customMultipliers?.conservative?.cogsMultiplier ?? 1.15;
  const consShipMult = customMultipliers?.conservative?.outboundShippingMultiplier ?? 1.25;
  const consRefundDelta = customMultipliers?.conservative?.refundRateDeltaPercent ?? 3.0;

  const optCogsMult = customMultipliers?.optimistic?.cogsMultiplier ?? 0.90;
  const optShipMult = customMultipliers?.optimistic?.outboundShippingMultiplier ?? 0.90;
  const optRefundDelta = customMultipliers?.optimistic?.refundRateDeltaPercent ?? -1.5;

  // Conservative (Thận trọng): Keeps grossProductRevenue UNCHANGED, increases COGS (+15%), shipping (+25%), refund rate (+3%)
  const conservative: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'conservative',
    grossProductRevenue: baseInput.grossProductRevenue,
    cogsPerUnit: cogsMissing ? (undefined as any) : roundMoney((baseInput.cogsPerUnit || 0) * consCogsMult, digits),
    outboundShippingPerOrder: roundMoney((baseInput.outboundShippingPerOrder || 0) * consShipMult, digits),
    expectedRefundRatePercent: Math.min(100, roundMoney((baseInput.expectedRefundRatePercent || 0) + consRefundDelta)),
  };

  // Base (Cơ sở)
  const base: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'base',
    ...(cogsMissing ? { cogsPerUnit: undefined as any } : {}),
  };

  // Optimistic (Tích cực): Keeps grossProductRevenue UNCHANGED, reduces COGS (-10%), shipping (-10%), refund rate (-1.5%)
  const optimistic: ProfitCalculatorInput = {
    ...baseInput,
    scenarioName: 'optimistic',
    grossProductRevenue: baseInput.grossProductRevenue,
    cogsPerUnit: cogsMissing ? (undefined as any) : roundMoney((baseInput.cogsPerUnit || 0) * optCogsMult, digits),
    outboundShippingPerOrder: roundMoney((baseInput.outboundShippingPerOrder || 0) * optShipMult, digits),
    expectedRefundRatePercent: Math.max(0, roundMoney((baseInput.expectedRefundRatePercent || 0) + optRefundDelta)),
  };

  const cogsFmt = (v: number | undefined) => (v == null ? 'Chưa nhập' : `${v} ${curLabel}`);

  return {
    conservative: calculateUnitEconomics(conservative, [
      `Giữ nguyên giá bán (${baseInput.grossProductRevenue} ${curLabel})`,
      `Giá vốn (COGS) tăng +${Math.round((consCogsMult - 1) * 100)}% (${cogsFmt(conservative.cogsPerUnit)})`,
      `Phí ship chiều đi tăng +${Math.round((consShipMult - 1) * 100)}% (${conservative.outboundShippingPerOrder} ${curLabel})`,
      `Tỷ lệ hoàn trả tăng lên ${conservative.expectedRefundRatePercent}%`,
    ]),
    base: calculateUnitEconomics(base, [
      `Giá bán giữ nguyên (${baseInput.grossProductRevenue} ${curLabel})`,
      `Giá vốn (COGS): ${cogsFmt(base.cogsPerUnit)}`,
      `Phí ship chiều đi: ${base.outboundShippingPerOrder} ${curLabel}`,
      `Tỷ lệ hoàn trả dự kiến: ${base.expectedRefundRatePercent}%`,
    ]),
    optimistic: calculateUnitEconomics(optimistic, [
      `Giữ nguyên giá bán (${baseInput.grossProductRevenue} ${curLabel}), không tự động cộng thêm doanh thu`,
      `Giá vốn (COGS) giảm -${Math.round((1 - optCogsMult) * 100)}% nhờ tối ưu MOQ (${cogsFmt(optimistic.cogsPerUnit)})`,
      `Phí ship chiều đi giảm -${Math.round((1 - optShipMult) * 100)}% (${optimistic.outboundShippingPerOrder} ${curLabel})`,
      `Tỷ lệ hoàn trả giảm còn ${optimistic.expectedRefundRatePercent}%`,
    ]),
  };
}
