'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Ad,
  Experiment,
  NICHE_PRESETS,
  NicheDefinition,
  Product,
  RANK_SCOPE_LABELS,
  RANK_SIGNAL_META,
  RankScope,
  RankSignalType,
  Store,
} from '@crh/shared';
import { generateNicheResearchLinks } from '@crh/connectors';
import {
  buildNicheRadar,
  canonicalProductKey,
  classifyRankSignal,
  type NicheProductEntry,
} from '@crh/analysis';
import { ModalDialog } from './ui/Drawer';
import { NicheHunterDrawer } from './NicheHunterDrawer';
import {
  Award,
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Download,
  ExternalLink,
  Flame,
  FlaskConical,
  HelpCircle,
  Layers,
  Megaphone,
  Package,
  Pencil,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Sparkles,
  Store as StoreIcon,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
} from 'lucide-react';

export interface RankSnapshotPayload {
  observedAt?: string;
  daysAgo?: number;
  salesRank?: number | null;
  trendingRank?: number | null;
  rankScope?: string;
  rankSource?: string;
  notes?: string;
}

export interface NicheRadarLaunchIntent {
  nonce: number;
  openHunter?: boolean;
  signal?: string;
  niche?: string;
}

interface NicheRadarViewProps {
  workspaceId: string;
  workspaceName?: string;
  defaultMarket?: string;
  products: Product[];
  stores: Store[];
  ads: Ad[];
  experiments: Experiment[];
  customNiches?: NicheDefinition[];
  launchIntent?: NicheRadarLaunchIntent | null;
  onLaunchIntentConsumed?: () => void;
  onNicheIngested?: (result: {
    niche: NicheDefinition;
    createdStores: any[];
    enqueuedJobs: any[];
    savedAdsCount: number;
  }) => Promise<void>;
  onDeleteNiche?: (nicheId: string) => Promise<void>;
  onUpdateNiche?: (
    nicheId: string,
    updates: { name?: string; description?: string; keywords?: string[] }
  ) => Promise<NicheDefinition | null>;
  onRanksRefreshed?: () => Promise<void>;
  onRecordRankSnapshots: (productId: string, snapshots: RankSnapshotPayload[]) => Promise<Product | null>;
  onUpdateProductNiche?: (productId: string, niche: string) => Promise<Product | null>;
  onOpenProduct: (product: Product) => void;
  onSelectForProfitCalc: (product: Product) => void;
  onSelectForScoring: (product: Product) => void;
  onLaunchExperiment: (product: Product) => void;
  onNavigateTab: (tab: string) => void;
}

function formatPrice(amount: number | null | undefined, currency?: string) {
  if (amount == null || !Number.isFinite(amount)) return '—';
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((currency || '').toUpperCase());
  return `${zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2)} ${currency || ''}`.trim();
}

/**
 * Compact SVG sparkline for rank history (R14 -> R7 -> R3 -> R1 -> Current).
 * Y-axis is inverted so LOWER rank numbers (closer to #1) sit HIGHER on the chart.
 */
function RankSparkline({
  values,
  stroke,
  label,
}: {
  values: Array<number | null>;
  stroke: string;
  label: string;
}) {
  const indexed = values
    .map((v, i) => (v !== null ? { i, v } : null))
    .filter((x): x is { i: number; v: number } => x !== null);

  if (indexed.length < 2) {
    return (
      <div className="w-16 h-5 flex items-center justify-center text-[10px] font-mono text-slate-300" aria-label={`${label}: chưa đủ mốc`}>
        —
      </div>
    );
  }

  const width = 64;
  const height = 20;
  const pad = 2.5;
  const minRank = Math.min(...indexed.map((p) => p.v));
  const maxRank = Math.max(...indexed.map((p) => p.v));
  const span = Math.max(1, maxRank - minRank);
  const maxIdx = Math.max(1, values.length - 1);

  const coords = indexed.map((p) => {
    const x = pad + (p.i / maxIdx) * (width - pad * 2);
    // Lower rank number -> near top (pad); higher rank number -> near bottom (height - pad)
    const y = maxRank === minRank ? height / 2 : pad + ((p.v - minRank) / span) * (height - pad * 2);
    return { x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1]!;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible shrink-0" role="img" aria-label={label}>
      <polyline fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
      <circle cx={last.x} cy={last.y} r="2.2" fill={stroke} />
    </svg>
  );
}

function DeltaPill({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="text-[10px] font-mono text-slate-300">—</span>;
  if (delta === 0) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 font-mono text-[10px] font-bold tabular-nums">
        0
      </span>
    );
  }
  const improved = delta > 0;
  return (
    <span
      title={improved ? `Tăng ${delta} bậc (số rank giảm — tín hiệu tốt hơn)` : `Giảm ${Math.abs(delta)} bậc (số rank tăng)`}
      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded font-mono text-[10px] font-bold tabular-nums ${
        improved
          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
          : 'bg-rose-50 text-rose-700 border border-rose-200/80'
      }`}
    >
      {improved ? <TrendingUp className="w-2.5 h-2.5" aria-hidden /> : <TrendingDown className="w-2.5 h-2.5" aria-hidden />}
      {improved ? `+${delta}` : delta}
    </span>
  );
}

export function SignalBadge({ signal, compact = false }: { signal: RankSignalType; compact?: boolean }) {
  const meta = RANK_SIGNAL_META[signal] || RANK_SIGNAL_META.untracked;
  const styles: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200/90',
    amber: 'bg-amber-50 text-amber-800 border-amber-200/90',
    sky: 'bg-sky-50 text-sky-800 border-sky-200/90',
    slate: 'bg-slate-100 text-slate-600 border-slate-200/90',
  };
  const dot: Record<string, string> = {
    emerald: 'bg-emerald-500',
    amber: 'bg-amber-500',
    sky: 'bg-sky-500',
    slate: 'bg-slate-400',
  };
  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-bold whitespace-nowrap ${styles[meta.tone]}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot[meta.tone]}`} aria-hidden />
      {compact ? meta.shortLabel : meta.shortLabel}
    </span>
  );
}

