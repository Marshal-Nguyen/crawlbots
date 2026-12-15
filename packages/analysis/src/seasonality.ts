/*
 * Seasonality of a keyword from Google Trends interest over time (weekly points, 0–100).
 * Answers "in which months does demand peak, and is it bigger than last year" — the question
 * our own crawl history cannot answer until it covers a full year.
 */

export interface TrendPoint {
  /** ISO date of the week (or day) start. */
  date: string;
  value: number;
}

export interface SeasonalityProfile {
  /** Mean interest per calendar month (index 0 = January), scaled so the strongest month is 100. null = no data. */
  monthly: Array<number | null>;
  /** Months (0–11) at or above 80% of the strongest month. */
  peakMonths: number[];
  /** Distinct years with data; under 2 years a "peak" may be a one-off. */
  years: number;
  /** Mean of the last 52 weeks vs the 52 weeks before, as a ratio − 1. null without two full years. */
  yoyChange: number | null;
}

const PEAK_SHARE = 0.8;

export function seasonalityProfile(points: TrendPoint[]): SeasonalityProfile {
  const valid = points
    .map((p) => ({ t: Date.parse(p.date), v: p.value }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.v))
    .sort((a, b) => a.t - b.t);

  const sums = Array(12).fill(0);
  const counts = Array(12).fill(0);
  const years = new Set<number>();
  for (const p of valid) {
    const d = new Date(p.t);
    sums[d.getUTCMonth()] += p.v;
    counts[d.getUTCMonth()]++;
    years.add(d.getUTCFullYear());
  }
  const means = sums.map((s, i) => (counts[i] ? s / counts[i] : null));
  const max = Math.max(0, ...means.filter((m): m is number => m !== null));
  const monthly = means.map((m) => (m === null ? null : max > 0 ? Math.round((m / max) * 100) : 0));
  const peakMonths = max > 0 ? monthly.flatMap((m, i) => (m !== null && m >= PEAK_SHARE * 100 ? [i] : [])) : [];

  let yoyChange: number | null = null;
  if (valid.length >= 104) {
    const last = valid.slice(-52);
    const prev = valid.slice(-104, -52);
    const mean = (xs: typeof valid) => xs.reduce((a, b) => a + b.v, 0) / xs.length;
    const prevMean = mean(prev);
    if (prevMean > 0) yoyChange = mean(last) / prevMean - 1;
  }

  return { monthly, peakMonths, years: years.size, yoyChange };
}

/** Parses SerpApi google_trends TIMESERIES (interest_over_time.timeline_data) into points. */
export function parseSerpApiTimeseries(data: unknown): TrendPoint[] {
  const rows: any[] = (data as any)?.interest_over_time?.timeline_data;
  if (!Array.isArray(rows)) return [];
  const out: TrendPoint[] = [];
  for (const row of rows) {
    const ts = Number(row?.timestamp);
    const raw = row?.values?.[0];
    // Google shows "<1" for interest below 1; treat it as 0 rather than rounding up.
    const text = String(raw?.value ?? '');
    const value = typeof raw?.extracted_value === 'number' ? raw.extracted_value : text.trim().startsWith('<') ? 0 : Number(text.replace(/[^\d.]/g, ''));
    if (!Number.isFinite(ts) || !Number.isFinite(value)) continue;
    out.push({ date: new Date(ts * 1000).toISOString().slice(0, 10), value });
  }
  return out;
}
