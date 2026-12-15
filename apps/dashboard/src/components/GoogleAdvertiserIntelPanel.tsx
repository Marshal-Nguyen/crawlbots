'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AdPlatform,
  CreativeFormat,
  ObservationStatus,
  SUPPORTED_MARKETS,
  Store,
  apiErrorMessage,
} from '@crh/shared';
import type {
  CoreProductLineInsight,
  GoogleAdvertiserDossier,
  GoogleCreativeItem,
} from '../lib/google-advertiser-intel';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Flame,
  Globe2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Store as StoreIcon,
  Target,
  Video,
  FileText,
  AlertTriangle,
  Clock,
} from 'lucide-react';

interface GoogleAdvertiserIntelPanelProps {
  workspaceId: string;
  stores: Store[];
  defaultMarket?: string;
  initialRequest?: { query: string; country?: string; nonce: number } | null;
  onSaveCreativeAsAd?: (adPayload: any) => Promise<any>;
  onQuickAddSisterStore?: (domain: string, country: string) => Promise<void> | void;
}

const SIGNAL_BADGE: Record<
  CoreProductLineInsight['signal'],
  { label: string; cls: string }
> = {
  evergreen_winner: {
    label: 'Evergreen Win',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  hot_seasonal: {
    label: 'Đang chạy nóng',
    cls: 'bg-amber-100 text-amber-800 border-amber-200',
  },
  high_aov: {
    label: 'AOV cao',
    cls: 'bg-cerulean-50 text-cerulean-700 border-cerulean-200',
  },
  testing_niche: {
    label: 'Kèo ngách mới',
    cls: 'bg-sky-100 text-sky-800 border-sky-200',
  },
};

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function GoogleAdvertiserIntelPanel({
  workspaceId,
  stores,
  defaultMarket = 'US',
  initialRequest,
  onSaveCreativeAsAd,
  onQuickAddSisterStore,
}: GoogleAdvertiserIntelPanelProps) {
  const [query, setQuery] = useState(stores[0]?.domain || '');
  const [country, setCountry] = useState(stores[0]?.targetMarkets?.[0] || defaultMarket || 'US');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dossier, setDossier] = useState<GoogleAdvertiserDossier | null>(null);
  const [savingCreativeId, setSavingCreativeId] = useState<string | null>(null);
  const [savedCreativeIds, setSavedCreativeIds] = useState<Record<string, boolean>>({});
  const [addingDomain, setAddingDomain] = useState<string | null>(null);
  const [addedDomains, setAddedDomains] = useState<Record<string, boolean>>({});
  const [creativeFilter, setCreativeFilter] = useState<'ALL' | 'EVERGREEN' | 'IMAGE' | 'VIDEO' | 'TEXT'>('ALL');
  const panelRef = useRef<HTMLElement | null>(null);

  const existingStoreDomains = new Set(
    stores.map((s) => s.domain.toLowerCase().replace(/^www\./, ''))
  );

  // Sync default query when workspace changes and no dossier loaded yet
  useEffect(() => {
    setDossier(null);
    setError(null);
    setSavedCreativeIds({});
    setAddedDomains({});
    setQuery(stores[0]?.domain || '');
    setCountry(stores[0]?.targetMarkets?.[0] || defaultMarket || 'US');
  }, [workspaceId]);

  const runAnalysis = async (targetQuery: string, targetCountry: string) => {
    const cleanQ = targetQuery.trim();
    if (!cleanQ) {
      setError('Nhập tên miền đối thủ (vd: pawsionate.com) hoặc mã nhà quảng cáo Google (AR...).');
      return;
    }
    setLoading(true);
    setError(null);
    setCreativeFilter('ALL');
    try {
      const res = await fetch('/api/ads/advertiser-intel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          query: cleanQ,
          country: targetCountry,
        }),
      }).then((r) => r.json());
      if (!res.success) {
        setError(apiErrorMessage(res.error));
        return;
      }
      setDossier(res.data as GoogleAdvertiserDossier);
    } catch {
      setError('Không kết nối được máy chủ khi phân tích hồ sơ nhà quảng cáo.');
    } finally {
      setLoading(false);
    }
  };

  // Trigger automatically when user clicks "Soi Pháp nhân QC" from StoresView
  useEffect(() => {
    if (!initialRequest?.query) return;
    const nextCountry = initialRequest.country || defaultMarket || 'US';
    setQuery(initialRequest.query);
    setCountry(nextCountry);
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    void runAnalysis(initialRequest.query, nextCountry);
  }, [initialRequest?.nonce]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis(query, country);
  };

  const handleSaveCreative = async (c: GoogleCreativeItem) => {
    if (!onSaveCreativeAsAd || !dossier) return;
    setSavingCreativeId(c.creativeId);
    try {
      const matchedStore = stores.find(
        (s) =>
          c.domain &&
          s.domain.toLowerCase().replace(/^www\./, '') === c.domain.toLowerCase().replace(/^www\./, '')
      );
      await onSaveCreativeAsAd({
        workspaceId,
        storeId: matchedStore?.id || undefined,
        platform: AdPlatform.GOOGLE,
        advertiserName: dossier.advertiser.legalName,
        externalAdId: c.creativeId,
        format:
          c.format === 'VIDEO'
            ? CreativeFormat.VIDEO
            : c.format === 'TEXT'
              ? CreativeFormat.TEXT
              : CreativeFormat.IMAGE,
        headline: `${dossier.advertiser.legalName} — ${c.format} (${c.creativeId})`,
        adCopy: `Mẫu quảng cáo Google Ads của ${dossier.advertiser.legalName}${c.runningDays ? ` · Chạy liên tục ${c.runningDays} ngày` : ''}${c.lastShownAt ? ` · Hiển thị gần nhất ${formatShortDate(c.lastShownAt)}` : ''}.`,
        hookText: `${dossier.advertiser.legalName} · Google ${c.format} (${c.creativeId})`,
        cta: 'Shop Now',
        sourceUrl: c.creativeUrl,
        landingUrl: c.domain ? `https://${c.domain}` : '',
        creativeMediaUrl: c.previewImageUrl,
        country: dossier.primaryCountry,
        status: ObservationStatus.OBSERVED_ACTIVE,
        sourceReportedStartAt: c.firstShownAt,
        activeDays: c.runningDays,
      });
      setSavedCreativeIds((prev) => ({ ...prev, [c.creativeId]: true }));
    } finally {
      setSavingCreativeId(null);
    }
  };

  const handleAddSisterStore = async (domain: string) => {
    if (!onQuickAddSisterStore || !dossier) return;
    setAddingDomain(domain);
    try {
      await onQuickAddSisterStore(domain, dossier.primaryCountry);
      setAddedDomains((prev) => ({ ...prev, [domain]: true }));
    } finally {
      setAddingDomain(null);
    }
  };

  const filteredCreatives = (dossier?.hotCreativesLast7Days || []).filter((c) => {
    if (creativeFilter === 'EVERGREEN') return c.isEvergreen;
    if (creativeFilter === 'IMAGE') return c.format === 'IMAGE';
    if (creativeFilter === 'VIDEO') return c.format === 'VIDEO';
    if (creativeFilter === 'TEXT') return c.format === 'TEXT';
    return true;
  });

  const maxRegionalCount = Math.max(
    1,
    ...(dossier?.regionalFootprint.map((r) => r.allTimeCount) || [1])
  );

  return (
    <section
      ref={panelRef}
      aria-labelledby="google-adv-intel-title"
      className="crh-card p-5 sm:p-6 space-y-5"
    >
      {/* Header & Input Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-coral-50 border border-coral-200/80 text-coral-600 text-[10px] font-bold uppercase tracking-wider">
              <Building2 className="w-3 h-3" /> Google Ads Transparency Intel
            </span>
            <span className="text-[11px] text-slate-400">Pháp nhân · Store chị em · Khu vực · Định dạng 7 ngày</span>
          </div>
          <h2 id="google-adv-intel-title" className="text-base sm:text-lg font-extrabold text-slate-900">
            Soi Pháp nhân Nhà Quảng Cáo &amp; Nhóm Ads Đang Chạy Nóng
          </h2>
          <p className="text-xs text-slate-500 max-w-3xl">
            Nhập tên miền đối thủ (vd: <code className="font-mono text-slate-700">pawsionate.com</code>) hoặc mã nhà quảng cáo Google (<code className="font-mono text-slate-700">AR...</code>) để tra pháp nhân đứng sau, phát hiện store vệ tinh cùng hệ thống, phân bổ theo quốc gia/định dạng 7 ngày gần nhất và AI đọc ảnh creative tìm nhóm hàng chủ lực.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập tên miền (vd: pawsionate.com) hoặc mã AR..."
              className="crh-input w-full pl-9 pr-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="md:col-span-3">
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="crh-select w-full py-2 text-xs"
              aria-label="Thị trường phân tích chính"
            >
              {SUPPORTED_MARKETS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.flag} {m.name} ({m.code})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="crh-btn-primary w-full py-2 px-4 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Đang soi (~20 giây)...
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  Soi Pháp nhân &amp; Ads Nóng
                </>
              )}
            </button>
          </div>
        </div>

        {/* Quick pick store chips from current workspace */}
        {stores.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400 font-semibold mr-1">Chọn nhanh store trong workspace:</span>
            {stores.slice(0, 8).map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  const mkt = s.targetMarkets?.[0] || country;
                  setQuery(s.domain);
                  setCountry(mkt);
                  void runAnalysis(s.domain, mkt);
                }}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition ${
                  query.toLowerCase() === s.domain.toLowerCase()
                    ? 'bg-coral-50 border-coral-300 text-coral-700 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {s.name} ({s.domain})
              </button>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Results Dossier */}
      {dossier && (
        <div className="space-y-5 pt-2">
          {/* Row 1: Legal Entity Identity + KPI Strip (Quiet Tonal Bento) */}
          <div className="crh-card-tonal p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold tracking-tight text-slate-900">
                    {dossier.advertiser.legalName}
                  </span>
                  {dossier.advertiser.verified && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                      <CheckCircle2 className="w-3 h-3" /> Đã xác minh danh tính
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 text-[10px] font-mono">
                    {dossier.advertiser.id}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600 text-[10px]">
                    Trụ sở: {dossier.advertiser.basedInCountry}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                  {dossier.insights.summary}
                </p>
              </div>
              <a
                href={dossier.transparencyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="crh-btn-coral-soft px-3.5 py-2 text-xs shrink-0"
              >
                Mở trang Google Ads <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            {/* 4 Key Metrics (Nested pure-white Dribbble bento tiles) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200/70">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">Tổng Toàn cầu (Mọi lúc)</div>
                <div className="text-xl font-extrabold font-mono text-slate-900 mt-1 tabular-nums">
                  {dossier.totals.globalAllTimeDisplay}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">tất cả khu vực &amp; định dạng</div>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-slate-200/70">
                <div className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold">
                  Tại {dossier.primaryCountry} (Mọi lúc)
                </div>
                <div className="text-xl font-extrabold font-mono text-cerulean-600 mt-1 tabular-nums">
                  {dossier.totals.primaryRegionAllTimeDisplay}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {dossier.totals.globalAllTimeCount > 0
                    ? `~${Math.min(100, Math.round((dossier.totals.primaryRegionAllTimeCount / dossier.totals.globalAllTimeCount) * 100))}% tổng quy mô`
                    : 'thị trường đang soi'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-coral-200/80">
                <div className="text-[10px] uppercase tracking-wider text-coral-600 font-semibold flex items-center gap-1">
                  <Flame className="w-3 h-3" /> Đang chạy nóng 7 ngày ({dossier.primaryCountry})
                </div>
                <div className="text-xl font-extrabold font-mono text-coral-600 mt-1 tabular-nums">
                  {dossier.totals.primaryRegionLast7DaysDisplay}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {dossier.totals.activeRatioPercent != null
                    ? `~${dossier.totals.activeRatioPercent}% kho ads đang bật`
                    : 'mẫu hiển thị 7 ngày gần nhất'}
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-white border border-emerald-200/80">
                <div className="text-[10px] uppercase tracking-wider text-emerald-700 font-semibold flex items-center gap-1">
                  <Clock className="w-3 h-3" /> Mẫu Evergreen (≥ 60 ngày)
                </div>
                <div className="text-xl font-extrabold font-mono text-emerald-700 mt-1 tabular-nums">
                  {dossier.evergreenHighlights.length}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  trong top {dossier.hotCreativesLast7Days.length} mẫu đang chạy
                </div>
              </div>
            </div>

            {/* Detected Sister Brands / Storefronts */}
            {dossier.insights.detectedBrands.length > 0 && (
              <div className="pt-3 border-t border-slate-200/80 space-y-2">
                <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <StoreIcon className="w-3.5 h-3.5 text-coral-500" />
                  Thương hiệu / Storefront phát hiện dưới pháp nhân {dossier.advertiser.legalName}:
                </div>
                <div className="flex flex-wrap gap-2">
                  {dossier.insights.detectedBrands.map((b, idx) => {
                    const cleanDom = b.domain?.toLowerCase().replace(/^www\./, '');
                    const alreadyInWs = cleanDom ? existingStoreDomains.has(cleanDom) || addedDomains[cleanDom] : false;
                    return (
                      <div
                        key={`${b.name}-${idx}`}
                        className="px-3 py-2 rounded-xl bg-white border border-slate-200/80 flex items-center gap-2.5 text-xs"
                      >
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            <span>{b.name}</span>
                            {cleanDom && (
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-cerulean-50 text-cerulean-700">
                                {cleanDom}
                              </span>
                            )}
                          </div>
                          {b.focus && <div className="text-[10px] text-slate-500 mt-0.5">{b.focus}</div>}
                        </div>
                        {cleanDom && onQuickAddSisterStore && (
                          <button
                            type="button"
                            disabled={alreadyInWs || addingDomain === cleanDom}
                            onClick={() => void handleAddSisterStore(cleanDom)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-bold shrink-0 transition ${
                              alreadyInWs
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 cursor-default'
                                : 'bg-coral-500 hover:bg-coral-600 text-white'
                            }`}
                          >
                            {alreadyInWs
                              ? '✓ Đã có trong WS'
                              : addingDomain === cleanDom
                                ? 'Đang thêm...'
                                : '+ Thêm & Crawl'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Row 2: Format Breakdown (7d) + Regional Footprint */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Format Breakdown */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-coral-500" />
                  Định dạng chạy nóng 7 ngày ({dossier.primaryCountry})
                </h3>
                <span className="text-[10px] text-slate-500 font-mono">
                  Tổng: {dossier.totals.primaryRegionLast7DaysDisplay}
                </span>
              </div>
              <div className="space-y-2.5">
                {dossier.formatBreakdownLast7Days.map((f) => {
                  const Icon = f.format === 'IMAGE' ? ImageIcon : f.format === 'VIDEO' ? Video : FileText;
                  const barColor =
                    f.format === 'IMAGE'
                      ? 'bg-coral-500'
                      : f.format === 'VIDEO'
                        ? 'bg-cerulean-500'
                        : 'bg-amber-500';
                  return (
                    <div key={f.format} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                          <Icon className="w-3.5 h-3.5 text-slate-500" />
                          {f.label}
                        </span>
                        <span className="font-mono font-bold text-slate-900">
                          {f.displayCount}{' '}
                          <span className="text-[10px] font-normal text-slate-500">({f.sharePercent}%)</span>
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barColor}`}
                          style={{ width: `${Math.max(f.count > 0 ? 4 : 0, f.sharePercent)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-600 pt-1 leading-relaxed border-t border-slate-200/70">
                {dossier.insights.channelStrategy}
              </p>
            </div>

            {/* Regional Footprint */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                  <Globe2 className="w-3.5 h-3.5 text-cerulean-600" />
                  Phân bổ theo Khu vực (7 ngày vs Mọi lúc)
                </h3>
                <span className="text-[10px] text-slate-500 font-mono">
                  Toàn cầu: {dossier.totals.globalAllTimeDisplay}
                </span>
              </div>
              <div className="space-y-2">
                {dossier.regionalFootprint.map((r) => {
                  const pct = Math.round((r.allTimeCount / maxRegionalCount) * 100);
                  return (
                    <div key={r.regionCode} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">{r.regionLabel}</span>
                        <div className="flex items-center gap-2 font-mono text-[11px]">
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                            7d: {r.last7DaysDisplay}
                          </span>
                          <span className="text-slate-500">All: {r.allTimeDisplay}</span>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-700"
                          style={{ width: `${Math.max(r.allTimeCount > 0 ? 3 : 0, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 3: AI Core Product Lines + Actionable Takeaways */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 p-4 rounded-2xl bg-coral-50/40 border border-coral-200/80 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-coral-500" />
                  Các dòng sản phẩm chạy chủ lực ({dossier.insights.coreProductLines.length})
                </h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white border border-coral-200 text-coral-600">
                  AI: {dossier.insights.provider}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {dossier.insights.coreProductLines.map((line, idx) => {
                  const badge = SIGNAL_BADGE[line.signal] || SIGNAL_BADGE.hot_seasonal;
                  return (
                    <div
                      key={`${line.name}-${idx}`}
                      className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 leading-snug">{line.name}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold shrink-0 ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                        <span className="font-semibold text-coral-600">{line.brand}</span>
                        <span>·</span>
                        <span className="font-mono">{line.formatFocus}</span>
                        {line.priceOrOffer && line.priceOrOffer !== '—' && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-amber-700">{line.priceOrOffer}</span>
                          </>
                        )}
                      </div>
                      {line.evidence && (
                        <p className="text-[11px] text-slate-600 leading-relaxed">{line.evidence}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
              <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                Gợi ý hành động cho Team
              </h3>
              <ul className="space-y-2 text-xs text-slate-700">
                {dossier.insights.actionableTakeaways.map((tip, i) => (
                  <li key={i} className="flex items-start gap-2 leading-relaxed">
                    <span className="w-4 h-4 rounded-full bg-coral-100 text-coral-700 font-bold text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
              {dossier.notes.length > 0 && (
                <div className="pt-2 border-t border-slate-200 text-[10px] text-slate-500 space-y-1">
                  {dossier.notes.map((n, i) => (
                    <p key={i}>• {n}</p>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Row 4: Top Active Creatives (Last 7 Days) */}
          {dossier.hotCreativesLast7Days.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                  Mẫu quảng cáo đang chạy nóng 7 ngày qua ({filteredCreatives.length}/{dossier.hotCreativesLast7Days.length})
                </h3>
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {(
                    [
                      ['ALL', 'Tất cả'],
                      ['EVERGREEN', `Evergreen ≥60d (${dossier.evergreenHighlights.length})`],
                      ['IMAGE', 'Hình ảnh'],
                      ['VIDEO', 'Video'],
                      ['TEXT', 'Văn bản'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCreativeFilter(val)}
                      className={`px-2.5 py-1 rounded-lg border font-semibold transition ${
                        creativeFilter === val
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {filteredCreatives.slice(0, 12).map((c) => {
                  const isSaved = !!savedCreativeIds[c.creativeId];
                  return (
                    <div
                      key={c.creativeId}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col justify-between hover:border-coral-300 transition"
                    >
                      <div>
                        <div className="h-36 bg-slate-100 relative flex items-center justify-center overflow-hidden">
                          {c.previewImageUrl ? (
                            <img
                              src={c.previewImageUrl}
                              alt={`${dossier.advertiser.legalName} ${c.creativeId}`}
                              className="w-full h-full object-contain bg-white"
                              loading="lazy"
                            />
                          ) : (
                            <div className="text-center p-3 space-y-1">
                              {c.format === 'VIDEO' ? (
                                <Video className="w-7 h-7 text-cerulean-400 mx-auto" />
                              ) : (
                                <FileText className="w-7 h-7 text-slate-400 mx-auto" />
                              )}
                              <div className="text-[10px] text-slate-500">
                                {c.format === 'VIDEO'
                                  ? 'Video YouTube / PMax — bấm mở xem trên Google'
                                  : 'Bấm mở xem chi tiết trên Google'}
                              </div>
                            </div>
                          )}
                          <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-bold">
                            {c.format}
                          </span>
                          {c.isEvergreen && c.runningDays != null && (
                            <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[9px] font-bold">
                              Evergreen · {c.runningDays}d
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 space-y-1 text-[11px]">
                          <div className="font-mono text-[10px] text-slate-500 truncate">{c.creativeId}</div>
                          <div className="flex items-center justify-between text-[10px] text-slate-600">
                            <span>Bắt đầu: {formatShortDate(c.firstShownAt)}</span>
                            <span>Gần nhất: {formatShortDate(c.lastShownAt)}</span>
                          </div>
                          {c.runningDays != null && (
                            <div className="text-[10px] font-semibold text-coral-600">
                              Thời gian chạy: {c.runningDays} ngày
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="px-2.5 pb-2.5 pt-1 flex items-center gap-1.5">
                        <a
                          href={c.creativeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold transition"
                        >
                          Xem gốc <ExternalLink className="w-3 h-3" />
                        </a>
                        {onSaveCreativeAsAd && (
                          <button
                            type="button"
                            disabled={isSaved || savingCreativeId === c.creativeId}
                            onClick={() => void handleSaveCreative(c)}
                            className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-bold transition ${
                              isSaved
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-coral-500 hover:bg-coral-600 text-white'
                            }`}
                          >
                            {isSaved ? (
                              <>✓ Đã lưu</>
                            ) : savingCreativeId === c.creativeId ? (
                              'Đang lưu...'
                            ) : (
                              <>
                                <Plus className="w-3 h-3" /> Lưu Ads
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
