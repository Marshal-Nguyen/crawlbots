export interface SimilarityCandidate {
  targetProductId: string;
  sourceProductId: string;
  titleSimilarity: number;
  overallConfidence: number;
  reason: string;
  status: 'suggested' | 'confirmed' | 'rejected';
}

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function calculateJaccardSimilarity(setA: Set<string>, setB: Set<string>): number {
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersectionCount = 0;
  for (const item of setA) {
    if (setB.has(item)) intersectionCount++;
  }
  const unionCount = setA.size + setB.size - intersectionCount;
  return unionCount === 0 ? 0 : intersectionCount / unionCount;
}

export function computeProductSimilarity(
  productA: { id: string; title: string; category?: string; brand?: string },
  productB: { id: string; title: string; category?: string; brand?: string }
): SimilarityCandidate | null {
  if (productA.id === productB.id) return null;

  const tokensA = tokenize(productA.title);
  const tokensB = tokenize(productB.title);
  const titleSimilarity = calculateJaccardSimilarity(tokensA, tokensB);

  let confidence = titleSimilarity * 0.8;
  const reasons: string[] = [];

  if (titleSimilarity > 0.4) {
    reasons.push(`Độ tương đồng tiêu đề: ${Math.round(titleSimilarity * 100)}%`);
  }

  if (productA.category && productB.category && productA.category.toLowerCase() === productB.category.toLowerCase()) {
    confidence += 0.15;
    reasons.push('Cùng ngành hàng/danh mục');
  }

  if (productA.brand && productB.brand && productA.brand.toLowerCase() === productB.brand.toLowerCase()) {
    confidence += 0.05;
    reasons.push('Cùng thương hiệu quan sát');
  }

  confidence = Math.min(Math.round(confidence * 100) / 100, 1.0);

  if (confidence < 0.35) {
    return null; // Không đề xuất nếu độ tin cậy quá thấp
  }

  return {
    sourceProductId: productA.id,
    targetProductId: productB.id,
    titleSimilarity: Math.round(titleSimilarity * 100) / 100,
    overallConfidence: confidence,
    reason: reasons.join(' · '),
    status: 'suggested',
  };
}

