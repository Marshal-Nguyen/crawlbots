import { describe, it, expect } from 'vitest';
import { seasonalityProfile, parseSerpApiTimeseries } from '@crh/analysis';

// The team plans a season from these numbers: the peak months must come from the data's shape,
// and growth must compare like-for-like years, not a December against a July.
const weekly = (years: number, valueFor: (month: number, year: number) => number) => {
  const out: Array<{ date: string; value: number }> = [];
  const start = Date.UTC(2022, 0, 2);
  for (let i = 0; i < years * 52; i++) {
    const d = new Date(start + i * 7 * 86400000);
    out.push({ date: d.toISOString().slice(0, 10), value: valueFor(d.getUTCMonth(), d.getUTCFullYear()) });
  }
  return out;
};

describe('seasonality profile', () => {
  it('finds a Christmas-shaped peak in Nov–Dec and scales the strongest month to 100', () => {
    const p = seasonalityProfile(weekly(3, (m) => (m === 11 ? 100 : m === 10 ? 85 : 20)));
    expect(p.peakMonths).toEqual([10, 11]);
    expect(p.monthly[11]).toBe(100);
    expect(p.monthly[5]).toBe(20);
    expect(p.years).toBeGreaterThanOrEqual(3);
  });

  it('measures year-over-year growth on full years only', () => {
    const grow = seasonalityProfile(weekly(2, (m, y) => (y === 2022 ? 40 : 50)));
    expect(grow.yoyChange).toBeGreaterThan(0.2);
    expect(seasonalityProfile(weekly(1, () => 50)).yoyChange).toBeNull();
  });

  it('reads SerpApi timeline rows and skips malformed ones', () => {
    const pts = parseSerpApiTimeseries({
      interest_over_time: {
        timeline_data: [
          { timestamp: '1702166400', values: [{ value: '45', extracted_value: 45 }] },
          { timestamp: 'x', values: [{ extracted_value: 10 }] },
          { timestamp: '1702771200', values: [{ value: '<1' }] },
        ],
      },
    });
    expect(pts).toEqual([
      { date: '2023-12-10', value: 45 },
      { date: '2023-12-17', value: 0 },
    ]);
  });
});
