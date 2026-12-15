'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Ad,
  Product,
  Store,
  AdPlatform,
  CreativeFormat,
  ObservationStatus,
  EvidenceStatus,
  SUPPORTED_MARKETS,
  OBSERVATION_STATUS_LABELS,
  EVIDENCE_STATUS_LABELS,
  getMarketDisplay,
  apiErrorMessage,
} from '@crh/shared';
import {
  generateGoogleTransparencyUrl,
  generateGoogleTrendsUrl,
  generateMetaAdLibraryUrl,
  generateTikTokCreativeCenterUrl,
} from '@crh/connectors';
import { clusterAdsByVelocity } from '@crh/analysis';
import { ModalDialog } from './ui/Drawer';
import { ProductCombobox } from './ui/ProductCombobox';
import { GoogleAdvertiserIntelPanel } from './GoogleAdvertiserIntelPanel';
import {
  Megaphone,
  ExternalLink,
  Plus,
  Search,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Radar,
  Flame,
  FlaskConical,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  TrendingUp,
} from 'lucide-react';

interface AdsViewProps {
  workspaceId: string;
  ads: Ad[];
  products: Product[];
  stores?: Store[];
  defaultMarket?: string;
  onAddAd: (ad: any) => Promise<Ad | void>;
  onUpdateAd: (id: string, updates: any) => Promise<void>;
  onDeleteAd?: (id: string) => Promise<void>;
  onAdsRefreshed?: (ads: Ad[]) => void;
  onLaunchExperimentFromAd?: (ad: Ad) => void;
  initialAdvertiserIntel?: { query: string; country?: string; nonce: number } | null;
  onQuickAddSisterStore?: (domain: string, country: string) => Promise<void>;
}

function getActiveDays(ad: Ad): number | null {
  if (typeof ad.activeDays === 'number' && Number.isFinite(ad.activeDays)) return ad.activeDays;
  const ref = ad.sourceReportedStartAt || ad.firstSeenAt;
  if (!ref) return null;
  const start = Date.parse(ref);
  if (!Number.isFinite(start)) return null;
  return Math.max(0, Math.floor((Date.now() - start) / 86400000));
}

