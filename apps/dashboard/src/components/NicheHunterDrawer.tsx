'use client';

import React, { useEffect, useState } from 'react';
import { NicheDefinition, SUPPORTED_MARKETS, apiErrorMessage } from '@crh/shared';
import { generateNicheResearchLinks } from '@crh/connectors';
import type { DiscoveredStoreCandidate, NicheDiscoveryResponse } from '../lib/niche-discovery';
import { SlideOverDrawer } from './ui/Drawer';
import {
  Check,
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe2,
  Loader2,
  Megaphone,
  Plus,
  Radar,
  Search,
  Sparkles,
  Store as StoreIcon,
  Zap,
} from 'lucide-react';

interface NicheHunterDrawerProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  defaultMarket?: string;
  initialNiche?: NicheDefinition | null;
  onIngested: (result: {
    niche: NicheDefinition;
    createdStores: any[];
    enqueuedJobs: any[];
    savedAdsCount: number;
  }) => Promise<void>;
}

const EXAMPLE_NICHES = [
  { name: 'Skincare & Mỹ phẩm', keywords: 'serum, sunscreen, cleanser, skincare, retinol, lip balm' },
  { name: 'Đồ bếp & Gia dụng', keywords: 'cookware, ceramic pan, kitchen, blender, coffee' },
  { name: 'Thể thao & Pickleball', keywords: 'pickleball, paddle, yoga, pilates, gym, bottle' },
  { name: 'Phụ kiện Công nghệ & Desk', keywords: 'ergonomic, desk mat, mechanical keyboard, magsafe, charger' },
  { name: 'Thú cưng (Pet Care)', keywords: 'dog bed, cat toy, pet collar, dog harness, grooming' },
  { name: 'Quà tặng cá nhân hóa (POD)', keywords: 'personalized, custom mug, ornament, suncatcher, memorial' },
];

