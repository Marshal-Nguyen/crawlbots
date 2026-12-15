import { Experiment } from '@crh/shared';
import { roundMoney } from './profit-calculator';

export interface ExperimentEvaluation {
  actualCPA: number | null;
  actualROAS: number | null;
  aov: number | null;
  budgetUtilizationPercent: number;
  cpaTargetMet: boolean | null; // null if 0 orders
  roasTargetMet: boolean | null; // null if 0 spend
  overallAssessment: 'both_met' | 'mixed_metrics' | 'both_missed' | 'insufficient_data';
  overallVerdict: 'both_met' | 'mixed_metrics' | 'both_missed' | 'insufficient_data';
  /** Statistical readiness tier: <3 orders = insufficient, 3-9 = early_signal (validate), >=10 = scale_ready. */
  confidenceStage: 'insufficient' | 'early_signal' | 'scale_ready';
  /** Whether Shopify-verified orders/revenue were used instead of ad-platform attributed metrics. */
  dataBasis: 'shopify_verified' | 'ad_platform';
  stopLossBreached: boolean;
  systemSummary: string;
}

/** Below this, one lucky or unlucky order decides the verdict. */
export const MIN_ORDERS_FOR_VERDICT = 3;
/** Minimum orders recommended before aggressive horizontal/vertical scaling. */
export const MIN_ORDERS_FOR_SCALE = 10;
/** Spending this many target CPAs without enough orders is itself a result. */
export const SPEND_MULTIPLE_FOR_VERDICT = 2;

