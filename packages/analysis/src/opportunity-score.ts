import { OPPORTUNITY_WEIGHTS } from '@crh/shared';

export interface ScoreCriteriaInput {
  demand: number | null;
  margin: number | null;
  sourcing: number | null;
  differentiation: number | null;
  creative: number | null;
  risk: number | null;
}

export interface CustomWeights {
  demand?: number;
  margin?: number;
  sourcing?: number;
  differentiation?: number;
  creative?: number;
  risk?: number;
}

export interface OpportunityScoreResult {
  status: 'complete' | 'incomplete';
  score: number | null; // scale 0 - 5.0
  coveragePercent: number; // 0 - 100%
  breakdown: Record<keyof ScoreCriteriaInput, { score: number | null; weightPercent: number; contribution: number | null }>;
  missingCriteria: Array<{ key: keyof ScoreCriteriaInput; name: string; weightPercent: number }>;
  recommendation: 'strong_candidate' | 'promising' | 'needs_work' | 'high_risk' | 'incomplete';
}

const CRITERIA_NAMES: Record<keyof ScoreCriteriaInput, string> = {
  demand: 'Nhu cầu thị trường & xu hướng (Demand & Trends)',
  margin: 'Biên lợi nhuận gộp & Unit Economics (Gross Margin)',
  sourcing: 'Nguồn hàng & tính khả thi giao vận (Sourcing & Fulfillment)',
  differentiation: 'Sự khác biệt & Rào cản cạnh tranh (Differentiation)',
  creative: 'Khả năng sản xuất Ad Creative & Hook (Creative Potential)',
  risk: 'Độ an toàn / Rủi ro thấp (Low Risk Profile)',
};

export function calculateOpportunityScore(
  input: ScoreCriteriaInput,
  customWeights?: CustomWeights
): OpportunityScoreResult {
  const weights = {
    demand: customWeights?.demand ?? OPPORTUNITY_WEIGHTS.demand,
    margin: customWeights?.margin ?? OPPORTUNITY_WEIGHTS.margin,
    sourcing: customWeights?.sourcing ?? OPPORTUNITY_WEIGHTS.sourcing,
    differentiation: customWeights?.differentiation ?? OPPORTUNITY_WEIGHTS.differentiation,
    creative: customWeights?.creative ?? OPPORTUNITY_WEIGHTS.creative,
    risk: customWeights?.risk ?? OPPORTUNITY_WEIGHTS.risk,
  };

  const keys: (keyof ScoreCriteriaInput)[] = ['demand', 'margin', 'sourcing', 'differentiation', 'creative', 'risk'];
  const missingCriteria: OpportunityScoreResult['missingCriteria'] = [];
  const breakdown: OpportunityScoreResult['breakdown'] = {} as any;

  let totalWeightEvaluated = 0;
  let weightedSum = 0;

  for (const key of keys) {
    const val = input[key];
    const weight = weights[key];
    const weightPercent = Math.round(weight * 100);

    if (val === null || val === undefined || isNaN(val)) {
      missingCriteria.push({
        key,
        name: CRITERIA_NAMES[key],
        weightPercent,
      });
      breakdown[key] = {
        score: null,
        weightPercent,
        contribution: null,
      };
    } else {
      const clampedScore = Math.max(0, Math.min(5, val));
      const contribution = clampedScore * weight;
      weightedSum += contribution;
      totalWeightEvaluated += weight;
      breakdown[key] = {
        score: clampedScore,
        weightPercent,
        contribution: Math.round(contribution * 100) / 100,
      };
    }
  }

  const coveragePercent = Math.round((totalWeightEvaluated / 1.0) * 100);

  if (missingCriteria.length > 0) {
    return {
      status: 'incomplete',
      score: null, // As explicitly specified: "không thay null bằng 0 hay điểm tùy đoán"
      coveragePercent,
      breakdown,
      missingCriteria,
      recommendation: 'incomplete',
    };
  }

  const finalScore = Math.round(weightedSum * 100) / 100;

  let recommendation: OpportunityScoreResult['recommendation'] = 'needs_work';
  if (finalScore >= 4.0) {
    recommendation = 'strong_candidate';
  } else if (finalScore >= 3.2) {
    recommendation = 'promising';
  } else if (input.risk !== null && input.risk <= 2.0) {
    recommendation = 'high_risk';
  }

  return {
    status: 'complete',
    score: finalScore,
    coveragePercent: 100,
    breakdown,
    missingCriteria: [],
    recommendation,
  };
}

