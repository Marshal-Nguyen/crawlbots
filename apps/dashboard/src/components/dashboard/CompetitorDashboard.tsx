'use client';

import React, { useMemo } from 'react';
import type { Ad, Experiment, NicheDefinition, Product, Store, Workspace } from '@crh/shared';
import { getMarketDisplay, RankSignalType } from '@crh/shared';
import {
  buildNicheRadar,
  clusterAdsByVelocity,
  detectProductTrendPlatform,
  isMultiPlatformTrendProduct,
  matchesSmartNicheSubject,
} from '@crh/analysis';
import {
  ArrowRight,
  TrendingDown,
  TrendingUp,
  Sparkles,
  Store as StoreIcon,
  Download,
  Radar,
  Package,
  Flame,
  Megaphone,
  Compass,
  Calculator,
  CheckCircle2,
  SlidersHorizontal,
} from 'lucide-react';
import { buildCompetitorInsights } from '../../lib/competitor-insights';
import { GroupPriceChart } from './GroupPriceChart';
import { QuickCrawlBar } from '../QuickCrawlBar';
import { SignalBadge, type RadarDataTab } from '../NicheRadarView';

// Validated categorical palette (dataviz validator: all checks pass on the light surface).
const COMPANY_COLOR = '#0d9488';
const COMPETITOR_COLORS = ['#eb6834', '#2a78d6', '#008300', '#e87ba4'];

interface Props {
  workspace?: Workspace | null;
  products: Product[];
  stores: Store[];
  ads?: Ad[];
  experiments?: Experiment[];
  customNiches?: NicheDefinition[];
  isAdmin?: boolean;
  onNavigate: (tab: string) => void;
  onOpenNicheHunter?: () => void;
  onOpenRadarFiltered?: (opts: { signal?: string; niche?: string; radarMode?: RadarDataTab }) => void;
  onOpenProduct: (product: Product) => void;
  onStoreCreated?: (store: Store) => void;
  onJobEnqueued?: (job: any) => void;
}

