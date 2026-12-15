'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NicheDefinition, Product, SUPPORTED_MARKETS, apiErrorMessage } from '@crh/shared';
import { generateNicheResearchLinks } from '@crh/connectors';
import type { DiscoveredStoreCandidate, NicheDiscoveryResponse } from '../lib/niche-discovery';
import type { DiscoveredTrendProduct, TrendSourcePlatform } from '../lib/trend-product-hunter';
import type { NicheHunterLaunchPrefill } from '../lib/occasion-hunt';
import { SlideOverDrawer } from './ui/Drawer';
import {
  Calendar,
  Check,
  Compass,
  ExternalLink,
  Flame,
  Globe2,
  KeyRound,
  Layers,
  Loader2,
  Megaphone,
  Package,
  Plus,
  Search,
  Sparkles,
  Star,
  Store as StoreIcon,
  TrendingUp,
  Zap,
} from 'lucide-react';

export interface NicheIngestResult {
  niche: NicheDefinition | null;
  occasionId?: string;
  createdStores: any[];
  updatedStores?: any[];
  enqueuedJobs: any[];
  savedProducts?: Product[];
  savedProductsCount?: number;
  savedAdsCount: number;
  warnings?: string[];
}

interface NicheHunterDrawerProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  defaultMarket?: string;
  initialNiche?: NicheDefinition | null;
  prefill?: NicheHunterLaunchPrefill | null;
  onIngested: (result: NicheIngestResult) => Promise<void>;
}

const EXAMPLE_NICHES = [
  {
    name: 'Gift for Husband (Quà tặng Chồng)',
    keywords: 'gift for husband, personalized gift for husband, husband anniversary gift, funny husband gift',
  },
  { name: 'Quà tặng cá nhân hóa (POD)', keywords: 'personalized, custom mug, ornament, suncatcher, memorial' },
  { name: 'Skincare & Mỹ phẩm', keywords: 'serum, sunscreen, cleanser, skincare, retinol, lip balm' },
  { name: 'Đồ bếp & Gia dụng', keywords: 'cookware, ceramic pan, kitchen, blender, coffee' },
  { name: 'Thể thao & Pickleball', keywords: 'pickleball, paddle, yoga, pilates, gym, bottle' },
  { name: 'Phụ kiện Công nghệ & Desk', keywords: 'ergonomic, desk mat, mechanical keyboard, magsafe, charger' },
  { name: 'Thú cưng (Pet Care)', keywords: 'dog bed, cat toy, pet collar, dog harness, grooming' },
];

