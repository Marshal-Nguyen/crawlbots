import { describe, it, expect } from 'vitest';
import { calculateOpportunityScore } from '@crh/analysis';

describe('Opportunity Scoring Engine', () => {
  it('calculates score correctly when all 6 criteria are provided', () => {
    // Exact weights: demand 20%, margin 25%, sourcing 20%, diff 15%, creative 10%, risk 10%
    const input = {
      demand: 5.0, // 5.0 * 0.20 = 1.00
      margin: 4.0, // 4.0 * 0.25 = 1.00
      sourcing: 4.0, // 4.0 * 0.20 = 0.80
      differentiation: 4.0, // 4.0 * 0.15 = 0.60
      creative: 5.0, // 5.0 * 0.10 = 0.50
      risk: 4.0, // 4.0 * 0.10 = 0.40
    };
    // Expected sum: 1.00 + 1.00 + 0.80 + 0.60 + 0.50 + 0.40 = 4.30

    const result = calculateOpportunityScore(input);
    expect(result.status).toBe('complete');
    expect(result.score).toBe(4.30);
    expect(result.coveragePercent).toBe(100);
    expect(result.recommendation).toBe('strong_candidate');
    expect(result.missingCriteria).toHaveLength(0);
  });

  it('preserves null and returns incomplete status when criteria are missing (no null->0 corruption)', () => {
    const input = {
      demand: 4.5,
      margin: 4.0,
      sourcing: null, // missing essential criterion
      differentiation: 3.5,
      creative: null, // missing
      risk: 4.0,
    };

    const result = calculateOpportunityScore(input);
    expect(result.status).toBe('incomplete');
    expect(result.score).toBeNull(); // Must be null, never replaced by 0 or fabricated score
    expect(result.coveragePercent).toBe(70); // 20% sourcing + 10% creative = 30% missing
    expect(result.missingCriteria).toHaveLength(2);
    expect(result.missingCriteria.map((c) => c.key)).toEqual(['sourcing', 'creative']);
  });

  it('clamps scores between 0 and 5', () => {
    const input = {
      demand: 10.0, // clamped to 5
      margin: -2.0, // clamped to 0
      sourcing: 5.0,
      differentiation: 5.0,
      creative: 5.0,
      risk: 5.0,
    };

    const result = calculateOpportunityScore(input);
    expect(result.status).toBe('complete');
    expect(result.breakdown.demand.score).toBe(5);
    expect(result.breakdown.margin.score).toBe(0);
  });
});

