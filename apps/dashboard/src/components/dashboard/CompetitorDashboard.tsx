'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type {
  Ad,
  CollectionJob,
  Experiment,
  NicheDefinition,
  Product,
  Store,
  Workspace,
} from '@crh/shared';
import { getMarketDisplay, RankSignalType, ResearchWorkflowState, resolveCurrentRank } from '@crh/shared';
import {
  adActiveDaysCount,
  buildNicheRadar,
  buildWeeklySignals,
  computeProductFacets,
  upcomingOccasions,
  OCCASION_LEAD_WEEKS,
  OCCASION_PHASE_LABELS,
  type OccasionId,
  type OccasionPhase,
} from '@crh/analysis';
import { useRankThresholds } from '../../lib/rank-thresholds';
import type { JobTotals } from '../../lib/job-totals';
import type { CostScenarioRecord, ScorecardRecord } from '@crh/db';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Calendar,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  Flame,
  FlaskConical,
  Info,
  Package,
  Plus,
  Sparkles,
  Store as StoreIcon,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { buildCompetitorInsights } from '../../lib/competitor-insights';
import { buildWeeklyDigest } from '../../lib/weekly-digest';
import { GroupPriceChart } from './GroupPriceChart';
import { QuickCrawlBar } from '../QuickCrawlBar';
import { SignalBadge } from '../NicheRadarView';

const COMPANY_COLOR = '#e24d2e';

/** Warm only where the team is late to act (ads / peak); earlier phases stay calm. */
const OCCASION_PHASE_TONE: Record<OccasionPhase, string> = {
  peak_window: 'bg-coral-100 text-coral-700',
  ads: 'bg-coral-50 text-coral-700',
  design: 'bg-amber-50 text-amber-800',
  research: 'bg-cerulean-50 text-cerulean-700',
  upcoming: 'bg-slate-100 text-slate-700',
};
const COMPETITOR_COLORS = ['#4a85c5', '#159b69', '#d9941a', '#8b95a5'];

interface Props {
  workspace?: Workspace | null;
  products: Product[];
  stores: Store[];
  ads?: Ad[];
  experiments?: Experiment[];
  customNiches?: NicheDefinition[];
  jobs?: CollectionJob[];
  /** Counts over the whole job history (`jobs` holds recent ones only). */
  jobTotals?: JobTotals;
  scorecards?: ScorecardRecord[];
  costScenarios?: CostScenarioRecord[];
  isAdmin?: boolean;
  canEdit?: boolean;
  onNavigate: (tab: string) => void;
  onOpenNicheHunter?: () => void;
  onHuntOccasion?: (occasion: OccasionId) => void;
  onOpenRadarFiltered?: (opts: { signal?: string; niche?: string }) => void;
  onOpenProduct: (product: Product) => void;
  /** Open Products filtered to one occasion (from the "Dịp sắp tới" strip). */
  onOpenOccasion?: (occasion: OccasionId) => void;
  onSelectForProfitCalc?: (product: Product) => void;
  onLaunchExperiment?: (product: Product) => void;
  onStoreCreated?: (store: Store) => void;
  onJobEnqueued?: (job: any) => void;
}

const pct = (v: number | null, signed = false) =>
  v == null ? '—' : `${signed && v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

const formatMoney = (amount: number, cur?: string) => {
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((cur || '').toUpperCase());
  return zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2);
};

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${Math.floor(n / 100_000) / 10}M`;
  if (n >= 10_000) return `${Math.floor(n / 100) / 10}k`;
  return n.toLocaleString('en-US');
}