export function NicheHunterDrawer({
  open,
  onClose,
  workspaceId,
  defaultMarket = 'US',
  initialNiche = null,
  onIngested,
}: NicheHunterDrawerProps) {
  const [nicheName, setNicheName] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [market, setMarket] = useState(defaultMarket);
  const [seedUrlsText, setSeedUrlsText] = useState('');
  const [scanMetaAds, setScanMetaAds] = useState(true);
  const [matchMode, setMatchMode] = useState<'broad' | 'exact'>('broad');

  const [scanning, setScanning] = useState(false);
  const [ingesting, setIngesting] = useState(false);
  const [error, setError] = useState('');
  const [discovery, setDiscovery] = useState<NicheDiscoveryResponse | null>(null);
  const [selectedDomains, setSelectedDomains] = useState<string[]>([]);
  const [includeAds, setIncludeAds] = useState(true);

  useEffect(() => {
    if (!open) return;
    setError('');
    setDiscovery(null);
    setSelectedDomains([]);
    if (initialNiche) {
      setNicheName(initialNiche.name);
      setKeywordsText((initialNiche.keywords || []).join(', '));
      setMarket(initialNiche.targetMarkets?.[0] || defaultMarket);
    } else {
      setNicheName('');
      setKeywordsText('');
      setMarket(defaultMarket);
    }
    setSeedUrlsText('');
  }, [open, initialNiche, defaultMarket]);

  const activeQuery = (keywordsText.split(/[,;\n]+/)[0] || nicheName || '').trim();
  const liveLinks = activeQuery.length >= 2 ? generateNicheResearchLinks(activeQuery, market) : [];

  const handleDiscover = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = activeQuery || nicheName.trim();
    if (!query || query.length < 2) {
      setError('Nhập tên ngách hoặc từ khóa nghiên cứu (tối thiểu 2 ký tự).');
      return;
    }
    setError('');
    setScanning(true);
    try {
      const response = await fetch('/api/niches/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          keyword: query,
          keywords: keywordsText,
          matchMode,
          country: market,
          seedUrls: seedUrlsText,
          scanMetaAds,
        }),
      });
      const res = await response.json().catch(() => null);
      if (!response.ok || !res?.success) throw new Error(apiErrorMessage(res?.error) || `HTTP ${response.status}`);
      const data: NicheDiscoveryResponse = res.data;
      setDiscovery(data);
      // Pre-select ONLY relevant stores (high/medium relevance or manually pasted URLs) so off-niche noise stays unchecked!
      const relevant = data.stores.filter(
        (s) => (s.isShopify || s.reachable) && s.relevanceLevel !== 'low'
      );
      setSelectedDomains(relevant.map((s) => s.domain));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể quét khám phá ngách.');
    } finally {
      setScanning(false);
    }
  };

  const toggleDomain = (domain: string) => {
    setSelectedDomains((prev) => (prev.includes(domain) ? prev.filter((d) => d !== domain) : [...prev, domain]));
  };

  const handleSaveAndCrawl = async (onlyCreateNiche = false) => {
    const finalName = nicheName.trim() || activeQuery;
    if (!finalName) {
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

      // Combine checked discovered stores + any pasted seed URLs (including URLs pasted after scanning)
      const storesByDomain = new Map<string, { domain: string; storeName?: string; isShopify?: boolean }>();
      if (!onlyCreateNiche) {
        if (discovery) {
          for (const s of discovery.stores) {
            if (selectedDomains.includes(s.domain)) {
              storesByDomain.set(s.domain, { domain: s.domain, storeName: s.storeName, isShopify: s.isShopify });
            }
          }
        }
        if (seedUrlsText.trim()) {
          const scannedSet = new Set((discovery?.stores || []).map((s) => s.domain));
          for (const raw of seedUrlsText.split(/[\s,;\n]+/).map((s) => s.trim()).filter(Boolean)) {
            const cleaned = raw.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0]?.toLowerCase() || '';
            if (!cleaned) continue;
            // Include if not scanned yet (user pasted after scanning or skipped scan)
            if (!discovery || !scannedSet.has(cleaned)) {
              if (!storesByDomain.has(cleaned)) storesByDomain.set(cleaned, { domain: raw });
            }
          }
        }
      }
      const storesToIngest = [...storesByDomain.values()];

      const response = await fetch('/api/niches/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          nicheName: finalName,
          keywords: keywords.length ? keywords : [finalName],
          market,
          stores: storesToIngest,
          ads: !onlyCreateNiche && includeAds && discovery ? discovery.ads : [],
        }),
      });
      const res = await response.json().catch(() => null);
      if (!response.ok || !res?.success) throw new Error(apiErrorMessage(res?.error) || `HTTP ${response.status}`);
      await onIngested(res.data);
      if (Array.isArray(res.data?.warnings) && res.data.warnings.length > 0) {
        setError(res.data.warnings.join(' '));
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu ngách.');
    } finally {
      setIngesting(false);
    }
  };

  return (
    <SlideOverDrawer
      open={open}
      onClose={onClose}
      title={initialNiche ? `Săn thêm đối thủ · ${initialNiche.name}` : 'Khám phá & Tạo Ngách Tự do (Niche Hunter)'}
      subtitle="Nhập bất kỳ ngách hàng nào — không giới hạn ngành. Tự quét đối thủ từ Meta Ads, Search API hoặc dán hàng loạt link Store để crawl R & TR."
      widthClass="max-w-2xl"
    >
      <div className="space-y-5 text-xs">
        {/* Quick Multi-Industry Inspiration Chips (only when creating fresh) */}
        {!initialNiche && (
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
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-teal-50 hover:border-teal-300 hover:text-teal-800 text-[11px] font-semibold text-slate-700 transition-colors"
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
                Tên ngách nghiên cứu *
              </label>
              <input
                id="hunter-niche-name"
                type="text"
                required
                value={nicheName}
                onChange={(e) => setNicheName(e.target.value)}
                placeholder="VD: Kem chống nắng Hàn Quốc, Pickleball, Matcha, Đồ bếp..."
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
              Từ khóa nhận diện &amp; săn đối thủ (ngăn cách bằng dấu phẩy)
            </label>
            <input
              id="hunter-keywords"
              type="text"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="VD: sunscreen, spf 50, korean skincare, uv protection..."
              className="crh-input w-full bg-white"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Từ khóa đầu tiên dùng để quét Meta Ad Library &amp; tìm store; tất cả từ khóa dùng để tự động gom sản phẩm vào ngách này.
            </p>
          </div>

          <div>
            <label htmlFor="hunter-seed-urls" className="block font-bold text-slate-800 mb-1">
              Danh sách URL Store đối thủ đã biết (tùy chọn — mỗi dòng 1 domain)
            </label>
            <textarea
              id="hunter-seed-urls"
              rows={3}
              value={seedUrlsText}
              onChange={(e) => setSeedUrlsText(e.target.value)}
              placeholder={'https://beautyofjoseon.com\nhttps://www.glossier.com\nhttps://theordinary.com'}
              className="crh-input w-full bg-white font-mono text-[11px]"
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Hệ thống sẽ kiểm tra live từng domain (Shopify, Best-Sellers Rank `R`, Trending `TR`) trước khi đưa vào hàng đợi crawl.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={scanMetaAds}
                  onChange={(e) => setScanMetaAds(e.target.checked)}
                  className="accent-teal-600 rounded"
                />
                <span>Quét Meta Ad Library</span>
              </label>

              {scanMetaAds && (
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMatchMode('broad')}
                    className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                      matchMode === 'broad'
                        ? 'bg-obsidian-900 text-teal-300'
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
                        ? 'bg-obsidian-900 text-teal-300'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chính xác cụm từ
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={ingesting || scanning || !nicheName.trim()}
                onClick={() => void handleSaveAndCrawl(true)}
                className="crh-btn-secondary px-3 py-2 text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Lưu ngách ngay
              </button>
              <button
                type="submit"
                disabled={scanning || ingesting}
                className="crh-btn-primary px-4 py-2 text-xs"
              >
                {scanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang săn dữ liệu...
                  </>
                ) : (
                  <>
                    <Search className="w-3.5 h-3.5" /> Săn Store &amp; Ads cho Ngách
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

        {/* Instant Multi-Platform Launchpad (always available as soon as keyword is typed) */}
        {liveLinks.length > 0 && (
          <div className="p-4 rounded-2xl bg-white border border-slate-200/90 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-teal-600" />
                Mở nhanh 6 nguồn tìm sản phẩm &amp; đối thủ cho &ldquo;{activeQuery}&rdquo; ({market})
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {liveLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.description}
                  className="flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl border border-slate-200/90 bg-slate-50/70 hover:bg-teal-50 hover:border-teal-300 text-slate-800 hover:text-teal-900 font-semibold transition-colors"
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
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
                    <Globe2 className="w-3.5 h-3.5 text-teal-600" /> Web Search API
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

            {/* Candidate Stores Table */}
            <div className="rounded-2xl border border-slate-200/90 overflow-hidden bg-white">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <StoreIcon className="w-4 h-4 text-teal-600" />
                  Store đối thủ đã kiểm tra ({discovery.stores.length})
                </div>
                {discovery.stores.length > 0 && (
                  <span className="font-mono text-[11px] text-teal-700 font-bold">
                    Đã chọn {selectedDomains.length}/{discovery.stores.length}
                  </span>
                )}
              </div>

              {discovery.stores.length === 0 ? (
                <div className="p-6 text-center text-slate-500 space-y-2">
                  <p className="font-semibold text-slate-700">Chưa tìm thấy domain store tự động trong lượt quét này.</p>
                  <p className="text-[11px] max-w-md mx-auto">
                    Bạn có thể bấm vào các link tra cứu ở trên (Meta Ad Library / Google D2C / Amazon), dán domain tìm được vào ô danh sách URL phía trên, hoặc dán API key tìm kiếm trực tiếp trong mục <strong>Cài đặt &amp; Cắm Tool</strong> để tự động tìm 20–50 store trên Google.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {discovery.stores.map((st: DiscoveredStoreCandidate) => {
                    const checked = selectedDomains.includes(st.domain);
                    return (
                      <li
                        key={st.domain}
                        onClick={() => toggleDomain(st.domain)}
                        className={`p-3.5 flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                          checked ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span
                            className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-teal-600 border-teal-600 text-white'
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
                                <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 font-bold">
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
                              {st.matchedTerms && st.matchedTerms.length > 0 && (
                                <span className="text-[10px] font-mono text-slate-400">
                                  Khớp: {st.matchedTerms.join(', ')}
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
                      className="accent-teal-600"
                    />
                    <span>Quảng cáo phát hiện từ Meta Ad Library ({discovery.ads.length})</span>
                  </label>
                  <span className="text-[10px] font-mono text-blue-700">
                    {includeAds ? 'Sẽ lưu kèm vào mục Quảng cáo' : 'Không lưu Ads'}
                  </span>
                </div>
                <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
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
                      <li key={ad.externalAdId || `${ad.advertiserName}-${idx}`} className="p-3 flex items-start justify-between gap-3 hover:bg-slate-50/70">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-900">{ad.advertiserName}</span>
                            {landingHost && (
                              <span className="px-1.5 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200/80 font-mono text-[10px] font-semibold">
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
              <div className="text-[11px] text-slate-500">
                Tự cấp phép domain, gắn ngách <strong className="text-slate-900">{nicheName || activeQuery}</strong> và khởi chạy Worker crawl ngay.
              </div>
              <button
                type="button"
                disabled={ingesting}
                onClick={() => void handleSaveAndCrawl(false)}
                className="crh-btn-primary px-4 py-2.5 text-xs shrink-0 shadow-crh-glow"
              >
                {ingesting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang lưu &amp; Crawl...
                  </>
                ) : (
                  <>
                    <Zap className="w-3.5 h-3.5" />
                    {selectedDomains.length > 0
                      ? `Tạo Ngách & Crawl ${selectedDomains.length} Store`
                      : 'Lưu Ngách này'}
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