export function evaluateExperimentMetrics(exp: Experiment): ExperimentEvaluation {
  const useShopify =
    typeof exp.shopifyVerifiedOrders === 'number' &&
    exp.shopifyVerifiedOrders >= 0 &&
    typeof exp.shopifyVerifiedRevenue === 'number' &&
    exp.shopifyVerifiedRevenue >= 0 &&
    (exp.shopifyVerifiedOrders > 0 || exp.shopifyVerifiedRevenue > 0);
  const dataBasis: ExperimentEvaluation['dataBasis'] = useShopify ? 'shopify_verified' : 'ad_platform';

  const rawSpend = Math.max(0, Number.isFinite(exp.currentSpend) ? exp.currentSpend : 0);
  const rawOrders = Math.max(0, Math.floor(Number.isFinite(useShopify ? exp.shopifyVerifiedOrders! : exp.currentOrders) ? (useShopify ? exp.shopifyVerifiedOrders! : exp.currentOrders) : 0));
  const rawRevenue = Math.max(0, Number.isFinite(useShopify ? exp.shopifyVerifiedRevenue! : exp.currentRevenue) ? (useShopify ? exp.shopifyVerifiedRevenue! : exp.currentRevenue) : 0);
  const rawMaxBudget = Math.max(0, Number.isFinite(exp.maxBudget) ? exp.maxBudget : 0);

  const spend = roundMoney(rawSpend);
  const orders = rawOrders;
  const revenue = roundMoney(rawRevenue);
  const maxBudget = roundMoney(rawMaxBudget);

  const rawCpa = orders > 0 ? rawSpend / orders : null;
  const rawRoas = rawSpend > 0 ? rawRevenue / rawSpend : null;

  const actualCPA = rawCpa !== null ? roundMoney(rawCpa) : null;
  const actualROAS = rawRoas !== null ? roundMoney(rawRoas) : null;
  const aov = orders > 0 ? roundMoney(rawRevenue / orders) : null;
  const budgetUtilizationPercent = maxBudget > 0 ? roundMoney((rawSpend / rawMaxBudget) * 100) : 0;

  // Compare raw unrounded ratios against positive targets so rounding cliffs never flip verdicts.
  const cpaTargetMet = rawCpa !== null && exp.targetCPA > 0 ? rawCpa <= exp.targetCPA + 1e-9 : null;
  const roasTargetMet = rawRoas !== null && exp.targetROAS > 0 ? rawRoas + 1e-9 >= exp.targetROAS : null;
  const stopLossBreached =
    exp.stopLossCPA != null && exp.stopLossCPA > 0 && rawCpa !== null && rawCpa > exp.stopLossCPA + 1e-9;

  const confidenceStage: ExperimentEvaluation['confidenceStage'] =
    orders >= MIN_ORDERS_FOR_SCALE
      ? 'scale_ready'
      : orders >= MIN_ORDERS_FOR_VERDICT
        ? 'early_signal'
        : 'insufficient';

  let overallAssessment: ExperimentEvaluation['overallAssessment'] = 'insufficient_data';
  let systemSummary = '';

  const spentEnough = exp.targetCPA > 0 && rawSpend >= exp.targetCPA * SPEND_MULTIPLE_FOR_VERDICT;
  if (orders === 0 && spentEnough) {
    overallAssessment = 'both_missed';
    systemSummary = `Đã chi ${spend} ${exp.currency} (≥ ${SPEND_MULTIPLE_FOR_VERDICT}× CPA mục tiêu ${exp.targetCPA} ${exp.currency}) nhưng chưa có đơn nào.`;
  } else if (actualCPA === null || actualROAS === null) {
    overallAssessment = 'insufficient_data';
    systemSummary = 'Chưa có đủ dữ liệu chi tiêu hoặc đơn hàng để đánh giá CPA và ROAS.';
  } else if (orders < MIN_ORDERS_FOR_VERDICT && (!spentEnough || (cpaTargetMet && roasTargetMet))) {
    // Spending >= 2x targetCPA can prove a miss, but must NEVER declare "both_met" (Scale) with < 3 orders!
    overallAssessment = 'insufficient_data';
    systemSummary = `Mới có ${orders} đơn với ${spend} ${exp.currency} chi tiêu: cần ít nhất ${MIN_ORDERS_FOR_VERDICT} đơn để xác nhận đạt chuẩn (chưa kết luận Scale sớm).`;
  } else if (cpaTargetMet && roasTargetMet) {
    overallAssessment = 'both_met';
    const scaleNote =
      orders >= MIN_ORDERS_FOR_SCALE
        ? `Đủ mẫu (${orders} đơn) để mở rộng ngân sách.`
        : `Tín hiệu sớm tốt (${orders}/${MIN_ORDERS_FOR_SCALE} đơn) — nên theo dõi thêm trước khi tăng ngân sách mạnh.`;
    systemSummary = `Đạt cả 2 chỉ tiêu: CPA thực tế ${actualCPA} ${exp.currency} (≤ mục tiêu ${exp.targetCPA} ${exp.currency}) và ROAS thực tế ${actualROAS}x (≥ mục tiêu ${exp.targetROAS}x). ${scaleNote}`;
  } else if (cpaTargetMet && !roasTargetMet) {
    overallAssessment = 'mixed_metrics';
    systemSummary = `Trái chiều: CPA đạt mục tiêu (${actualCPA} ≤ ${exp.targetCPA} ${exp.currency}), nhưng ROAS chưa đạt (${actualROAS}x < mục tiêu ${exp.targetROAS}x) do AOV thấp (${aov} ${exp.currency}). Không nên tự động Scale trước khi cải thiện AOV.`;
  } else if (!cpaTargetMet && roasTargetMet) {
    overallAssessment = 'mixed_metrics';
    systemSummary = `Trái chiều: ROAS đạt mục tiêu (${actualROAS}x ≥ ${exp.targetROAS}x nhờ AOV cao ${aov} ${exp.currency}), nhưng CPA thực tế VƯỢT ngưỡng mục tiêu (${actualCPA} > ${exp.targetCPA} ${exp.currency}). Cần xem xét lại ngưỡng CPA mục tiêu hoặc tối ưu tỷ lệ chuyển đổi trước khi Scale.`;
  } else {
    overallAssessment = 'both_missed';
    systemSummary = `Chưa đạt mục tiêu: CPA thực tế cao hơn ngưỡng (${actualCPA} > ${exp.targetCPA} ${exp.currency}) và ROAS thấp hơn mục tiêu (${actualROAS}x < ${exp.targetROAS}x).`;
  }

  return {
    actualCPA,
    actualROAS,
    aov,
    budgetUtilizationPercent,
    cpaTargetMet,
    roasTargetMet,
    overallAssessment,
    overallVerdict: overallAssessment,
    confidenceStage,
    dataBasis,
    stopLossBreached,
    systemSummary,
  };
}

