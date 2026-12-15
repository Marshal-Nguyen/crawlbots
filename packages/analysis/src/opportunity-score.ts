import { OPPORTUNITY_WEIGHTS, Product } from '@crh/shared';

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
  status: 'complete' | 'incomplete' | 'invalid_weights';
  isComplete: boolean;
  score: number | null; // scale 0 - 5.0
  maxScale: 5;
  coveragePercent: number; // 0 - 100%
  completenessPercent: number; // alias for coveragePercent
  totalWeightPercent: number;
  formulaText: string;
  breakdown: Record<
    keyof ScoreCriteriaInput,
    { score: number | null; weightPercent: number; contribution: number | null }
  >;
  missingCriteria: Array<{ key: keyof ScoreCriteriaInput; name: string; weightPercent: number }>;
  recommendation: 'strong_candidate' | 'promising' | 'needs_work' | 'high_risk' | 'incomplete';
}

export interface RankedProductCandidate {
  rank: number | null; // null if incomplete or unassessed
  product: Product;
  productId: string;
  productTitle: string;
  brand?: string;
  market: string;
  currency: string;
  salePrice?: number | null;
  score: number | null;
  opportunityScore: number | null;
  recommendation?: OpportunityScoreResult['recommendation'];
  status: 'complete' | 'incomplete' | 'unassessed';
  statusLabel?: string;
  isComplete: boolean;
  coveragePercent: number;
  completenessPercent: number;
  completenessScore: number;
  assessedBy: string | null;
  assessedAt: string | null;
  evidenceNote?: string | null;
  isDemo: boolean;
  dataMode: string;
}