function RadialScoreRing({
  score,
  label,
  size = 64,
}: {
  score: number;
  label: string;
  size?: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = (size - 8) / 2;
  const circ = 2 * Math.PI * r;
  const primaryLen = (clamped / 100) * circ;
  const remainder = circ - primaryLen;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--crh-surface-subtle)"
          strokeWidth="4.5"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={clamped >= 70 ? '#e24d2e' : clamped >= 45 ? '#4a85c5' : '#94a3b8'}
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={`${primaryLen} ${remainder}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span className="font-mono text-sm font-extrabold tabular-nums text-[var(--crh-ink)]">{clamped}</span>
        <span className="text-[8px] font-medium text-[var(--crh-ink-muted)] mt-0.5">{label}</span>
      </div>
    </div>
  );
}

/** Composition of the products that have R/TR: Win / Trend / Evergreen, with the watchlist as the grey remainder. */
function ThreeSegmentDonut({
  winning,
  earlyTrend,
  evergreen,
  tracked,
  centerLabel,
}: {
  winning: number;
  earlyTrend: number;
  evergreen: number;
  /** All products with an R or TR (the ring's 100%); the part not in the three segments stays grey. */
  tracked: number;
  centerLabel?: string;
}) {
  const total = Math.max(1, tracked, winning + earlyTrend + evergreen);
  const size = 48;
  const r = 18;
  const circ = 2 * Math.PI * r;
  const s1 = (winning / total) * circ;
  const s2 = (earlyTrend / total) * circ;
  const s3 = (evergreen / total) * circ;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx="24" cy="24" r={r} fill="none" stroke="var(--crh-surface-subtle)" strokeWidth="4.5" />
        {winning + earlyTrend + evergreen > 0 && (
          <>
            {winning > 0 && (
              <circle
                cx="24"
                cy="24"
                r={r}
                fill="none"
                stroke="#159b69"
                strokeWidth="4.5"
                strokeDasharray={`${Math.max(0, s1 - 2)} ${circ}`}
                strokeDashoffset={0}
                strokeLinecap="round"
              />
            )}
            {earlyTrend > 0 && (
              <circle
                cx="24"
                cy="24"
                r={r}
                fill="none"
                stroke="#e24d2e"
                strokeWidth="4.5"
                strokeDasharray={`${Math.max(0, s2 - 2)} ${circ}`}
                strokeDashoffset={-s1}
                strokeLinecap="round"
              />
            )}
            {evergreen > 0 && (
              <circle
                cx="24"
                cy="24"
                r={r}
                fill="none"
                stroke="#4a85c5"
                strokeWidth="4.5"
                strokeDasharray={`${Math.max(0, s3 - 2)} ${circ}`}
                strokeDashoffset={-(s1 + s2)}
                strokeLinecap="round"
              />
            )}
          </>
        )}
      </svg>
      {centerLabel && (
        <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-bold tabular-nums text-[var(--crh-ink)]">
          {centerLabel}
        </span>
      )}
    </div>
  );
}

/** Monotone Catmull-Rom / cubic Bezier SVG path builder for smooth Dribbble-grade curves */
function buildSmoothCurvePath(pts: Array<{ x: number; y: number }>, minY: number, maxY: number): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  const clampY = (y: number) => Math.max(minY, Math.min(maxY, y));
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clampY(p1.y + (p2.y - p0.y) / 6);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clampY(p2.y - (p3.y - p1.y) / 6);
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

const COMPACT_SIGNAL_PILL: Record<RankSignalType, { label: string; cls: string }> = {
  [RankSignalType.WINNING]: { label: 'Win', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200/80' },
  [RankSignalType.EARLY_TREND]: { label: 'Trend', cls: 'bg-coral-50 text-coral-600 border-coral-200/80' },
  [RankSignalType.EVERGREEN]: { label: 'Ổn định', cls: 'bg-cerulean-50 text-cerulean-700 border-cerulean-200/80' },
  [RankSignalType.WATCHLIST]: { label: 'Theo dõi', cls: 'bg-[var(--crh-surface-subtle)] text-[var(--crh-ink-secondary)] border-[var(--crh-border)]' },
  [RankSignalType.UNTRACKED]: { label: 'Chưa R/TR', cls: 'bg-[var(--crh-surface-subtle)] text-[var(--crh-ink-muted)] border-[var(--crh-border)]' },
};

export function CompetitorDashboard({
  workspace,
  products,
  stores,
  ads = [],
  experiments = [],
  customNiches = [],
  jobs = [],
  jobTotals,
  scorecards = [],
  costScenarios = [],
  isAdmin = false,
  canEdit = true,
  onNavigate,
  onOpenNicheHunter,
  onHuntOccasion,
  onOpenRadarFiltered,
  onOpenProduct,
  onOpenOccasion,
  onSelectForProfitCalc,
  onLaunchExperiment,
  onStoreCreated,
  onJobEnqueued,
}: Props) {
  const [chartWindow, setChartWindow] = useState<'auto' | 'distribution' | '14d' | '30d' | 'price'>('auto');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [tableTab, setTableTab] = useState<'signals' | 'week' | 'new' | 'changes' | 'converge' | 'niches'>('signals');
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [showQuickCrawl, setShowQuickCrawl] = useState(false);
  const [stripPref, setStripPref] = useState<'auto' | 'expanded' | 'collapsed'>('auto');
  const [showAllOccasions, setShowAllOccasions] = useState(false);
  const [showLeadGuide, setShowLeadGuide] = useState(false);

  useEffect(() => {
    setShowAllOccasions(false);
    setShowLeadGuide(false);
    if (typeof window === 'undefined' || !workspace?.id) {
      setStripPref('auto');
      return;
    }
    const saved = window.localStorage.getItem(`crh-occasion-strip:${workspace.id}`);
    if (saved === 'expanded' || saved === 'collapsed' || saved === 'auto') {
      setStripPref(saved);
    } else {
      setStripPref('auto');
    }
  }, [workspace?.id]);

  const updateStripPref = (next: 'auto' | 'expanded' | 'collapsed') => {
    setStripPref(next);
    if (typeof window !== 'undefined' && workspace?.id) {
      window.localStorage.setItem(`crh-occasion-strip:${workspace.id}`, next);
    }
  };

  const { thresholds: rankThresholds } = useRankThresholds(workspace?.id || '');

  // Upcoming occasions for the workspace market, counting active competitor products only (excluding own & archived stores)
  const occasionStrip = useMemo(() => {
    const moments = upcomingOccasions(workspace?.targetMarket || 'US', Date.now(), 5);
    const wanted = new Set(moments.map((m) => m.id));
    const storeById = new Map(stores.map((s) => [s.id, s]));
    const tagged = new Map<OccasionId, { total: number; ranked: number; shortlisted: number }>();
    for (const p of products) {
      const st = p.storeId ? storeById.get(p.storeId) : undefined;
      if (st?.isOwnStore || st?.isArchived) continue;
      const occ = computeProductFacets(p).occasions.filter((o) => wanted.has(o));
      if (occ.length === 0) continue;
      const ranked =
        resolveCurrentRank(p.observations, 'salesRank').value != null ||
        resolveCurrentRank(p.observations, 'trendingRank').value != null;
      const shortlisted =
        !!p.workflowState && p.workflowState !== ResearchWorkflowState.DISCOVERED && p.workflowState !== ResearchWorkflowState.REJECT;
      for (const o of occ) {
        const c = tagged.get(o) || { total: 0, ranked: 0, shortlisted: 0 };
        c.total++;
        if (ranked) c.ranked++;
        if (shortlisted) c.shortlisted++;
        tagged.set(o, c);
      }
    }
    return moments.map((m) => ({ ...m, ...(tagged.get(m.id) || { total: 0, ranked: 0, shortlisted: 0 }) }));
  }, [products, stores, workspace?.targetMarket]);
  const nicheRadar = useMemo(
    () => buildNicheRadar(products, stores, ads, experiments, { customNiches, thresholds: rankThresholds }),
    [products, stores, ads, experiments, customNiches, rankThresholds]
  );

  const scorecardByProduct = useMemo(
    () => new Map(scorecards.map((sc) => [sc.productId, sc])),
    [scorecards]
  );
  const costByProduct = useMemo(
    () => new Map(costScenarios.map((cs) => [cs.productId, cs])),
    [costScenarios]
  );

  const currency = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      if (p.salePrice != null && p.currency) {
        const cur = p.currency.toUpperCase();
        counts.set(cur, (counts.get(cur) || 0) + 1);
      }
    }
    const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    return dominant || workspace?.reportingCurrency || 'USD';
  }, [products, workspace?.reportingCurrency]);
  const insights = useMemo(() => buildCompetitorInsights(products, stores, { currency }), [products, stores, currency]);
  const weekly = useMemo(() => buildWeeklySignals(products, stores), [products, stores]);
  // Rank entries first, then climbers; one row per product even when both R and TR moved.
  const weeklyMoves = useMemo(() => {
    const seen = new Set<string>();
    return [...weekly.rankEntries, ...weekly.climbers].filter((m) => !seen.has(m.product.id) && seen.add(m.product.id));
  }, [weekly]);
  // An empty "this week" list must say how long we have been watching, or 0 reads as "nothing happened".
  const trackingSinceLabel = useMemo(() => {
    let min = Infinity;
    for (const p of products) {
      const t = Date.parse(p.createdAt || '');
      if (t < min) min = t;
    }
    return Number.isFinite(min) ? new Date(min).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }) : null;
  }, [products]);

  const colorOf = useMemo(() => {
    const competitors = [...stores]
      .filter((s) => !s.isOwnStore)
      .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));
    const map = new Map(competitors.map((s, i) => [s.id, COMPETITOR_COLORS[i % COMPETITOR_COLORS.length]]));
    return (id: string) => (id === 'own' ? COMPANY_COLOR : map.get(id) ?? '#94a3b8');
  }, [stores]);

  // Build real daily activity series for the multi-series Trends chart (last 14d or 30d)
  const trendSeries = useMemo(() => {
    const days = chartWindow === '30d' ? 30 : 14;
    const now = new Date();
    now.setHours(23, 59, 59, 999);
    const buckets: Array<{
      key: string;
      dayNum: string;
      shortDate: string;
      productsCount: number;
      rankedCount: number;
      adsCount: number;
      jobsCount: number;
    }> = [];
    const byKey = new Map<string, (typeof buckets)[number]>();

    // Buckets are local calendar days: slicing the UTC ISO string put 00:00–07:00 (UTC+7) on the previous day.
    const localDayKey = (value?: string | null) => {
      const t = Date.parse(value || '');
      if (!Number.isFinite(t)) return '';
      const d = new Date(t);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = localDayKey(d.toISOString());
      const row = {
        key,
        dayNum: String(d.getDate()),
        shortDate: d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' }),
        productsCount: 0,
        rankedCount: 0,
        adsCount: 0,
        jobsCount: 0,
      };
      buckets.push(row);
      byKey.set(key, row);
    }

    // A product counts once per day it had a trusted R or TR (same rule as the radar), not once per snapshot.
    const rankedByDay = new Map<string, Set<string>>();
    for (const p of products) {
      const b = byKey.get(localDayKey(p.createdAt || p.updatedAt));
      if (b) b.productsCount++;
      for (const obs of p.observations || []) {
        const oKey = localDayKey(obs.observedAt);
        if (!byKey.has(oKey)) continue;
        const ranked =
          resolveCurrentRank([obs], 'salesRank').value != null || resolveCurrentRank([obs], 'trendingRank').value != null;
        if (!ranked) continue;
        const set = rankedByDay.get(oKey) ?? new Set<string>();
        set.add(p.id);
        rankedByDay.set(oKey, set);
      }
    }
    for (const [k, set] of rankedByDay) byKey.get(k)!.rankedCount = set.size;

    for (const a of ads) {
      const b = byKey.get(localDayKey(a.firstSeenAt || a.createdAt));
      if (b) b.adsCount++;
    }

    for (const j of jobs) {
      const b = byKey.get(localDayKey(j.createdAt));
      if (b) b.jobsCount++;
    }

    return buckets;
  }, [products, ads, jobs, chartWindow]);

  const pulse7d = useMemo(() => trendSeries.slice(-7), [trendSeries]);
  // The pulse is crawl activity: jobs started per day (a 2,000-product first crawl is one job, not 2,000).
  const maxPulse7d = useMemo(() => Math.max(1, ...pulse7d.map((d) => d.jobsCount)), [pulse7d]);

  // Honest 10-band Price & Signal Distribution from real workspace products (great when daily crawl history is single-day)
  const priceBandSeries = useMemo(() => {
    // One currency per axis: products priced in other currencies are left out (and counted in the tooltip).
    const priced = nicheRadar.entries.filter(
      (e) =>
        e.product.salePrice != null &&
        e.product.salePrice > 0 &&
        (e.product.currency || '').toUpperCase() === currency.toUpperCase()
    );
    if (priced.length < 4) return [];
    const sortedPrices = priced.map((e) => e.product.salePrice as number).sort((a, b) => a - b);
    // Trim extreme top 5% outliers so price bands stay readable and honest
    const minP = sortedPrices[0];
    const p95 = sortedPrices[Math.min(sortedPrices.length - 1, Math.floor(sortedPrices.length * 0.95))];
    const span = Math.max(1, p95 - minP);
    const numBins = 10;
    const step = span / numBins;
    const isZeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes(currency.toUpperCase());
    const sym = currency.toUpperCase() === 'USD' ? '$' : '';
    const bins = Array.from({ length: numBins }, (_, i) => {
      const lo = minP + i * step;
      const hi = i === numBins - 1 ? Infinity : minP + (i + 1) * step;
      const midLabel = isZeroDec ? `${Math.round(lo / 1000)}k` : `${sym}${Math.round(lo)}`;
      const rangeLabel =
        i === numBins - 1
          ? `${sym}${Math.round(lo)}+`
          : `${sym}${Math.round(lo)}–${Math.round(lo + step)}`;
      return {
        key: `bin-${i}`,
        dayNum: midLabel,
        shortDate: midLabel,
        tooltipTitle: `Dải giá ${rangeLabel} ${sym ? '' : currency}`.trim(),
        lo,
        hi,
        primary: 0,
        secondary: 0,
        tertiary: 0,
      };
    });

    for (const entry of priced) {
      const price = entry.product.salePrice as number;
      const idx = Math.min(numBins - 1, Math.max(0, Math.floor((price - minP) / step)));
      const b = bins[idx];
      b.primary += 1;
      if (entry.metrics.rCurrent != null || entry.metrics.trCurrent != null) {
        b.secondary += 1;
      }
      if (
        entry.metrics.signal === RankSignalType.WINNING ||
        entry.metrics.signal === RankSignalType.EARLY_TREND
      ) {
        b.tertiary += 1;
      }
    }
    return bins;
  }, [nicheRadar.entries, currency]);

  const activeDailyDaysCount = useMemo(
    () => trendSeries.filter((d) => d.productsCount > 0 || d.rankedCount > 0 || d.adsCount > 0).length,
    [trendSeries]
  );

  // Auto-select honest Price & Signal Distribution when crawl history is concentrated in <3 days
  const resolvedChartMode: 'distribution' | '14d' | '30d' | 'price' =
    chartWindow === 'auto'
      ? activeDailyDaysCount < 3 && priceBandSeries.length >= 6
        ? 'distribution'
        : '14d'
      : chartWindow;

  // Same day count as the radar (falls back to the platform-reported start date).
  const longRunningAdsCount = useMemo(
    () => ads.filter((a) => (adActiveDaysCount(a) ?? 0) >= 14).length,
    [ads]
  );
  // ROAS over experiments in the workspace currency only; summing VND spend with USD revenue means nothing.
  const roasCurrency = (workspace?.reportingCurrency || currency).toUpperCase();
  const blendedRoas = useMemo(() => {
    let spend = 0;
    let rev = 0;
    for (const e of experiments) {
      if ((e.currency || '').toUpperCase() !== roasCurrency) continue;
      spend += e.currentSpend || 0;
      rev += e.currentRevenue || 0;
    }
    return spend > 0 ? rev / spend : null;
  }, [experiments, roasCurrency]);
  const competitorStoreCount = stores.filter((s) => !s.isOwnStore && !s.isArchived).length;

  const openHunter = () => {
    if (onOpenNicheHunter) onOpenNicheHunter();
    else onNavigate('niche-radar');
  };
  const openRadar = (opts?: { signal?: string; niche?: string }) => {
    if (opts && onOpenRadarFiltered) onOpenRadarFiltered(opts);
    else onNavigate('niche-radar');
  };

  /* ──────────────────────────────────────────────────────────────────────────
   * EMPTY WORKSPACE: Quiet Precision 3-Step Onboarding Playbook
   * ────────────────────────────────────────────────────────────────────────── */
  if (!stores.length && !customNiches.length && !products.length) {
    return (
      <div className="space-y-5">
        <section className="crh-card p-6 sm:p-8 relative overflow-hidden">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -top-24 w-80 h-80 rounded-full bg-coral-500/[0.06] blur-3xl"
          />
          <div className="relative z-10 max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-coral-50 border border-coral-200/80 text-[11px] font-mono font-semibold text-coral-700">
              <span className="w-1.5 h-1.5 rounded-full bg-coral-500" aria-hidden />
              {workspace ? `${workspace.name} · ${getMarketDisplay(workspace.targetMarket)}` : 'Workspace mới'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--crh-ink)] leading-tight">
              Bắt đầu nghiên cứu thị trường trong 3 bước
            </h1>
            <p className="text-sm text-[var(--crh-ink-secondary)] leading-relaxed max-w-2xl">
              Chọn ngách sản phẩm bất kỳ hoặc dán link store đối thủ. Hệ thống tự động thu thập catalog, quét Meta/Google Ads và tách rõ{' '}
              <strong className="text-emerald-700">Sản phẩm đang Win</strong> với{' '}
              <strong className="text-amber-700">Trend Creative mới lên</strong>.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openHunter}
                className="crh-btn-primary px-5 py-2.5 text-xs sm:text-sm"
              >
                <Compass className="w-4 h-4" aria-hidden />
                Bước 1: Săn Ngách &amp; Đối thủ mới
                <ArrowRight className="w-4 h-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="crh-btn-secondary px-4 py-2.5 text-xs"
              >
                <Download className="w-3.5 h-3.5 text-coral-500" aria-hidden />
                Nhập file CSV từ tool ngoài
              </button>
            </div>
            {canEdit && onHuntOccasion && occasionStrip.length > 0 && (
              <div className="pt-2 border-t border-[var(--crh-border)] flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--crh-ink-secondary)]">
                  <Calendar className="w-3.5 h-3.5 text-coral-600" aria-hidden />
                  Hoặc săn nhanh theo dịp ({(workspace?.targetMarket || 'US').toUpperCase()}):
                </span>
                {occasionStrip.slice(0, 3).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => onHuntOccasion(o.id)}
                    className="crh-btn-secondary px-2.5 py-1.5 text-[11px]"
                  >
                    <Compass className="w-3 h-3 text-coral-600" aria-hidden />
                    <span>{o.label}</span>
                    <span className="font-mono text-[10px] text-[var(--crh-ink-secondary)]">
                      {o.date.slice(8, 10)}/{o.date.slice(5, 7)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        <section aria-label="Quy trình 3 bước" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="crh-card p-5 border-coral-300/70 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-coral-100 text-coral-700 text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 1 · Khởi đầu
                </span>
                <Compass className="w-4 h-4 text-coral-500" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-[var(--crh-ink)]">Chọn Ngách &amp; Gom Store đối thủ</h2>
              <p className="text-xs text-[var(--crh-ink-secondary)] leading-relaxed">
                Gõ tên bất kỳ ngách nào (VD: <em>pet gifts, skincare, retro game box</em>) để săn sản phẩm trend đa sàn, đối thủ &amp; Meta Ads.
              </p>
            </div>
            <button type="button" onClick={openHunter} className="crh-btn-secondary w-full py-2 text-xs">
              Mở công cụ Săn Ngách <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>

          <div className="crh-card p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cerulean-100 text-cerulean-700 text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 2 · Phân tích
                </span>
                <Flame className="w-4 h-4 text-cerulean-500" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-[var(--crh-ink)]">Soi Radar R &amp; TR (Win vs Trend)</h2>
              <p className="text-xs text-[var(--crh-ink-secondary)] leading-relaxed">
                Theo dõi thứ hạng bán (<strong className="font-mono text-[var(--crh-ink)]">R</strong>) và thứ hạng xu hướng (<strong className="font-mono text-[var(--crh-ink)]">TR</strong>) qua 14→7→3→1 ngày để chọn đúng mẫu bán ra đơn thật.
              </p>
            </div>
            <button type="button" onClick={() => openRadar()} className="crh-btn-secondary w-full py-2 text-xs">
              Xem Radar Ngách
            </button>
          </div>

          <div className="crh-card p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 3 · Chốt kèo
                </span>
                <Calculator className="w-4 h-4 text-emerald-600" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-[var(--crh-ink)]">Tính lợi nhuận &amp; Xuất báo cáo</h2>
              <p className="text-xs text-[var(--crh-ink-secondary)] leading-relaxed">
                Mô phỏng 3 kịch bản biên lời / CPA hòa vốn, chấm điểm cơ hội 6 tiêu chí hoặc xuất file Excel công thức động cho team.
              </p>
            </div>
            <button type="button" onClick={() => onNavigate('profit-calc')} className="crh-btn-secondary w-full py-2 text-xs">
              Mở bảng Tính lợi nhuận
            </button>
          </div>
        </section>

        {workspace?.id && (
          <section className="crh-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--crh-ink)] flex items-center gap-2">
                  <StoreIcon className="w-4 h-4 text-coral-500" aria-hidden />
                  Đã biết sẵn website đối thủ? Dán URL để crawl ngay
                </h2>
                <p className="text-xs text-[var(--crh-ink-muted)] mt-0.5">
                  Tự động tạo Store, cấp phép tên miền (Admin) và thu thập toàn bộ danh mục công khai + R/TR.
                </p>
              </div>
            </div>
            <QuickCrawlBar
              workspaceId={workspace.id}
              stores={stores}
              defaultMarket={workspace.targetMarket || 'US'}
              defaultCurrency={workspace.reportingCurrency || 'USD'}
              isAdmin={isAdmin}
              onStoreCreated={onStoreCreated}
              onJobEnqueued={onJobEnqueued}
              onOpenJobs={() => onNavigate('jobs')}
              onOpenRadar={() => openRadar()}
              variant="light"
            />
          </section>
        )}
      </div>
    );
  }

  /* ──────────────────────────────────────────────────────────────────────────
   * ACTIVE WORKSPACE: Dribbble-Inspired Asymmetric Quiet Precision Bento
   * ────────────────────────────────────────────────────────────────────────── */
  const activeNichesList = nicheRadar.niches.filter(
    (n) => n.productCount > 0 || customNiches.some((c) => c.name === n.niche)
  );
  const trackedSharePct =
    products.length > 0 ? Math.round((nicheRadar.totals.trackedProducts / products.length) * 100) : 0;

  const topSignalEntries = nicheRadar.entries
    .filter((e) => e.metrics.signal !== RankSignalType.UNTRACKED)
    .slice(0, 10);
  const fallbackTopEntries = topSignalEntries.length > 0 ? topSignalEntries : nicheRadar.entries.slice(0, 10);
  const topVisualProducts = (topSignalEntries.length > 0 ? topSignalEntries : nicheRadar.entries)
    .filter((e) => Boolean(e.product.imageUrl))
    .slice(0, 4);

  // Active chart series (honest 10-band Price & Signal Distribution OR 14D/30D Daily Crawl Timeline)
  const isDistributionChart = resolvedChartMode === 'distribution';
  const activeSeries = isDistributionChart
    ? priceBandSeries
    : trendSeries.map((d) => ({
        key: d.key,
        dayNum: d.dayNum,
        shortDate: d.shortDate,
        tooltipTitle: `Ngày ${d.shortDate}`,
        primary: d.productsCount,
        secondary: d.rankedCount,
        tertiary: d.adsCount,
      }));

  // Distribution: the whole band is quiet grey, products with R/TR are the data hue, Win & Trend the warm accent.
  // Full class names (not template-built) so Tailwind can see them.
  const seriesFill = isDistributionChart
    ? { primary: 'bg-slate-300', secondary: 'bg-cerulean-500', tertiary: 'bg-coral-500' }
    : { primary: 'bg-coral-500', secondary: 'bg-cerulean-500', tertiary: 'bg-slate-400' };
  const seriesRing = { primary: 'border-coral-500', secondary: 'border-cerulean-500', tertiary: 'border-slate-400' };
  const chartLegend = isDistributionChart
    ? {
        primary: 'SP theo dải giá',
        secondary: 'Có xếp hạng R/TR',
        tertiary: 'Win & Trend',
      }
    : {
        primary: 'SP thu thập',
        secondary: 'Tín hiệu R/TR',
        tertiary: 'Quảng cáo Ads',
      };

  // SVG chart coordinates calculation (padded left/right so edge ticks never clip)
  const chartW = 720;
  const chartH = 192;
  const padL = 26;
  const padR = 46;
  const padT = 18;
  const padB = 30;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const maxVal = Math.max(
    4,
    ...activeSeries.map((d) => Math.max(d.primary, d.secondary, d.tertiary))
  );
  const niceMax = Math.ceil(maxVal / 4) * 4;
  // Price bands are categories (bars centred in equal bands); days are a continuous axis (points at the edges).
  const xAt = (i: number) =>
    isDistributionChart
      ? padL + ((i + 0.5) / Math.max(1, activeSeries.length)) * plotW
      : padL + (activeSeries.length <= 1 ? 0 : (i / (activeSeries.length - 1)) * plotW);
  const yAt = (v: number) => padT + plotH - (v / niceMax) * plotH;

  const primaryPts = activeSeries.map((d, i) => ({ x: xAt(i), y: yAt(d.primary) }));
  const secondaryPts = activeSeries.map((d, i) => ({ x: xAt(i), y: yAt(d.secondary) }));
  const tertiaryPts = activeSeries.map((d, i) => ({ x: xAt(i), y: yAt(d.tertiary) }));

  const primaryCurve = buildSmoothCurvePath(primaryPts, padT, padT + plotH);
  const secondaryCurve = buildSmoothCurvePath(secondaryPts, padT, padT + plotH);
  const tertiaryCurve = buildSmoothCurvePath(tertiaryPts, padT, padT + plotH);
  const primaryArea =
    primaryPts.length > 1
      ? `${primaryCurve} L ${primaryPts[primaryPts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${primaryPts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  // Default highlight peak point so the active crosshair & floating tooltip land on the most interesting data point
  const defaultPeakIdx = activeSeries.reduce((bestIdx, item, idx, arr) => {
    const score = item.primary + item.secondary * 1.5;
    const bestScore = arr[bestIdx] ? arr[bestIdx].primary + arr[bestIdx].secondary * 1.5 : -1;
    return score > bestScore ? idx : bestIdx;
  }, Math.max(0, Math.floor(activeSeries.length * 0.4)));

  const activePointIdx = Math.min(
    Math.max(0, hoveredIdx ?? defaultPeakIdx),
    Math.max(0, activeSeries.length - 1)
  );
  const activePoint = activeSeries[activePointIdx] || activeSeries[0];
  const activeXPercent = activeSeries.length > 1 ? (xAt(activePointIdx) / chartW) * 100 : 50;
  const tooltipClampedLeft = Math.max(16, Math.min(82, activeXPercent));

  // Each KPI shows its value and one neutral baseline. Win/Trend are shares of products that have R/TR;
  // with no R/TR at all there is no share to show ("—"), not 0%.
  const tracked = nicheRadar.totals.trackedProducts;
  const shareOfTracked = (n: number) => (tracked > 0 ? `/${formatCompact(tracked)} R/TR` : '—');
  const neutralTone = 'text-[var(--crh-ink-muted)]';
  const kpiStripItems = [
    {
      label: 'Sản phẩm Win',
      value: formatCompact(nicheRadar.totals.winning),
      delta: shareOfTracked(nicheRadar.totals.winning),
      deltaTone: neutralTone,
      hint: `Win: R ≤ #${rankThresholds.topRankThreshold} và TR ≤ #${rankThresholds.topTrendingThreshold}`,
      onClick: () => openRadar({ signal: RankSignalType.WINNING, niche: 'ALL' }),
    },
    {
      label: 'Trend Creative',
      value: formatCompact(nicheRadar.totals.earlyTrend),
      delta: shareOfTracked(nicheRadar.totals.earlyTrend),
      deltaTone: neutralTone,
      hint: `Trend: TR ≤ #${rankThresholds.topTrendingThreshold}, R chưa vào top`,
      onClick: () => openRadar({ signal: RankSignalType.EARLY_TREND, niche: 'ALL' }),
    },
    {
      label: 'Sản phẩm',
      value: formatCompact(products.length),
      delta: `${formatCompact(tracked)} R/TR`,
      deltaTone: neutralTone,
      hint: `${trackedSharePct}% sản phẩm có R hoặc TR`,
      onClick: () => onNavigate('products'),
    },
    {
      label: 'Store đối thủ',
      value: formatCompact(competitorStoreCount),
      delta: `${activeNichesList.length} ngách`,
      deltaTone: neutralTone,
      hint: 'Không tính store của công ty',
      onClick: () => onNavigate('stores'),
    },
    {
      label: 'Quảng cáo Ads',
      value: formatCompact(ads.length),
      delta: ads.length > 0 ? `${formatCompact(longRunningAdsCount)} ≥14 ngày` : '—',
      deltaTone: neutralTone,
      hint: 'Quảng cáo chạy từ 14 ngày trở lên',
      onClick: () => onNavigate('ads'),
    },
    {
      label: 'Thử nghiệm',
      value: formatCompact(experiments.length),
      delta: blendedRoas != null ? `ROAS ${blendedRoas.toFixed(1)}x` : '—',
      deltaTone: neutralTone,
      hint: `ROAS gộp các thử nghiệm bằng ${roasCurrency}`,
      onClick: () => onNavigate('experiments'),
    },
  ];

  const downloadDigest = () => {
    const md = buildWeeklyDigest({
      workspaceName: workspace?.name || 'Workspace',
      weekly,
      priceChanges: insights.changes,
      occasions: occasionStrip,
    });
    const href = URL.createObjectURL(new Blob([md], { type: 'text/markdown;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = href;
    a.download = `ban-tin-rnd-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(href);
  };

  const renderExpandableProductRow = (entry: {
    product: Product;
    storeName: string;
    niche: string;
    signal: RankSignalType;
    rCurrent: number | null;
    trCurrent: number | null;
    rDelta7d: number | null;
    dateLabel: string;
    priceChangePct?: number;
  }) => {
    const isExpanded = expandedRowId === entry.product.id;
    const sc = scorecardByProduct.get(entry.product.id);
    const cs = costByProduct.get(entry.product.id);
    const radialScore =
      sc?.result?.score != null
        ? Math.round((sc.result.score / 5) * 100)
        : entry.product.completenessScore || 0;
    const radialLabel = sc?.result?.score != null ? 'Opp' : 'Hồ sơ %';
    const isHot = entry.signal === RankSignalType.WINNING || entry.signal === RankSignalType.EARLY_TREND;
    const pill = COMPACT_SIGNAL_PILL[entry.signal] || COMPACT_SIGNAL_PILL[RankSignalType.UNTRACKED];
    const priceDisplay =
      entry.product.salePrice != null
        ? entry.product.currency?.toUpperCase() === 'USD'
          ? `$${formatMoney(entry.product.salePrice, entry.product.currency)}`
          : `${formatMoney(entry.product.salePrice, entry.product.currency)} ${entry.product.currency}`
        : '—';

    return (
      <React.Fragment key={entry.product.id}>
        <tr
          onClick={() => setExpandedRowId(isExpanded ? null : entry.product.id)}
          className={`cursor-pointer transition-colors ${
            isExpanded ? 'bg-coral-50/40' : 'hover:bg-[var(--crh-surface-tonal)]'
          }`}
        >
          <td className="pl-4 pr-2 py-3 text-[11px] font-mono text-[var(--crh-ink-muted)] whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  entry.signal === RankSignalType.WINNING
                    ? 'bg-emerald-500'
                    : entry.signal === RankSignalType.EARLY_TREND
                      ? 'bg-coral-500'
                      : entry.signal === RankSignalType.EVERGREEN
                        ? 'bg-cerulean-500'
                        : 'bg-slate-300'
                }`}
                aria-hidden
              />
              {entry.dateLabel}
            </span>
          </td>
          <td className="px-2.5 py-3 min-w-0">
            <div className="font-semibold text-xs text-[var(--crh-ink)] truncate" title={entry.product.title}>
              {entry.product.title}
            </div>
            <div className="text-[11px] text-[var(--crh-ink-muted)] truncate">{entry.storeName}</div>
          </td>
          <td className="px-2 py-3">
            <span
              className="inline-block max-w-full truncate px-2 py-0.5 rounded-md bg-cerulean-50 text-cerulean-700 border border-cerulean-200/70 text-[10px] font-semibold align-middle"
              title={entry.niche}
            >
              {entry.niche}
            </span>
          </td>
          <td className="px-2 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[var(--crh-ink)] whitespace-nowrap">
            {priceDisplay}
            {entry.priceChangePct != null && (
              <span
                className={`block text-[10px] font-bold ${
                  entry.priceChangePct < 0 ? 'text-coral-600' : 'text-emerald-600'
                }`}
              >
                {pct(entry.priceChangePct, true)}
              </span>
            )}
          </td>
          <td className="px-2 py-3 whitespace-nowrap font-mono text-[11px] tabular-nums">
            <span className="text-[var(--crh-ink)] font-semibold">
              R{entry.rCurrent != null ? `#${entry.rCurrent}` : '—'}
            </span>
            <span className="mx-1 text-[var(--crh-ink-muted)]">·</span>
            <span className="text-coral-600 font-semibold">
              TR{entry.trCurrent != null ? `#${entry.trCurrent}` : '—'}
            </span>
          </td>
          <td className="px-2 py-3 whitespace-nowrap">
            <span className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold ${pill.cls}`}>
              {pill.label}
            </span>
          </td>
          <td className="pl-1 pr-3 py-3 text-right">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full text-[var(--crh-ink-muted)]">
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-coral-500" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </span>
          </td>
        </tr>

        {/* Inline Coral-Outlined Expanded Detail Card (Dribbble Designhub motif — zero overflow) */}
        {isExpanded && (
          <tr>
            <td colSpan={7} className="p-3 bg-[var(--crh-surface-tonal)]/50">
              <div className="rounded-2xl bg-[var(--crh-surface)] border-[1.5px] border-coral-400/80 shadow-crh-card p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {entry.product.imageUrl ? (
                      <img
                        src={entry.product.imageUrl}
                        alt={entry.product.title}
                        className="w-12 h-12 rounded-xl object-cover border border-[var(--crh-border)] shrink-0 bg-[var(--crh-surface-subtle)]"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[var(--crh-surface-subtle)] flex items-center justify-center text-[var(--crh-ink-muted)] shrink-0">
                        <Package className="w-5 h-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 space-y-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[var(--crh-ink)] leading-snug">{entry.product.title}</span>
                        <SignalBadge signal={entry.signal} compact />
                        {isHot && (
                          <span className="px-2 py-0.5 rounded-md bg-coral-50 text-coral-600 border border-coral-200/70 text-[10px] font-bold">
                            Ưu tiên đánh giá
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-1.5 text-[11px]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[var(--crh-ink-muted)] w-20 shrink-0">Store</span>
                          <span className="text-[var(--crh-ink)] font-semibold truncate">{entry.storeName}</span>
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[var(--crh-ink-muted)] w-20 shrink-0">Giá vốn</span>
                          <span className="font-mono font-semibold text-[var(--crh-ink)] truncate">
                            {cs?.productCostCOGS != null
                              ? `${formatMoney(cs.productCostCOGS, cs.currency || currency)} ${cs.currency || currency}`
                              : 'Chưa nhập'}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[var(--crh-ink-muted)] w-20 shrink-0">Biến thể</span>
                          <span className="font-mono font-semibold text-[var(--crh-ink)] truncate">
                            {entry.product.variants?.length || 0} biến thể · {entry.product.market}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[var(--crh-ink-muted)] w-20 shrink-0">Động lượng</span>
                          <span className="font-mono font-semibold text-emerald-600 truncate">
                            {entry.rDelta7d != null
                              ? `${entry.rDelta7d > 0 ? `+${entry.rDelta7d}` : entry.rDelta7d} bậc R (7d)`
                              : 'Đang tích lũy mốc 7d'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Radial AI / Readiness Score Gauge — always fully inside viewport */}
                  <div className="shrink-0 pl-2">
                    <RadialScoreRing score={radialScore} label={radialLabel} size={62} />
                  </div>
                </div>

                {/* Action CTAs inside expanded row */}
                <div className="pt-3 border-t border-[var(--crh-border)] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProduct(entry.product)}
                      className="crh-btn-primary px-3.5 py-1.5 text-xs"
                    >
                      Xem chi tiết
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSelectForProfitCalc
                          ? onSelectForProfitCalc(entry.product)
                          : onNavigate('profit-calc')
                      }
                      className="crh-btn-secondary px-3.5 py-1.5 text-xs"
                    >
                      <Calculator className="w-3.5 h-3.5 text-[var(--crh-ink-muted)]" aria-hidden />
                      Tính lợi nhuận
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onLaunchExperiment
                        ? onLaunchExperiment(entry.product)
                        : onNavigate('experiments')
                    }
                    className="crh-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <FlaskConical className="w-3.5 h-3.5 text-[var(--crh-ink-muted)]" aria-hidden />
                    Tạo Test Ads
                  </button>
                </div>
              </div>
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      {/* Collapsible 1-Click Quick Crawl Bar (triggered cleanly from Right Rail or empty states) */}
      {showQuickCrawl && workspace && (
        <div className="crh-card p-4">
          <QuickCrawlBar
            workspaceId={workspace.id}
            stores={stores}
            defaultMarket={workspace.targetMarket}
            defaultCurrency={workspace.reportingCurrency}
            isAdmin={isAdmin}
            onStoreCreated={onStoreCreated}
            onJobEnqueued={onJobEnqueued}
            onOpenJobs={() => onNavigate('jobs')}
            onOpenRadar={() => openRadar()}
            variant="light"
          />
        </div>
      )}

      {/* Main Asymmetric 2-Column Bento Grid — flush top alignment like Dribbble reference */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN (~67%): 6-KPI Summary Bar + Smooth Interactive Chart + Physical Folder-Tabbed Table */}
        <div className="xl:col-span-8 space-y-4 min-w-0">
          {/* 1. Unified 6-Metric Horizontal KPI Bar (flush with top of Right Rail) */}
          <dl data-tour="overview-kpi" className="crh-card grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--crh-border)] overflow-hidden">
            {kpiStripItems.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                title={item.hint}
                className="px-3.5 py-3.5 text-left hover:bg-[var(--crh-surface-tonal)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral-500 min-w-0"
              >
                <dt className="text-[11px] font-medium text-[var(--crh-ink-muted)] truncate">
                  {item.label}
                </dt>
                <dd className="mt-1 flex items-baseline gap-1.5 whitespace-nowrap min-w-0">
                  <span className="font-mono text-[19px] font-extrabold tracking-tight tabular-nums text-[var(--crh-ink)] leading-none">
                    {item.value}
                  </span>
                  <span className={`font-mono text-[10.5px] font-semibold tabular-nums truncate min-w-0 ${item.deltaTone}`}>
                    {item.delta}
                  </span>
                </dd>
              </button>
            ))}
          </dl>

          {/* 1b. Upcoming occasions for the workspace market — actionable View + Hunt strip */}
          {occasionStrip.length > 0 && (() => {
            const marketCode = (workspace?.targetMarket || 'US').toUpperCase();
            const totalOccasionTagged = occasionStrip.reduce((sum, o) => sum + o.total, 0);
            const isCollapsed = stripPref === 'collapsed' || (stripPref === 'auto' && totalOccasionTagged === 0);
            const nextOccasion = occasionStrip[0];
            const visibleOccasions = showAllOccasions ? occasionStrip : occasionStrip.slice(0, 3);
            const formatDays = (daysLeft: number) =>
              daysLeft < 0 ? 'vừa qua' : daysLeft === 0 ? 'hôm nay' : `${daysLeft} ngày`;

            if (isCollapsed && nextOccasion) {
              return (
                <section data-tour="overview-occasions" aria-label="Dịp sắp tới" className="crh-card px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0 text-xs">
                    <h2 className="font-bold text-[var(--crh-ink)] inline-flex items-center gap-1.5 shrink-0">
                      <Calendar className="w-3.5 h-3.5 text-coral-600" aria-hidden />
                      Dịp sắp tới · {marketCode}
                    </h2>
                    <span className="text-[var(--crh-ink-secondary)]">
                      {totalOccasionTagged === 0
                        ? `Kho hiện chưa có SP theo mùa · Gần nhất: ${nextOccasion.label} (${nextOccasion.date.slice(8, 10)}/${nextOccasion.date.slice(5, 7)}, ${formatDays(nextOccasion.daysLeft)})`
                        : `${totalOccasionTagged.toLocaleString('en-US')} SP theo dịp · Gần nhất: ${nextOccasion.label} (${nextOccasion.total} SP)`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {canEdit && onHuntOccasion && (
                      <button
                        type="button"
                        onClick={() => onHuntOccasion(nextOccasion.id)}
                        className="crh-btn-secondary px-2.5 py-1 text-[11px]"
                      >
                        <Compass className="w-3 h-3 text-coral-600" aria-hidden />
                        Săn {nextOccasion.label}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateStripPref('expanded')}
                      aria-expanded={false}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface-subtle)] transition-colors"
                    >
                      Mở lịch
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                </section>
              );
            }

            return (
              <section data-tour="overview-occasions" aria-label="Dịp sắp tới" className="crh-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[13px] font-bold text-[var(--crh-ink)] inline-flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-coral-600" aria-hidden />
                    Dịp sắp tới · {marketCode}
                  </h2>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowLeadGuide((v) => !v)}
                      aria-expanded={showLeadGuide}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface-subtle)] transition-colors"
                    >
                      <Info className="w-3 h-3" aria-hidden />
                      Lịch mốc {OCCASION_LEAD_WEEKS.research}/{OCCASION_LEAD_WEEKS.designLock}/{OCCASION_LEAD_WEEKS.adsLive} tuần
                    </button>
                    {occasionStrip.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setShowAllOccasions((v) => !v)}
                        aria-expanded={showAllOccasions}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface-subtle)] transition-colors"
                      >
                        {showAllOccasions ? '3 dịp gần nhất' : `Xem đủ ${occasionStrip.length} dịp`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateStripPref('collapsed')}
                      aria-expanded={true}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface-subtle)] transition-colors"
                    >
                      Thu gọn
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden />
                    </button>
                  </div>
                </div>

                {showLeadGuide && (
                  <div className="rounded-xl border border-[var(--crh-border)] bg-[var(--crh-surface-tonal)] px-3 py-2 text-[11px] text-[var(--crh-ink-secondary)] leading-relaxed">
                    Mốc chuẩn POD/Dropship quốc tế: <strong className="text-[var(--crh-ink)]">Nghiên cứu &amp; chọn mẫu</strong> trước{' '}
                    {OCCASION_LEAD_WEEKS.research} tuần, <strong className="text-[var(--crh-ink)]">Chốt thiết kế</strong> trước{' '}
                    {OCCASION_LEAD_WEEKS.designLock} tuần, <strong className="text-[var(--crh-ink)]">Chạy ads</strong> trước{' '}
                    {OCCASION_LEAD_WEEKS.adsLive} tuần. Số liệu đếm sản phẩm đối thủ (không tính store lưu trữ/công ty) từ tên, tag, danh mục hoặc săn trực tiếp theo dịp.
                  </div>
                )}

                <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {visibleOccasions.map((o) => {
                    const isUrgentEmpty = o.total === 0 && (o.phase === 'ads' || o.phase === 'peak_window');
                    return (
                      <li key={o.id} className="min-w-0">
                        <article className="h-full rounded-xl border border-[var(--crh-border-strong)] bg-[var(--crh-surface-tonal)] p-3 flex flex-col justify-between gap-2.5 min-w-0">
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                              <h3 className="text-[13px] font-bold text-[var(--crh-ink)] leading-snug" title={o.label}>
                                {o.label}
                              </h3>
                              <span
                                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${OCCASION_PHASE_TONE[o.phase]}`}
                              >
                                {OCCASION_PHASE_LABELS[o.phase]}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] tabular-nums text-[var(--crh-ink-secondary)]">
                              {o.approximate ? '~' : ''}
                              {o.date.slice(8, 10)}/{o.date.slice(5, 7)} · {formatDays(o.daysLeft)}
                            </div>
                            {o.total > 0 ? (
                              <div className="space-y-0.5 pt-0.5">
                                <div className="font-mono text-[11.5px] tabular-nums text-[var(--crh-ink)] font-semibold">
                                  {o.total.toLocaleString('en-US')} SP
                                  <span className="font-normal text-[var(--crh-ink-secondary)]">
                                    {' '}· {o.ranked.toLocaleString('en-US')} R/TR
                                  </span>
                                </div>
                                <div
                                  className={`font-mono text-[11px] tabular-nums ${
                                    o.shortlisted > 0 ? 'text-amber-800 font-semibold' : 'text-[var(--crh-ink-secondary)]'
                                  }`}
                                >
                                  ★ {o.shortlisted.toLocaleString('en-US')} shortlist
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-[var(--crh-ink-secondary)] pt-0.5">
                                Chưa có SP đối thủ trong kho
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--crh-border)]">
                            {o.total > 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onOpenOccasion?.(o.id)}
                                  disabled={!onOpenOccasion}
                                  className="crh-btn-secondary flex-1 py-1.5 px-2 text-[11px] justify-center min-w-0"
                                >
                                  Xem {o.total.toLocaleString('en-US')} SP
                                </button>
                                {canEdit && onHuntOccasion && (
                                  <button
                                    type="button"
                                    onClick={() => onHuntOccasion(o.id)}
                                    aria-label={`Săn thêm sản phẩm cho dịp ${o.label}`}
                                    className="crh-btn-secondary py-1.5 px-2.5 text-[11px] shrink-0"
                                  >
                                    <Compass className="w-3 h-3 text-coral-600" aria-hidden />
                                    Săn thêm
                                  </button>
                                )}
                              </>
                            ) : canEdit && onHuntOccasion ? (
                              <button
                                type="button"
                                onClick={() => onHuntOccasion(o.id)}
                                className={`${isUrgentEmpty ? 'crh-btn-coral-soft' : 'crh-btn-secondary'} w-full py-1.5 px-2.5 text-[11px] justify-center`}
                              >
                                <Compass className="w-3 h-3" aria-hidden />
                                Săn dịp này
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenOccasion?.(o.id)}
                                disabled={!onOpenOccasion}
                                className="crh-btn-secondary w-full py-1.5 px-2.5 text-[11px] justify-center"
                              >
                                Mở Kho SP
                              </button>
                            )}
                          </div>
                        </article>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })()}

          {/* 2. Smooth Multi-Series Interactive Chart (Dribbble Trends card) */}
          <section className="crh-card p-5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                <h2 className="text-sm font-bold text-[var(--crh-ink)] tracking-tight">
                  {resolvedChartMode === 'price' && insights.hasOwnStore
                    ? 'So sánh giá theo nhóm (CTY vs Đối thủ)'
                    : isDistributionChart
                      ? 'Phân bổ Giá & Tín hiệu R/TR'
                      : 'Xu hướng Thu thập & Tín hiệu'}
                </h2>
                {resolvedChartMode !== 'price' && (
                  <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-[var(--crh-ink-secondary)]">
                    {(['primary', 'secondary', 'tertiary'] as const).map((k) => (
                      <span key={k} className="inline-flex items-center gap-1.5">
                        <span
                          className={`w-2 h-2 ${
                            isDistributionChart
                              ? `rounded-sm ${seriesFill[k]}`
                              : `rounded-full border-2 bg-[var(--crh-surface)] ${seriesRing[k]}`
                          }`}
                        />
                        {chartLegend[k]}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="inline-flex items-center gap-0.5 rounded-xl bg-[var(--crh-surface-subtle)] p-0.5 text-[11px]">
                {priceBandSeries.length >= 6 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChartWindow('distribution');
                      setHoveredIdx(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      resolvedChartMode === 'distribution'
                        ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] shadow-xs'
                        : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]'
                    }`}
                  >
                    Dải giá
                  </button>
                )}
                {(['14d', '30d'] as const).map((win) => (
                  <button
                    key={win}
                    type="button"
                    onClick={() => {
                      setChartWindow(win);
                      setHoveredIdx(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      resolvedChartMode === win
                        ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] shadow-xs'
                        : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]'
                    }`}
                  >
                    {win.toUpperCase()}
                  </button>
                ))}
                {insights.hasOwnStore && (
                  <button
                    type="button"
                    onClick={() => setChartWindow('price')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                      resolvedChartMode === 'price'
                        ? 'bg-[var(--crh-surface)] text-coral-600 shadow-xs'
                        : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]'
                    }`}
                  >
                    So giá CTY
                  </button>
                )}
              </div>
            </div>

            {resolvedChartMode === 'price' && insights.hasOwnStore ? (
              <GroupPriceChart groups={insights.groups} colorOf={colorOf} currency={currency} />
            ) : (
              <div className="relative pt-8">
                {/* Floating Tooltip dynamically tracking the active crosshair */}
                {activePoint && (
                  <div
                    className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 transition-all duration-150"
                    style={{ left: `${tooltipClampedLeft}%` }}
                  >
                    <div className="inline-flex items-center gap-3 px-3 py-1.5 rounded-xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-crh-pill text-[11px] font-mono tabular-nums whitespace-nowrap">
                      <span className="text-[var(--crh-ink-muted)] font-semibold">{activePoint.tooltipTitle}</span>
                      {(['primary', 'secondary', 'tertiary'] as const).map((k) => (
                        <span key={k} className="inline-flex items-center gap-1 text-[var(--crh-ink)] font-bold">
                          <span className={`w-1.5 h-3 rounded-full ${seriesFill[k]}`} />
                          {activePoint[k].toLocaleString('en-US')}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="w-full overflow-hidden">
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    className="w-full h-[192px] select-none"
                    role="img"
                    aria-label="Biểu đồ phân tích sản phẩm, tín hiệu R/TR và quảng cáo"
                  >
                    <defs>
                      <linearGradient id="crhCoralAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#e24d2e" stopOpacity="0.14" />
                        <stop offset="100%" stopColor="#e24d2e" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {/* Faint horizontal gridlines & right-aligned Y ticks */}
                    {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                      const val = Math.round(niceMax * ratio);
                      const y = yAt(val);
                      return (
                        <g key={ratio}>
                          <line
                            x1={padL}
                            x2={chartW - padR}
                            y1={y}
                            y2={y}
                            stroke="var(--crh-border)"
                            strokeWidth="1"
                          />
                          <text
                            x={chartW - padR + 8}
                            y={y + 3}
                            className="fill-[var(--crh-ink-muted)] font-mono text-[10px]"
                          >
                            {formatCompact(val)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Distribution: one bar per price band; R/TR and Win & Trend drawn inside it from the base. */}
                    {isDistributionChart &&
                      activeSeries.map((d, i) => {
                        const bandW = plotW / Math.max(1, activeSeries.length);
                        const w = Math.min(44, bandW * 0.62);
                        const x = xAt(i) - w / 2;
                        const base = padT + plotH;
                        const bar = (v: number, cls: string, inset = 0) =>
                          v > 0 ? (
                            <rect
                              x={x + inset}
                              y={yAt(v)}
                              width={w - inset * 2}
                              height={Math.max(2, base - yAt(v))}
                              rx={Math.min(4, (w - inset * 2) / 2)}
                              className={cls}
                            />
                          ) : null;
                        const active = i === activePointIdx;
                        return (
                          <g key={`bar-${d.key}`}>
                            {bar(d.primary, active ? 'fill-slate-300' : 'fill-slate-200')}
                            {bar(d.secondary, 'fill-cerulean-500')}
                            {bar(d.tertiary, 'fill-coral-500', Math.min(4, w / 6))}
                          </g>
                        );
                      })}

                    {/* Subtle warm coral vertical wash under primary curve */}
                    {!isDistributionChart && primaryArea && <path d={primaryArea} fill="url(#crhCoralAreaGrad)" />}

                    {/* Series 3: Tertiary (Neutral Slate) */}
                    {!isDistributionChart && tertiaryCurve && (
                      <path
                        d={tertiaryCurve}
                        fill="none"
                        stroke="#aeb5be"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                    )}
                    {/* Series 2: Secondary (Cerulean Blue) */}
                    {!isDistributionChart && secondaryCurve && (
                      <path
                        d={secondaryCurve}
                        fill="none"
                        stroke="#4a85c5"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                    )}
                    {/* Series 1: Primary (Signal Coral) */}
                    {!isDistributionChart && primaryCurve && (
                      <path
                        d={primaryCurve}
                        fill="none"
                        stroke="#e24d2e"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Vertical dashed crosshair & coral pill on X-axis */}
                    {activePoint && !isDistributionChart && (
                      <g>
                        <line
                          x1={xAt(activePointIdx)}
                          x2={xAt(activePointIdx)}
                          y1={padT}
                          y2={padT + plotH}
                          stroke="#e24d2e"
                          strokeOpacity="0.45"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                        />
                        <circle
                          cx={xAt(activePointIdx)}
                          cy={yAt(activePoint.tertiary)}
                          r="3.2"
                          fill="var(--crh-surface)"
                          stroke="#aeb5be"
                          strokeWidth="2"
                        />
                        <circle
                          cx={xAt(activePointIdx)}
                          cy={yAt(activePoint.secondary)}
                          r="3.6"
                          fill="var(--crh-surface)"
                          stroke="#4a85c5"
                          strokeWidth="2"
                        />
                        <circle
                          cx={xAt(activePointIdx)}
                          cy={yAt(activePoint.primary)}
                          r="4.2"
                          fill="var(--crh-surface)"
                          stroke="#e24d2e"
                          strokeWidth="2.2"
                        />
                        <rect
                          x={Math.max(padL, Math.min(chartW - padR - 36, xAt(activePointIdx) - 18))}
                          y={padT + plotH + 7}
                          width="36"
                          height="18"
                          rx="9"
                          fill="#e24d2e"
                        />
                        <text
                          x={Math.max(padL + 18, Math.min(chartW - padR - 18, xAt(activePointIdx)))}
                          y={padT + plotH + 19}
                          textAnchor="middle"
                          className="fill-white font-mono text-[9.5px] font-bold"
                        >
                          {activePoint.dayNum}
                        </text>
                      </g>
                    )}

                    {/* X-axis clean labels (never clipped on edges) & interactive hit bands */}
                    {activeSeries.map((d, i) => {
                      const step = isDistributionChart ? 2 : Math.max(1, Math.floor(activeSeries.length / 6));
                      const isNearActive = Math.abs(xAt(i) - xAt(activePointIdx)) < 30;
                      const showLabel =
                        !isNearActive &&
                        (i === 0 || i === activeSeries.length - 1 || i % step === 0);
                      const bandW = plotW / Math.max(1, activeSeries.length);
                      const anchor = i === 0 ? 'start' : i === activeSeries.length - 1 ? 'end' : 'middle';
                      return (
                        <g key={d.key}>
                          {showLabel && (
                            <text
                              x={xAt(i)}
                              y={padT + plotH + 19}
                              textAnchor={anchor}
                              className="fill-[var(--crh-ink-muted)] font-mono text-[10px]"
                            >
                              {d.shortDate}
                            </text>
                          )}
                          <rect
                            x={Math.max(0, xAt(i) - bandW / 2)}
                            y={padT}
                            width={bandW}
                            height={plotH + 24}
                            fill="transparent"
                            className="cursor-pointer"
                            onMouseEnter={() => setHoveredIdx(i)}
                            onClick={() => setHoveredIdx(i)}
                          />
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>
            )}
          </section>

          {/* 3. Physical Folder-Tabbed Intelligence Table (Dribbble floating white folder tab on studio canvas) */}
          <section data-tour="overview-signals-table" className="space-y-0">
            {/* Folder Tab Row sitting directly on the #ECEEF2 studio canvas */}
            <div className="flex flex-col 2xl:flex-row 2xl:items-end 2xl:justify-between gap-2 px-1">
              <div className="flex items-end gap-1 min-w-0 flex-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {(
                  [
                    ['signals', `Tín hiệu R/TR (${fallbackTopEntries.length})`],
                    ['week', `Lên hạng 7d (${weeklyMoves.length})`],
                    ['new', `Sản phẩm mới 7d (${insights.newProducts.length})`],
                    ['changes', `Biến động giá (${insights.changes.length})`],
                    ['converge', `Cùng tung (${weekly.convergence.length})`],
                    ['niches', `Ngách đang soi (${activeNichesList.length})`],
                  ] as const
                ).map(([id, label]) => {
                  const active = tableTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setTableTab(id);
                        setExpandedRowId(null);
                      }}
                      className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-t-[16px] text-xs whitespace-nowrap transition-colors ${
                        active
                          ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] font-bold border-t border-x border-[var(--crh-border)] relative z-10 -mb-px'
                          : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)] font-medium pb-2.5'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <div className="pb-1.5 sm:mb-1.5 sm:pb-0 mr-1 flex items-center justify-end gap-3 shrink-0">
                <button
                  type="button"
                  onClick={downloadDigest}
                  title="Tải bản tin tuần (Markdown): ra mắt, vào/tăng hạng R/TR, đổi giá, đối thủ cùng tung, dịp sắp tới"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] whitespace-nowrap"
                >
                  <Download className="w-3 h-3" aria-hidden />
                  Bản tin tuần
                </button>
                <button
                  type="button"
                  onClick={() => openRadar()}
                  className="text-[11px] font-semibold text-coral-600 hover:underline whitespace-nowrap"
                >
                  Mở Radar →
                </button>
              </div>
            </div>

            {/* White Table Card seamlessly fused beneath active folder tab */}
            <div
              className={`crh-card overflow-hidden ${
                tableTab === 'signals' ? 'rounded-tl-none' : ''
              }`}
            >
              {tableTab === 'converge' ? (
                <div className="overflow-x-auto">
                  {weekly.convergence.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--crh-ink-muted)]">
                      Chưa có dịp, người nhận hay loại sản phẩm nào được từ 2 đối thủ cùng tung trong 30 ngày.
                      {weekly.storesWithLaunchDates < 2 && <> Hiện mới có {weekly.storesWithLaunchDates} đối thủ có ngày ra mắt.</>}
                    </div>
                  ) : (
                    <table className="w-full min-w-[560px] text-xs text-left table-fixed">
                      <thead className="border-b border-[var(--crh-border)] text-[10px] font-mono uppercase tracking-wider text-[var(--crh-ink-muted)]">
                        <tr>
                          <th className="w-[180px] px-4 py-3 font-semibold">Khía cạnh</th>
                          <th className="w-[64px] px-2 py-3 text-right font-semibold">Store</th>
                          <th className="w-[64px] px-2 py-3 text-right font-semibold">SP</th>
                          <th className="px-3 py-3 font-semibold">Mới nhất</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--crh-border)]">
                        {weekly.convergence.slice(0, 12).map((c) => (
                          <tr
                            key={`${c.facet}:${c.key}`}
                            onClick={() => (c.facet === 'occasion' && onOpenOccasion ? onOpenOccasion(c.key as OccasionId) : onOpenProduct(c.products[0]))}
                            className="cursor-pointer hover:bg-[var(--crh-surface-tonal)] transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-semibold text-[var(--crh-ink)] truncate">{c.label}</div>
                              <div className="text-[10px] text-[var(--crh-ink-muted)]">
                                {c.facet === 'occasion' ? 'Dịp' : c.facet === 'recipient' ? 'Người nhận' : 'Loại SP'}
                              </div>
                            </td>
                            <td className="px-2 py-3 text-right font-mono font-semibold tabular-nums text-[var(--crh-ink)]" title={c.stores.join(', ')}>
                              {c.stores.length}
                            </td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums text-[var(--crh-ink-secondary)]">{c.launches}</td>
                            <td className="px-3 py-3 truncate text-[var(--crh-ink-secondary)]" title={c.products[0]?.title}>
                              {c.products[0]?.title}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : tableTab === 'niches' ? (
                <div className="overflow-x-auto">
                  {activeNichesList.length === 0 ? (
                    <div className="p-8 text-center text-xs text-[var(--crh-ink-muted)]">
                      Chưa có ngách phân loại. Bấm <strong>Săn Ngách</strong> để bắt đầu.
                    </div>
                  ) : (
                    <table className="w-full min-w-[560px] text-xs text-left table-fixed">
                      <thead className="border-b border-[var(--crh-border)] text-[10px] font-mono uppercase tracking-wider text-[var(--crh-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Ngách</th>
                          <th className="w-[68px] px-2 py-3 text-right font-semibold">Store</th>
                          <th className="w-[86px] px-2 py-3 text-right font-semibold">Sản phẩm</th>
                          <th className="w-[96px] px-2 py-3 text-right font-semibold">Giá TB</th>
                          <th className="w-[138px] px-2 py-3 text-right font-semibold">Win / Trend</th>
                          <th className="w-[44px] pr-4 py-3 text-right font-semibold" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--crh-border)]">
                        {activeNichesList.slice(0, 10).map((n) => (
                          <tr
                            key={n.niche}
                            onClick={() => openRadar({ niche: n.niche })}
                            className="cursor-pointer hover:bg-[var(--crh-surface-tonal)] transition-colors"
                          >
                            <td className="px-4 py-3 font-semibold text-[var(--crh-ink)] truncate">{n.niche}</td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums text-[var(--crh-ink-secondary)]">
                              {n.storeCount}
                            </td>
                            <td className="px-2 py-3 text-right font-mono font-semibold tabular-nums text-[var(--crh-ink)]">
                              {n.productCount.toLocaleString('en-US')}
                            </td>
                            <td className="px-2 py-3 text-right font-mono tabular-nums text-[var(--crh-ink-secondary)]">
                              {n.avgPrice != null ? `${formatMoney(n.avgPrice, currency)} ${currency}` : '—'}
                            </td>
                            <td className="px-2 py-3 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                                  {n.winningCount} W
                                </span>
                                <span className="px-1.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                                  {n.earlyTrendCount} TR
                                </span>
                              </span>
                            </td>
                            <td className="pr-4 py-3 text-right text-coral-600 font-semibold">
                              <ArrowUpRight className="w-3.5 h-3.5 inline" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div className="w-full overflow-x-auto">
                  {/* Fixed columns total ~450px: below ~640px the table scrolls instead of crushing the product column. */}
                  <table className="w-full min-w-[640px] text-xs text-left table-fixed">
                    <thead className="border-b border-[var(--crh-border)] text-[10px] font-mono uppercase tracking-wider text-[var(--crh-ink-muted)]">
                      <tr>
                        <th className="w-[70px] pl-4 pr-2 py-3 font-semibold">Ngày</th>
                        <th className="px-2.5 py-3 font-semibold">Sản phẩm</th>
                        <th className="w-[88px] px-2 py-3 font-semibold">Ngách</th>
                        <th className="w-[78px] px-2 py-3 text-right font-semibold">Giá</th>
                        <th className="w-[96px] px-2 py-3 font-semibold">R / TR</th>
                        <th className="w-[82px] px-2 py-3 font-semibold">Tín hiệu</th>
                        <th className="w-[36px] pl-1 pr-3 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--crh-border)]">
                      {tableTab === 'signals' &&
                        fallbackTopEntries.map((entry) =>
                          renderExpandableProductRow({
                            product: entry.product,
                            storeName: entry.storeName,
                            niche: entry.niche,
                            signal: entry.metrics.signal,
                            rCurrent: entry.metrics.rCurrent,
                            trCurrent: entry.metrics.trCurrent,
                            rDelta7d: entry.metrics.rDelta7d,
                            dateLabel: entry.product.updatedAt
                              ? new Date(entry.product.updatedAt).toLocaleDateString('vi-VN', {
                                  day: '2-digit',
                                  month: '2-digit',
                                })
                              : '—',
                          })
                        )}

                      {tableTab === 'week' &&
                        (weeklyMoves.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-xs text-[var(--crh-ink-muted)]">
                              Chưa có sản phẩm đối thủ vào hoặc tăng ít nhất 3 bậc trong R/TR 7 ngày qua.
                              {trackingSinceLabel && <> Đang theo dõi từ {trackingSinceLabel}.</>}
                            </td>
                          </tr>
                        ) : (
                          weeklyMoves.slice(0, 10).map((m) => {
                            const found = nicheRadar.entries.find((e) => e.product.id === m.product.id);
                            return renderExpandableProductRow({
                              product: m.product,
                              storeName: m.storeName,
                              niche: found?.niche || m.product.niche || 'Chung',
                              signal: found?.metrics.signal || RankSignalType.UNTRACKED,
                              rCurrent: found?.metrics.rCurrent ?? null,
                              trCurrent: found?.metrics.trCurrent ?? null,
                              rDelta7d: found?.metrics.rDelta7d ?? null,
                              dateLabel: m.from === null ? `Vào ${m.field === 'salesRank' ? 'R' : 'TR'}` : `↑${m.from - m.to}`,
                            });
                          })
                        ))}

                      {tableTab === 'new' &&
                        (insights.newProducts.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-xs text-[var(--crh-ink-muted)]">
                              Chưa có sản phẩm đối thủ ra mắt trong 7 ngày (theo ngày đăng trên store).
                              {weekly.storesWithLaunchDates === 0 ? (
                                <> Chưa store nào có ngày đăng — crawl lại store để lấy.</>
                              ) : (
                                trackingSinceLabel && <> Đang theo dõi từ {trackingSinceLabel}.</>
                              )}
                            </td>
                          </tr>
                        ) : (
                          insights.newProducts.slice(0, 10).map((p) => {
                            const found = nicheRadar.entries.find((e) => e.product.id === p.id);
                            return renderExpandableProductRow({
                              product: p,
                              storeName: found?.storeName || p.storeName || '—',
                              niche: found?.niche || p.niche || 'Chung',
                              signal: found?.metrics.signal || RankSignalType.UNTRACKED,
                              rCurrent: found?.metrics.rCurrent ?? p.salesRank ?? null,
                              trCurrent: found?.metrics.trCurrent ?? p.trendingRank ?? null,
                              rDelta7d: found?.metrics.rDelta7d ?? null,
                              dateLabel: p.sourcePublishedAt || p.createdAt
                                ? new Date((p.sourcePublishedAt || p.createdAt)!).toLocaleDateString('vi-VN', {
                                    day: '2-digit',
                                    month: '2-digit',
                                  })
                                : 'Mới',
                            });
                          })
                        ))}

                      {tableTab === 'changes' &&
                        (insights.changes.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="px-4 py-8 text-center text-xs text-[var(--crh-ink-muted)]">
                              Chưa có thay đổi giá trong 7 ngày.
                              {trackingSinceLabel && <> Đang theo dõi từ {trackingSinceLabel}.</>}
                            </td>
                          </tr>
                        ) : (
                          insights.changes.slice(0, 10).map((c) => {
                            const found = nicheRadar.entries.find((e) => e.product.id === c.product.id);
                            return renderExpandableProductRow({
                              product: c.product,
                              storeName: c.storeName,
                              niche: found?.niche || c.product.niche || 'Chung',
                              signal: found?.metrics.signal || RankSignalType.UNTRACKED,
                              rCurrent: found?.metrics.rCurrent ?? c.product.salesRank ?? null,
                              trCurrent: found?.metrics.trCurrent ?? c.product.trendingRank ?? null,
                              rDelta7d: found?.metrics.rDelta7d ?? null,
                              dateLabel: new Date(c.at).toLocaleDateString('vi-VN', {
                                day: '2-digit',
                                month: '2-digit',
                              }),
                              priceChangePct: c.changePct,
                            });
                          })
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* RIGHT RAIL (~33%): 2 Stacked Tonal Bento Widgets (Dribbble Instagram + X.com pattern) */}
        <div className="xl:col-span-4 space-y-4 min-w-0">
          {/* Right Widget 1: Radar Ngách & Phủ sóng */}
          <section data-tour="overview-radar-card" className="crh-card-tonal p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2 className="text-sm font-bold text-[var(--crh-ink)] tracking-tight">Radar Ngách</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowQuickCrawl((v) => !v)}
                  aria-expanded={showQuickCrawl}
                  title="Crawl nhanh URL sản phẩm hoặc store"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                    showQuickCrawl
                      ? 'bg-coral-500 text-white'
                      : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface)]'
                  }`}
                >
                  <Zap className="w-3 h-3 text-coral-500" />
                  Crawl URL
                </button>
                <button
                  type="button"
                  onClick={openHunter}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-coral-500 hover:bg-coral-600 text-white text-[11px] font-semibold shadow-xs transition-colors"
                >
                  <Plus className="w-3 h-3" /> Săn ngách
                </button>
              </div>
            </div>

            {/* Nested Crisp White Mini-KPI Card 1 */}
            <div className="rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-xs px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--crh-ink-muted)]">Ngách &amp; Store theo dõi</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-xl font-extrabold tabular-nums text-[var(--crh-ink)]">
                  {activeNichesList.length}
                </span>
                <span className="font-mono text-xs font-semibold text-[var(--crh-ink-muted)] tabular-nums">
                  {competitorStoreCount} store
                </span>
              </div>
            </div>

            {/* Nested Crisp White Mini-KPI Card 2 with Semantic 3-Segment Donut Ring */}
            <div className="rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-xs px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-medium text-[var(--crh-ink-muted)]">Sản phẩm có R/TR</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-xl font-extrabold tabular-nums text-[var(--crh-ink)]">
                    {nicheRadar.totals.trackedProducts.toLocaleString('en-US')}
                  </span>
                  <span className="font-mono text-xs font-semibold text-[var(--crh-ink-muted)] tabular-nums">
                    {trackedSharePct}% catalog
                  </span>
                </div>
              </div>
              <ThreeSegmentDonut
                winning={nicheRadar.totals.winning}
                earlyTrend={nicheRadar.totals.earlyTrend}
                evergreen={nicheRadar.totals.evergreen}
                tracked={nicheRadar.totals.trackedProducts}
              />
            </div>

            {/* Key-Value Breakdown Rows */}
            <dl className="px-1 pt-1 space-y-2 text-xs">
              {[
                { label: 'Sản phẩm Win', value: nicheRadar.totals.winning, signal: RankSignalType.WINNING, dot: 'bg-emerald-500' },
                { label: 'Trend Creative', value: nicheRadar.totals.earlyTrend, signal: RankSignalType.EARLY_TREND, dot: 'bg-coral-500' },
                { label: 'Bán ổn định (Evergreen)', value: nicheRadar.totals.evergreen, signal: RankSignalType.EVERGREEN, dot: 'bg-cerulean-500' },
                { label: 'Đang theo dõi', value: nicheRadar.totals.watchlist, signal: RankSignalType.WATCHLIST, dot: 'bg-slate-400' },
              ].map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => openRadar({ signal: row.signal, niche: 'ALL' })}
                  className="w-full flex items-center justify-between py-0.5 text-left hover:text-coral-600 transition-colors"
                >
                  <dt className="inline-flex items-center gap-2 text-[var(--crh-ink-secondary)] font-medium">
                    <span className={`w-1.5 h-1.5 rounded-full ${row.dot}`} aria-hidden />
                    {row.label}
                  </dt>
                  <dd className="font-mono font-bold tabular-nums text-[var(--crh-ink)]">
                    {row.value.toLocaleString('en-US')}
                  </dd>
                </button>
              ))}
            </dl>

            {/* Top Products 4-Thumbnail Strip (eager load above the fold) */}
            {topVisualProducts.length > 0 && (
              <div className="pt-2.5 border-t border-[var(--crh-border)] space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-xs font-bold text-[var(--crh-ink)]">Sản phẩm nổi bật</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('products')}
                    className="text-[11px] font-medium text-[var(--crh-ink-muted)] hover:text-coral-600"
                  >
                    Tất cả →
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {topVisualProducts.map((entry) => (
                    <button
                      key={entry.product.id}
                      type="button"
                      onClick={() => onOpenProduct(entry.product)}
                      title={entry.product.title}
                      className="group text-left space-y-1"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-xs">
                        <img
                          src={entry.product.imageUrl}
                          alt={entry.product.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      </div>
                      <div className="font-mono text-[9.5px] font-semibold text-[var(--crh-ink-muted)] truncate text-center">
                        {entry.metrics.trCurrent != null
                          ? `TR#${entry.metrics.trCurrent}`
                          : entry.metrics.rCurrent != null
                            ? `R#${entry.metrics.rCurrent}`
                            : entry.product.salePrice != null
                              ? `$${formatMoney(entry.product.salePrice, entry.product.currency)}`
                              : entry.product.market}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Right Widget 2: Xung nhịp Crawl & Ads (7D Capsule Bar Chart with subtle pill tracks) */}
          <section className="crh-card-tonal p-4 space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-sm font-bold text-[var(--crh-ink)] tracking-tight">Xung nhịp Crawl &amp; Ads</h2>
              <span className="font-mono text-[11px] font-semibold text-[var(--crh-ink-muted)]">7D</span>
            </div>

            <div className="rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-xs px-4 py-3">
              <div className="text-[11px] font-medium text-[var(--crh-ink-muted)]">Quảng cáo đối thủ đã lưu</div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="font-mono text-xl font-extrabold tabular-nums text-[var(--crh-ink)]">
                  {ads.length.toLocaleString('en-US')}
                </span>
                <span className="font-mono text-xs font-semibold text-[var(--crh-ink-muted)] tabular-nums">
                  {ads.length > 0 ? `${longRunningAdsCount} ≥14 ngày` : '—'}
                </span>
              </div>
            </div>

            {/* 7-Day Capsule Bar Chart with subtle full-height background tracks */}
            <div className="px-2 pt-2 pb-1">
              <div className="grid grid-cols-7 gap-2.5 items-end h-24">
                {pulse7d.map((d, idx) => {
                  const total = d.jobsCount;
                  // Zero is an empty track; any activity is at least visible, scaled to the busiest day.
                  const heightPct = total === 0 ? 0 : Math.max(10, Math.round((total / maxPulse7d) * 100));
                  const isToday = idx === pulse7d.length - 1;
                  return (
                    <div
                      key={d.key}
                      title={`${d.shortDate}: ${d.jobsCount} job crawl · ${d.productsCount} SP thu thập · ${d.adsCount} Ads`}
                      className="flex flex-col items-center gap-1.5 h-full justify-end"
                    >
                      <div className="w-4 flex-1 rounded-full bg-[var(--crh-surface-subtle)] flex items-end overflow-hidden p-[2px]">
                        <div
                          className="w-full rounded-full transition-[height] duration-300 bg-cerulean-500"
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          isToday ? 'font-bold text-coral-600' : 'text-[var(--crh-ink-muted)]'
                        }`}
                      >
                        {d.dayNum}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom 3 Compact Telemetry Rows */}
            <dl className="px-1 pt-2 border-t border-[var(--crh-border)] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-[var(--crh-ink-secondary)]">SP mới (7 ngày)</dt>
                <dd className="font-mono font-bold tabular-nums text-[var(--crh-ink)] flex items-center gap-1.5">
                  <span>{insights.newProducts.length.toLocaleString('en-US')}</span>
                  {insights.newProducts.length > 0 && (
                    <span className="text-[10px] text-emerald-600 font-semibold">+7d</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--crh-ink-secondary)]">Biến động giá (7d)</dt>
                <dd className="font-mono font-bold tabular-nums text-[var(--crh-ink)] flex items-center gap-1">
                  {insights.changes.length > 0 ? (
                    <span className="inline-flex items-center gap-2 text-[11px]">
                      <span className="inline-flex items-center gap-0.5" title="Giảm giá">
                        <TrendingDown className="w-3 h-3 text-[var(--crh-ink-muted)]" />
                        {insights.changes.filter((c) => c.changePct < 0).length}
                      </span>
                      <span className="inline-flex items-center gap-0.5" title="Tăng giá">
                        <TrendingUp className="w-3 h-3 text-[var(--crh-ink-muted)]" />
                        {insights.changes.filter((c) => c.changePct > 0).length}
                      </span>
                    </span>
                  ) : (
                    <span>0</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[var(--crh-ink-secondary)]">Tiến trình Crawl</dt>
                <dd className="font-mono font-bold tabular-nums">
                  <button
                    type="button"
                    onClick={() => onNavigate('jobs')}
                    className="text-cerulean-600 hover:text-coral-600 transition-colors"
                  >
                    {(jobTotals?.total ?? jobs.length).toLocaleString('en-US')} job →
                  </button>
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
