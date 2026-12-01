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
  systemSummary: string;
}

export function evaluateExperimentMetrics(exp: Experiment): ExperimentEvaluation {
  const spend = roundMoney(exp.currentSpend || 0);
  const orders = exp.currentOrders || 0;
  const revenue = roundMoney(exp.currentRevenue || 0);
  const maxBudget = roundMoney(exp.maxBudget || 0);

  const actualCPA = orders > 0 ? roundMoney(spend / orders) : null;
  const actualROAS = spend > 0 ? roundMoney(revenue / spend) : null;
  const aov = orders > 0 ? roundMoney(revenue / orders) : null;
  const budgetUtilizationPercent = maxBudget > 0 ? roundMoney((spend / maxBudget) * 100) : 0;

  const cpaTargetMet = actualCPA !== null ? actualCPA <= exp.targetCPA : null;
  const roasTargetMet = actualROAS !== null ? actualROAS >= exp.targetROAS : null;

  let overallAssessment: ExperimentEvaluation['overallAssessment'] = 'insufficient_data';
  let systemSummary = '';

  if (actualCPA === null || actualROAS === null) {
    overallAssessment = 'insufficient_data';
    systemSummary = 'Chưa có đủ dữ liệu chi tiêu hoặc đơn hàng để đánh giá CPA và ROAS.';
  } else if (cpaTargetMet && roasTargetMet) {
    overallAssessment = 'both_met';
    systemSummary = `Đạt cả 2 chỉ tiêu: CPA thực tế ${actualCPA} ${exp.currency} (≤ mục tiêu ${exp.targetCPA} ${exp.currency}) và ROAS thực tế ${actualROAS}x (≥ mục tiêu ${exp.targetROAS}x).`;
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
    systemSummary,
  };
}