function RankTimelineCell({
  prefix,
  r14,
  r7,
  r3,
  r1,
  current,
  delta7d,
  delta1d,
  stroke,
  threshold,
}: {
  prefix: 'R' | 'TR';
  r14: number | null;
  r7: number | null;
  r3: number | null;
  r1: number | null;
  current: number | null;
  delta7d: number | null;
  delta1d: number | null;
  stroke: string;
  threshold: number;
}) {
  const isStrong = current !== null && current <= threshold;
  const checkpoints = [
    { key: `${prefix}14`, val: r14 },
    { key: `${prefix}7`, val: r7 },
    { key: `${prefix}3`, val: r3 },
    { key: `${prefix}1`, val: r1 },
  ];

  return (
    <div className="space-y-1.5 min-w-[172px]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`font-mono text-sm font-extrabold tabular-nums ${
              current === null ? 'text-slate-300' : isStrong ? 'text-teal-700' : 'text-slate-800'
            }`}
          >
            {current !== null ? `#${current}` : '—'}
          </span>
          <DeltaPill delta={delta7d ?? delta1d} />
        </div>
        <RankSparkline
          values={[r14, r7, r3, r1, current]}
          stroke={stroke}
          label={`Biểu đồ ${prefix} 14 ngày`}
        />
      </div>

      <div className="grid grid-cols-4 gap-1 text-center">
        {checkpoints.map((cp) => (
          <div
            key={cp.key}
            className="rounded-md bg-slate-50 border border-slate-200/70 px-1 py-0.5 leading-tight"
          >
            <div className="text-[9px] font-mono font-semibold text-slate-400">{cp.key}</div>
            <div
              className={`font-mono text-[10px] font-bold tabular-nums ${
                cp.val !== null && cp.val <= threshold
                  ? 'text-teal-700'
                  : cp.val !== null
                    ? 'text-slate-700'
                    : 'text-slate-300'
              }`}
            >
              {cp.val !== null ? `#${cp.val}` : '—'}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const RANK_SOURCE_OPTIONS = [
  { value: 'manual', label: 'Nhập thủ công (Researcher)' },
  { value: 'shopify_best_selling', label: 'Shopify Best-Selling' },
  { value: 'shophunter', label: 'ShopHunter / Koala' },
  { value: 'kalodata', label: 'Kalodata / FastMoss' },
  { value: 'tiktok_creative', label: 'TikTok Creative Center' },
  { value: 'google_trends', label: 'Google Trends / Sheet nội bộ' },
];

export function NicheRadarView({
  workspaceId,
  workspaceName,
  defaultMarket = 'US',
  products,
  stores,
  ads,
  experiments,
  customNiches = [],
  launchIntent,
  onLaunchIntentConsumed,
  onNicheIngested,
  onDeleteNiche,
  onUpdateNiche,
  onRanksRefreshed,
  onRecordRankSnapshots,
  onUpdateProductNiche,
  onOpenProduct,
  onSelectForProfitCalc,
  onSelectForScoring,
  onLaunchExperiment,
  onNavigateTab,
}: NicheRadarViewProps) {
  const [hunterOpen, setHunterOpen] = useState(false);
  const [hunterInitialNiche, setHunterInitialNiche] = useState<NicheDefinition | null>(null);
  const [selectedNiche, setSelectedNiche] = useState<string>('ALL');
  const [selectedGroup, setSelectedGroup] = useState<string>('ALL');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('ALL');
  const [selectedSignal, setSelectedSignal] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [strictKeywordMatch, setStrictKeywordMatch] = useState(false);
  const [refreshingRanks, setRefreshingRanks] = useState(false);
  const [rankPulseNote, setRankPulseNote] = useState<string>('');
  const [rankPulseTone, setRankPulseTone] = useState<'ok' | 'warn' | 'error'>('ok');
  const [sortBy, setSortBy] = useState<
    'priority' | 'tr_best' | 'r_best' | 'r_surge_7d' | 'tr_surge_7d' | 'r_surge_14d' | 'ads_desc' | 'ads_longest'
  >('priority');
  const [page, setPage] = useState<number>(1);
  const [topRankThreshold, setTopRankThreshold] = useState<number>(50);
  const [topTrendingThreshold, setTopTrendingThreshold] = useState<number>(50);
  const [showGuide, setShowGuide] = useState(false);
  const PAGE_SIZE = 30;

  useEffect(() => {
    if (!launchIntent) return;
    if (launchIntent.openHunter) {
      setHunterInitialNiche(null);
      setHunterOpen(true);
    }
    if (launchIntent.signal) {
      setSelectedSignal(launchIntent.signal);
      setPage(1);
    }
    if (launchIntent.niche) {
      setSelectedNiche(launchIntent.niche);
      setSelectedGroup('ALL');
      setSelectedStoreId('ALL');
      setPage(1);
    }
    onLaunchIntentConsumed?.();
  }, [launchIntent, onLaunchIntentConsumed]);

  // Dual-Rank Snapshot Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'matrix' | 'single'>('matrix');
  const [modalProductId, setModalProductId] = useState<string>('');
  const [modalNiche, setModalNiche] = useState<string>('');
  const [modalScope, setModalScope] = useState<string>(RankScope.SHOP);
  const [modalSource, setModalSource] = useState<string>('manual');
  const [modalNotes, setModalNotes] = useState<string>('');
  const [matrixValues, setMatrixValues] = useState({
    r14: '',
    r7: '',
    r3: '',
    r1: '',
    r0: '',
    tr14: '',
    tr7: '',
    tr3: '',
    tr1: '',
    tr0: '',
  });
  const [singleValues, setSingleValues] = useState({
    daysAgo: '0',
    r: '',
    tr: '',
  });
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState('');

  // Edit Custom Niche Keywords Modal state
  const [editNicheObj, setEditNicheObj] = useState<NicheDefinition | null>(null);
  const [editNicheName, setEditNicheName] = useState('');
  const [editNicheKeywords, setEditNicheKeywords] = useState('');
  const [editNicheDesc, setEditNicheDesc] = useState('');
  const [editNicheError, setEditNicheError] = useState('');
  const [savingNicheEdit, setSavingNicheEdit] = useState(false);
  const [initialModalNiche, setInitialModalNiche] = useState('');

  // Linked Ads Quick-Inspect Modal state
  const [adsModalEntry, setAdsModalEntry] = useState<NicheProductEntry | null>(null);

  const radar = useMemo(
    () =>
      buildNicheRadar(products, stores, ads, experiments, {
        thresholds: { topRankThreshold, topTrendingThreshold },
        customNiches,
      }),
    [products, stores, ads, experiments, topRankThreshold, topTrendingThreshold, customNiches]
  );

  const openHunter = (niche?: NicheDefinition | null) => {
    setHunterInitialNiche(niche || null);
    setHunterOpen(true);
  };

  const activeNicheSummary = useMemo(
    () => (selectedNiche === 'ALL' ? null : radar.niches.find((n) => n.niche === selectedNiche) || null),
    [radar.niches, selectedNiche]
  );

  // Scoped entries for the selected niche (used to compute quadrant counts & store breakdown)
  const nicheEntries = useMemo(
    () => (selectedNiche === 'ALL' ? radar.entries : radar.entries.filter((e) => e.niche === selectedNiche)),
    [radar.entries, selectedNiche]
  );

  const quadrantCounts = useMemo(() => {
    const counts = { winning: 0, early_trend: 0, evergreen: 0, watchlist: 0, untracked: 0 };
    for (const e of nicheEntries) {
      counts[e.metrics.signal]++;
    }
    return counts;
  }, [nicheEntries]);

  const storesInScope = useMemo(() => {
    if (activeNicheSummary) return activeNicheSummary.stores;
    const byStore = new Map<
      string,
      {
        storeId: string;
        storeName: string;
        domain: string;
        isOwnStore: boolean;
        productCount: number;
        winningCount: number;
        earlyTrendCount: number;
        evergreenCount: number;
        bestR: number | null;
        bestTR: number | null;
        adsCount: number;
      }
    >();
    for (const n of radar.niches) {
      for (const st of n.stores) {
        const prev = byStore.get(st.storeId);
        if (!prev) {
          byStore.set(st.storeId, { ...st });
        } else {
          prev.productCount += st.productCount;
          prev.winningCount += st.winningCount;
          prev.earlyTrendCount += st.earlyTrendCount;
          prev.evergreenCount += st.evergreenCount;
          prev.bestR =
            prev.bestR !== null && st.bestR !== null
              ? Math.min(prev.bestR, st.bestR)
              : prev.bestR ?? st.bestR;
          prev.bestTR =
            prev.bestTR !== null && st.bestTR !== null
              ? Math.min(prev.bestTR, st.bestTR)
              : prev.bestTR ?? st.bestTR;
          prev.adsCount = Math.max(prev.adsCount, st.adsCount);
        }
      }
    }
    return [...byStore.values()].sort(
      (a, b) =>
        b.winningCount - a.winningCount ||
        b.earlyTrendCount - a.earlyTrendCount ||
        (a.bestTR ?? Infinity) - (b.bestTR ?? Infinity) ||
        b.productCount - a.productCount
    );
  }, [activeNicheSummary, radar.niches]);

  const groupCountsInNiche = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of nicheEntries) {
      counts.set(e.productGroup, (counts.get(e.productGroup) || 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => (a[0] === 'Khác' ? 1 : b[0] === 'Khác' ? -1 : b[1] - a[1]))
      .slice(0, 12);
  }, [nicheEntries]);

  const handleRefreshRanks = async () => {
    setRefreshingRanks(true);
    setRankPulseNote('');
    setRankPulseTone('ok');
    try {
      const response = await fetch('/api/niches/refresh-ranks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          nicheName: selectedNiche === 'ALL' ? undefined : selectedNiche,
        }),
      });
      const res = await response.json().catch(() => null);
      if (!response.ok || !res?.success) {
        throw new Error(res?.error?.message || `Máy chủ trả về HTTP ${response.status}.`);
      }
      const d = res.data;
      const failedCount = d.storesFailed || 0;
      if (d.productsUpdated > 0) {
        const missingStores = Math.max(0, (d.storesRefreshed || 0) - (d.storesWithRanks || 0) - failedCount);
        const notes = [
          missingStores > 0 ? `${missingStores} store chưa mở public collection` : '',
          failedCount > 0 ? `${failedCount} store bị giới hạn/lỗi kết nối` : '',
        ].filter(Boolean);
        setRankPulseTone(failedCount > 0 ? 'warn' : 'ok');
        setRankPulseNote(
          `Đã chụp mốc mới cho ${d.productsUpdated} SP (${d.storesWithRanks ?? d.storesRefreshed}/${d.storesRefreshed} store có R/TR${notes.length ? `, ${notes.join(', ')}` : ''}) · R=${d.rCount} · TR=${d.trCount}.`
        );
        if (onRanksRefreshed) await onRanksRefreshed();
      } else {
        setRankPulseTone(failedCount > 0 ? 'warn' : 'ok');
        setRankPulseNote(
          failedCount > 0
            ? `Đã kiểm tra ${d.storesRefreshed} store — ${failedCount} store bị chặn/rate-limit, chưa chụp được mốc R/TR mới.`
            : `Đã kiểm tra ${d.storesRefreshed} store — chưa có sản phẩm mới khớp collection R/TR.`
        );
      }
    } catch (err) {
      setRankPulseTone('error');
      setRankPulseNote(err instanceof Error ? err.message : 'Lỗi chụp R/TR.');
    } finally {
      setRefreshingRanks(false);
    }
  };

  const strictMatchCount = useMemo(
    () => nicheEntries.filter((e) => e.matchesNicheKeywords).length,
    [nicheEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = nicheEntries.filter((entry) => {
      if (strictKeywordMatch && selectedNiche !== 'ALL' && !entry.matchesNicheKeywords) return false;
      if (selectedGroup !== 'ALL' && entry.productGroup !== selectedGroup) return false;
      if (selectedStoreId !== 'ALL') {
        const key = entry.product.storeId || `domain:${entry.storeDomain || entry.storeName}`;
        if (key !== selectedStoreId) return false;
      }
      if (selectedSignal !== 'ALL') {
        if (selectedSignal === 'other') {
          if (entry.metrics.signal !== RankSignalType.WATCHLIST && entry.metrics.signal !== RankSignalType.UNTRACKED) {
            return false;
          }
        } else if (entry.metrics.signal !== selectedSignal) {
          return false;
        }
      }
      if (q) {
        const hay = `${entry.product.title} ${entry.storeName} ${entry.storeDomain} ${entry.niche} ${entry.productGroup} ${entry.product.brand || ''} ${entry.product.category || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      switch (sortBy) {
        case 'tr_best':
          return (a.metrics.trCurrent ?? Infinity) - (b.metrics.trCurrent ?? Infinity) || (a.metrics.rCurrent ?? Infinity) - (b.metrics.rCurrent ?? Infinity);
        case 'r_best':
          return (a.metrics.rCurrent ?? Infinity) - (b.metrics.rCurrent ?? Infinity) || (a.metrics.trCurrent ?? Infinity) - (b.metrics.trCurrent ?? Infinity);
        case 'r_surge_7d':
          return (b.metrics.rDelta7d ?? -Infinity) - (a.metrics.rDelta7d ?? -Infinity);
        case 'tr_surge_7d':
          return (b.metrics.trDelta7d ?? -Infinity) - (a.metrics.trDelta7d ?? -Infinity);
        case 'r_surge_14d':
          return (b.metrics.rDelta14d ?? -Infinity) - (a.metrics.rDelta14d ?? -Infinity);
        case 'ads_desc':
          return b.linkedAdsCount + b.linkedExperimentsCount - (a.linkedAdsCount + a.linkedExperimentsCount);
        case 'ads_longest':
          return (b.maxAdActiveDays ?? -1) - (a.maxAdActiveDays ?? -1) || b.linkedAdsCount - a.linkedAdsCount;
        case 'priority':
        default:
          return 0; // already sorted by compareEntriesByPriority
      }
    });
    return sorted;
  }, [nicheEntries, strictKeywordMatch, selectedNiche, selectedGroup, selectedStoreId, selectedSignal, search, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredEntries.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageEntries = filteredEntries.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openRankModal = (entry?: NicheProductEntry) => {
    const target = entry || filteredEntries[0] || radar.entries[0];
    setModalError('');
    setModalMode('matrix');
    if (target) {
      const prefilledNiche = target.product.niche || target.niche;
      setModalProductId(target.product.id);
      setModalNiche(prefilledNiche);
      setInitialModalNiche(prefilledNiche);
      setModalScope(target.metrics.rankScope || RankScope.SHOP);
      const knownSource = RANK_SOURCE_OPTIONS.some((o) => o.value === target.metrics.rankSource);
      setModalSource(knownSource && target.metrics.rankSource ? target.metrics.rankSource : 'manual');
      setMatrixValues({
        r14: target.metrics.r14 != null ? String(target.metrics.r14) : '',
        r7: target.metrics.r7 != null ? String(target.metrics.r7) : '',
        r3: target.metrics.r3 != null ? String(target.metrics.r3) : '',
        r1: target.metrics.r1 != null ? String(target.metrics.r1) : '',
        r0: target.metrics.rCurrent != null ? String(target.metrics.rCurrent) : '',
        tr14: target.metrics.tr14 != null ? String(target.metrics.tr14) : '',
        tr7: target.metrics.tr7 != null ? String(target.metrics.tr7) : '',
        tr3: target.metrics.tr3 != null ? String(target.metrics.tr3) : '',
        tr1: target.metrics.tr1 != null ? String(target.metrics.tr1) : '',
        tr0: target.metrics.trCurrent != null ? String(target.metrics.trCurrent) : '',
      });
      setSingleValues({
        daysAgo: '0',
        r: target.metrics.rCurrent != null ? String(target.metrics.rCurrent) : '',
        tr: target.metrics.trCurrent != null ? String(target.metrics.trCurrent) : '',
      });
    } else {
      setModalProductId('');
      setModalNiche('');
    }
    setModalNotes('');
    setModalOpen(true);
  };

  const handleSelectModalProduct = (prodId: string) => {
    const found = radar.entries.find((e) => e.product.id === prodId);
    if (found) openRankModal(found);
    else setModalProductId(prodId);
  };

  const parseRankField = (v: string): number | null => {
    if (!v.trim()) return null;
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 1 ? n : null;
  };

  // Live preview of the signal classification while filling the modal
  const livePreview = useMemo(() => {
    if (modalMode === 'single') {
      const r = parseRankField(singleValues.r);
      const tr = parseRankField(singleValues.tr);
      return classifyRankSignal(
        { rCurrent: r, trCurrent: tr, rDelta3d: null, rDelta7d: null, trDelta7d: null },
        { topRankThreshold, topTrendingThreshold }
      );
    }
    const r0 = parseRankField(matrixValues.r0) ?? parseRankField(matrixValues.r1) ?? parseRankField(matrixValues.r3);
    const tr0 = parseRankField(matrixValues.tr0) ?? parseRankField(matrixValues.tr1) ?? parseRankField(matrixValues.tr3);
    const r3 = parseRankField(matrixValues.r3);
    const r7 = parseRankField(matrixValues.r7);
    const tr7 = parseRankField(matrixValues.tr7);
    return classifyRankSignal(
      {
        rCurrent: r0,
        trCurrent: tr0,
        rDelta3d: r0 != null && r3 != null ? r3 - r0 : null,
        rDelta7d: r0 != null && r7 != null ? r7 - r0 : null,
        trDelta7d: tr0 != null && tr7 != null ? tr7 - tr0 : null,
      },
      { topRankThreshold, topTrendingThreshold }
    );
  }, [modalMode, matrixValues, singleValues, topRankThreshold, topTrendingThreshold]);

  const handleSaveSnapshots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalProductId) {
      setModalError('Vui lòng chọn sản phẩm.');
      return;
    }
    setModalError('');
    setSaving(true);
    try {
      const snapshots: RankSnapshotPayload[] = [];
      if (modalMode === 'single') {
        const r = parseRankField(singleValues.r);
        const tr = parseRankField(singleValues.tr);
        if (r === null && tr === null) {
          setModalError('Cần nhập ít nhất Rank (R) hoặc Trending Rank (TR) ≥ 1.');
          setSaving(false);
          return;
        }
        snapshots.push({
          daysAgo: Number(singleValues.daysAgo) || 0,
          salesRank: r,
          trendingRank: tr,
          rankScope: modalScope,
          rankSource: modalSource,
          notes: modalNotes || `Ghi nhận Rank/TR (${singleValues.daysAgo === '0' ? 'hôm nay' : `${singleValues.daysAgo} ngày trước`})`,
        });
      } else {
        const points: Array<{ daysAgo: number; r: string; tr: string; label: string }> = [
          { daysAgo: 14, r: matrixValues.r14, tr: matrixValues.tr14, label: 'Mốc 14 ngày (R14/TR14)' },
          { daysAgo: 7, r: matrixValues.r7, tr: matrixValues.tr7, label: 'Mốc 7 ngày (R7/TR7)' },
          { daysAgo: 3, r: matrixValues.r3, tr: matrixValues.tr3, label: 'Mốc 3 ngày (R3/TR3)' },
          { daysAgo: 1, r: matrixValues.r1, tr: matrixValues.tr1, label: 'Hôm qua (R1/TR1)' },
          { daysAgo: 0, r: matrixValues.r0, tr: matrixValues.tr0, label: 'Hiện tại (R/TR)' },
        ];
        for (const pt of points) {
          const rVal = parseRankField(pt.r);
          const trVal = parseRankField(pt.tr);
          if (rVal !== null || trVal !== null) {
            snapshots.push({
              daysAgo: pt.daysAgo,
              salesRank: rVal,
              trendingRank: trVal,
              rankScope: modalScope,
              rankSource: modalSource,
              notes: modalNotes || pt.label,
            });
          }
        }
        if (snapshots.length === 0) {
          setModalError('Hãy nhập ít nhất 1 ô Rank (R) hoặc Trending Rank (TR) ≥ 1.');
          setSaving(false);
          return;
        }
      }

      await onRecordRankSnapshots(modalProductId, snapshots);
      // Only overwrite product.niche if the user explicitly edited the niche input in the modal
      if (onUpdateProductNiche && modalNiche.trim() && modalNiche.trim() !== initialModalNiche.trim()) {
        await onUpdateProductNiche(modalProductId, modalNiche.trim());
      }
      setModalOpen(false);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Không thể lưu lịch sử Rank/TR.');
    } finally {
      setSaving(false);
    }
  };

  const exportUrl = `/api/exports?type=niche_trends&workspaceId=${encodeURIComponent(workspaceId)}${
    selectedNiche !== 'ALL' ? `&niche=${encodeURIComponent(selectedNiche)}` : ''
  }&topR=${topRankThreshold}&topTR=${topTrendingThreshold}`;

  return (
    <div className="space-y-4">
      {/* Compact Obsidian Telemetry Command Header — keeps the leaderboard table above the fold */}
      <header className="crh-obsidian-banner px-5 py-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(20,184,166,0.22),_transparent_58%)]"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/30 text-[10px] font-mono font-semibold text-teal-300">
                <Radar className="w-3 h-3" aria-hidden />
                NICHE TREND RADAR · R &amp; TR
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                {radar.niches.length} ngách · {radar.totals.trackedProducts.toLocaleString('en-US')}/{radar.totals.products.toLocaleString('en-US')} SP có Rank/TR
              </span>
              <button
                type="button"
                onClick={() => setShowGuide((v) => !v)}
                aria-expanded={showGuide}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-300 hover:text-teal-200 underline decoration-teal-400/40"
              >
                <HelpCircle className="w-3 h-3" aria-hidden />
                Quy tắc đọc R &amp; TR
                {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
              Radar Xu hướng theo Ngách
            </h1>
            <p className="text-xs text-slate-300/90 leading-snug">
              So chiếu <strong className="text-white">Rank bán (R14→R1)</strong> &amp;{' '}
              <strong className="text-teal-300">Trending Rank (TR14→TR1)</strong> xuyên suốt store trong ngách —{' '}
              <span className="text-emerald-300 font-semibold">R &amp; TR càng thấp (#1 tốt nhất) ⇒ tín hiệu càng mạnh</span>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openHunter(null)}
              className="crh-btn-primary px-3.5 py-2 text-xs shadow-crh-glow"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden />
              Săn Ngách Mới
            </button>
            <button
              type="button"
              onClick={() => void handleRefreshRanks()}
              disabled={refreshingRanks || stores.length === 0}
              title="Chụp nhanh lại bảng Best-Sellers (R) & Trending (TR) hôm nay để tích lũy lịch sử 1→14 ngày"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-400/35 bg-teal-500/15 hover:bg-teal-500/25 disabled:opacity-40 text-xs font-semibold text-teal-200 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingRanks ? 'animate-spin' : ''}`} aria-hidden />
              {refreshingRanks ? 'Đang chụp...' : 'Chụp R/TR'}
            </button>
            <button
              type="button"
              onClick={() => openRankModal()}
              disabled={products.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/[0.15] disabled:opacity-40 text-xs font-semibold text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-teal-300" aria-hidden />
              Ghi tay R/TR
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-white transition-colors"
            >
              <Upload className="w-3.5 h-3.5 text-teal-300" aria-hidden />
              Nhập CSV
            </button>
            <a
              href={exportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-white/15 bg-white/[0.07] hover:bg-white/[0.13] text-xs font-semibold text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5 text-teal-300" aria-hidden />
              Xuất CSV
            </a>
          </div>
        </div>

        {/* Rank Pulse Status Banner */}
        {rankPulseNote && (
          <div
            role={rankPulseTone === 'error' ? 'alert' : 'status'}
            className={`relative z-10 mt-2.5 px-3 py-2 rounded-xl border text-[11px] font-medium flex items-center justify-between gap-2 ${
              rankPulseTone === 'error'
                ? 'bg-rose-500/20 border-rose-400/40 text-rose-100'
                : rankPulseTone === 'warn'
                  ? 'bg-amber-500/20 border-amber-400/40 text-amber-100'
                  : 'bg-teal-500/15 border-teal-400/30 text-teal-200'
            }`}
          >
            <span>{rankPulseNote}</span>
            <button type="button" onClick={() => setRankPulseNote('')} className="opacity-80 hover:opacity-100 font-bold px-1">
              ✕
            </button>
          </div>
        )}

        {/* Collapsible Methodology Guide */}
        {showGuide && (
          <div className="relative z-10 mt-3.5 pt-3.5 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 text-[11px] text-slate-300">
            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
              <div className="font-bold text-white">Rank bán (R · R14 / R7 / R3 / R1)</div>
              <p className="leading-relaxed">
                Phản ánh mức độ bán ra của sản phẩm so sánh trên toàn shop (doanh thu, số lượng bán, đánh giá).
                R1 là hôm qua, R3/R7/R14 là 3/7/14 ngày trước. <strong className="text-emerald-300">Số càng thấp càng tốt.</strong>
              </p>
            </div>
            <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1">
              <div className="font-bold text-teal-300">Trending Rank (TR · TR14 / TR7 / TR3 / TR1)</div>
              <p className="leading-relaxed">
                Phản ánh mức độ quan tâm đột biến hiện tại (lượt tìm kiếm, xem, tương tác, tốc độ tăng) — chưa tính tổng lượt bán tích lũy.
                Dùng để bắt sớm trend thị trường. <strong className="text-emerald-300">Số càng thấp càng tốt.</strong>
              </p>
            </div>
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 space-y-1">
              <div className="font-bold text-amber-300">TR thấp nhưng R còn cao ≠ SP Win</div>
              <p className="leading-relaxed text-amber-100/90">
                Chưa được tính là sản phẩm bán được hay Win — chỉ mới là xu hướng <strong className="text-white">Design / Creative / Mẫu mã</strong> đang được thị trường quan tâm. Cần theo dõi R có giảm (tăng bậc) theo sau không.
              </p>
            </div>
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/25 space-y-1">
              <div className="font-bold text-emerald-300">TR thấp + R thấp ⇒ Sản phẩm Win</div>
              <p className="leading-relaxed text-emerald-100/90">
                Vừa có lực quan tâm mạnh (TR thấp) vừa chứng minh chuyển đổi bán ra tốt trên shop (R thấp hoặc đang bứt tốc nhanh vào Top R). Ưu tiên đánh giá lợi nhuận &amp; test ads.
              </p>
            </div>
          </div>
        )}
      </header>

      {/* Niche Selector Strip (Theo ngách) */}
      <section aria-label="Chọn ngách phân tích" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-teal-600" aria-hidden />
            Chọn Ngách (Niche)
          </h2>
          <div className="flex items-center gap-2 text-[11px] text-slate-500">
            <label htmlFor="threshold-r-select" className="font-semibold text-slate-600">
              Ngưỡng Top R:
            </label>
            <select
              id="threshold-r-select"
              value={topRankThreshold}
              onChange={(e) => setTopRankThreshold(Number(e.target.value))}
              className="crh-select py-1 px-2 text-[11px] font-mono"
            >
              {[10, 20, 30, 50, 100, 200].map((n) => (
                <option key={n} value={n}>
                  ≤ #{n}
                </option>
              ))}
            </select>
            <label htmlFor="threshold-tr-select" className="font-semibold text-slate-600">
              Top TR:
            </label>
            <select
              id="threshold-tr-select"
              value={topTrendingThreshold}
              onChange={(e) => setTopTrendingThreshold(Number(e.target.value))}
              className="crh-select py-1 px-2 text-[11px] font-mono"
            >
              {[10, 20, 30, 50, 100, 200].map((n) => (
                <option key={n} value={n}>
                  ≤ #{n}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => {
              setSelectedNiche('ALL');
              setSelectedGroup('ALL');
              setSelectedStoreId('ALL');
              setPage(1);
            }}
            className={`shrink-0 text-left px-3.5 py-2 rounded-xl border transition-[background-color,border-color,box-shadow] ${
              selectedNiche === 'ALL'
                ? 'bg-obsidian-900 text-white border-teal-400/50 shadow-sm'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-2.5">
              <span className="text-xs font-extrabold whitespace-nowrap">Tất cả ngách</span>
              <span
                className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  selectedNiche === 'ALL' ? 'bg-teal-500/25 text-teal-200' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {radar.totals.products}
              </span>
            </div>
            <div className={`mt-1 flex items-center gap-1.5 font-mono text-[10px] whitespace-nowrap ${selectedNiche === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
              <span className="text-emerald-500 font-bold">{radar.totals.winning} Win</span>
              <span>·</span>
              <span className="text-amber-500 font-bold">{radar.totals.earlyTrend} Trend</span>
              <span>·</span>
              <span>{radar.totals.stores} store</span>
            </div>
          </button>

          {radar.niches.map((n) => {
            const active = selectedNiche === n.niche;
            const customObj = n.customNicheId ? customNiches.find((cn) => cn.id === n.customNicheId) : undefined;
            return (
              <div
                key={n.niche}
                className={`group relative shrink-0 rounded-xl border transition-[background-color,border-color,box-shadow] flex items-stretch ${
                  active
                    ? 'bg-teal-700 text-white border-teal-600 shadow-sm'
                    : 'bg-white text-slate-800 border-slate-200 hover:border-teal-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedNiche(active ? 'ALL' : n.niche);
                    setSelectedGroup('ALL');
                    setSelectedStoreId('ALL');
                    setPage(1);
                  }}
                  className="text-left px-3.5 py-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold whitespace-nowrap inline-flex items-center gap-1.5">
                      {n.isCustom && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${active ? 'bg-teal-200' : 'bg-teal-500'}`}
                          title="Ngách tự tạo"
                          aria-hidden
                        />
                      )}
                      {n.niche}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {n.productCount}
                    </span>
                  </div>
                  <div className={`mt-1 flex items-center gap-1.5 font-mono text-[10px] whitespace-nowrap ${active ? 'text-teal-100' : 'text-slate-500'}`}>
                    <span className={active ? 'text-emerald-200 font-bold' : 'text-emerald-700 font-bold'}>
                      {n.winningCount} Win
                    </span>
                    <span>·</span>
                    <span className={active ? 'text-amber-200 font-bold' : 'text-amber-700 font-bold'}>
                      {n.earlyTrendCount} Trend
                    </span>
                    <span>·</span>
                    <span>{n.storeCount} store</span>
                    {n.adsCount > 0 && (
                      <>
                        <span>·</span>
                        <span>{n.adsCount} ads</span>
                      </>
                    )}
                  </div>
                </button>
                {customObj && onDeleteNiche && (
                  <button
                    type="button"
                    aria-label={`Xóa ngách ${n.niche}`}
                    title="Xóa ngách tự tạo"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!window.confirm(`Xóa ngách "${n.niche}"? (Sản phẩm đã crawl vẫn được giữ nguyên)`)) return;
                      if (selectedNiche === n.niche) setSelectedNiche('ALL');
                      void onDeleteNiche(customObj.id);
                    }}
                    className={`px-1.5 flex items-center justify-center rounded-r-xl transition-opacity opacity-0 group-hover:opacity-100 focus:opacity-100 ${
                      active ? 'hover:bg-white/15 text-teal-100' : 'hover:bg-rose-50 text-slate-400 hover:text-rose-600'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Active Niche Intelligence Context Bar (Price range + External Research Launchpad + Hunt More CTA) */}
        {activeNicheSummary && (() => {
          const customObj = activeNicheSummary.customNicheId
            ? customNiches.find((cn) => cn.id === activeNicheSummary.customNicheId) || null
            : null;
          const queryTerm = activeNicheSummary.keywords?.[0] || activeNicheSummary.niche;
          const extLinks = generateNicheResearchLinks(queryTerm, defaultMarket).slice(0, 5);
          const dominantCur =
            nicheEntries.find((e) => e.product.currency)?.product.currency || 'USD';
          return (
            <div className="px-4 py-2.5 rounded-xl bg-white border border-teal-200/80 flex flex-wrap items-center justify-between gap-2.5 text-[11px] shadow-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-extrabold text-slate-900">{activeNicheSummary.niche}</span>
                {activeNicheSummary.avgPrice != null && (
                  <span className="font-mono text-slate-600">
                    Giá TB: <strong className="text-slate-900">{formatPrice(activeNicheSummary.avgPrice, dominantCur)}</strong>
                    {activeNicheSummary.minPrice != null && activeNicheSummary.maxPrice != null && (
                      <span className="text-slate-400">
                        {' '}({formatPrice(activeNicheSummary.minPrice)}–{formatPrice(activeNicheSummary.maxPrice)})
                      </span>
                    )}
                  </span>
                )}
                {activeNicheSummary.keywords && activeNicheSummary.keywords.length > 0 && (
                  <span className="text-slate-500 hidden xl:inline">
                    Từ khóa: <span className="font-mono text-slate-700">{activeNicheSummary.keywords.slice(0, 4).join(', ')}</span>
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {extLinks.map((lnk) => (
                  <a
                    key={lnk.id}
                    href={lnk.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-50 hover:bg-teal-50 border border-slate-200/80 hover:border-teal-300 text-[10px] font-semibold text-slate-700 hover:text-teal-800 transition-colors"
                  >
                    {lnk.label} <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
                  </a>
                ))}
                {customObj && onUpdateNiche && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditNicheObj(customObj);
                      setEditNicheName(customObj.name);
                      setEditNicheKeywords((customObj.keywords || []).join(', '));
                      setEditNicheDesc(customObj.description || '');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 text-slate-700 hover:text-teal-800 text-[10px] font-bold transition-colors"
                  >
                    <Pencil className="w-2.5 h-2.5" /> Sửa từ khóa
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    openHunter(
                      customObj || {
                        id: 'temp',
                        workspaceId,
                        name: activeNicheSummary.niche,
                        keywords: [activeNicheSummary.niche],
                        targetMarkets: [defaultMarket],
                      }
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-obsidian-900 hover:bg-slate-800 text-teal-300 text-[10px] font-bold transition-colors"
                >
                  <Compass className="w-3 h-3" /> Săn thêm đối thủ
                </button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Compact 4-Quadrant Signal KPI Filter Cards */}
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            key: RankSignalType.WINNING,
            title: 'Sản phẩm Win',
            count: quadrantCounts.winning,
            desc: `TR ≤ #${topTrendingThreshold} & R ≤ #${topRankThreshold}`,
            bar: 'from-emerald-500 to-teal-400',
            iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
            icon: Flame,
          },
          {
            key: RankSignalType.EARLY_TREND,
            title: 'Trend Creative',
            count: quadrantCounts.early_trend,
            desc: `TR ≤ #${topTrendingThreshold}, chưa Win`,
            bar: 'from-amber-500 to-orange-400',
            iconBg: 'bg-amber-50 text-amber-700 border-amber-200/80',
            icon: Sparkles,
          },
          {
            key: RankSignalType.EVERGREEN,
            title: 'Bán ổn định (R↓)',
            count: quadrantCounts.evergreen,
            desc: `R ≤ #${topRankThreshold} bền vững`,
            bar: 'from-sky-500 to-blue-400',
            iconBg: 'bg-sky-50 text-sky-700 border-sky-200/80',
            icon: Target,
          },
          {
            key: 'other',
            title: 'Theo dõi / Chưa Rank',
            count: quadrantCounts.watchlist + quadrantCounts.untracked,
            desc: `${quadrantCounts.watchlist} theo dõi · ${quadrantCounts.untracked} chưa R/TR`,
            bar: 'from-slate-400 to-slate-300',
            iconBg: 'bg-slate-100 text-slate-600 border-slate-200/80',
            icon: Package,
          },
        ].map((card) => {
          const Icon = card.icon;
          const active = selectedSignal === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => {
                setSelectedSignal(active ? 'ALL' : card.key);
                setPage(1);
              }}
              aria-pressed={active}
              className={`crh-card-interactive relative overflow-hidden p-3.5 text-left flex flex-col justify-between transition-all ${
                active ? 'ring-2 ring-teal-500 border-teal-500' : ''
              }`}
            >
              <div aria-hidden className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${card.bar}`} />
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-600 truncate">{card.title}</dt>
                <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${card.iconBg}`}>
                  <Icon className="w-3.5 h-3.5" aria-hidden />
                </div>
              </div>
              <div className="mt-1.5 flex items-baseline justify-between gap-2">
                <dd className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">{card.count}</dd>
                <dd className="text-[10px] text-slate-500 truncate">{card.desc}</dd>
              </div>
            </button>
          );
        })}
      </dl>

      {/* Search, Sort, Store Filter & Dual-Rank Leaderboard Table — immediately visible above the fold */}
      <section className="crh-card overflow-hidden">
        <div className="p-3.5 bg-slate-50/75 border-b border-slate-200 space-y-2.5">
          {/* Compact Inline Stores-in-Niche Ribbon */}
          {storesInScope.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1 inline-flex items-center gap-1">
                <StoreIcon className="w-3 h-3 text-teal-600" aria-hidden />
                Store:
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedStoreId('ALL');
                  setPage(1);
                }}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  selectedStoreId === 'ALL'
                    ? 'bg-obsidian-900 text-teal-300'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Tất cả ({storesInScope.length})
              </button>
              {storesInScope.slice(0, 10).map((st) => {
                const isSelected = selectedStoreId === st.storeId;
                return (
                  <button
                    key={st.storeId}
                    type="button"
                    onClick={() => {
                      setSelectedStoreId(isSelected ? 'ALL' : st.storeId);
                      setPage(1);
                    }}
                    aria-pressed={isSelected}
                    className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                      isSelected
                        ? 'bg-teal-600 border-teal-600 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300'
                    }`}
                  >
                    <span>{st.storeName}</span>
                    {st.isOwnStore && (
                      <span className={`px-1 rounded text-[9px] font-bold ${isSelected ? 'bg-white/25 text-white' : 'bg-teal-100 text-teal-800'}`}>
                        CTY
                      </span>
                    )}
                    <span className={`font-mono text-[10px] ${isSelected ? 'text-teal-100' : 'text-slate-400'}`}>
                      {st.productCount}
                    </span>
                    {st.earlyTrendCount > 0 && (
                      <span className={`font-mono text-[10px] font-bold ${isSelected ? 'text-amber-200' : 'text-amber-600'}`}>
                        · {st.earlyTrendCount} TR
                      </span>
                    )}
                    {st.bestR !== null && (
                      <span className={`font-mono text-[10px] font-bold ${isSelected ? 'text-white' : 'text-teal-700'}`}>
                        R#{st.bestR}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" aria-hidden />
              <input
                type="text"
                aria-label="Tìm sản phẩm, store hoặc ngách"
                placeholder="Tìm sản phẩm, thương hiệu, store trong ngách..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="crh-input pl-9 pr-3 py-2 w-full text-xs bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedNiche !== 'ALL' && activeNicheSummary?.keywords && activeNicheSummary.keywords.length > 0 && (
                <button
                  type="button"
                  aria-pressed={strictKeywordMatch}
                  onClick={() => {
                    setStrictKeywordMatch((v) => !v);
                    setPage(1);
                  }}
                  title="Lọc chỉ giữ các sản phẩm mà tên/danh mục khớp trực tiếp từ khóa ngách (loại bỏ SP tạp hóa ngoài ngách trên store đa ngành)"
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    strictKeywordMatch
                      ? 'bg-teal-600 text-white border-teal-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-teal-300'
                  }`}
                >
                  <span>Khớp chặt từ khóa</span>
                  <span
                    className={`font-mono text-[10px] px-1.5 py-0.5 rounded-full ${
                      strictKeywordMatch ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {strictMatchCount}/{nicheEntries.length}
                  </span>
                </button>
              )}

              <select
                aria-label="Lọc theo phân loại tín hiệu"
                value={selectedSignal}
                onChange={(e) => {
                  setSelectedSignal(e.target.value);
                  setPage(1);
                }}
                className="crh-select py-2 px-3 text-xs bg-white"
              >
                <option value="ALL">Mọi tín hiệu ({nicheEntries.length})</option>
                <option value={RankSignalType.WINNING}>Sản phẩm Win ({quadrantCounts.winning})</option>
                <option value={RankSignalType.EARLY_TREND}>Trend Design/Creative ({quadrantCounts.early_trend})</option>
                <option value={RankSignalType.EVERGREEN}>Bán ổn định ({quadrantCounts.evergreen})</option>
                <option value={RankSignalType.WATCHLIST}>Đang theo dõi ({quadrantCounts.watchlist})</option>
                <option value={RankSignalType.UNTRACKED}>Chưa có Rank ({quadrantCounts.untracked})</option>
              </select>

              <select
                aria-label="Sắp xếp bảng xếp hạng ngách"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as any);
                  setPage(1);
                }}
                className="crh-select py-2 px-3 text-xs bg-white"
              >
                <option value="priority">Ưu tiên: Win → Trend → Evergreen</option>
                <option value="tr_best">Trending Rank (TR thấp nhất)</option>
                <option value="r_best">Rank bán (R thấp nhất)</option>
                <option value="r_surge_7d">Tăng bậc R mạnh nhất (7 ngày)</option>
                <option value="tr_surge_7d">Tăng bậc TR mạnh nhất (7 ngày)</option>
                <option value="r_surge_14d">Tăng bậc R mạnh nhất (14 ngày)</option>
                <option value="ads_longest">Ads chạy lâu nhất (Active Days)</option>
                <option value="ads_desc">Nhiều Ads &amp; Campaign nhất</option>
              </select>
            </div>
          </div>

          {/* Product Type (Base Item) Sub-filter inside selected Niche */}
          {groupCountsInNiche.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                Loại SP:
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedGroup('ALL');
                  setPage(1);
                }}
                className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                  selectedGroup === 'ALL'
                    ? 'bg-obsidian-900 text-teal-300'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                Tất cả ({nicheEntries.length.toLocaleString('en-US')})
              </button>
              {groupCountsInNiche.map(([grp, cnt]) => (
                <button
                  key={grp}
                  type="button"
                  onClick={() => {
                    setSelectedGroup(selectedGroup === grp ? 'ALL' : grp);
                    setPage(1);
                  }}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors ${
                    selectedGroup === grp
                      ? 'bg-teal-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {grp} <span className="font-mono opacity-80">{cnt.toLocaleString('en-US')}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {products.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-teal-50 border border-teal-200/80 text-teal-600 flex items-center justify-center">
              <Compass className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900">Bắt đầu nghiên cứu bất kỳ ngách nào bạn muốn</h3>
            <p className="text-xs text-slate-500 max-w-lg mx-auto leading-relaxed">
              Bấm <strong>Săn Ngách Mới</strong> để nhập từ khóa ngách bất kỳ (Mỹ phẩm, Gia dụng, Pickleball, Công nghệ, POD...) — hệ thống tự quét Meta Ad Library, kiểm tra Store đối thủ, hoặc nhập CSV từ ShopHunter / Kalodata / FastMoss / Keepa.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button type="button" onClick={() => openHunter(null)} className="crh-btn-primary px-4 py-2 text-xs">
                <Compass className="w-3.5 h-3.5" /> Săn Ngách Mới ngay
              </button>
              <button type="button" onClick={() => onNavigateTab('reports')} className="crh-btn-secondary px-4 py-2 text-xs">
                <Upload className="w-3.5 h-3.5" /> Nhập CSV (6 Preset Tool)
              </button>
            </div>
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 text-center space-y-2.5">
            <p className="text-sm font-bold text-slate-800">
              {activeNicheSummary && activeNicheSummary.productCount === 0
                ? `Ngách "${activeNicheSummary.niche}" chưa có sản phẩm nào được crawl`
                : 'Không có sản phẩm nào khớp bộ lọc ngách / tín hiệu hiện tại'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {activeNicheSummary && activeNicheSummary.productCount === 0 && (
                <button
                  type="button"
                  onClick={() =>
                    openHunter(
                      customNiches.find((cn) => cn.id === activeNicheSummary.customNicheId) || {
                        id: 'temp',
                        workspaceId,
                        name: activeNicheSummary.niche,
                        keywords: [activeNicheSummary.niche],
                        targetMarkets: [defaultMarket],
                      }
                    )
                  }
                  className="crh-btn-primary px-3.5 py-1.5 text-xs"
                >
                  <Compass className="w-3.5 h-3.5" /> Săn Store &amp; Crawl cho ngách này
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedNiche('ALL');
                  setSelectedGroup('ALL');
                  setSelectedStoreId('ALL');
                  setSelectedSignal('ALL');
                  setSearch('');
                  setPage(1);
                }}
                className="crh-btn-secondary px-3.5 py-1.5 text-xs"
              >
                Đặt lại bộ lọc
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/90 text-slate-500 border-b border-slate-200/90">
                <tr>
                  <th className="px-3 py-3 font-bold uppercase tracking-wider text-[10px]">Sản phẩm &amp; Ngách</th>
                  <th className="px-2.5 py-3 font-bold uppercase tracking-wider text-[10px]">Tín hiệu R &amp; TR</th>
                  <th className="px-2.5 py-3 font-bold uppercase tracking-wider text-[10px]">Rank bán (R14 → Nay)</th>
                  <th className="px-2.5 py-3 font-bold uppercase tracking-wider text-[10px]">Trending (TR14 → Nay)</th>
                  <th className="px-2 py-3 font-bold uppercase tracking-wider text-[10px] text-center">Ads</th>
                  <th className="px-3 py-3 font-bold uppercase tracking-wider text-[10px] text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageEntries.map((entry) => {
                  const { product, metrics } = entry;
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/75 transition-colors align-top">
                      {/* Product + Store + Niche */}
                      <td className="px-3 py-3 min-w-[215px] max-w-[275px]">
                        <div className="flex items-start gap-2.5">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt=""
                              loading="lazy"
                              className="w-11 h-11 rounded-xl object-cover bg-slate-100 border border-slate-200/70 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-300 shrink-0">
                              <Package className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0 space-y-1">
                            <button
                              type="button"
                              onClick={() => onOpenProduct(product)}
                              className="text-left font-bold text-slate-900 hover:text-teal-700 line-clamp-2 leading-snug"
                            >
                              {product.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-1 text-[10px]">
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200/70 font-semibold whitespace-nowrap">
                                {entry.niche}
                              </span>
                              {entry.productGroup !== 'Khác' && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium whitespace-nowrap">
                                  {entry.productGroup}
                                </span>
                              )}
                              <span className="font-semibold text-slate-600 whitespace-nowrap">
                                {entry.storeName}
                              </span>
                              <span className="font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                                {formatPrice(product.salePrice, product.currency)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Signal Quadrant */}
                      <td className="px-2.5 py-3 max-w-[185px]">
                        <div className="space-y-1">
                          <SignalBadge signal={metrics.signal} />
                          <p className="text-[10px] text-slate-500 leading-relaxed line-clamp-2">
                            {metrics.signalReason}
                          </p>
                          {metrics.rankSource && (
                            <div className="text-[9px] font-mono text-slate-400">
                              {RANK_SCOPE_LABELS[metrics.rankScope] || metrics.rankScope} · {metrics.rankSource}
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Sales Rank R14 -> R7 -> R3 -> R1 -> Now */}
                      <td className="px-2.5 py-3">
                        <RankTimelineCell
                          prefix="R"
                          r14={metrics.r14}
                          r7={metrics.r7}
                          r3={metrics.r3}
                          r1={metrics.r1}
                          current={metrics.rCurrent}
                          delta7d={metrics.rDelta7d}
                          delta1d={metrics.rDelta1d}
                          stroke="#0d9488"
                          threshold={topRankThreshold}
                        />
                      </td>

                      {/* Trending Rank TR14 -> TR7 -> TR3 -> TR1 -> Now */}
                      <td className="px-2.5 py-3">
                        <RankTimelineCell
                          prefix="TR"
                          r14={metrics.tr14}
                          r7={metrics.tr7}
                          r3={metrics.tr3}
                          r1={metrics.tr1}
                          current={metrics.trCurrent}
                          delta7d={metrics.trDelta7d}
                          delta1d={metrics.trDelta1d}
                          stroke="#d97706"
                          threshold={topTrendingThreshold}
                        />
                      </td>

                      {/* Ads & Campaigns (clickable to inspect linked creatives directly) */}
                      <td className="px-2 py-3 text-center whitespace-nowrap">
                        <div className="inline-flex flex-col items-center gap-1 font-mono text-[11px]">
                          <button
                            type="button"
                            onClick={() => setAdsModalEntry(entry)}
                            disabled={entry.linkedAdsCount === 0 && entry.storeAdsCount === 0}
                            title={
                              entry.linkedAdsCount > 0
                                ? `Bấm xem ${entry.linkedAdsCount} mẫu Ads gắn trực tiếp với sản phẩm (${entry.activeAdsCount} đang chạy)`
                                : entry.storeAdsCount > 0
                                  ? `Bấm xem ${entry.storeAdsCount} mẫu Ads đang chạy của store ${entry.storeName}`
                                  : 'Chưa ghi nhận Ads'
                            }
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border font-bold transition-colors disabled:cursor-default ${
                              entry.linkedAdsCount > 0
                                ? 'bg-purple-50 hover:bg-purple-100 text-purple-800 border-purple-200/80 cursor-pointer'
                                : entry.storeAdsCount > 0
                                  ? 'bg-blue-50/70 hover:bg-blue-100 text-blue-700 border-blue-200/80 cursor-pointer'
                                  : 'bg-slate-50 text-slate-400 border-slate-200/70'
                            }`}
                          >
                            <Megaphone className="w-3 h-3" aria-hidden />
                            {entry.linkedAdsCount}
                          </button>
                          {entry.maxAdActiveDays != null && entry.maxAdActiveDays > 0 ? (
                            <button
                              type="button"
                              onClick={() => setAdsModalEntry(entry)}
                              title="Số ngày chạy liên tục dài nhất của mẫu Ads trỏ vào sản phẩm này — bấm để xem chi tiết"
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold transition-colors ${
                                entry.maxAdActiveDays >= 14
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80'
                                  : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200/80'
                              }`}
                            >
                              <Flame className="w-2.5 h-2.5" aria-hidden />
                              {entry.maxAdActiveDays}d
                            </button>
                          ) : entry.linkedExperimentsCount > 0 ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                              <FlaskConical className="w-3 h-3" aria-hidden />
                              {entry.linkedExperimentsCount}
                            </span>
                          ) : entry.storeAdsCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => setAdsModalEntry(entry)}
                              className="text-[9px] text-blue-600 hover:underline font-semibold"
                            >
                              +{entry.storeAdsCount} shop
                            </button>
                          ) : null}
                        </div>
                      </td>

                      {/* Quick Actions */}
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex flex-col items-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => openRankModal(entry)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-obsidian-900 hover:bg-slate-800 text-teal-300 text-[10px] font-bold transition-colors"
                          >
                            <Pencil className="w-3 h-3" aria-hidden />
                            Sửa R/TR
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              title="Tính Unit Economics"
                              aria-label={`Tính lợi nhuận cho ${product.title}`}
                              onClick={() => onSelectForProfitCalc(product)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 text-slate-600 hover:text-teal-700 transition-colors"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Chấm điểm cơ hội"
                              aria-label={`Chấm điểm cơ hội cho ${product.title}`}
                              onClick={() => onSelectForScoring(product)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-amber-50 hover:border-amber-300 text-slate-600 hover:text-amber-700 transition-colors"
                            >
                              <Award className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Tạo Campaign Test Ads"
                              aria-label={`Tạo thử nghiệm ads cho ${product.title}`}
                              onClick={() => onLaunchExperiment(product)}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-purple-50 hover:border-purple-300 text-slate-600 hover:text-purple-700 transition-colors"
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredEntries.length > PAGE_SIZE && (
              <div className="p-3.5 bg-slate-50/80 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
                <div>
                  Hiển thị{' '}
                  <strong className="font-mono text-slate-900">
                    {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredEntries.length)}
                  </strong>{' '}
                  trong <strong className="font-mono text-slate-900">{filteredEntries.length.toLocaleString('en-US')}</strong> sản phẩm
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="crh-btn-secondary px-2.5 py-1 text-xs"
                    aria-label="Trang trước"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Trước
                  </button>
                  <span className="font-mono text-xs font-bold text-slate-700 px-2 tabular-nums">
                    {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="crh-btn-secondary px-2.5 py-1 text-xs"
                    aria-label="Trang sau"
                  >
                    Sau <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Dual-Rank Snapshot Entry Modal */}
      <ModalDialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Ghi nhận Rank bán (R) & Trending Rank (TR)"
        description="Số càng thấp càng tốt (#1 là cao nhất). Hệ thống tự động phân loại Sản phẩm Win vs. Trend Design/Creative."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSaveSnapshots} className="space-y-4 text-xs">
          {/* Product & Niche Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="rank-modal-product" className="block font-semibold text-slate-700 mb-1">
                Sản phẩm *
              </label>
              <select
                id="rank-modal-product"
                required
                value={modalProductId}
                onChange={(e) => handleSelectModalProduct(e.target.value)}
                className="crh-select w-full"
              >
                <option value="">-- Chọn sản phẩm --</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rank-modal-niche" className="block font-semibold text-slate-700 mb-1">
                Ngách (Niche)
              </label>
              <input
                id="rank-modal-niche"
                list="crh-niche-presets"
                value={modalNiche}
                onChange={(e) => setModalNiche(e.target.value)}
                placeholder="VD: Mỹ phẩm & Làm đẹp"
                className="crh-input w-full"
              />
              <datalist id="crh-niche-presets">
                {customNiches.map((cn) => (
                  <option key={cn.id} value={cn.name} />
                ))}
                {NICHE_PRESETS.map((n) => (
                  <option key={n.id} value={n.label} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Entry Mode Switcher */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/80">
            <button
              type="button"
              onClick={() => setModalMode('matrix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                modalMode === 'matrix' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chuỗi mốc 14 – 7 – 3 – 1 ngày
            </button>
            <button
              type="button"
              onClick={() => setModalMode('single')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                modalMode === 'single' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ghi nhận 1 mốc đơn lẻ
            </button>
          </div>

          {modalMode === 'matrix' ? (
            <div className="space-y-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="text-[11px] text-slate-500">
                Nhập bất kỳ mốc nào bạn có (để trống nếu chưa có số). Ví dụ: R14=180 → R7=65 → R3=28 → R1=12.
              </div>
              <div className="space-y-2">
                <div className="text-[11px] font-bold text-teal-800">Rank bán ra trên shop (R) — thấp = bán tốt</div>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      ['r14', 'R14 (14d)'],
                      ['r7', 'R7 (7d)'],
                      ['r3', 'R3 (3d)'],
                      ['r1', 'R1 (Hôm qua)'],
                      ['r0', 'R (Hiện tại)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-1">{label}</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="—"
                        value={matrixValues[field]}
                        onChange={(e) => setMatrixValues({ ...matrixValues, [field]: e.target.value })}
                        className="crh-input w-full bg-white font-mono text-center px-2 py-1.5"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-200/70">
                <div className="text-[11px] font-bold text-amber-800">Trending Rank (TR) — thấp = quan tâm cao</div>
                <div className="grid grid-cols-5 gap-2">
                  {(
                    [
                      ['tr14', 'TR14 (14d)'],
                      ['tr7', 'TR7 (7d)'],
                      ['tr3', 'TR3 (3d)'],
                      ['tr1', 'TR1 (Hôm qua)'],
                      ['tr0', 'TR (Hiện tại)'],
                    ] as const
                  ).map(([field, label]) => (
                    <label key={field} className="block">
                      <span className="block text-[10px] font-semibold text-slate-500 mb-1">{label}</span>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="—"
                        value={matrixValues[field]}
                        onChange={(e) => setMatrixValues({ ...matrixValues, [field]: e.target.value })}
                        className="crh-input w-full bg-white font-mono text-center px-2 py-1.5"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <label className="block font-semibold text-slate-700">
                Mốc thời gian
                <select
                  value={singleValues.daysAgo}
                  onChange={(e) => setSingleValues({ ...singleValues, daysAgo: e.target.value })}
                  className="crh-select mt-1 w-full bg-white"
                >
                  <option value="0">Hôm nay (Hiện tại)</option>
                  <option value="1">Hôm qua (R1 / TR1)</option>
                  <option value="3">3 ngày trước (R3 / TR3)</option>
                  <option value="7">7 ngày trước (R7 / TR7)</option>
                  <option value="14">14 ngày trước (R14 / TR14)</option>
                </select>
              </label>
              <label className="block font-semibold text-slate-700">
                Rank bán (R ≥ 1)
                <input
                  type="number"
                  min={1}
                  step={1}
                  placeholder="VD: 15"
                  value={singleValues.r}
                  onChange={(e) => setSingleValues({ ...singleValues, r: e.target.value })}
                  className="crh-input mt-1 w-full bg-white font-mono"
                />
              </label>
              <label className="block font-semibold text-slate-700">
                Trending Rank (TR ≥ 1)
                <input
                  type="number"
                  min={1}
                  step={1}
                  placeholder="VD: 8"
                  value={singleValues.tr}
                  onChange={(e) => setSingleValues({ ...singleValues, tr: e.target.value })}
                  className="crh-input mt-1 w-full bg-white font-mono"
                />
              </label>
            </div>
          )}

          {/* Live Signal Classification Preview */}
          <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                Xem trước phân loại tín hiệu (Ngưỡng Top #{topRankThreshold} / #{topTrendingThreshold})
              </div>
              <p className="text-[11px] text-slate-200">{livePreview.reason}</p>
            </div>
            <SignalBadge signal={livePreview.signal} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block font-semibold text-slate-700">
              Phạm vi so sánh
              <select
                value={modalScope}
                onChange={(e) => setModalScope(e.target.value)}
                className="crh-select mt-1 w-full"
              >
                {Object.entries(RANK_SCOPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block font-semibold text-slate-700">
              Nguồn dữ liệu Rank/TR
              <select
                value={modalSource}
                onChange={(e) => setModalSource(e.target.value)}
                className="crh-select mt-1 w-full"
              >
                {RANK_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block font-semibold text-slate-700">
            Ghi chú (tuỳ chọn)
            <input
              type="text"
              value={modalNotes}
              onChange={(e) => setModalNotes(e.target.value)}
              placeholder="VD: Video TikTok mới viral 1.2M view, chưa thấy tăng R rõ rệt..."
              className="crh-input mt-1 w-full"
            />
          </label>

          {modalError && (
            <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {modalError}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setModalOpen(false)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={saving} className="crh-btn-primary px-4 py-2 text-xs">
              {saving ? 'Đang lưu...' : 'Lưu lịch sử Rank / TR'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Edit Custom Niche Keywords Modal */}
      <ModalDialog
        open={!!editNicheObj}
        onClose={() => setEditNicheObj(null)}
        title={`Sửa từ khóa Ngách · ${editNicheObj?.name || ''}`}
        description="Cập nhật tên và bộ từ khóa để chế độ Khớp chặt từ khóa và phân loại sản phẩm chính xác hơn."
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editNicheObj || !onUpdateNiche || !editNicheName.trim()) return;
            setEditNicheError('');
            setSavingNicheEdit(true);
            try {
              const kw = editNicheKeywords
                .split(/[,;\n]+/)
                .map((s) => s.trim())
                .filter(Boolean);
              const updated = await onUpdateNiche(editNicheObj.id, {
                name: editNicheName.trim(),
                description: editNicheDesc.trim(),
                keywords: kw.length ? kw : [editNicheName.trim()],
              });
              if (!updated) {
                setEditNicheError('Không thể cập nhật ngách. Vui lòng kiểm tra quyền và thử lại.');
                return;
              }
              if (selectedNiche === editNicheObj.name) {
                setSelectedNiche(updated.name);
              }
              setEditNicheObj(null);
            } catch (err) {
              setEditNicheError(err instanceof Error ? err.message : 'Lỗi kết nối khi lưu ngách.');
            } finally {
              setSavingNicheEdit(false);
            }
          }}
          className="space-y-4 text-xs"
        >
          <label className="block font-bold text-slate-800">
            Tên ngách *
            <input
              type="text"
              required
              value={editNicheName}
              onChange={(e) => setEditNicheName(e.target.value)}
              className="crh-input mt-1 w-full"
            />
          </label>
          <label className="block font-bold text-slate-800">
            Bộ từ khóa nhận diện (ngăn cách bằng dấu phẩy)
            <textarea
              rows={3}
              value={editNicheKeywords}
              onChange={(e) => setEditNicheKeywords(e.target.value)}
              placeholder="VD: retro console, handheld game, booster box, game stick..."
              className="crh-input mt-1 w-full font-mono text-[11px]"
            />
          </label>
          <label className="block font-bold text-slate-800">
            Ghi chú ngách (tuỳ chọn)
            <input
              type="text"
              value={editNicheDesc}
              onChange={(e) => setEditNicheDesc(e.target.value)}
              className="crh-input mt-1 w-full"
            />
          </label>
          {editNicheError && (
            <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
              {editNicheError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => {
                setEditNicheError('');
                setEditNicheObj(null);
              }}
              className="crh-btn-secondary px-4 py-2 text-xs"
            >
              Hủy
            </button>
            <button type="submit" disabled={savingNicheEdit} className="crh-btn-primary px-4 py-2 text-xs">
              {savingNicheEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Quick Linked Ads Viewer Modal */}
      <ModalDialog
        open={!!adsModalEntry}
        onClose={() => setAdsModalEntry(null)}
        title={`Quảng cáo liên kết · ${adsModalEntry?.product.title || ''}`}
        description={`Store: ${adsModalEntry?.storeName || ''} · Ngách: ${adsModalEntry?.niche || ''}`}
        maxWidthClass="max-w-2xl"
      >
        {adsModalEntry && (() => {
          const prodKey = canonicalProductKey(adsModalEntry.product.url);
          const directAds = ads.filter(
            (a) =>
              a.productId === adsModalEntry.product.id ||
              (prodKey && canonicalProductKey(a.landingUrl) === prodKey)
          );
          const directIds = new Set(directAds.map((a) => a.id));
          const storeOnlyAds = adsModalEntry.product.storeId
            ? ads.filter((a) => a.storeId === adsModalEntry.product.storeId && !directIds.has(a.id))
            : [];

          const renderAdList = (list: Ad[], badgeLabel: string) => (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden bg-white">
              {list.map((ad) => (
                <li key={ad.id} className="p-3.5 flex items-start justify-between gap-3 hover:bg-slate-50/70">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-slate-900 text-xs">{ad.advertiserName || adsModalEntry.storeName}</span>
                      <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200/70 text-[10px] font-semibold">
                        {badgeLabel}
                      </span>
                      {typeof ad.activeDays === 'number' && ad.activeDays > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-mono text-[10px] font-bold">
                          {ad.activeDays}d chạy
                        </span>
                      )}
                      {ad.cta && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                          {ad.cta}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-700 leading-snug line-clamp-3">
                      {ad.hookText || ad.headline || ad.adCopy || 'Mẫu quảng cáo đang chạy trên Meta'}
                    </p>
                    {ad.landingUrl && (
                      <a
                        href={ad.landingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block text-[10px] font-mono text-teal-700 hover:underline truncate max-w-md"
                      >
                        {ad.landingUrl}
                      </a>
                    )}
                  </div>
                  {ad.sourceUrl && (
                    <a
                      href={ad.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-[11px] font-semibold text-slate-700 hover:text-blue-800"
                    >
                      Meta Ad <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          );

          return (
            <div className="space-y-4 text-xs">
              {directAds.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold text-slate-800">
                    Ads trỏ thẳng vào sản phẩm này ({directAds.length})
                  </div>
                  {renderAdList(directAds, 'Trỏ đúng SP')}
                </div>
              )}
              {storeOnlyAds.length > 0 && (
                <div className="space-y-2">
                  <div className="font-bold text-slate-800">
                    Ads khác cùng store {adsModalEntry.storeName} ({storeOnlyAds.length})
                  </div>
                  {renderAdList(storeOnlyAds, 'Cùng Store')}
                </div>
              )}
              <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setAdsModalEntry(null);
                    onNavigateTab('ads');
                  }}
                  className="text-teal-700 hover:underline font-semibold"
                >
                  Mở toàn bộ Thư viện Quảng cáo →
                </button>
                <button type="button" onClick={() => setAdsModalEntry(null)} className="crh-btn-secondary px-4 py-1.5 text-xs">
                  Đóng
                </button>
              </div>
            </div>
          );
        })()}
      </ModalDialog>

      {/* Universal Niche Hunter Slide-Over Drawer */}
      <NicheHunterDrawer
        open={hunterOpen}
        onClose={() => setHunterOpen(false)}
        workspaceId={workspaceId}
        defaultMarket={defaultMarket}
        initialNiche={hunterInitialNiche}
        onIngested={async (res) => {
          if (onNicheIngested) await onNicheIngested(res);
          setSelectedNiche(res.niche.name);
          setSelectedStoreId('ALL');
          setSelectedGroup('ALL');
          setPage(1);
        }}
      />
    </div>
  );
}