export const CRITERIA_NAMES: Record<keyof ScoreCriteriaInput, string> = {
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
  const rawDemand = customWeights?.demand ?? OPPORTUNITY_WEIGHTS.demand;
  const rawMargin = customWeights?.margin ?? OPPORTUNITY_WEIGHTS.margin;
  const rawSourcing = customWeights?.sourcing ?? OPPORTUNITY_WEIGHTS.sourcing;
  const rawDifferentiation = customWeights?.differentiation ?? OPPORTUNITY_WEIGHTS.differentiation;
  const rawCreative = customWeights?.creative ?? OPPORTUNITY_WEIGHTS.creative;
  const rawRisk = customWeights?.risk ?? OPPORTUNITY_WEIGHTS.risk;

  const rawValues = [rawDemand, rawMargin, rawSourcing, rawDifferentiation, rawCreative, rawRisk];
  const hasInvalidRawWeight = rawValues.some((v) => !Number.isFinite(v) || v < 0);
  // Treat as decimal fractions ONLY when every weight <= 1 AND at least one is non-integer or sum <= 1.05
  // (prevents [0,0,0,0,1,0] meaning 1% from passing as 100%, and prevents 1.6 from reading as 2%).
  const rawSum = rawValues.reduce((a, b) => a + b, 0);
  const allAtMostOne = rawValues.every((v) => v <= 1);
  const hasFractionalWeight = rawValues.some((v) => v > 0 && v < 1);
  const isPercent = !allAtMostOne || (!hasFractionalWeight && rawSum > 0);
  const divisor = isPercent ? 100 : 1;

  const weights = {
    demand: rawDemand / divisor,
    margin: rawMargin / divisor,
    sourcing: rawSourcing / divisor,
    differentiation: rawDifferentiation / divisor,
    creative: rawCreative / divisor,
    risk: rawRisk / divisor,
  };

  const keys: (keyof ScoreCriteriaInput)[] = [
    'demand',
    'margin',
    'sourcing',
    'differentiation',
    'creative',
    'risk',
  ];

  const totalWeightRaw = keys.reduce((acc, k) => acc + weights[k], 0);
  const totalWeightPercent = Math.round(totalWeightRaw * 100);
  const weightsValid = !hasInvalidRawWeight && Math.abs(totalWeightRaw - 1.0) <= 0.002;

  const missingCriteria: OpportunityScoreResult['missingCriteria'] = [];
  const breakdown: OpportunityScoreResult['breakdown'] = {} as any;

  let totalWeightEvaluated = 0;
  let weightedSum = 0;

  for (const key of keys) {
    const val = input[key];
    const weight = weights[key];
    const weightPercent = Math.round(weight * 100);

    // Note: 0 is a valid intentional score (0/5), distinct from null/undefined/NaN/Infinity!
    if (val === null || val === undefined || typeof val !== 'number' || !Number.isFinite(val)) {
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
        contribution: Math.round(contribution * 100 + 1e-9) / 100,
      };
    }
  }

  const rawCoverage =
    totalWeightRaw > 0 ? Math.round((totalWeightEvaluated / totalWeightRaw) * 100) : 0;
  // Never show 100% coverage when any criterion is still missing (e.g. a 0-weight criterion).
  const coveragePercent = missingCriteria.length > 0 ? Math.min(99, rawCoverage) : rawCoverage;

  const formulaText =
    'Điểm cơ hội (0–5) = Σ (Điểm tiêu chí_i × Trọng số_i), chỉ tính khi đầy đủ 6/6 tiêu chí (Coverage = 100%). Không biến null thành 0.';

  if (!weightsValid) {
    return {
      status: 'invalid_weights',
      isComplete: false,
      score: null,
      maxScale: 5,
      coveragePercent,
      completenessPercent: coveragePercent,
      totalWeightPercent,
      formulaText,
      breakdown,
      missingCriteria,
      recommendation: 'incomplete',
    };
  }

  if (missingCriteria.length > 0) {
    return {
      status: 'incomplete',
      isComplete: false,
      score: null, // Explicitly null when any criterion is missing
      maxScale: 5,
      coveragePercent,
      completenessPercent: coveragePercent,
      totalWeightPercent,
      formulaText,
      breakdown,
      missingCriteria,
      recommendation: 'incomplete',
    };
  }

  const finalScore = Math.max(0, Math.min(5, Math.round(weightedSum * 100 + 1e-9) / 100));

  let recommendation: OpportunityScoreResult['recommendation'] = 'needs_work';
  if (input.risk !== null && input.risk <= 2.0) {
    recommendation = 'high_risk';
  } else if (finalScore >= 4.0) {
    recommendation = 'strong_candidate';
  } else if (finalScore >= 3.2) {
    recommendation = 'promising';
  }

  return {
    status: 'complete',
    isComplete: true,
    score: finalScore,
    maxScale: 5,
    coveragePercent: 100,
    completenessPercent: 100,
    totalWeightPercent: 100,
    formulaText,
    breakdown,
    missingCriteria: [],
    recommendation,
  };
}

/**
 * Unified ranking engine used by both Dashboard Overview and Reports View (Fixes B1).
 * Rule:
 * 1. Only products with a COMPLETE scorecard (status === 'complete' and score !== null) receive a numeric rank (#1, #2, ...).
 * 2. Completed candidates are sorted by Opportunity Score DESC, then Product Completeness % DESC, then Title ASC.
 * 3. Incomplete or unassessed products are placed in the unranked list (rank = null) sorted by coveragePercent DESC.
 */