const pct = (v: number | null, signed = false) =>
  v == null ? '—' : `${signed && v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

const formatMoney = (amount: number, cur?: string) => {
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((cur || '').toUpperCase());
  return zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2);
};

export function CompetitorDashboard({
  workspace,
  products,
  stores,
  ads = [],
  experiments = [],
  customNiches = [],
  isAdmin = false,
  onNavigate,
  onOpenNicheHunter,
  onOpenRadarFiltered,
  onOpenProduct,
  onStoreCreated,
  onJobEnqueued,
}: Props) {
  const insights = useMemo(() => buildCompetitorInsights(products, stores), [products, stores]);
  const nicheRadar = useMemo(
    () => buildNicheRadar(products, stores, ads, experiments, { customNiches }),
    [products, stores, ads, experiments, customNiches]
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

  const colorOf = useMemo(() => {
    const competitors = [...stores]
      .filter((s) => !s.isOwnStore)
      .sort((a, b) => Date.parse(a.createdAt || '') - Date.parse(b.createdAt || ''));
    const map = new Map(competitors.map((s, i) => [s.id, COMPETITOR_COLORS[i % COMPETITOR_COLORS.length]]));
    return (id: string) => (id === 'own' ? COMPANY_COLOR : map.get(id) ?? '#94a3b8');
  }, [stores]);

  const singleCustomNiche = customNiches.length === 1 ? customNiches[0]! : null;
  const intelCustomNiche = useMemo(
    () => customNiches.find((c) => (c.trendIntel?.breakoutKeywords?.length || 0) > 0 || c.trendIntel) || singleCustomNiche,
    [customNiches, singleCustomNiche]
  );
  const trendHunterProducts = useMemo(
    () => products.filter((p) => isMultiPlatformTrendProduct(p)),
    [products]
  );
  const catalogProductsCount = Math.max(0, products.length - trendHunterProducts.length);
  const adClustersCount = useMemo(() => clusterAdsByVelocity(ads).length, [ads]);
  const topBreakoutKw = intelCustomNiche?.trendIntel?.breakoutKeywords?.[0] || null;

  const topSignals = useMemo(() => {
    const tracked = nicheRadar.entries.filter((e) => e.metrics.signal !== RankSignalType.UNTRACKED);
    if (!singleCustomNiche) return tracked.slice(0, 6);
    const onNiche = tracked.filter(
      (e) =>
        isMultiPlatformTrendProduct(e.product, e.metrics.rankSource) ||
        matchesSmartNicheSubject(e.product, singleCustomNiche.name, singleCustomNiche.keywords || [])
    );
    return (onNiche.length > 0 ? onNiche : tracked).slice(0, 6);
  }, [nicheRadar.entries, singleCustomNiche]);

  const { kpis } = insights;
  const openHunter = () => {
    if (onOpenNicheHunter) onOpenNicheHunter();
    else onNavigate('niche-radar');
  };
  const openRadar = (opts?: { signal?: string; niche?: string; radarMode?: RadarDataTab }) => {
    if (opts && onOpenRadarFiltered) onOpenRadarFiltered(opts);
    else onNavigate('niche-radar');
  };

  /* ──────────────────────────────────────────────────────────────────────────
   * EMPTY WORKSPACE: Clear 3-Step Onboarding Playbook
   * Answers immediately: What does this app do? What do I do Step 1 -> 2 -> 3?
   * ────────────────────────────────────────────────────────────────────────── */
  if (!stores.length && !customNiches.length) {
    return (
      <div className="space-y-6">
        <section className="crh-obsidian-banner p-7 sm:p-9">
          <img
            src="/images/cockpit-banner-bg.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-75 select-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14] via-[#070b14]/90 to-[#070b14]/45"
          />
          <div className="relative z-10 max-w-3xl space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/25 text-[11px] font-mono font-semibold text-teal-300">
              <Radar className="w-3.5 h-3.5" aria-hidden />
              {workspace ? `${workspace.name} · ${getMarketDisplay(workspace.targetMarket)}` : 'Workspace mới'}
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white leading-tight">
              Bắt đầu nghiên cứu thị trường trong 3 bước
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed max-w-2xl">
              Chọn bất kỳ ngách sản phẩm nào hoặc dán link store đối thủ. Hệ thống tự động thu thập sản phẩm,
              quét Meta Ads và tách rõ <strong className="text-emerald-300">Sản phẩm đang Win</strong> với{' '}
              <strong className="text-amber-300">Trend Creative mới lên</strong>.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={openHunter}
                className="crh-btn-primary px-5 py-2.5 text-sm shadow-crh-glow"
              >
                <Compass className="w-4 h-4" aria-hidden />
                Bước 1: Săn Ngách &amp; Đối thủ mới
                <ArrowRight className="w-4 h-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white transition"
              >
                <Download className="w-3.5 h-3.5 text-teal-300" aria-hidden />
                Hoặc nhập file CSV từ tool ngoài
              </button>
            </div>
          </div>
        </section>

        {/* Visual 3-Step Guide */}
        <section aria-label="Quy trình 3 bước" className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="crh-card p-5 border-teal-500/40 ring-1 ring-teal-500/15 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-600 text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 1 · Bắt đầu tại đây
                </span>
                <Compass className="w-4 h-4 text-teal-600" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Chọn Ngách &amp; Gom Store đối thủ</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Gõ tên bất kỳ ngách nào (VD: <em>pet gifts, skincare, retro game box</em>) để tự động tìm đối thủ từ Meta Ads / web, hoặc dán trực tiếp link store bạn đã biết.
              </p>
            </div>
            <button
              type="button"
              onClick={openHunter}
              className="crh-btn-primary w-full py-2 text-xs justify-center"
            >
              Mở công cụ Săn Ngách <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>

          <div className="crh-card p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 2 · Phân tích
                </span>
                <Flame className="w-4 h-4 text-amber-500" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Soi Radar R &amp; TR (Lọc Win vs Trend)</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Hệ thống theo dõi thứ hạng bán (<strong className="font-mono text-slate-800">R</strong>) và thứ hạng xu hướng (<strong className="font-mono text-slate-800">TR</strong>) qua 14→7→3→1 ngày để biết mẫu nào bán ra đơn thật, mẫu nào chỉ mới lên trend design.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openRadar()}
              className="crh-btn-secondary w-full py-2 text-xs justify-center"
            >
              Xem Radar Ngách
            </button>
          </div>

          <div className="crh-card p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-mono font-bold uppercase tracking-wider">
                  Bước 3 · Triển khai
                </span>
                <Calculator className="w-4 h-4 text-sky-600" aria-hidden />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Tính lợi nhuận &amp; Xuất báo cáo</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Khi đã chấm được sản phẩm tiềm năng, bấm tính nhanh biên lợi nhuận / CPA hòa vốn hoặc xuất file Excel tổng hợp cho team chạy Ads &amp; sourcing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('profit-calc')}
              className="crh-btn-secondary w-full py-2 text-xs justify-center"
            >
              Mở bảng Tính lợi nhuận
            </button>
          </div>
        </section>

        {/* Quick Single-Store Crawl Option */}
        {workspace?.id && (
          <section className="crh-card p-5 sm:p-6 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <StoreIcon className="w-4 h-4 text-teal-600" aria-hidden />
                Đã biết sẵn 1 website đối thủ? Dán URL để crawl ngay
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tự động lấy danh sách sản phẩm, giá bán và bảng xếp hạng Best-Sellers (R) / Trending (TR) nếu store công khai.
              </p>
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
   * ACTIVE WORKSPACE: Clean Niche-First Command Home (No forced company-store nagging)
   * ────────────────────────────────────────────────────────────────────────── */
  const hasTrackedRanks = nicheRadar.totals.trackedProducts > 0;
  const activeNichesList = nicheRadar.niches.filter((n) => n.productCount > 0 || customNiches.some((c) => c.name === n.niche));

  const kpiCards = [
    {
      label: 'Sản phẩm Win (R↓ & TR↓)',
      value: String(nicheRadar.totals.winning),
      hint:
        nicheRadar.totals.winning > 0
          ? 'Bán tốt & lên trend · bấm để lọc ngay'
          : hasTrackedRanks
            ? 'Chưa có SP đồng thời đạt top R & TR'
            : 'Mở Radar để chụp R/TR',
      icon: Flame,
      iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200/70',
      bar: 'from-emerald-500 to-teal-400',
      onClick: () => openRadar({ signal: RankSignalType.WINNING }),
    },
    {
      label: 'Trend Design / Creative',
      value: String(nicheRadar.totals.earlyTrend),
      hint:
        nicheRadar.totals.earlyTrend > 0
          ? 'TR lên mạnh, R còn cao · bắt sớm mẫu mã'
          : 'Tách riêng nhóm đang lên trend chưa Win',
      icon: Sparkles,
      iconBg: 'bg-amber-50 text-amber-700 border-amber-200/70',
      bar: 'from-amber-500 to-orange-400',
      onClick: () => openRadar({ signal: RankSignalType.EARLY_TREND }),
    },
    {
      label: 'Store & Sản phẩm theo dõi',
      value: products.length.toLocaleString('en-US'),
      hint: `${stores.length} store · ${activeNichesList.length} ngách · ${nicheRadar.totals.trackedProducts} SP có R/TR`,
      icon: Package,
      iconBg: 'bg-teal-50 text-teal-700 border-teal-200/70',
      bar: 'from-teal-500 to-cyan-400',
      onClick: () => onNavigate('products'),
    },
    {
      label: 'Quảng cáo đối thủ đã lưu',
      value: ads.length.toLocaleString('en-US'),
      hint: ads.length > 0 ? 'Mẫu Ads từ Meta Ad Library / thủ công' : 'Bấm Săn Ngách để tự quét Meta Ads',
      icon: Megaphone,
      iconBg: 'bg-sky-50 text-sky-700 border-sky-200/70',
      bar: 'from-sky-500 to-indigo-400',
      onClick: () => onNavigate('ads'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Compact Obsidian Command Header */}
      <header className="crh-obsidian-banner p-6 sm:p-7">
        <img
          src="/images/cockpit-banner-bg.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-80 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14] via-[#070b14]/88 to-transparent"
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/30 text-[11px] font-mono font-semibold text-teal-300">
                <Radar className="w-3 h-3" aria-hidden />
                {workspace ? getMarketDisplay(workspace.targetMarket) : 'Workspace'}
              </span>
              <span className="text-[11px] font-mono text-slate-400">
                Tiền tệ: <strong className="text-slate-200">{currency}</strong>
              </span>
              {kpis.lastCrawl && (
                <span className="text-[11px] font-mono text-slate-400">
                  · Crawl gần nhất: <strong className="text-slate-200">{new Date(kpis.lastCrawl).toLocaleDateString('vi-VN')}</strong>
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
              {workspace?.name || 'Trung tâm Nghiên cứu Ngách'}
            </h1>
            <p className="text-xs sm:text-[13px] text-slate-300/90 max-w-2xl">
              Theo dõi ngách, săn đối thủ &amp; Meta Ads, lọc sản phẩm Win (R↓ &amp; TR↓) và Trend Creative trên cùng một bảng điều khiển.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={openHunter}
              className="crh-btn-primary px-4 py-2 text-xs shadow-crh-glow"
            >
              <Compass className="w-3.5 h-3.5" aria-hidden />
              Săn Ngách Mới
            </button>
            <button
              type="button"
              onClick={() => openRadar()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white backdrop-blur-sm transition-colors"
            >
              <Flame className="w-3.5 h-3.5 text-teal-300" aria-hidden />
              Mở Radar Ngách
            </button>
          </div>
        </div>

        {/* 1-Click Quick Store Crawl Bar */}
        {workspace && (
          <div className="relative z-10 mt-5 pt-4 border-t border-white/10">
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
              variant="dark"
            />
          </div>
        )}
      </header>

      {/* Crystal-Clear 4-Card Data Inspection Map ("Xem ở đâu?") */}
      <section aria-label="Bản đồ kiểm tra dữ liệu nhanh" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Radar className="w-3.5 h-3.5 text-teal-600" aria-hidden />
            Bản đồ Kiểm tra Nhanh — Bấm vào đúng mục bạn muốn xem
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('profit-calc')}
            className="text-[11px] font-semibold text-teal-700 hover:underline inline-flex items-center gap-1"
          >
            <Calculator className="w-3 h-3" /> Sang bảng Tính lợi nhuận →
          </button>
        </div>

        <nav className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() =>
              trendHunterProducts.length > 0
                ? openRadar({ radarMode: 'trend_products', niche: singleCustomNiche?.name })
                : openHunter()
            }
            className="crh-card-interactive p-4 text-left flex flex-col justify-between gap-2 border-amber-300/80 bg-gradient-to-br from-white to-amber-50/40"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-amber-800">
                <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden />
                1 · SP Trend Đa Sàn
              </span>
              <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-mono text-[11px] font-extrabold">
                {trendHunterProducts.length} SP
              </span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Etsy · TikTok · Amazon · Web D2C
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {trendHunterProducts.length > 0
                  ? 'Xem danh sách SP lẻ đang hot & mở link gốc'
                  : 'Bấm để quét SP đang trend đa sàn'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openRadar({ radarMode: 'trend_products', niche: intelCustomNiche?.name })}
            className="crh-card-interactive p-4 text-left flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-800">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden />
                2 · Google Trends &amp; AI
              </span>
              <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-900 font-mono text-[11px] font-extrabold">
                {topBreakoutKw ? topBreakoutKw.growthLabel : 'Từ khóa'}
              </span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900 truncate">
                {topBreakoutKw ? topBreakoutKw.query : 'Từ khóa ngách & Tầm giá'}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Xem từ khóa tăng đột biến &amp; gợi ý phôi hàng
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openRadar({ radarMode: 'ads_velocity', niche: singleCustomNiche?.name })}
            className="crh-card-interactive p-4 text-left flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-purple-800">
                <Megaphone className="w-3.5 h-3.5 text-purple-600 shrink-0" aria-hidden />
                3 · Quảng cáo Meta Ads
              </span>
              <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 font-mono text-[11px] font-extrabold">
                {ads.length} Ads · {adClustersCount} Cụm
              </span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Cụm Vít Ads &amp; Page đang chạy
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Xem nội dung quảng cáo thật &amp; trang đích
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => openRadar({ radarMode: 'store_catalog', niche: singleCustomNiche?.name })}
            className="crh-card-interactive p-4 text-left flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-teal-800">
                <StoreIcon className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
                4 · Kho Shop Đối thủ
              </span>
              <span className="shrink-0 whitespace-nowrap px-2 py-0.5 rounded-full bg-teal-100 text-teal-900 font-mono text-[11px] font-extrabold">
                {stores.length} Shop · {catalogProductsCount.toLocaleString('en-US')} SP
              </span>
            </div>
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Catalog &amp; Rank R14→R1 / TR
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                Đã tự lọc riêng sản phẩm đúng chủ đề ngách
              </div>
            </div>
          </button>
        </nav>
      </section>

      {/* 4 Actionable Niche Research KPI Cards */}
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.label}
              type="button"
              onClick={t.onClick}
              className="crh-card-interactive relative overflow-hidden p-5 flex flex-col justify-between text-left"
            >
              <div
                aria-hidden
                className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${t.bar}`}
              />
              <div className="flex items-start justify-between gap-2 w-full">
                <dt className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {t.label}
                </dt>
                <div
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 ${t.iconBg}`}
                >
                  <Icon className="w-4 h-4" aria-hidden />
                </div>
              </div>
              <dd className="mt-3 text-3xl font-extrabold font-mono tabular-nums tracking-tight text-slate-900">
                {t.value}
              </dd>
              <dd className="mt-1.5 text-[11px] font-medium text-slate-500">{t.hint}</dd>
            </button>
          );
        })}
      </dl>

      {/* Top Signals Spotlight (Win & Early Trend Products) */}
      <section aria-labelledby="top-signals-title" className="crh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 id="top-signals-title" className="text-sm font-bold text-slate-900 flex items-center gap-1.5 tracking-tight">
              <Flame className="w-4 h-4 text-teal-600" aria-hidden />
              Tín hiệu nổi bật · Sản phẩm Win &amp; Trend Creative
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Top sản phẩm có tín hiệu xếp hạng bán (<strong className="font-mono text-slate-700">R</strong>) và xu hướng (<strong className="font-mono text-slate-700">TR</strong>) mạnh nhất trong workspace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => openRadar()}
            className="crh-btn-secondary px-3.5 py-1.5 text-xs shrink-0"
          >
            Xem đầy đủ trong Radar <ArrowRight className="w-3.5 h-3.5" aria-hidden />
          </button>
        </div>

        {topSignals.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {topSignals.map((entry) => {
              const plat = detectProductTrendPlatform(entry.product, entry.metrics.rankSource);
              const platBadge =
                plat === 'etsy'
                  ? '🟠 Etsy'
                  : plat === 'tiktok'
                    ? '🎵 TikTok'
                    : plat === 'shopify_d2c'
                      ? '🛍️ Web D2C'
                      : plat === 'amazon'
                        ? '📦 Amazon'
                        : plat === 'google_shopping'
                          ? '🔎 Shopping'
                          : '🏪 Shop Đối thủ';
              return (
                <button
                  key={entry.product.id}
                  type="button"
                  onClick={() => onOpenProduct(entry.product)}
                  className="p-3.5 rounded-xl border border-slate-200/80 hover:border-teal-300 bg-slate-50/50 hover:bg-white text-left transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[10px] font-bold text-slate-700 bg-white border border-slate-200 px-1.5 py-0.5 rounded-md shrink-0">
                        {platBadge}
                      </span>
                      <span className="text-[10px] font-semibold text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md truncate max-w-[115px]">
                        {entry.niche}
                      </span>
                    </div>
                    <SignalBadge signal={entry.metrics.signal} compact />
                  </div>
                  <div className="text-xs font-bold text-slate-900 line-clamp-1">{entry.product.title}</div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 tabular-nums">
                    <span>
                      {plat === 'catalog' ? (
                        <>
                          R: <strong className="text-slate-900">{entry.metrics.rCurrent != null ? `#${entry.metrics.rCurrent}` : '—'}</strong>
                          {' · '}
                        </>
                      ) : null}
                      TR: <strong className="text-amber-700">{entry.metrics.trCurrent != null ? `#${entry.metrics.trCurrent}` : '—'}</strong>
                      {entry.product.salePrice != null ? (
                        <>
                          {' · '}
                          <strong className="text-slate-900">
                            {formatMoney(entry.product.salePrice, entry.product.currency)} {entry.product.currency || ''}
                          </strong>
                        </>
                      ) : null}
                    </span>
                    <span className="text-slate-400 truncate max-w-[105px]">{entry.storeName}</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              Đã có <strong className="text-slate-900">{products.length.toLocaleString('en-US')} sản phẩm</strong> từ{' '}
              <strong className="text-slate-900">{stores.length} store</strong>. Mở <strong className="text-slate-900">Radar Ngách</strong> và bấm{' '}
              <strong className="text-teal-700">Chụp R/TR</strong> để quét bảng xếp hạng Best-Sellers &amp; Trending tự động.
            </div>
            <button
              type="button"
              onClick={() => openRadar()}
              className="crh-btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              Mở Radar Ngách <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          </div>
        )}
      </section>

      {/* Bottom 2-Column Analytical Bento */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        {/* Left: Active Niches Overview (or Own-Store Price Chart ONLY when user opted into an own store) */}
        <section className="xl:col-span-3 crh-card p-5 sm:p-6 flex flex-col justify-between space-y-4">
          {insights.hasOwnStore ? (
            <>
              <div>
                <div className="flex items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                      Giá trung bình theo nhóm sản phẩm (So với Store của bạn)
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Đối thủ hiện {kpis.priceVsCompany == null ? 'chưa đủ dữ liệu so sánh' : kpis.priceVsCompany < 0 ? `rẻ hơn ${pct(Math.abs(kpis.priceVsCompany))} TB` : `đắt hơn ${pct(kpis.priceVsCompany)} TB`} · {kpis.ownProducts} SP công ty
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 font-mono text-[11px] font-bold text-slate-700 shrink-0">
                    {currency}
                  </span>
                </div>
                <GroupPriceChart groups={insights.groups} colorOf={colorOf} currency={currency} />
              </div>
              {insights.hiddenCompetitors > 0 && (
                <p className="pt-3 border-t border-slate-100 text-[11px] text-slate-500">
                  Hiển thị 4 đối thủ nhiều sản phẩm nhất; {insights.hiddenCompetitors} đối thủ khác có trong file Excel.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                      Các Ngách đang theo dõi ({activeNichesList.length})
                    </h2>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Bấm vào bất kỳ ngách nào để xem bảng R/TR, store đối thủ và quảng cáo trong ngách đó.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={openHunter}
                    className="crh-btn-secondary px-3 py-1.5 text-xs shrink-0"
                  >
                    + Thêm ngách
                  </button>
                </div>

                {activeNichesList.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4">
                    Chưa phân nhóm ngách nào. Bấm <strong>+ Thêm ngách</strong> để gán từ khóa phân loại tự động.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {activeNichesList.slice(0, 7).map((n) => (
                      <button
                        key={n.niche}
                        type="button"
                        onClick={() => openRadar({ niche: n.niche })}
                        className="w-full py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">{n.niche}</div>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {n.storeCount} store · {n.productCount.toLocaleString('en-US')} SP
                            {n.avgPrice != null ? ` · TB ${formatMoney(n.avgPrice, currency)} ${currency}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px] tabular-nums">
                          {n.winningCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
                              {n.winningCount} Win
                            </span>
                          )}
                          {n.earlyTrendCount > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                              {n.earlyTrendCount} Trend
                            </span>
                          )}
                          <ArrowRight className="w-3.5 h-3.5 text-slate-400" aria-hidden />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden />
                  Muốn so giá đối thủ trực tiếp với store của bạn?
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('stores')}
                  className="font-semibold text-teal-700 hover:text-teal-800 shrink-0"
                >
                  Đánh dấu ở mục Đối thủ →
                </button>
              </div>
            </>
          )}
        </section>

        {/* Right: 7-Day Market Pulse (New Products + Price Changes) */}
        <div className="xl:col-span-2 space-y-5">
          <section aria-labelledby="new-title" className="crh-card p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2
                id="new-title"
                className="text-sm font-bold text-slate-900 tracking-tight flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-teal-600" aria-hidden />
                Sản phẩm mới phát hiện (7 ngày)
              </h2>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200/70 tabular-nums">
                {insights.newProducts.length.toLocaleString('en-US')}
              </span>
            </div>
            {insights.newProducts.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Chưa có sản phẩm mới trong 7 ngày gần đây.</p>
            ) : (
              <>
                <ul className="mt-2 divide-y divide-slate-100">
                  {insights.newProducts.slice(0, 5).map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => onOpenProduct(p)}
                        className="w-full py-2 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                      >
                        <span className="text-xs font-semibold text-slate-800 truncate">
                          {p.title}
                        </span>
                        <span className="shrink-0 text-xs font-mono font-bold text-slate-900 tabular-nums">
                          {p.salePrice != null ? `${formatMoney(p.salePrice, p.currency)} ${p.currency}` : '—'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Xem toàn bộ kho sản phẩm <ArrowRight className="w-3.5 h-3.5" aria-hidden />
                </button>
              </>
            )}
          </section>

          <section aria-labelledby="changes-title" className="crh-card p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <h2 id="changes-title" className="text-sm font-bold text-slate-900 tracking-tight">
                Biến động giá đối thủ (7 ngày)
              </h2>
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">
                {insights.changes.length}
              </span>
            </div>
            {insights.changes.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                Chưa có thay đổi giá. Lịch sử giá sẽ tự động ghi nhận ở các lần crawl tiếp theo.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {insights.changes.slice(0, 5).map((c) => (
                  <li key={c.product.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProduct(c.product)}
                      className="w-full py-2 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
                    >
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-slate-900 truncate">
                          {c.product.title}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {c.storeName} · {new Date(c.at).toLocaleDateString('vi-VN')}
                        </span>
                      </span>
                      <span
                        className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-mono font-bold tabular-nums ${
                          c.changePct < 0
                            ? 'bg-rose-50 text-rose-700 border border-rose-200/70'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                        }`}
                      >
                        {c.changePct < 0 ? (
                          <TrendingDown className="w-3 h-3" aria-hidden />
                        ) : (
                          <TrendingUp className="w-3 h-3" aria-hidden />
                        )}
                        {formatMoney(c.from, c.product.currency)} → {formatMoney(c.to, c.product.currency)} ({pct(c.changePct, true)})
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
