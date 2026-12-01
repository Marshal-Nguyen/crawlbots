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

  // Viability Flag
  isFeasible: boolean;
  viabilityLabel: 'feasible' | 'demo_estimate' | 'target_unmet' | 'infeasible' | 'invalid_input';
  statusMessage: string;
  warnings: string[];
}

/**
 * Minor-unit (cents) rounding helper to avoid floating-point drift.
 */
export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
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

  const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const scale = 10 ** digits;
  const toCents = (value: number) => Number.isFinite(value) && Math.abs(value * scale) <= Number.MAX_SAFE_INTEGER ? Math.round((value + Number.EPSILON) * scale) : 0;
  const fromCents = (value: number) => Number.isFinite(value) ? value / scale : 0;
  const missingCogs = rawInput.cogsPerUnit == null && rawInput.productCostCOGS == null;
  const targetMarginPct =
    input.targetContributionMarginPercent ?? input.targetNetProfitMarginPercent ?? 20;

  // Validate against negative or invalid numbers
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
    cogsPerUnit < 0 ||
    inboundShippingPerUnit < 0 ||
    fulfillmentFeePerOrder < 0 ||
    outboundShippingPerOrder < 0 ||
    packagingCostPerOrder < 0 ||
    paymentFeePercent < 0 ||
    paymentFeeFixed < 0 ||
    platformFeePercent < 0 ||
    otherVariableCost < 0;

  const grossCents = toCents(grossProductRevenue);
  const shippingRevCents = toCents(shippingChargedToCustomer);
  const discountCents = toCents(discounts);

  // Order value collected from customer after discount
  const orderValueBeforeRefundsCents = Math.max(0, grossCents + shippingRevCents - discountCents);
  const orderValueBeforeRefunds = fromCents(orderValueBeforeRefundsCents);

  // Refunds apply to customer-paid order value (after discounts)
  const expectedRefundsCents = toCents(orderValueBeforeRefunds * (expectedRefundRatePercent / 100));
  const taxAmountCents = input.taxIncludedInGross
    ? toCents((orderValueBeforeRefunds - fromCents(expectedRefundsCents)) * taxRatePercent / (100 + taxRatePercent))
    : 0;

  // net_order_revenue = gross_product_revenue + shipping_charged - discounts - expected_refunds - excluded_tax
  const netOrderRevenueCents = orderValueBeforeRefundsCents - expectedRefundsCents - taxAmountCents;
  const netOrderRevenue = fromCents(netOrderRevenueCents);

  // Variable costs in minor units (non-recoverable upon order fulfillment)
  const totalCogsCents = toCents(cogsPerUnit * orderQuantity);
  const inboundShippingCents = toCents(inboundShippingPerUnit * orderQuantity);
  const fulfillmentCents = toCents(fulfillmentFeePerOrder);
  const outboundCents = toCents(outboundShippingPerOrder);
  const packagingCents = toCents(packagingCostPerOrder);
  // Payment processing fee applies to customer transaction amount (orderValueBeforeRefunds) and is not refunded by gateways
  const paymentProcessingFeeCents = toCents(
    orderValueBeforeRefunds * (paymentFeePercent / 100) + paymentFeeFixed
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

  const isFeasible = !hasInvalidNegative && preAdContribution > 0 && adAttributedRevenueBasis > 0;

  let breakEvenROAS: number | null = null;
  let targetROAS: number | null = null;
  let viabilityLabel: ProfitCalculationOutput['viabilityLabel'] = 'feasible';
  let statusMessage = '';

  if (missingCogs) {
    viabilityLabel = 'invalid_input';
    statusMessage = 'Chưa nhập giá vốn (COGS); chưa thể đánh giá lợi nhuận.';
  } else if (hasInvalidNegative) {
    viabilityLabel = 'invalid_input';
    statusMessage = 'Dữ liệu đầu vào không hợp lệ (giá bán phải > 0 và chi phí không được âm).';
  } else if (!isFeasible) {
    viabilityLabel = 'infeasible';
    statusMessage =
      'Không khả thi theo giả định hiện tại: Lợi nhuận đóng góp trước quảng cáo (Pre-ad contribution) ≤ 0. Không thể chạy quảng cáo có lãi.';
  } else {
    breakEvenROAS = roundMoney(adAttributedRevenueBasis / breakEvenCPA);
    if (targetCPA > 0) {
      targetROAS = roundMoney(adAttributedRevenueBasis / targetCPA);
    }

    if (isDemoOrTemplate) {
      viabilityLabel = 'demo_estimate';
      statusMessage = `Ước tính trên giả định mẫu (Demo): CPA hòa vốn ${breakEvenCPA} ${currency} (ROAS hòa vốn ${breakEvenROAS}x). Cần thay bằng báo giá thực tế.`;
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
        viabilityLabel = 'infeasible';
        statusMessage = `Lỗ ${Math.abs(postAdAtEnteredCPA)} ${currency}/đơn với CPA dự kiến ${input.expectedCPA} ${currency} (CPA hòa vốn ${breakEvenCPA} ${currency}).`;
      } else if (postAdAtEnteredCPA < targetContributionProfit) {
        viabilityLabel = 'target_unmet';
        statusMessage = `Còn lãi ${postAdAtEnteredCPA} ${currency}/đơn với CPA dự kiến, thấp hơn mục tiêu ${targetContributionProfit} ${currency} (cần CPA ≤ ${targetCPA} ${currency}).`;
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
      revenueBasis: `Doanh thu đơn hàng trước hoàn trả = Giá bán (${roundMoney(grossProductRevenue)}) + Ship thu khách (${roundMoney(shippingChargedToCustomer)}) - Giảm giá (${roundMoney(discounts)}) = ${orderValueBeforeRefunds} ${currency}. Không tự động cộng thêm doanh thu ở các kịch bản chi phí.`,
      refundPolicy: `Dự phòng hoàn trả (${expectedRefundRatePercent}%) tính trên giá trị thanh toán của khách (${orderValueBeforeRefunds} ${currency}); phí cổng thanh toán và giá vốn/vận chuyển chiều đi không hoàn lại.`,
      roasBasis: `ROAS tính trên cùng cơ sở doanh thu thanh toán (${adAttributedRevenueBasis} ${currency}) chia cho CPA. Khi CPA ≤ 0, không tính ROAS.`,
    },
    grossRevenue: roundMoney(grossProductRevenue),
    grossOrderRevenue: orderValueBeforeRefunds,
    shippingRevenue: roundMoney(shippingChargedToCustomer),
    discounts: roundMoney(discounts),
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
    estimatedProfitPerOrder: postAdAtEnteredCPA ?? 0,
    estimatedNetMarginPercent: postAdMarginPercent ?? 0,
    totalFulfillmentAndShipping: fromCents(fulfillmentCents + outboundCents + packagingCents),
    totalPaymentAndPlatformFees: fromCents(paymentProcessingFeeCents + platformFeeCents),
    breakEvenCPA,
    targetCPA,
    breakEvenROAS,
    targetROAS,
    isFeasible,
    viabilityLabel,
    statusMessage,
    warnings: isDemoOrTemplate
      ? ['Dữ liệu tính toán đang dựa trên giả định mẫu (Demo), chưa có báo giá xưởng thực tế.']
      : !isFeasible
      ? ['Pre-ad contribution âm hoặc bằng 0 — không thể chạy quảng cáo có lãi.']
      : [],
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
    cogsPerUnit: cogsMissing ? undefined as any : roundMoney((baseInput.cogsPerUnit || 0) * consCogsMult),
    outboundShippingPerOrder: roundMoney((baseInput.outboundShippingPerOrder || 0) * consShipMult),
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
    cogsPerUnit: cogsMissing ? undefined as any : roundMoney((baseInput.cogsPerUnit || 0) * optCogsMult),
    outboundShippingPerOrder: roundMoney((baseInput.outboundShippingPerOrder || 0) * optShipMult),
    expectedRefundRatePercent: Math.max(0, roundMoney((baseInput.expectedRefundRatePercent || 0) + optRefundDelta)),
  };

  return {
    conservative: calculateUnitEconomics(conservative, [
      `Giữ nguyên giá bán (${baseInput.grossProductRevenue} ${baseInput.currency || 'USD'})`,
      `Giá vốn (COGS) tăng +${Math.round((consCogsMult - 1) * 100)}% (${conservative.cogsPerUnit} ${baseInput.currency || 'USD'})`,
      `Phí ship chiều đi tăng +${Math.round((consShipMult - 1) * 100)}% (${conservative.outboundShippingPerOrder} ${baseInput.currency || 'USD'})`,
      `Tỷ lệ hoàn trả tăng lên ${conservative.expectedRefundRatePercent}%`,
    ]),
    base: calculateUnitEconomics(base, [
      `Giá bán giữ nguyên (${baseInput.grossProductRevenue} ${baseInput.currency || 'USD'})`,
      `Giá vốn (COGS): ${base.cogsPerUnit} ${baseInput.currency || 'USD'}`,
      `Phí ship chiều đi: ${base.outboundShippingPerOrder} ${baseInput.currency || 'USD'}`,
      `Tỷ lệ hoàn trả dự kiến: ${base.expectedRefundRatePercent}%`,
    ]),
    optimistic: calculateUnitEconomics(optimistic, [
      `Giữ nguyên giá bán (${baseInput.grossProductRevenue} ${baseInput.currency || 'USD'}), không tự động cộng thêm doanh thu`,
      `Giá vốn (COGS) giảm -${Math.round((1 - optCogsMult) * 100)}% nhờ tối ưu MOQ (${optimistic.cogsPerUnit} ${baseInput.currency || 'USD'})`,
      `Phí ship chiều đi giảm -${Math.round((1 - optShipMult) * 100)}% (${optimistic.outboundShippingPerOrder} ${baseInput.currency || 'USD'})`,
      `Tỷ lệ hoàn trả giảm còn ${optimistic.expectedRefundRatePercent}%`,
    ]),
  };
}