const PLATFORM_LABELS: Record<TrendSourcePlatform, { label: string; badgeClass: string }> = {
  etsy: { label: 'Etsy', badgeClass: 'bg-orange-100 text-orange-900 border-orange-200' },
  shopify_d2c: { label: 'Shopify / D2C', badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-200' },
  amazon: { label: 'Amazon', badgeClass: 'bg-amber-100 text-amber-900 border-amber-200' },
  google_shopping: { label: 'Shopping', badgeClass: 'bg-sky-100 text-sky-900 border-sky-200' },
  tiktok: { label: 'TikTok', badgeClass: 'bg-slate-900 text-white border-slate-700' },
};

function formatProductPrice(amount: number | null, currency: string): string {
  if (amount === null || !Number.isFinite(amount)) return 'Xem giá gốc';
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes(currency.toUpperCase());
  return `${zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2)} ${currency}`;
}

export function NicheHunterDrawer({
  open,
  onClose,
  workspaceId,
  defaultMarket = 'US',
  initialNiche = null,
  prefill = null,
  onIngested,
}: NicheHunterDrawerProps) {
  const [nicheName, setNicheName] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [market, setMarket] = useState(defaultMarket);
  const [seedUrlsText, setSeedUrlsText] = useState('');
  const [scanTrendProducts, setScanTrendProducts] = useState(true);
  const [scanMetaAds, setScanMetaAds] = useState(true);
  const [matchMode, setMatchMode] = useState<'broad' | 'exact'>('broad');
  const [saveAsNiche, setSaveAsNiche] = useState(true);

  const [scanning, setScanning] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState('');
  const [discovery, setDiscovery] = useState<NicheDiscoveryResponse | null>(null);
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [platformTab, setPlatformTab] = useState<'ALL' | 'etsy' | 'shopify_d2c' | 'amazon_shopping' | 'tiktok'>('ALL');
  const [includeAds, setIncludeAds] = useState(true);
  const mountedRef = useRef(true);
  const activeWsRef = useRef(workspaceId);
  activeWsRef.current = workspaceId;
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const discoveryAbortRef = useRef<AbortController | null>(null);
  const discoverySeqRef = useRef(0);

  useEffect(() => {
    discoverySeqRef.current += 1;
    if (discoveryAbortRef.current) {
      discoveryAbortRef.current.abort();
      discoveryAbortRef.current = null;
    }
    setScanning(false);
    setIngesting(false);
    if (!open) return;
    setError('');
    setDiscovery(null);
    setSelectedDomains([]);
    setSelectedProductIds([]);
    setPlatformTab('ALL');
    if (prefill) {
      setNicheName(prefill.nicheName || '');
      setKeywordsText((prefill.keywords || []).join(', '));
      setMarket(prefill.market || defaultMarket);
      setSaveAsNiche(prefill.saveAsNiche !== false);
    } else if (initialNiche) {
      setNicheName(initialNiche.name);
      setKeywordsText((initialNiche.keywords || []).join(', '));
      setMarket(initialNiche.targetMarkets?.[0] || defaultMarket);
      setSaveAsNiche(true);
    } else {
      setNicheName('');
      setKeywordsText('');
      setMarket(defaultMarket);
      setSaveAsNiche(true);
    }
    setSeedUrlsText('');
  }, [open, initialNiche, prefill, defaultMarket]);

  const activeQuery = (keywordsText.split(/[,;\n]+/)[0] || nicheName || '').trim();
  const liveLinks = activeQuery.length >= 2 ? generateNicheResearchLinks(activeQuery, market) : [];

  const keywordSetLower = useMemo(() => {
    return new Set(
      keywordsText
        .split(/[,;\n]+/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
  }, [keywordsText]);

  const runDiscovery = async (overridePrimaryQuery?: string, overrideKeywordsText?: string) => {
    const effectiveKeywords = overrideKeywordsText !== undefined ? overrideKeywordsText : keywordsText;
    const query = (overridePrimaryQuery || activeQuery || nicheName).trim();
    if (!query || query.length < 2) {
      setError('Nhập tên ngách hoặc từ khóa nghiên cứu (tối thiểu 2 ký tự).');
      return;
    }
    if (discoveryAbortRef.current) {
      discoveryAbortRef.current.abort();
    }
    const controller = new AbortController();
    discoveryAbortRef.current = controller;
    const reqId = ++discoverySeqRef.current;

    setError('');
    setScanning(true);
    try {
      const response = await fetch('/api/niches/discover', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          keyword: query,
          keywords: effectiveKeywords,
          matchMode,
          country: market,
          seedUrls: seedUrlsText,
          scanMetaAds,
          scanTrendProducts,
        }),
      });
      const res = await response.json().catch(() => null);
      if (reqId !== discoverySeqRef.current) return;
      if (!response.ok || !res?.success) throw new Error(apiErrorMessage(res?.error) || `HTTP ${response.status}`);
      const data: NicheDiscoveryResponse = res.data;
      setDiscovery(data);
      setPlatformTab('ALL');

      const relevantStores = data.stores.filter((s) => (s.isShopify || s.reachable) && s.relevanceLevel !== 'low');
      setSelectedDomains(relevantStores.map((s) => s.domain));

      const trendProds = data.trendingProducts || [];
      const defaultCheckedProducts = trendProds
        .filter((p, idx) => p.trendScore >= 58 || idx < 8)
        .slice(0, 18)
        .map((p) => p.id);
      setSelectedProductIds(defaultCheckedProducts);
    } catch (err) {
      if (controller.signal.aborted || reqId !== discoverySeqRef.current) return;
      setError(err instanceof Error ? err.message : 'Không thể quét khám phá ngách.');
    } finally {
      if (reqId === discoverySeqRef.current) {
        setScanning(false);
      }
    }
  };

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    await runDiscovery();
  };

  const toggleDomain = (domain: string) => {
    setSelectedDomains((prev) => (prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]));
  };

  const toggleProduct = (id: string) => {
    setSelectedProductIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleBreakoutKeyword = (kw: string): string => {
    const clean = kw.trim();
    if (!clean) return keywordsText;
    const parts = keywordsText
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const exists = parts.some((p) => p.toLowerCase() === clean.toLowerCase());
    const next = (exists ? parts.filter((p) => p.toLowerCase() !== clean.toLowerCase()) : [...parts, clean]).join(', ');
    setKeywordsText(next);
    return next;
  };

  const filteredTrendProducts = useMemo(() => {
    const all = discovery?.trendingProducts || [];
    if (platformTab === 'ALL') return all;
    if (platformTab === 'amazon_shopping') {
      return all.filter((p) => p.sourcePlatform === 'amazon' || p.sourcePlatform === 'google_shopping');
    }
    return all.filter((p) => p.sourcePlatform === platformTab);
  }, [discovery?.trendingProducts, platformTab]);

  const handleSaveAndCrawl = async (onlyCreateNiche = false) => {
    const effectiveSaveAsNiche = onlyCreateNiche ? true : saveAsNiche;
    const finalName = nicheName.trim() || activeQuery || prefill?.occasionLabel || '';
    if (effectiveSaveAsNiche && !finalName) {
      setError('Vui lòng nhập tên ngách.');
      return;
    }
    setError('');
    setIngesting(true);
    try {
      const keywords = keywordsText
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const storesByDomain = new Map<string, { domain: string; storeName?: string; isShopify?: boolean }>();
      let productsToIngest: DiscoveredTrendProduct[] = [];

      if (!onlyCreateNiche) {
        if (discovery) {
          for (const s of discovery.stores) {
            if (selectedDomains.includes(s.domain)) {
              storesByDomain.set(s.domain, { domain: s.domain, storeName: s.storeName, isShopify: s.isShopify });
            }
          }
          const selectedProdSet = new Set(selectedProductIds);
          productsToIngest = (discovery.trendingProducts || []).filter((p) => selectedProdSet.has(p.id));
        }
        if (seedUrlsText.trim()) {
          const scannedSet = new Set((discovery?.stores || []).map((s) => s.domain));
          for (const raw of seedUrlsText.split(/[\s,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
            const cleaned = raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]?.toLowerCase() || '';
            if (!cleaned) continue;
            if (!discovery || !scannedSet.has(cleaned)) {
              if (!storesByDomain.has(cleaned)) storesByDomain.set(cleaned, { domain: raw });
            }
          }
        }
      }
      const storesToIngest = [...storesByDomain.values()];
      const trendIntelPayload =
        discovery && ((discovery.breakoutKeywords?.length || 0) > 0 || discovery.trendBrief)
          ? {
              updatedAt: new Date().toISOString(),
              breakoutKeywords: (discovery.breakoutKeywords || [])
                .map((bk) => ({
                  query: String(bk.query || '').trim().slice(0, 160),
                  growthLabel: String(bk.growthLabel || '').trim().slice(0, 60),
                  intentTag: bk.intentTag ? String(bk.intentTag).trim().slice(0, 60) : undefined,
                  source: bk.source ? String(bk.source).trim().slice(0, 60) : undefined,
                }))
                .filter((bk) => bk.query.length > 0)
                .slice(0, 20),
              topProductFormats: (discovery.trendBrief?.topProductFormats || [])
                .map((s) => String(s || '').trim().slice(0, 220))
                .filter(Boolean)
                .slice(0, 15),
              winningAngles: (discovery.trendBrief?.winningAngles || [])
                .map((s) => String(s || '').trim().slice(0, 360))
                .filter(Boolean)
                .slice(0, 12),
              priceSweetSpot: discovery.trendBrief?.priceSweetSpot,
              recommendedActionVi: discovery.trendBrief?.recommendedActionVi
                ? String(discovery.trendBrief.recommendedActionVi).trim().slice(0, 2000)
                : undefined,
              provider: discovery.trendBrief?.provider ? String(discovery.trendBrief.provider).trim().slice(0, 80) : undefined,
            }
          : undefined;

      const targetWs = workspaceId;
      const response = await fetch('/api/niches/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId: targetWs,
          nicheName: finalName,
          keywords: keywords.length ? keywords : [finalName].filter(Boolean),
          market,
          occasionId: prefill?.occasionId,
          saveAsNiche: effectiveSaveAsNiche,
          productNiche: prefill?.productNiche,
          stores: storesToIngest,
          products: productsToIngest,
          ads: !onlyCreateNiche && includeAds && discovery ? discovery.ads : [],
          trendIntel: trendIntelPayload,
        }),
      });
      const res = await response.json().catch(() => null);
      if (!mountedRef.current || activeWsRef.current !== targetWs) return;
      if (!response.ok || !res?.success) throw new Error(apiErrorMessage(res?.error) || `HTTP ${response.status}`);
      await onIngested(res.data);
      if (!mountedRef.current || activeWsRef.current !== targetWs) return;
      // Always close after a successful commit (warnings are surfaced in parent notice) so user cannot accidentally re-submit & duplicate jobs.
      onClose();
    } catch (err) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'Không thể lưu ngách.');
    } finally {
      if (mountedRef.current) setIngesting(false);
    }
  };

  const isOccasionMode = Boolean(prefill?.occasionId);
  const occasionLabel = prefill?.occasionLabel || prefill?.occasionId || '';
  const hasAnySelection =
    selectedProductIds.length > 0 ||
    selectedDomains.length > 0 ||
    seedUrlsText.trim().length > 0 ||
    (includeAds && (discovery?.ads?.length || 0) > 0);

  const ctaLabel = (() => {
    const pCount = selectedProductIds.length;
    const sCount = selectedDomains.length;
    if (isOccasionMode && !saveAsNiche) {
      if (pCount > 0 && sCount > 0) return `Lưu ${pCount} SP dịp ${occasionLabel} & Crawl ${sCount} Store`;
      if (pCount > 0) return `Lưu ${pCount} SP Trend cho dịp ${occasionLabel}`;
      if (sCount > 0) return `Crawl ${sCount} Store cho dịp ${occasionLabel}`;
      return `Lưu dữ liệu dịp ${occasionLabel}`;
    }
    if (pCount > 0 && sCount > 0) return `Lưu Ngách + ${pCount} SP Trend & Crawl ${sCount} Store`;
    if (pCount > 0) return `Lưu Ngách & ${pCount} Sản phẩm Trend`;
    if (sCount > 0) return `Tạo Ngách & Crawl ${sCount} Store`;
    return 'Lưu Ngách này';
  })();

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={
        isOccasionMode
          ? `Săn Trend theo dịp · ${occasionLabel}`
          : initialNiche
            ? `Săn Trend & Đối thủ · ${initialNiche.name}`
            : 'Săn Sản phẩm Trend & Đối thủ theo Ngách'
      }
      subtitle="Quét thẳng sản phẩm lẻ đang lên xu hướng (Etsy, Shopify D2C, Amazon, Shopping, TikTok), gom cụm tốc độ nhân bản Meta Ads, từ khóa ngách con bứt tốc và crawl R/TR tự động."
      widthClass="max-w-3xl"
    >
      <div className="space-y-5 text-xs">
        {isOccasionMode && (
          <div className="p-3.5 rounded-2xl bg-coral-50/70 border border-coral-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <Calendar className="w-4 h-4 text-coral-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="font-bold text-slate-900">
                  Đang săn sản phẩm cho dịp: <span className="text-coral-700">{occasionLabel}</span> · {market}
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                  Sản phẩm đã chọn sẽ được gắn trực tiếp vào dịp <strong>{occasionLabel}</strong> trong Kho Sản phẩm và thống kê Dịp sắp tới.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-semibold text-slate-800 shrink-0 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200">
              <input
                type="checkbox"
                checked={saveAsNiche}
                onChange={(e) => setSaveAsNiche(e.target.checked)}
                className="accent-coral-500 rounded"
              />
              <span>Lưu thêm thành ngách riêng trên Radar</span>
            </label>
          </div>
        )}

        {/* Quick Multi-Industry Inspiration Chips */}
        {!initialNiche && !isOccasionMode && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Gợi ý nhanh đa ngành (bấm để điền thử hoặc tự gõ ngách bất kỳ):
            </div>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLE_NICHES.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() => {
                    setNicheName(ex.name);
                    setKeywordsText(ex.keywords);
                    setDiscovery(null);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-coral-50 hover:border-coral-300 hover:text-coral-700 text-[11px] font-semibold text-slate-700 transition-colors"
                >
                  {ex.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 1: Define Niche & Discovery Sources */}
        <form onSubmit={handleDiscover} className="p-4 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="hunter-niche-name" className="block font-bold text-slate-800 mb-1">
                {isOccasionMode && !saveAsNiche ? 'Chủ đề săn dịp (chỉ dùng để tìm kiếm)' : 'Tên ngách nghiên cứu *'}
              </label>
              <input
                id="hunter-niche-name"
                type="text"
                required={!isOccasionMode || saveAsNiche}
                value={nicheName}
                onChange={(e) => setNicheName(e.target.value)}
                placeholder="VD: Gift for Husband, Personalized Dog Mug, Pickleball..."
                className="crh-input w-full bg-white"
              />
            </div>
            <div>
              <label htmlFor="hunter-market" className="block font-bold text-slate-800 mb-1">
                Thị trường mục tiêu
              </label>
              <select
                id="hunter-market"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                className="crh-select w-full bg-white"
              >
                {SUPPORTED_MARKETS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.flag} {m.code} ({m.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="hunter-keywords" className="block font-bold text-slate-800 mb-1">
              Từ khóa săn sản phẩm trend &amp; đối thủ (ngăn cách bằng dấu phẩy)
            </label>
            <input
              id="hunter-keywords"
              type="text"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="VD: gift for husband, personalized husband gift, husband anniversary gift..."
              className="crh-input w-full bg-white"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Từ khóa đầu tiên dùng làm hạt giống săn sản phẩm trend đa sàn, từ khóa bứt tốc &amp; Meta Ads; toàn bộ danh sách dùng để tự gom sản phẩm vào ngách.
            </p>
          </div>

          <details className="group">
            <summary className="cursor-pointer font-semibold text-slate-700 hover:text-coral-600 select-none text-[11px]">
              + Dán thêm danh sách URL Store đối thủ đã biết (tùy chọn)
            </summary>
            <div className="mt-2">
              <textarea
                id="hunter-seed-urls"
                rows={2}
                value={seedUrlsText}
                onChange={(e) => setSeedUrlsText(e.target.value)}
                placeholder={'https://manlybands.com\nhttps://groovyguygifts.com'}
                className="crh-input w-full bg-white font-mono text-[11px]"
              />
            </div>
          </details>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3.5">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-800 font-semibold">
                <input
                  type="checkbox"
                  checked={scanTrendProducts}
                  onChange={(e) => setScanTrendProducts(e.target.checked)}
                  className="accent-coral-500 rounded"
                />
                <span>Săn SP Trend đa sàn (Etsy · D2C · Amazon · TikTok)</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={scanMetaAds}
                  onChange={(e) => setScanMetaAds(e.target.checked)}
                  className="accent-coral-500 rounded"
                />
                <span>Quét &amp; Gom cụm Meta Ads</span>
              </label>

              {scanMetaAds && (
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMatchMode('broad')}
                    className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                      matchMode === 'broad'
                        ? 'bg-coral-500 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Mở rộng
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatchMode('exact')}
                    className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                      matchMode === 'exact'
                        ? 'bg-coral-500 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chính xác cụm từ
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {(!isOccasionMode || saveAsNiche) && (
                <button
                  type="button"
                  disabled={ingesting || scanning || !nicheName.trim()}
                  onClick={() => void handleSaveAndCrawl(true)}
                  className="crh-btn-secondary px-3 py-2 text-xs"
                >
                  <Plus className="w-3.5 h-3.5" /> Lưu ngách trống
                </button>
              )}
              <button
                type="submit"
                disabled={scanning || ingesting}
                className="crh-btn-primary px-4 py-2 text-xs"
              >
                {scanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang quét đa sàn...
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" /> Săn Trend, Store &amp; Ads
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-semibold">
            {error}
          </div>
        )}

        {/* Instant Multi-Platform Launchpad */}
        {liveLinks.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-white border border-slate-200/90 space-y-2">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Compass className="w-4 h-4 text-coral-500" />
              Mở nhanh 6 nguồn gốc cho &ldquo;{activeQuery}&rdquo; ({market})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {liveLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.description}
                  className="flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-coral-50 hover:border-coral-300 text-slate-800 hover:text-coral-700 font-semibold transition-colors"
                >
                  <span className="truncate">{link.label}</span>
                  <ExternalLink className="w-3 h-3 shrink-0 text-slate-400" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Step 2: Discovery Results */}
        {discovery && (
          <div className="space-y-4">
            {/* Source Telemetry Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
              {discovery.sources.trendProducts && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                  <div className="flex items-center justify-between font-bold text-slate-800">
                    <span className="inline-flex items-center gap-1">
                      <Flame className="w-3.5 h-3.5 text-orange-600" /> Sản phẩm Trend
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-100 text-emerald-800">
                      {discovery.sources.trendProducts.count} SP
                    </span>
                  </div>
                  <p className="text-slate-500 leading-snug">{discovery.sources.trendProducts.message}</p>
                </div>
              )}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span className="inline-flex items-center gap-1">
                    <Megaphone className="w-3.5 h-3.5 text-blue-600" /> Meta Ad Library
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      discovery.sources.metaAds.status === 'ok'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {discovery.sources.metaAds.count} ads
                  </span>
                </div>
                <p className="text-slate-500 leading-snug">{discovery.sources.metaAds.message}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1">
                <div className="flex items-center justify-between font-bold text-slate-800">
                  <span className="inline-flex items-center gap-1">
                    <Globe2 className="w-3.5 h-3.5 text-cerulean-600" /> Store Search API
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      discovery.sources.webSearch.status === 'ok'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-200 text-slate-600'
                    }`}
                  >
                    {discovery.sources.webSearch.provider || 'Chưa cắm key'}
                  </span>
                </div>
                <p className="text-slate-500 leading-snug">{discovery.sources.webSearch.message}</p>
              </div>
            </div>

            {/* 1. AI & Heuristic Trend Synthesis Brief */}
            {discovery.trendBrief && (
              <div className="crh-card-tonal p-4 space-y-3 border-coral-200/80">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-coral-600 flex items-center gap-1.5 text-xs">
                    <Sparkles className="w-4 h-4" />
                    Bức tranh Xu hướng &amp; Góc đánh cho &ldquo;{discovery.keyword}&rdquo; ({discovery.country})
                  </div>
                  <div className="flex items-center gap-2">
                    {discovery.trendBrief.priceSweetSpot.median !== null && (
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 font-mono text-[10px] font-bold">
                        Giá Sweet-spot: {discovery.trendBrief.priceSweetSpot.min}–{discovery.trendBrief.priceSweetSpot.max}{' '}
                        {discovery.trendBrief.priceSweetSpot.currency} (Trung vị{' '}
                        {discovery.trendBrief.priceSweetSpot.median} {discovery.trendBrief.priceSweetSpot.currency})
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-mono text-slate-600">
                      {discovery.trendBrief.provider === 'local_heuristic' ? 'Heuristic Engine' : `AI · ${discovery.trendBrief.provider}`}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                  <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1.5">
                    <div className="font-bold text-slate-900">Phôi / Dòng sản phẩm đang nổi:</div>
                    <ul className="space-y-1 text-slate-700 list-disc list-inside">
                      {discovery.trendBrief.topProductFormats.map((fmt, i) => (
                        <li key={i} className="leading-snug">{fmt}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200/80 space-y-1.5">
                    <div className="font-bold text-cerulean-700">Góc thông điệp / Quote chuyển đổi cao:</div>
                    <ul className="space-y-1 text-slate-700 list-disc list-inside">
                      {discovery.trendBrief.winningAngles.map((ang, i) => (
                        <li key={i} className="leading-snug">{ang}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="text-[11px] text-slate-800 bg-coral-50/70 border border-coral-200/70 rounded-xl px-3 py-2">
                  <strong className="text-coral-700">Đề xuất triển khai:</strong> {discovery.trendBrief.recommendedActionVi}
                </div>

                {discovery.sources.missingOptionalKeys && discovery.sources.missingOptionalKeys.length > 0 && (
                  <details className="text-[11px] text-slate-600 pt-0.5">
                    <summary className="cursor-pointer inline-flex items-center gap-1.5 text-slate-500 hover:text-coral-600 font-medium select-none">
                      <KeyRound className="w-3 h-3" />
                      Gợi ý {discovery.sources.missingOptionalKeys.length} API key tùy chọn có thể gắn thêm sau trong Cài đặt &amp; Cắm Tool
                    </summary>
                    <ul className="mt-2 space-y-1 pl-4 list-disc text-slate-600">
                      {discovery.sources.missingOptionalKeys.map((mk) => (
                        <li key={mk.keyName}>
                          <code className="text-coral-600 font-mono">{mk.keyName}</code> ({mk.label}): {mk.benefit}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}

            {/* 2. Breakout Sub-Niches & Seasonal Angles */}
            {discovery.breakoutKeywords && discovery.breakoutKeywords.length > 0 && (
              <div className="p-3.5 rounded-2xl border border-slate-200/90 bg-white space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-emerald-600" />
                    Từ khóa Ngách con &amp; Mùa vụ đang lên ({discovery.breakoutKeywords.length})
                  </div>
                  <span className="text-[10px] text-slate-500">
                    Bấm vào từ khóa để thêm vào bộ lọc ngách hoặc bấm kính lúp để quét sâu nhánh đó
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {discovery.breakoutKeywords.map((bk) => {
                    const added = keywordSetLower.has(bk.query.toLowerCase());
                    return (
                      <div
                        key={bk.query}
                        className={`inline-flex items-center rounded-xl border text-[11px] overflow-hidden transition-colors ${
                          added
                            ? 'border-coral-300 bg-coral-50 text-coral-800'
                            : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-coral-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleBreakoutKeyword(bk.query)}
                          title={`${bk.intentTag} · ${bk.growthLabel} (Bấm để thêm/bỏ khỏi danh sách từ khóa ngách)`}
                          className="px-2.5 py-1 flex items-center gap-1.5 font-semibold"
                        >
                          {added ? <Check className="w-3 h-3 text-coral-600" /> : <Plus className="w-3 h-3 text-slate-400" />}
                          <span>{bk.query}</span>
                          <span className="px-1.5 py-0.2 rounded bg-white/90 border border-slate-200/80 text-[10px] font-mono text-emerald-700">
                            {bk.growthLabel}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={scanning}
                          onClick={() => {
                            const nextKw = !added ? toggleBreakoutKeyword(bk.query) : keywordsText;
                            void runDiscovery(bk.query, nextKw);
                          }}
                          title={`Quét ngay sản phẩm trend theo nhánh "${bk.query}"`}
                          className="px-2 py-1 border-l border-slate-200/80 hover:bg-coral-100 text-slate-500 hover:text-coral-700"
                        >
                          <Search className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. Product-First Multi-Platform Trending Products */}
            {discovery.trendingProducts && discovery.trendingProducts.length > 0 && (
              <div className="rounded-2xl border border-orange-200/90 overflow-hidden bg-white">
                <div className="px-4 py-3 bg-orange-50/70 border-b border-orange-200/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-4 h-4 text-orange-600" />
                      Sản phẩm lẻ đang Trend đa sàn ({discovery.trendingProducts.length})
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-mono font-bold text-orange-800">
                        Đã chọn lưu {selectedProductIds.length}/{discovery.trendingProducts.length} SP
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedProductIds(
                            selectedProductIds.length === discovery.trendingProducts!.length
                              ? []
                              : discovery.trendingProducts!.map((p) => p.id)
                          )
                        }
                        className="text-coral-600 hover:underline font-semibold"
                      >
                        {selectedProductIds.length === discovery.trendingProducts.length ? 'Bỏ chọn hết' : 'Chọn tất cả'}
                      </button>
                    </div>
                  </div>

                  {/* Platform Filter Pills */}
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      { id: 'ALL' as const, label: `Tất cả (${discovery.trendingProducts.length})` },
                      {
                        id: 'etsy' as const,
                        label: `Etsy (${discovery.trendingProducts.filter((p) => p.sourcePlatform === 'etsy').length})`,
                      },
                      {
                        id: 'shopify_d2c' as const,
                        label: `Shopify / D2C (${discovery.trendingProducts.filter((p) => p.sourcePlatform === 'shopify_d2c').length})`,
                      },
                      {
                        id: 'amazon_shopping' as const,
                        label: `Amazon & Shopping (${discovery.trendingProducts.filter((p) => p.sourcePlatform === 'amazon' || p.sourcePlatform === 'google_shopping').length})`,
                      },
                      {
                        id: 'tiktok' as const,
                        label: `TikTok (${discovery.trendingProducts.filter((p) => p.sourcePlatform === 'tiktok').length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPlatformTab(tab.id)}
                        className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                          platformTab === tab.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <ul className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {filteredTrendProducts.map((tp) => {
                    const checked = selectedProductIds.includes(tp.id);
                    const plat = PLATFORM_LABELS[tp.sourcePlatform];
                    return (
                      <li
                        key={tp.id}
                        onClick={() => toggleProduct(tp.id)}
                        className={`p-3.5 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                          checked ? 'bg-orange-50/40' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked ? 'bg-coral-500 border-coral-500 text-white' : 'bg-white border-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>

                          {tp.imageUrl && /^https?:\/\//i.test(tp.imageUrl) && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={tp.imageUrl}
                              alt={tp.title}
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                              loading="lazy"
                            />
                          )}

                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`px-1.5 py-0.5 rounded border text-[10px] font-bold ${plat.badgeClass}`}>
                                {plat.label}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold ${
                                  tp.trendTier === 'hot_winning'
                                    ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                    : tp.trendTier === 'proven_bestseller'
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {tp.trendTier === 'hot_winning'
                                  ? `Đang Nóng 🔥 ${tp.trendScore}/100`
                                  : tp.trendTier === 'proven_bestseller'
                                    ? `Bestseller · ${tp.trendScore}/100`
                                    : `Mới nổi · ${tp.trendScore}/100`}
                              </span>
                              <span className="font-mono text-[11px] font-extrabold text-slate-900">
                                {formatProductPrice(tp.salePrice, tp.currency)}
                              </span>
                              {tp.rating !== null && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-amber-700">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                                  {tp.rating}
                                  {tp.reviewCount !== null ? ` (${tp.reviewCount.toLocaleString('en-US')})` : ''}
                                </span>
                              )}
                            </div>

                            <div className="font-bold text-slate-900 line-clamp-1" title={tp.title}>
                              {tp.title}
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-500">
                              <span className="font-semibold text-slate-700">{tp.storeName}</span>
                              <span>·</span>
                              <span>{tp.reasonVi}</span>
                              {tp.badges.map((b, bIdx) => (
                                <span
                                  key={bIdx}
                                  className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold"
                                >
                                  {b}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>

                        <a
                          href={tp.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-coral-50 hover:border-coral-300 text-[10px] font-semibold text-slate-700 hover:text-coral-700"
                        >
                          Xem SP <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* 4. Ad Velocity & Creative Concept Clusters */}
            {discovery.adClusters && discovery.adClusters.length > 0 && (
              <div className="rounded-2xl border border-cerulean-200/90 overflow-hidden bg-white">
                <div className="px-4 py-2.5 bg-cerulean-50/70 border-b border-cerulean-200/80 flex items-center justify-between gap-2">
                  <div className="font-bold text-slate-900 flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-cerulean-600" />
                    Cụm Tốc độ Nhân bản Quảng cáo (Ad Velocity · {discovery.adClusters.length} cụm mẫu)
                  </div>
                  <span className="text-[10px] font-mono text-cerulean-700">
                    Đo sóng đa shop &amp; ads mới lên ≤7 ngày
                  </span>
                </div>
                <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {discovery.adClusters.slice(0, 8).map((cl) => (
                    <li key={cl.clusterId} className="p-3 space-y-1 hover:bg-slate-50/70">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              cl.velocityTier === 'multi_store_wave'
                                ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                : cl.velocityTier === 'scaling_hot'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : cl.velocityTier === 'evergreen_proven'
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {cl.velocityLabel}
                          </span>
                          <span className="font-bold text-slate-900 line-clamp-1">{cl.conceptTitle}</span>
                        </div>
                        <div className="flex items-center gap-1.5 font-mono text-[10px]">
                          <span className="px-1.5 py-0.5 rounded bg-cerulean-50 text-cerulean-700 font-bold">
                            {cl.totalAds} ads / {cl.uniqueAdvertisers} shop
                          </span>
                          {cl.newAds7d > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold">
                              +{cl.newAds7d} mới ≤7d
                            </span>
                          )}
                          {cl.provenAds14dPlus > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold">
                              {cl.provenAds14dPlus} bền ≥14d
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600">{cl.reasonVi}</p>
                      {cl.domains.length > 0 && (
                        <div className="text-[10px] font-mono text-cerulean-600">
                          Landing domain: {cl.domains.join(', ')}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 5. Candidate Stores Table */}
            <div className="rounded-2xl border border-slate-200/90 overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <StoreIcon className="w-4 h-4 text-coral-500" />
                  Store Shopify / D2C đối thủ để Crawl toàn shop ({discovery.stores.length})
                </div>
                {discovery.stores.length > 0 && (
                  <span className="font-mono text-[11px] text-coral-600 font-bold">
                    Đã chọn {selectedDomains.length}/{discovery.stores.length}
                  </span>
                )}
              </div>

              {discovery.stores.length === 0 ? (
                <div className="p-5 text-center text-slate-500 space-y-1.5">
                  <p className="font-semibold text-slate-700">Chưa có thêm domain store mới trong lượt này.</p>
                  <p className="text-[11px] max-w-md mx-auto">
                    Bạn vẫn có thể lưu trực tiếp danh sách <strong>Sản phẩm lẻ đang Trend</strong> ở bảng trên vào kho nghiên cứu ngay lập tức.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                  {discovery.stores.map((st: DiscoveredStoreCandidate) => {
                    const checked = selectedDomains.includes(st.domain);
                    return (
                      <li
                        key={st.domain}
                        onClick={() => toggleDomain(st.domain)}
                        className={`p-3.5 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                          checked ? 'bg-coral-50/50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-coral-500 border-coral-500 text-white'
                                : 'bg-white border-slate-300'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900">{st.storeName}</span>
                              <span className="font-mono text-[11px] text-slate-500">{st.domain}</span>
                              {st.relevanceLevel === 'high' ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[10px] font-bold">
                                  Khớp ngách ✓ ({st.relevanceScore}%)
                                </span>
                              ) : st.relevanceLevel === 'medium' ? (
                                <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200/80 text-[10px] font-semibold">
                                  Liên quan ({st.relevanceScore}%)
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/80 text-[10px] font-semibold">
                                  Có thể lệch ngách (đã bỏ tích)
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                              {st.isShopify ? (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                                  Shopify ✓
                                </span>
                              ) : st.reachable ? (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 font-semibold">
                                  Web D2C ✓
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">
                                  Cần kiểm tra thủ công
                                </span>
                              )}
                              {st.hasBestSellersRank && (
                                <span className="px-1.5 py-0.5 rounded bg-cerulean-50 text-cerulean-700 border border-cerulean-200 font-bold">
                                  Có R ({st.bestSellersHandle || 'best-sellers'}) ✓
                                </span>
                              )}
                              {st.hasTrendingCollection && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-bold">
                                  Có TR ({st.trendingHandle || 'trending'}) ✓
                                </span>
                              )}
                              {st.adCount > 0 && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold">
                                  {st.adCount} ads từ Meta
                                </span>
                              )}
                            </div>
                            {st.sampleTitles.length > 0 && (
                              <p className="text-[11px] text-slate-500 truncate">
                                Mẫu SP: {st.sampleTitles.join(' · ')}
                              </p>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {discovery.ads.length > 0 && (
              <div className="rounded-2xl border border-blue-200/80 overflow-hidden bg-white">
                <div className="px-4 py-2.5 bg-blue-50/70 border-b border-blue-200/70 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-blue-950 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAds}
                      onChange={(e) => setIncludeAds(e.target.checked)}
                      className="accent-coral-500"
                    />
                    <span>Chi tiết mẫu quảng cáo từ Meta Ad Library ({discovery.ads.length})</span>
                  </label>
                  <span className="text-[10px] font-mono text-blue-700">
                    {includeAds ? 'Sẽ lưu kèm vào mục Quảng cáo' : 'Không lưu Ads'}
                  </span>
                </div>
                <ul className="divide-y divide-slate-100 max-h-52 overflow-y-auto">
                  {discovery.ads.map((ad, idx) => {
                    let landingHost = '';
                    if (ad.landingUrl) {
                      try {
                        landingHost = new URL(ad.landingUrl).hostname.replace(/^www\./, '');
                      } catch {
                        landingHost = '';
                      }
                    }
                    return (
                      <li
                        key={ad.externalAdId || `${ad.advertiserName}-${idx}`}
                        className="p-3 flex items-start justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900">{ad.advertiserName}</span>
                            {landingHost && (
                              <span className="px-1.5 py-0.5 rounded bg-cerulean-50 text-cerulean-700 border border-cerulean-200/80 font-mono text-[10px] font-semibold">
                                {landingHost}
                              </span>
                            )}
                            {typeof ad.activeDays === 'number' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-mono text-[10px] font-bold">
                                {ad.activeDays}d chạy
                              </span>
                            )}
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                              {ad.cta || 'Shop Now'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 line-clamp-2 leading-snug">
                            {ad.hookText || ad.headline || ad.adCopy || 'Mẫu quảng cáo đang chạy trên Meta'}
                          </p>
                        </div>
                        <a
                          href={ad.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-[10px] font-semibold text-slate-700 hover:text-blue-800 transition-colors"
                        >
                          Xem Ad <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* Final Action Bar */}
            <div className="sticky bottom-0 bg-white pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
              <div className="text-[11px] text-slate-600">
                {isOccasionMode && !saveAsNiche ? (
                  <>
                    Gắn sản phẩm đã chọn vào dịp <strong className="text-slate-900">{occasionLabel}</strong> (không tạo ngách mới trên Radar) và xếp lịch crawl store đối thủ.
                  </>
                ) : (
                  <>
                    Lưu thẳng sản phẩm trend kèm <strong className="text-slate-900">Niche TR#</strong> vào Radar Ngách{' '}
                    <strong className="text-slate-900">{nicheName || activeQuery}</strong> và xếp lịch crawl store đối thủ.
                  </>
                )}
              </div>
              <button
                type="button"
                disabled={ingesting || (!saveAsNiche && !hasAnySelection)}
                onClick={() => void handleSaveAndCrawl(false)}
                className="crh-btn-primary px-4 py-2.5 text-xs shrink-0 shadow-crh-glow"
              >
                {ingesting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang lưu vào Kho &amp; Crawl...
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    {ctaLabel}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </SlideOverDrawer>
  );
}
