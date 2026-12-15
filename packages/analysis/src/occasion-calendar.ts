import type { OccasionId } from './product-facets';
import { OCCASION_LABELS } from './product-facets';

/**
 * Gifting occasions per market with the dates the R&D team works back from.
 * Dates differ by market (UK Mother's Day is in March, AU Father's Day in September), so an
 * occasion is only listed for markets where it is a gifting moment.
 *
 * Lead times are working defaults for made-to-order gifts (research → design lock → ads live → peak);
 * they are constants here so the team can tune them in one place.
 */
export const OCCASION_LEAD_WEEKS = { research: 10, designLock: 6, adsLive: 4 } as const;

export type OccasionPhase = 'research' | 'design' | 'ads' | 'peak_window' | 'upcoming';

export const OCCASION_PHASE_LABELS: Record<OccasionPhase, string> = {
  upcoming: 'Chưa tới giai đoạn',
  research: 'Nghiên cứu & chọn mẫu',
  design: 'Chốt mẫu & sản xuất',
  ads: 'Chạy ads',
  peak_window: 'Cao điểm',
};

export interface OccasionMoment {
  id: OccasionId;
  label: string;
  market: string;
  /** Local calendar day of the occasion (YYYY-MM-DD). */
  date: string;
  /** True when the date is a seasonal approximation (e.g. graduation season), not a fixed holiday. */
  approximate: boolean;
  milestones: { research: string; designLock: string; adsLive: string };
  daysLeft: number;
  phase: OccasionPhase;
}

const DAY = 24 * 3600 * 1000;
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** nth weekday (0=Sun) of a month; n = -1 for the last one. */
function nthWeekday(year: number, month: number, weekday: number, n: number): Date {
  if (n > 0) {
    const first = utc(year, month, 1);
    const offset = (weekday - first.getUTCDay() + 7) % 7;
    return utc(year, month, 1 + offset + (n - 1) * 7);
  }
  const last = utc(year, month + 1, 0);
  const offset = (last.getUTCDay() - weekday + 7) % 7;
  return utc(year, month, last.getUTCDate() - offset);
}

/** Western Easter Sunday (Anonymous Gregorian algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return utc(year, month, day);
}

const plusDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

type Rule = { id: OccasionId; markets: Record<string, (year: number) => Date>; approximate?: boolean };

const EN = ['US', 'UK', 'CA', 'AU', 'NZ', 'IE'];
const EU_COUNTRIES = ['DE', 'FR', 'IT', 'ES', 'NL', 'SE', 'PL', 'BE', 'AT'];
const ALL_INTL = [...EN, ...EU_COUNTRIES, 'EU'];
const all = (fn: (y: number) => Date, markets = ALL_INTL) => Object.fromEntries(markets.map((m) => [m, fn]));

const RULES: Rule[] = [
  { id: 'valentine', markets: all((y) => utc(y, 2, 14)) },
  { id: 'st_patricks', markets: all((y) => utc(y, 3, 17), ['US', 'UK', 'IE', 'AU', 'CA']) },
  { id: 'easter', markets: all((y) => easterSunday(y)) },
  {
    id: 'mothers_day',
    markets: {
      ...all((y) => nthWeekday(y, 5, 0, 2), ['US', 'CA', 'AU', 'NZ', 'DE', 'IT', 'NL', 'BE', 'AT', 'EU']),
      UK: (y) => plusDays(easterSunday(y), -21), // Mothering Sunday: 4th Sunday of Lent
      IE: (y) => plusDays(easterSunday(y), -21),
      ES: (y) => nthWeekday(y, 5, 0, 1), // 1st Sunday of May
      PL: (y) => utc(y, 5, 26), // Fixed May 26
      FR: (y) => nthWeekday(y, 5, 0, -1),
      SE: (y) => nthWeekday(y, 5, 0, -1), // Last Sunday of May
    },
  },
  { id: 'graduation', approximate: true, markets: all((y) => nthWeekday(y, 5, 0, -1), ['US', 'CA']) },
  {
    id: 'fathers_day',
    markets: {
      ...all((y) => nthWeekday(y, 6, 0, 3), ['US', 'UK', 'CA', 'IE', 'FR', 'NL', 'EU']),
      ES: (y) => utc(y, 3, 19), // San José
      IT: (y) => utc(y, 3, 19), // Festa del Papà
      AT: (y) => nthWeekday(y, 6, 0, 2), // 2nd Sunday of June
      BE: (y) => nthWeekday(y, 6, 0, 2), // 2nd Sunday of June
      PL: (y) => utc(y, 6, 23), // Fixed June 23
      AU: (y) => nthWeekday(y, 9, 0, 1),
      NZ: (y) => nthWeekday(y, 9, 0, 1),
      DE: (y) => plusDays(easterSunday(y), 39), // Vatertag = Ascension Day
      SE: (y) => nthWeekday(y, 11, 0, 2), // 2nd Sunday of November
    },
  },
  { id: 'july_4th', markets: { US: (y) => utc(y, 7, 4) } },
  { id: 'halloween', markets: all((y) => utc(y, 10, 31), EN) },
  { id: 'thanksgiving', markets: { US: (y) => nthWeekday(y, 11, 4, 4), CA: (y) => nthWeekday(y, 10, 1, 2) } },
  { id: 'black_friday', markets: all((y) => plusDays(nthWeekday(y, 11, 4, 4), 1)) },
  { id: 'christmas', markets: all((y) => utc(y, 12, 25)) },
];

/** Occasions from `now` (inclusive of ones whose peak passed less than 3 days ago), soonest first. */
export function upcomingOccasions(market: string, now: number = Date.now(), limit = 6): OccasionMoment[] {
  const mkt = (market || 'US').toUpperCase() === 'GB' ? 'UK' : (market || 'US').toUpperCase();
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const year = new Date(now).getUTCFullYear();
  const out: OccasionMoment[] = [];
  for (const rule of RULES) {
    const dateFn = rule.markets[mkt];
    if (!dateFn) continue;
    for (const y of [year, year + 1]) {
      const date = dateFn(y);
      const daysLeft = Math.round((date.getTime() - today) / DAY);
      if (daysLeft < -2) continue;
      const research = plusDays(date, -OCCASION_LEAD_WEEKS.research * 7);
      const designLock = plusDays(date, -OCCASION_LEAD_WEEKS.designLock * 7);
      const adsLive = plusDays(date, -OCCASION_LEAD_WEEKS.adsLive * 7);
      const phase: OccasionPhase =
        today >= adsLive.getTime() ? (daysLeft <= 7 ? 'peak_window' : 'ads') : today >= designLock.getTime() ? 'design' : today >= research.getTime() ? 'research' : 'upcoming';
      out.push({
        id: rule.id,
        label: OCCASION_LABELS[rule.id],
        market: mkt,
        date: iso(date),
        approximate: !!rule.approximate,
        milestones: { research: iso(research), designLock: iso(designLock), adsLive: iso(adsLive) },
        daysLeft,
        phase,
      });
      break;
    }
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, limit);
}