export function AdsView({
  workspaceId,
  ads,
  products,
  stores = [],
  defaultMarket = 'VN',
  onAddAd,
  onUpdateAd,
  onDeleteAd,
  onAdsRefreshed,
  onLaunchExperimentFromAd,
  initialAdvertiserIntel,
  onQuickAddSisterStore,
}: AdsViewProps) {
  // Filters
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [evidenceFilter, setEvidenceFilter] = useState('ALL');
  const [onlyWinning, setOnlyWinning] = useState(false);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Auto-Discovery State
  const [discoverQuery, setDiscoverQuery] = useState(stores[0]?.name || '');
  const [discoverPlatform, setDiscoverPlatform] = useState<'meta' | 'google'>('meta');
  const [discoverCountry, setDiscoverCountry] = useState(stores[0]?.targetMarkets?.[0] || defaultMarket);
  const [discoverStoreId, setDiscoverStoreId] = useState(stores[0]?.id || '');
  const [discovering, setDiscovering] = useState(false);
  const [discoverBanner, setDiscoverBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
    fallbackUrl?: string;
  } | null>(null);

  // Per-card AI teardown state
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [expandedAiId, setExpandedAiId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [relinking, setRelinking] = useState(false);

  // Add Ad Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    advertiserName: stores[0]?.name || '',
    platform: AdPlatform.META,
    format: CreativeFormat.VIDEO,
    headline: '',
    productId: '',
    storeId: stores[0]?.id || '',
    country: defaultMarket,
    sourceUrl: '',
    landingUrl: '',
    adCopy: '',
    hookText: '',
    problemStated: '',
    benefitClaimed: '',
    proofMechanism: '',
    offerPresented: '',
    assumedAudience: '',
    researcherNotes: '',
    cta: 'Shop Now',
    status: ObservationStatus.UNKNOWN,
    evidenceStatus: EvidenceStatus.UNVERIFIED,
    evidenceUrl: '',
    recordedBy: 'Researcher',
    allowDuplicate: false,
  });

  // Verification Modal
  const [verifyingAd, setVerifyingAd] = useState<Ad | null>(null);
  const [verifyForm, setVerifyForm] = useState<{
    evidenceStatus: EvidenceStatus;
    evidenceUrl: string;
    verificationNote: string;
    verifiedBy: string;
  }>({
    evidenceStatus: EvidenceStatus.VERIFIED,
    evidenceUrl: '',
    verificationNote: '',
    verifiedBy: '',
  });

  const stats = useMemo(() => {
    let active = 0;
    let winning = 0;
    let verified = 0;
    let analyzed = 0;
    let linked = 0;
    for (const ad of ads) {
      if (ad.status === ObservationStatus.OBSERVED_ACTIVE) active++;
      const days = getActiveDays(ad);
      if (days != null && days >= 14) winning++;
      if (ad.evidenceStatus === EvidenceStatus.VERIFIED) verified++;
      if (ad.aiAnalysis?.counterAngles?.length) analyzed++;
      if (ad.productId) linked++;
    }
    return { total: ads.length, active, winning, verified, analyzed, linked };
  }, [ads]);

  const activeStores = useMemo(() => stores.filter((s) => !s.isArchived), [stores]);

  const handleRelinkProducts = async () => {
    setRelinking(true);
    setDiscoverBanner(null);
    try {
      const res = await fetch('/api/ads/relink', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      }).then((r) => r.json());
      if (!res.success) {
        setDiscoverBanner({ tone: 'err', text: apiErrorMessage(res.error) || 'Không thể liên kết quảng cáo với sản phẩm.' });
        return;
      }
      if (Array.isArray(res.data?.ads)) {
        onAdsRefreshed?.(res.data.ads);
      }
      const lp = res.data?.linkedProducts ?? 0;
      const ls = res.data?.linkedStores ?? 0;
      setDiscoverBanner({
        tone: lp > 0 || ls > 0 ? 'ok' : 'warn',
        text:
          lp > 0 || ls > 0
            ? `Đã tự động liên kết ${lp} quảng cáo với sản phẩm và ${ls} với store (theo URL trang đích).`
            : `Đã quét ${res.data?.scannedAds ?? ads.length} mẫu quảng cáo — chưa tìm thấy thêm URL trang đích nào khớp sản phẩm đã crawl.`,
      });
    } catch (err) {
      setDiscoverBanner({ tone: 'err', text: err instanceof Error ? err.message : 'Lỗi kết nối.' });
    } finally {
      setRelinking(false);
    }
  };

  const velocityClusters = useMemo(() => {
    return clusterAdsByVelocity(ads).filter(
      (c) => c.totalAds >= 2 || c.newAds7d >= 2 || c.provenAds14dPlus >= 1
    );
  }, [ads]);

  const activeClusterAdIds = useMemo(() => {
    if (!selectedClusterId) return null;
    const found = velocityClusters.find((c) => c.clusterId === selectedClusterId);
    return found ? new Set(found.adRefs) : null;
  }, [selectedClusterId, velocityClusters]);

  useEffect(() => {
    setSelectedClusterId(null);
  }, [workspaceId]);

  useEffect(() => {
    if (selectedClusterId && !activeClusterAdIds) {
      setSelectedClusterId(null);
    }
  }, [selectedClusterId, activeClusterAdIds]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ads.filter((ad) => {
      if (activeClusterAdIds && !activeClusterAdIds.has(ad.id) && !(ad.externalAdId && activeClusterAdIds.has(ad.externalAdId))) {
        return false;
      }
      if (platformFilter !== 'ALL' && ad.platform !== platformFilter) return false;
      if (statusFilter !== 'ALL' && ad.status !== statusFilter) return false;
      if (evidenceFilter !== 'ALL' && ad.evidenceStatus !== evidenceFilter) return false;
      if (onlyWinning) {
        const d = getActiveDays(ad);
        if (d == null || d < 14) return false;
      }
      if (q) {
        const hay = `${ad.advertiserName} ${ad.headline || ''} ${ad.hookText || ''} ${ad.adCopy || ''} ${ad.aiAnalysis?.angle || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [ads, activeClusterAdIds, platformFilter, statusFilter, evidenceFilter, onlyWinning, search]);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const handleDiscoverAds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discoverQuery.trim()) return;
    setDiscovering(true);
    setDiscoverBanner(null);
    try {
      const res = await fetch('/api/ads/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          query: discoverQuery.trim(),
          platform: discoverPlatform,
          country: discoverCountry,
          storeId: discoverStoreId || undefined,
          limit: 12,
        }),
      }).then((r) => r.json());

      if (!res.success) {
        setDiscoverBanner({ tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }

      const d = res.data;
      if (d.ads?.length && onAdsRefreshed) {
        const listRes = await fetch(`/api/ads?workspaceId=${encodeURIComponent(workspaceId)}`).then((r) => r.json());
        if (listRes.success) onAdsRefreshed(listRes.data);
      }
      setDiscoverBanner({
        tone: d.discovered > 0 ? 'ok' : 'warn',
        text: `${d.message}${d.discovered > 0 ? ` (Mới: ${d.created}, Cập nhật: ${d.updated})` : ''}`,
        fallbackUrl: d.fallbackUrl,
      });
    } catch (err) {
      setDiscoverBanner({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Lỗi khi quét thư viện quảng cáo.',
      });
    } finally {
      setDiscovering(false);
    }
  };

  const handleAiTeardownCard = async (ad: Ad) => {
    setAnalyzingId(ad.id);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ad_teardown',
          workspaceId,
          adId: ad.id,
          save: true,
        }),
      }).then((r) => r.json());

      if (res.success && res.data?.ad) {
        await onUpdateAd(ad.id, {
          hookText: res.data.ad.hookText,
          problemStated: res.data.ad.problemStated,
          benefitClaimed: res.data.ad.benefitClaimed,
          proofMechanism: res.data.ad.proofMechanism,
          offerPresented: res.data.ad.offerPresented,
          assumedAudience: res.data.ad.assumedAudience,
          aiAnalysis: res.data.ad.aiAnalysis,
        });
        setExpandedAiId(ad.id);
      }
    } finally {
      setAnalyzingId(null);
    }
  };

  const handleAiAutoFillForm = async () => {
    if (!formData.adCopy.trim() && !formData.hookText.trim() && !formData.headline.trim()) return;
    setAutoFilling(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ad_teardown',
          workspaceId,
          save: false,
          advertiserName: formData.advertiserName,
          headline: formData.headline,
          adCopy: formData.adCopy,
          hookText: formData.hookText,
          cta: formData.cta,
          platform: formData.platform,
          productId: formData.productId || undefined,
        }),
      }).then((r) => r.json());
      if (res.success && res.data) {
        setShowAdvanced(true);
        setFormData((prev) => ({
          ...prev,
          hookText: prev.hookText || res.data.hookText || '',
          problemStated: res.data.problemStated || prev.problemStated,
          benefitClaimed: res.data.benefitClaimed || prev.benefitClaimed,
          proofMechanism: res.data.proofMechanism || prev.proofMechanism,
          offerPresented: res.data.offerPresented || prev.offerPresented,
          assumedAudience: res.data.assumedAudience || prev.assumedAudience,
        }));
      }
    } finally {
      setAutoFilling(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (formData.sourceUrl) {
      try {
        new URL(formData.sourceUrl);
      } catch {
        setFormError('URL Thư viện Quảng cáo (Source URL) không đúng định dạng HTTP/HTTPS.');
        return;
      }
    }
    if (formData.landingUrl) {
      try {
        new URL(formData.landingUrl);
      } catch {
        setFormError('URL Trang đích (Landing URL) không đúng định dạng HTTP/HTTPS.');
        return;
      }
    }

    setSubmitting(true);
    try {
      await onAddAd({
        ...formData,
        productId: formData.productId || undefined,
        storeId: formData.storeId || undefined,
        dataMode: 'user_entered',
        isDemo: false,
      });
      setIsModalOpen(false);
      setFormData((prev) => ({
        ...prev,
        headline: '',
        sourceUrl: '',
        landingUrl: '',
        adCopy: '',
        hookText: '',
        problemStated: '',
        benefitClaimed: '',
        proofMechanism: '',
        offerPresented: '',
        assumedAudience: '',
        researcherNotes: '',
      }));
    } catch (err: any) {
      setFormError(err.message || 'Lỗi khi lưu ad creative.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyingAd) return;
    setSubmitting(true);
    try {
      await onUpdateAd(verifyingAd.id, {
        evidenceStatus: verifyForm.evidenceStatus,
        evidenceUrl: verifyForm.evidenceUrl || undefined,
        verificationNote: verifyForm.verificationNote || null,
        verifiedBy: verifyForm.verifiedBy,
      });
      setVerifyingAd(null);
    } finally {
      setSubmitting(false);
    }
  };

  const getPlatformBadge = (platform: string) => {
    switch (platform) {
      case AdPlatform.META:
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200/80">META ADS</span>;
      case AdPlatform.TIKTOK:
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-900 text-white">TIKTOK ADS</span>;
      case AdPlatform.GOOGLE:
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200/80">GOOGLE ADS</span>;
      default:
        return <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">{platform.toUpperCase()}</span>;
    }
  };

  const getStatusBadge = (status: string) => {
    const label = OBSERVATION_STATUS_LABELS[status] || status;
    if (status === ObservationStatus.OBSERVED_ACTIVE) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">● {label}</span>;
    }
    if (status === ObservationStatus.OBSERVED_INACTIVE || status === ObservationStatus.NOT_SEEN) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">○ {label}</span>;
    }
    return <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200/80">? {label}</span>;
  };

  const getEvidenceBadge = (status: string) => {
    const label = EVIDENCE_STATUS_LABELS[status] || status;
    if (status === EvidenceStatus.VERIFIED) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80">✓ {label}</span>;
    }
    if (status === EvidenceStatus.DISPUTED) {
      return <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200/80">✗ {label}</span>;
    }
    return <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-600">{label}</span>;
  };

  const activeQuery = discoverQuery.trim() || stores[0]?.name || 'fashion';

  return (
    <div className="space-y-6">
      {/* Quiet Precision Bento Ad Intelligence Discovery Center */}
      <section className="crh-banner p-5 sm:p-6 space-y-4">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-coral-50 border border-coral-200/80 text-[10px] font-mono font-bold text-coral-600 uppercase tracking-wider">
              <Radar className="w-3 h-3" aria-hidden />
              Ad Intelligence &amp; Creative Teardown
            </div>
            <h2 className="mt-2 text-lg sm:text-xl font-bold tracking-tight text-slate-900">
              Quét quảng cáo đối thủ &amp; Bóc tách góc đánh Winning Ads
            </h2>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl leading-relaxed">
              Tự động thu thập mẫu quảng cáo công khai từ Meta Ad Library / Google Ads Transparency, chấm điểm Hook 3 giây đầu và chuyển thẳng thành chiến dịch thử nghiệm đối trọng.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
            {ads.length > 0 && stats.linked < ads.length && (
              <button
                type="button"
                disabled={relinking}
                onClick={() => void handleRelinkProducts()}
                title={`Đang liên kết ${stats.linked}/${ads.length} mẫu Ads với sản phẩm. Bấm để tự khớp URL trang đích với sản phẩm đã crawl.`}
                className="crh-btn-secondary px-3.5 py-2.5 text-xs"
              >
                {relinking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                {relinking ? 'Đang khớp...' : `Liên kết SP (${stats.linked}/${ads.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="crh-btn-primary px-4 py-2.5 text-xs"
            >
              <Plus className="w-4 h-4" /> Ghi nhận Ad thủ công
            </button>
          </div>
        </div>

        {/* Store quick-select chips */}
        {activeStores.length > 0 && (
          <div className="relative z-10 flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-500 font-medium mr-1">Chọn nhanh Store:</span>
            {activeStores.slice(0, 8).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setDiscoverQuery(s.name);
                  setDiscoverStoreId(s.id);
                  if (s.targetMarkets?.[0]) setDiscoverCountry(s.targetMarkets[0]);
                }}
                className={`px-2.5 py-1 rounded-full border font-semibold transition-colors ${
                  discoverStoreId === s.id
                    ? 'bg-coral-50 border-coral-300 text-coral-700'
                    : 'bg-slate-50 border-slate-200/80 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {s.name} ({s.domain})
              </button>
            ))}
          </div>
        )}

        {/* Auto-Discover Form */}
        <form
          onSubmit={handleDiscoverAds}
          className="relative z-10 flex flex-col md:flex-row items-stretch md:items-center gap-2 p-2 rounded-2xl bg-slate-50/90 border border-slate-200/80"
        >
          <div className="flex rounded-xl bg-slate-200/70 p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setDiscoverPlatform('meta')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                discoverPlatform === 'meta' ? 'bg-white text-slate-900 shadow-crh-pill' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Meta Ad Library
            </button>
            <button
              type="button"
              onClick={() => setDiscoverPlatform('google')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                discoverPlatform === 'google' ? 'bg-white text-slate-900 shadow-crh-pill' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Google Ads
            </button>
          </div>

          <input
            type="text"
            aria-label="Từ khóa thương hiệu hoặc domain cần quét ads"
            value={discoverQuery}
            onChange={(e) => {
              setDiscoverQuery(e.target.value);
              setDiscoverStoreId('');
            }}
            placeholder="Nhập tên thương hiệu, domain hoặc sản phẩm (vd: YODY, yody.vn, áo polo)..."
            className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white border border-slate-200/80 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-coral-500 font-mono"
          />

          <select
            aria-label="Quốc gia quét ads"
            value={discoverCountry}
            onChange={(e) => setDiscoverCountry(e.target.value)}
            className="crh-select px-2.5 py-2 text-xs font-semibold"
          >
            {SUPPORTED_MARKETS.map((m) => (
              <option key={m.code} value={m.code}>
                {m.flag} {m.code}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={discovering || !discoverQuery.trim()}
            className="crh-btn-primary px-4 py-2 text-xs shrink-0"
          >
            {discovering ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
            {discovering ? 'Đang quét...' : 'Quét Ads tự động'}
          </button>
        </form>

        {/* Direct External Research Links */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-500">Mở nhanh trang gốc ({discoverCountry}):</span>
          <a
            href={generateMetaAdLibraryUrl(activeQuery, discoverCountry)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-blue-700 font-semibold transition"
          >
            Meta Ad Library <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={generateTikTokCreativeCenterUrl(discoverCountry)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-700 font-semibold transition"
          >
            TikTok Top Ads <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={generateGoogleTransparencyUrl(activeQuery, discoverCountry)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-800 font-semibold transition"
          >
            Google Transparency <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={generateGoogleTrendsUrl(activeQuery, discoverCountry)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-emerald-700 font-semibold transition"
          >
            <TrendingUp className="w-3 h-3" /> Google Trends <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {discoverBanner && (
          <div
            role="status"
            className={`relative z-10 p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              discoverBanner.tone === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : discoverBanner.tone === 'warn'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span className="flex items-center gap-2">
              {discoverBanner.tone === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              {discoverBanner.text}
            </span>
            {discoverBanner.fallbackUrl && (
              <a
                href={discoverBanner.fallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="crh-btn-secondary px-2.5 py-1 text-[11px] shrink-0"
              >
                Mở Ad Library <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </section>

      {/* Google Ads Transparency Advertiser Intelligence Panel */}
      <GoogleAdvertiserIntelPanel
        workspaceId={workspaceId}
        stores={stores}
        defaultMarket={defaultMarket}
        initialRequest={initialAdvertiserIntel}
        onSaveCreativeAsAd={onAddAd}
        onQuickAddSisterStore={onQuickAddSisterStore}
      />

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Tổng mẫu Ads', value: stats.total, accent: 'text-slate-900', onClick: () => { setOnlyWinning(false); setStatusFilter('ALL'); setEvidenceFilter('ALL'); setSelectedClusterId(null); } },
          { label: 'Đang chạy (Active)', value: stats.active, accent: 'text-emerald-700', onClick: () => setStatusFilter(statusFilter === ObservationStatus.OBSERVED_ACTIVE ? 'ALL' : ObservationStatus.OBSERVED_ACTIVE) },
          { label: 'Winning Ads (≥14 ngày)', value: stats.winning, accent: 'text-amber-600', onClick: () => setOnlyWinning((v) => !v), highlight: onlyWinning },
          { label: 'Đã AI Bóc tách', value: stats.analyzed, accent: 'text-coral-600' },
          { label: 'Đã thẩm định', value: stats.verified, accent: 'text-cerulean-600', onClick: () => setEvidenceFilter(evidenceFilter === EvidenceStatus.VERIFIED ? 'ALL' : EvidenceStatus.VERIFIED) },
        ].map((tile) => (
          <button
            key={tile.label}
            type="button"
            onClick={tile.onClick}
            className={`crh-card p-4 text-left transition-all ${
              tile.highlight ? 'border-amber-400 ring-2 ring-amber-400/20' : 'hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-500">{tile.label}</div>
            <div className={`mt-1 text-2xl font-extrabold font-mono tabular-nums ${tile.accent}`}>
              {tile.value.toLocaleString('en-US')}
            </div>
          </button>
        ))}
      </div>

      {/* Ad Velocity & Creative Replication Clusters */}
      {velocityClusters.length > 0 && (
        <section data-tour="ads-velocity" className="crh-card p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-rose-600" />
              Cụm Quảng cáo Nhân bản &amp; Sóng Đa Shop ({velocityClusters.length} cụm nổi bật)
            </div>
            {selectedClusterId ? (
              <button
                type="button"
                onClick={() => setSelectedClusterId(null)}
                className="text-[11px] font-bold text-coral-600 hover:underline"
              >
                Bỏ lọc cụm (Xem toàn bộ {ads.length} ads)
              </button>
            ) : (
              <span className="text-[11px] text-slate-500">
                Bấm vào từng cụm để lọc đúng các mẫu quảng cáo cùng sản phẩm / câu quote
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            {velocityClusters.slice(0, 6).map((cl) => {
              const isSelected = selectedClusterId === cl.clusterId;
              return (
                <button
                  key={cl.clusterId}
                  type="button"
                  onClick={() => setSelectedClusterId(isSelected ? null : cl.clusterId)}
                  className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                    isSelected
                      ? 'border-coral-500 bg-coral-50/60 ring-2 ring-coral-500/15'
                      : 'border-slate-200/90 bg-slate-50/60 hover:border-coral-300 hover:bg-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        cl.velocityTier === 'multi_store_wave'
                          ? 'bg-rose-100 text-rose-800'
                          : cl.velocityTier === 'scaling_hot'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {cl.velocityLabel}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-slate-700">
                      {cl.totalAds} ads · {cl.uniqueAdvertisers} shop
                    </span>
                  </div>
                  <div className="font-bold text-slate-900 line-clamp-1">{cl.conceptTitle}</div>
                  <div className="text-[11px] text-slate-500 line-clamp-1">{cl.reasonVi}</div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div data-tour="ads-filters" className="crh-card p-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            aria-label="Tìm kiếm theo hook, nội dung copy hoặc thương hiệu"
            placeholder="Tìm hook 3s, góc đánh, copy, advertiser..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="crh-input w-full pl-9 pr-3 py-2"
          />
        </div>

        <select
          aria-label="Lọc theo nền tảng quảng cáo"
          value={platformFilter}
          onChange={(e) => setPlatformFilter(e.target.value)}
          className="crh-select px-2.5 py-2"
        >
          <option value="ALL">Tất cả nền tảng</option>
          <option value={AdPlatform.META}>Meta Ads</option>
          <option value={AdPlatform.TIKTOK}>TikTok Top Ads</option>
          <option value={AdPlatform.GOOGLE}>Google Ads</option>
        </select>

        <select
          aria-label="Lọc theo trạng thái quan sát"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="crh-select px-2.5 py-2"
        >
          <option value="ALL">Mọi trạng thái</option>
          {Object.entries(OBSERVATION_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => setOnlyWinning((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
            onlyWinning
              ? 'bg-amber-50 border-amber-300 text-amber-800'
              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
          }`}
        >
          <Flame className="w-3.5 h-3.5" />
          Winning ≥14 ngày
        </button>
      </div>

      {/* Empty / Filtered States */}
      {ads.length === 0 ? (
        <div className="crh-card p-12 text-center space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center mx-auto">
            <Megaphone className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Chưa có mẫu quảng cáo đối thủ nào
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Bấm <strong>Quét Ads tự động</strong> ngay phía trên để thu thập quảng cáo công khai của đối thủ, hoặc ghi nhận thủ công một mẫu ad kèm AI tự bóc tách Hook 3 giây đầu.
          </p>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="crh-btn-primary px-4 py-2.5 text-xs"
          >
            <Plus className="w-4 h-4" /> Ghi nhận Ad Creative Đầu tiên
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="crh-card p-8 text-center space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Không tìm thấy mẫu quảng cáo nào khớp bộ lọc</h3>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setPlatformFilter('ALL');
              setStatusFilter('ALL');
              setEvidenceFilter('ALL');
              setOnlyWinning(false);
            }}
            className="crh-btn-secondary px-3.5 py-1.5 text-xs"
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((ad) => {
            const linkedProd = ad.productId ? productMap.get(ad.productId) : undefined;
            const days = getActiveDays(ad);
            const isWinning = days != null && days >= 14;
            const ai = ad.aiAnalysis;
            const isExpanded = expandedAiId === ad.id;

            return (
              <div
                key={ad.id}
                className="crh-card-interactive overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {/* Card Header */}
                  <div className="p-4 bg-slate-50/75 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {getPlatformBadge(ad.platform)}
                      <span className="text-xs font-bold text-slate-900 truncate">{ad.advertiserName}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {days != null && (
                        <span
                          title="Số ngày quan sát quảng cáo hoạt động"
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                            isWinning
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {isWinning && <Flame className="w-3 h-3 text-amber-600" />}
                          {days}d
                        </span>
                      )}
                      {ai?.hookScore != null && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-coral-50 text-coral-700 border border-coral-200/80">
                          Hook {ai.hookScore}/100
                        </span>
                      )}
                      {getStatusBadge(ad.status)}
                    </div>
                  </div>

                  {/* Creative Media */}
                  {ad.creativeMediaUrl && (
                    <div className="relative h-44 bg-slate-900 overflow-hidden">
                      <img
                        src={ad.creativeMediaUrl}
                        alt={ad.headline || 'Creative Media'}
                        className="w-full h-full object-cover opacity-95"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-transparent to-transparent flex items-end p-3">
                        <span className="text-white text-xs font-bold line-clamp-2">{ad.headline}</span>
                      </div>
                    </div>
                  )}

                  {/* Content Breakdown */}
                  <div className="p-4 space-y-3 text-xs">
                    {linkedProd && (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                        <span className="text-slate-400 shrink-0">SP liên kết:</span>
                        <span className="font-semibold text-slate-800 truncate">{linkedProd.title}</span>
                      </div>
                    )}

                    {ad.hookText && (
                      <div className="bg-amber-50/75 p-2.5 rounded-xl border border-amber-200/80">
                        <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
                          ⚡ Hook 3 giây đầu
                        </span>
                        <p className="text-slate-900 font-semibold mt-0.5 leading-snug">&ldquo;{ad.hookText}&rdquo;</p>
                      </div>
                    )}

                    {ad.problemStated && (
                      <div>
                        <span className="text-[10px] font-bold text-rose-700 uppercase">Pain Point:</span>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{ad.problemStated}</p>
                      </div>
                    )}

                    {ad.benefitClaimed && (
                      <div>
                        <span className="text-[10px] font-bold text-emerald-700 uppercase">Lợi ích tuyên bố:</span>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">{ad.benefitClaimed}</p>
                      </div>
                    )}

                    {ad.proofMechanism && (
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                        <span className="font-bold text-cerulean-700">Bằng chứng: </span>
                        <span className="text-slate-700">{ad.proofMechanism}</span>
                      </div>
                    )}

                    {/* AI Strategic Teardown & Counter-Angles */}
                    {ai && (
                      <div className="rounded-xl border border-coral-200/80 bg-coral-50/50 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-coral-800 uppercase tracking-wider">
                            <Sparkles className="w-3 h-3 text-coral-500" />
                            Góc đánh AI: {ai.angle}
                          </span>
                          <button
                            type="button"
                            onClick={() => setExpandedAiId(isExpanded ? null : ad.id)}
                            className="text-[10px] font-bold text-coral-600 hover:underline flex items-center gap-0.5 shrink-0"
                          >
                            {isExpanded ? 'Thu gọn' : 'Xem đối trọng'}
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        </div>
                        {isExpanded && (
                          <div className="space-y-2 pt-1.5 border-t border-coral-200/60 text-[11px]">
                            {ai.emotionalTrigger && (
                              <p className="text-slate-700">
                                <strong className="text-slate-900">Động lực cảm xúc:</strong> {ai.emotionalTrigger}
                              </p>
                            )}
                            {ai.weaknesses?.length > 0 && (
                              <div>
                                <strong className="text-rose-700">Điểm yếu đối thủ:</strong>
                                <ul className="mt-0.5 list-disc pl-4 text-slate-600 space-y-0.5">
                                  {ai.weaknesses.map((w, i) => (
                                    <li key={i}>{w}</li>
                                  ))}
                                </ul>
                              </div>
                            )}
                            {ai.counterAngles?.length > 0 && (
                              <div>
                                <strong className="text-coral-800">3 Góc đánh đối trọng đề xuất:</strong>
                                <ul className="mt-1 space-y-1">
                                  {ai.counterAngles.map((c, i) => (
                                    <li key={i} className="p-2 rounded-lg bg-white border border-coral-100 text-slate-800 leading-snug">
                                      {c}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                      <span>{ad.country} · {getEvidenceBadge(ad.evidenceStatus)}</span>
                      <span>
                        {ad.sourceReportedStartAt
                          ? `Chạy từ ${new Date(ad.sourceReportedStartAt).toLocaleDateString('vi-VN')}`
                          : ad.firstSeenAt
                            ? `Thấy ${new Date(ad.firstSeenAt).toLocaleDateString('vi-VN')}`
                            : 'Mới ghi nhận'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="px-4 py-3 bg-slate-50/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={analyzingId === ad.id}
                      onClick={() => handleAiTeardownCard(ad)}
                      className="crh-btn-coral-soft px-2.5 py-1.5 text-[11px]"
                    >
                      {analyzingId === ad.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      {ai ? 'Phân tích lại' : 'AI Bóc tách'}
                    </button>

                    {onLaunchExperimentFromAd && (
                      <button
                        type="button"
                        onClick={() => onLaunchExperimentFromAd(ad)}
                        className="crh-btn-primary px-2.5 py-1.5 text-[11px]"
                      >
                        <FlaskConical className="w-3 h-3" />
                        Test Campaign
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      title="Thẩm định bằng chứng"
                      onClick={() => {
                        setVerifyingAd(ad);
                        setVerifyForm({
                          evidenceStatus: ad.evidenceStatus,
                          evidenceUrl: ad.evidenceUrl || '',
                          verificationNote: '',
                          verifiedBy: ad.verifiedBy || 'Researcher',
                        });
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-coral-600 hover:bg-white border border-transparent hover:border-slate-200 transition"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                    </button>

                    <a
                      href={ad.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Mở nguồn Ad Library"
                      className="p-1.5 rounded-lg text-slate-500 hover:text-coral-600 hover:bg-white border border-transparent hover:border-slate-200 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>

                    {onDeleteAd && (
                      <button
                        type="button"
                        title="Xóa mẫu quảng cáo"
                        disabled={deletingId === ad.id}
                        onClick={async () => {
                          setDeletingId(ad.id);
                          try {
                            await onDeleteAd(ad.id);
                          } finally {
                            setDeletingId(null);
                          }
                        }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Add Ad (Portal-anchored + Searchable ProductCombobox + AI Autofill) */}
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Ghi nhận Ad Creative Đối thủ Mới"
        description="Dán nội dung quảng cáo và bấm AI Tự bóc tách để tự điền Hook 3s, Pain Point, Lợi ích và Bằng chứng"
        maxWidthClass="max-w-xl"
      >
        {formError && (
          <div role="alert" className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="ad-advertiser-input" className="block font-semibold text-slate-700">
                Nhà quảng cáo (Advertiser) *
              </label>
              <input
                id="ad-advertiser-input"
                type="text"
                required
                placeholder="VD: YODY / Gymshark"
                value={formData.advertiserName}
                onChange={(e) => setFormData({ ...formData, advertiserName: e.target.value })}
                className="mt-1 crh-input w-full px-3 py-2"
              />
            </div>

            <div>
              <label htmlFor="ad-platform-select" className="block font-semibold text-slate-700">
                Nền tảng chạy ads
              </label>
              <select
                id="ad-platform-select"
                value={formData.platform}
                onChange={(e) => setFormData({ ...formData, platform: e.target.value as any })}
                className="mt-1 crh-input w-full px-3 py-2 bg-white"
              >
                <option value={AdPlatform.META}>Meta Ads</option>
                <option value={AdPlatform.TIKTOK}>TikTok Top Ads</option>
                <option value={AdPlatform.GOOGLE}>Google Ads</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="ad-copy-quick" className="block font-semibold text-slate-700">
                Nội dung bài quảng cáo (Ad Copy)
              </label>
              <button
                type="button"
                disabled={autoFilling || (!formData.adCopy.trim() && !formData.hookText.trim())}
                onClick={handleAiAutoFillForm}
                className="crh-btn-coral-soft px-2.5 py-1 text-[11px]"
              >
                {autoFilling ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                AI Tự bóc tách từ Copy
              </button>
            </div>
            <textarea
              id="ad-copy-quick"
              rows={3}
              placeholder="Dán nguyên văn caption quảng cáo đối thủ để AI tự phân tích Hook 3s, Pain Point, Lợi ích..."
              value={formData.adCopy}
              onChange={(e) => setFormData({ ...formData, adCopy: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2"
            />
          </div>

          <div>
            <label htmlFor="ad-hook-input" className="block font-semibold text-slate-700">
              ⚡ Hook 3 giây đầu (Attention Grabber) *
            </label>
            <input
              id="ad-hook-input"
              type="text"
              required
              placeholder="VD: Mặc áo polo cả ngày nắng nóng vẫn mát lạnh..."
              value={formData.hookText}
              onChange={(e) => setFormData({ ...formData, hookText: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 font-medium"
            />
          </div>

          <div>
            <label htmlFor="ad-source-url-input" className="block font-semibold text-slate-700">
              URL Thư viện Quảng cáo (Source URL) *
            </label>
            <input
              id="ad-source-url-input"
              type="url"
              required
              placeholder="https://www.facebook.com/ads/library/?id=..."
              value={formData.sourceUrl}
              onChange={(e) => setFormData({ ...formData, sourceUrl: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 font-mono"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Liên kết Sản phẩm trong kho (tìm nhanh trong {products.length.toLocaleString('en-US')} SP)
            </label>
            <ProductCombobox
              products={products}
              value={formData.productId}
              onChange={(productId) => setFormData({ ...formData, productId })}
              allowEmpty
            />
          </div>

          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="flex items-center gap-1.5 text-xs font-semibold text-coral-600 hover:text-coral-700"
            >
              {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              {showAdvanced ? 'Thu gọn phân tích chi tiết' : 'Mở rộng phân tích (Pain Point, Lợi ích, Bằng chứng, Landing Page)'}
            </button>
          </div>

          {showAdvanced && (
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ad-problem-input" className="block font-medium text-slate-700">
                    Vấn đề nêu ra (Pain Point)
                  </label>
                  <input
                    id="ad-problem-input"
                    type="text"
                    value={formData.problemStated}
                    onChange={(e) => setFormData({ ...formData, problemStated: e.target.value })}
                    className="mt-1 crh-input w-full px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ad-benefit-input" className="block font-medium text-slate-700">
                    Lợi ích tuyên bố (Benefit)
                  </label>
                  <input
                    id="ad-benefit-input"
                    type="text"
                    value={formData.benefitClaimed}
                    onChange={(e) => setFormData({ ...formData, benefitClaimed: e.target.value })}
                    className="mt-1 crh-input w-full px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ad-proof-input" className="block font-medium text-slate-700">
                    Cơ chế bằng chứng
                  </label>
                  <input
                    id="ad-proof-input"
                    type="text"
                    value={formData.proofMechanism}
                    onChange={(e) => setFormData({ ...formData, proofMechanism: e.target.value })}
                    className="mt-1 crh-input w-full px-3 py-2"
                  />
                </div>
                <div>
                  <label htmlFor="ad-landing-url-input" className="block font-medium text-slate-700">
                    URL Trang đích (Landing Page)
                  </label>
                  <input
                    id="ad-landing-url-input"
                    type="url"
                    placeholder="https://brand.com/products/..."
                    value={formData.landingUrl}
                    onChange={(e) => setFormData({ ...formData, landingUrl: e.target.value })}
                    className="mt-1 crh-input w-full px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ad-country-select" className="block font-medium text-slate-700">
                    Quốc gia
                  </label>
                  <select
                    id="ad-country-select"
                    value={formData.country}
                    onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                    className="mt-1 crh-input w-full px-3 py-2 bg-white"
                  >
                    {SUPPORTED_MARKETS.map((m) => (
                      <option key={m.code} value={m.code}>
                        {getMarketDisplay(m.code)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ad-status-select" className="block font-medium text-slate-700">
                    Trạng thái quan sát
                  </label>
                  <select
                    id="ad-status-select"
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="mt-1 crh-input w-full px-3 py-2 bg-white"
                  >
                    {Object.entries(OBSERVATION_STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="ad-researcher-notes" className="block font-medium text-slate-700">
                  Nhận định của Researcher
                </label>
                <textarea
                  id="ad-researcher-notes"
                  rows={2}
                  value={formData.researcherNotes}
                  onChange={(e) => setFormData({ ...formData, researcherNotes: e.target.value })}
                  className="mt-1 crh-input w-full px-3 py-2"
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setIsModalOpen(false)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="crh-btn-primary px-4 py-2 text-xs">
              {submitting ? 'Đang lưu...' : 'Lưu Ad Creative'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Verify Evidence */}
      <ModalDialog
        open={!!verifyingAd}
        onClose={() => setVerifyingAd(null)}
        title="Thẩm định Bằng chứng Quảng cáo"
        description={verifyingAd ? `${verifyingAd.advertiserName} · ${verifyingAd.platform.toUpperCase()}` : undefined}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleUpdateEvidence} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700">Trạng thái kiểm chứng</label>
            <select
              value={verifyForm.evidenceStatus}
              onChange={(e) => setVerifyForm({ ...verifyForm, evidenceStatus: e.target.value as EvidenceStatus })}
              className="mt-1 crh-input w-full px-3 py-2 bg-white"
            >
              {Object.entries(EVIDENCE_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Link bằng chứng độc lập (nếu có)</label>
            <input
              type="url"
              placeholder="https://..."
              value={verifyForm.evidenceUrl}
              onChange={(e) => setVerifyForm({ ...verifyForm, evidenceUrl: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 font-mono"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Người thẩm định</label>
            <input
              type="text"
              value={verifyForm.verifiedBy}
              onChange={(e) => setVerifyForm({ ...verifyForm, verifiedBy: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700">Ghi chú kiểm chứng</label>
            <textarea
              rows={2}
              value={verifyForm.verificationNote}
              onChange={(e) => setVerifyForm({ ...verifyForm, verificationNote: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setVerifyingAd(null)} className="crh-btn-secondary px-4 py-2 text-xs">
              Hủy
            </button>
            <button type="submit" disabled={submitting} className="crh-btn-primary px-4 py-2 text-xs">
              {submitting ? 'Đang lưu...' : 'Lưu thẩm định'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