export function rankOpportunityCandidates(
  products: Product[],
  scorecards: Array<{
    productId: string;
    result: OpportunityScoreResult;
    assessedBy: string;
    createdAt: string;
    evidenceNote?: string | null;
    isDemo?: boolean;
  }>
): {
  rankedCandidates: RankedProductCandidate[];
  unrankedCandidates: RankedProductCandidate[];
  allCandidates: RankedProductCandidate[];
  topCandidate: RankedProductCandidate | null;
  rankingRuleDescription: string;
} {
  const scorecardMap = new Map(scorecards.map((s) => [s.productId, s]));

  const completed: Omit<RankedProductCandidate, 'rank'>[] = [];
  const unranked: RankedProductCandidate[] = [];

  for (const product of products) {
    const sc = scorecardMap.get(product.id);
    if (!sc) {
      unranked.push({
        rank: null,
        product,
        productId: product.id,
        productTitle: product.title,
        brand: product.brand,
        market: product.market,
        currency: product.currency,
        salePrice: product.salePrice,
        score: null,
        opportunityScore: null,
        status: 'unassessed',
        statusLabel: 'Chưa đánh giá',
        isComplete: false,
        coveragePercent: 0,
        completenessPercent: 0,
        completenessScore: product.completenessScore ?? 0,
        assessedBy: null,
        assessedAt: null,
        isDemo: Boolean(product.isDemo),
        dataMode: product.dataMode || 'user_entered',
      });
    } else if (sc.result.status === 'complete' && sc.result.score !== null) {
      completed.push({
        product,
        productId: product.id,
        productTitle: product.title,
        brand: product.brand,
        market: product.market,
        currency: product.currency,
        salePrice: product.salePrice,
        score: sc.result.score,
        opportunityScore: sc.result.score,
        recommendation: sc.result.recommendation,
        status: 'complete',
        statusLabel: sc.result.recommendation === 'high_risk' ? 'Rủi ro cao (cần cảnh báo)' : 'Đã hoàn tất (100%)',
        isComplete: true,
        coveragePercent: sc.result.coveragePercent,
        completenessPercent: sc.result.coveragePercent,
        completenessScore: product.completenessScore ?? 0,
        assessedBy: sc.assessedBy,
        assessedAt: sc.createdAt,
        evidenceNote: sc.evidenceNote,
        isDemo: Boolean(product.isDemo || sc.isDemo),
        dataMode: (sc as any).dataMode || product.dataMode || 'user_entered',
      });
    } else {
      unranked.push({
        rank: null,
        product,
        productId: product.id,
        productTitle: product.title,
        brand: product.brand,
        market: product.market,
        currency: product.currency,
        salePrice: product.salePrice,
        score: null,
        opportunityScore: null,
        status: 'incomplete',
        statusLabel: 'Chưa đủ 6 tiêu chí',
        isComplete: false,
        coveragePercent: sc.result.coveragePercent,
        completenessPercent: sc.result.coveragePercent,
        completenessScore: product.completenessScore ?? 0,
        assessedBy: sc.assessedBy,
        assessedAt: sc.createdAt,
        evidenceNote: sc.evidenceNote,
        isDemo: Boolean(product.isDemo || sc.isDemo),
        dataMode: (sc as any).dataMode || product.dataMode || 'user_entered',
      });
    }
  }

  completed.sort((a, b) => {
    // High-risk items (risk <= 2.0) must never outrank safe, viable candidates.
    const aRisk = a.recommendation === 'high_risk' ? 1 : 0;
    const bRisk = b.recommendation === 'high_risk' ? 1 : 0;
    if (aRisk !== bRisk) return aRisk - bRisk;
    if ((b.score ?? 0) !== (a.score ?? 0)) {
      return (b.score ?? 0) - (a.score ?? 0);
    }
    if (b.completenessScore !== a.completenessScore) {
      return b.completenessScore - a.completenessScore;
    }
    return a.product.title.localeCompare(b.product.title);
  });

  unranked.sort((a, b) => {
    if (b.coveragePercent !== a.coveragePercent) {
      return b.coveragePercent - a.coveragePercent;
    }
    if (b.completenessScore !== a.completenessScore) {
      return b.completenessScore - a.completenessScore;
    }
    return a.product.title.localeCompare(b.product.title);
  });

  const rankedCandidates: RankedProductCandidate[] = completed.map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  const allCandidates: RankedProductCandidate[] = [...rankedCandidates, ...unranked];

  return {
    rankedCandidates,
    unrankedCandidates: unranked,
    allCandidates,
    topCandidate: rankedCandidates[0] || null,
    rankingRuleDescription:
      'Xếp hạng ưu tiên theo Điểm cơ hội (Opportunity Score 0–5) từ cao xuống thấp; chỉ xếp hạng các sản phẩm đã đánh giá đầy đủ 6/6 tiêu chí (Hoàn tất 100%). Nếu bằng điểm, xét tiếp Độ đầy đủ thông tin sản phẩm (%). Sản phẩm chưa chấm xong (Incomplete) được tách riêng, không xếp hạng chung.',
  };
}
