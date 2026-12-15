import { describe, it, expect } from 'vitest';
import { evaluateExperimentMetrics } from '@crh/analysis';

/*
 * A test verdict drives scale / kill decisions. One order must not read as "both targets met",
 * and burning budget with no orders must not hide behind "insufficient data".
 */
const exp = (spend: number, orders: number, revenue: number) =>
  ({ currentSpend: spend, currentOrders: orders, currentRevenue: revenue, targetCPA: 25, targetROAS: 2, currency: 'USD', maxBudget: 500 }) as any;

describe('experiment verdict needs minimum evidence', () => {
  it('does not declare success on a single cheap order', () => {
    expect(evaluateExperimentMetrics(exp(10, 1, 60)).overallAssessment).toBe('insufficient_data');
  });
  it('judges once 3 orders exist', () => {
    expect(evaluateExperimentMetrics(exp(60, 3, 180)).overallAssessment).toBe('both_met');
  });
  it('judges a low-order test once it has spent 2x the target CPA', () => {
    expect(evaluateExperimentMetrics(exp(80, 1, 30)).overallAssessment).toBe('both_missed');
  });
  it('calls out spend with zero orders instead of "insufficient data"', () => {
    expect(evaluateExperimentMetrics(exp(60, 0, 0)).overallAssessment).toBe('both_missed');
    expect(evaluateExperimentMetrics(exp(20, 0, 0)).overallAssessment).toBe('insufficient_data');
  });
});
