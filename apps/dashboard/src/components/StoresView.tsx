'use client';

import React, { useState } from 'react';
import {
  Store,
  CollectionJob,
  JobState,
  JOB_STATE_LABELS,
  JOB_ERROR_LABELS,
  ShopifyDetectionStatus,
  SUPPORTED_MARKETS,
  NICHE_PRESETS,
  getMarketDisplay,
  getMarketInfo,
} from '@crh/shared';
import {
  generateMetaAdLibraryUrl,
  generateGoogleTransparencyUrl,
  generateTikTokCreativeCenterUrl,
} from '@crh/connectors';
import { ModalDialog } from './ui/Drawer';
import { QuickCrawlBar } from './QuickCrawlBar';
import {
  Store as StoreIcon,
  ExternalLink,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  XCircle,
  ShoppingBag,
  Building2,
  Archive,
  ArchiveRestore,
} from 'lucide-react';

interface StoresViewProps {
  stores: Store[];
  workspaceId?: string;
  isAdmin?: boolean;
  defaultMarket?: string;
  defaultCurrency?: string;
  onAddStore: (store: any) => Promise<void>;
  onStoreCreated?: (store: Store) => void;
  onJobEnqueued?: (job: any) => void;
  onOpenJobs?: () => void;
  onViewStoreProducts?: (store: Store) => void;
  onInspectGoogleAdvertiser?: (store: Store) => void;
  jobs?: CollectionJob[];
  productCountByStore?: Record<string, number>;
  onCrawlStore?: (store: Store) => Promise<void>;
  onToggleOwnStore?: (store: Store) => Promise<void>;
  onToggleArchived?: (store: Store) => Promise<void>;
}

export function StoresView({
  stores,
  workspaceId,
  isAdmin = false,
  defaultMarket = 'US',
  defaultCurrency = 'USD',
  onAddStore,
  onStoreCreated,
  onJobEnqueued,
  onOpenJobs,
  onViewStoreProducts,
  onInspectGoogleAdvertiser,
  jobs = [],
  productCountByStore = {},
  onCrawlStore,
  onToggleOwnStore,
  onToggleArchived,
}: StoresViewProps) {
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    domain: '',
    url: '',
    niche: '',
    notes: '',
    targetMarkets: defaultMarket,
    currency: defaultCurrency,
    owner: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [crawlError, setCrawlError] = useState<Record<string, string>>({});
  const [crawling, setCrawling] = useState<string | null>(null);
  const bareHost = (h: string) => h.toLowerCase().replace(/^www\./, '');
  const latestCrawl = (store: Store) => jobs
    .filter((j) => j.kind === 'store_check' && bareHost(j.domain) === bareHost(store.domain))
    .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))[0];
  const crawl = async (store: Store) => {
    if (!onCrawlStore) return;
    setCrawling(store.id);
    setCrawlError((prev) => ({ ...prev, [store.id]: '' }));
    try { await onCrawlStore(store); }
    catch (err) { setCrawlError((prev) => ({ ...prev, [store.id]: err instanceof Error ? err.message : 'Không tạo được job crawl.' })); }
    finally { setCrawling(null); }
  };

  // Archived stores leave the working list (and the worker's schedule) but stay restorable.
  const archivedCount = stores.filter((s) => s.isArchived).length;
  const visibleStores = stores.filter((s) => !!s.isArchived === showArchived);
  const filteredStores = visibleStores.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.domain.toLowerCase().includes(search.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.domain || !formData.url) return;
    setSubmitting(true);
    try {
      const mInfo = getMarketInfo(formData.targetMarkets);
      await onAddStore({
        ...formData,
        niche: formData.niche.trim() || undefined,
        currency: mInfo?.defaultCurrency || formData.currency,
        targetMarkets: [formData.targetMarkets],
        shopifyStatus: ShopifyDetectionStatus.UNKNOWN,
        shopifyConfidence: 0,
        shopifyEvidence: ['Thêm thủ công — chưa kiểm tra nền tảng'],
        tags: [formData.targetMarkets],
        isArchived: false,
      });
      setIsModalOpen(false);
      setFormData({
        name: '',
        domain: '',
        url: '',
        niche: '',
        notes: '',
        targetMarkets: defaultMarket,
        currency: defaultCurrency,
        owner: '',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const renderShopifyBadge = (status: string, confidence: number) => {
    switch (status) {
      case ShopifyDetectionStatus.CONFIRMED:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Shopify Xác nhận ({Math.round(confidence * 100)}%)
          </span>
        );
      case ShopifyDetectionStatus.PROBABLE:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
            <AlertCircle className="w-3.5 h-3.5" />
            Khả năng cao Shopify ({Math.round(confidence * 100)}%)
          </span>
        );
      case ShopifyDetectionStatus.NOT_SHOPIFY:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
            <XCircle className="w-3.5 h-3.5" />
            Không phải Shopify
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600">
            <HelpCircle className="w-3.5 h-3.5" />
            Chưa kiểm tra chữ ký
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* 1-Click Quick Crawl Bar */}
      {workspaceId && (
        <div data-tour="stores-quickcrawl" className="crh-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">
                Crawl nhanh Store đối thủ mới
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Dán URL website — tự động cấp phép tên miền, tạo Store và quét toàn bộ danh mục sản phẩm
              </p>
            </div>
          </div>
          <QuickCrawlBar
            workspaceId={workspaceId}
            stores={stores}
            defaultMarket={defaultMarket}
            defaultCurrency={defaultCurrency}
            isAdmin={isAdmin}
            onStoreCreated={onStoreCreated}
            onJobEnqueued={onJobEnqueued}
            onOpenJobs={onOpenJobs}
            variant="light"
          />
        </div>
      )}

      {/* Header Bar */}
      <div className="crh-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">
            {showArchived ? 'Store đã lưu trữ' : <>Store &amp; Đối thủ đang theo dõi</>}{' '}
            <span className="font-mono text-sm font-bold text-coral-600">({showArchived ? archivedCount : stores.length - archivedCount})</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi nền tảng kỹ thuật, tổng số sản phẩm đã thu thập, mốc giá công ty và thư viện quảng cáo
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              aria-label="Tìm kiếm store theo tên hoặc tên miền"
              placeholder="Tìm tên hoặc domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="crh-input pl-9 pr-3 py-2 w-56"
            />
          </div>

          {(archivedCount > 0 || showArchived) && (
            <button
              type="button"
              aria-pressed={showArchived}
              onClick={() => setShowArchived((v) => !v)}
              className="crh-btn-secondary px-3.5 py-2 text-xs"
            >
              {showArchived ? (
                <>Store đang theo dõi</>
              ) : (
                <><Archive className="w-4 h-4" /> Đã lưu trữ ({archivedCount})</>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="crh-btn-primary px-3.5 py-2 text-xs"
          >
            <Plus className="w-4 h-4" /> Thêm Store Mới
          </button>
        </div>
      </div>

      {/* Empty States (D1) */}
      {stores.length === 0 ? (
        <div data-tour="stores-list" className="crh-card p-12 text-center space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center mx-auto">
            <StoreIcon className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Workspace này chưa có Store đối thủ nào
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
            Hãy thêm cửa hàng D2C hoặc thương hiệu đối thủ đầu tiên để bắt đầu theo dõi danh mục sản phẩm, lịch sử giá và thư viện quảng cáo.
          </p>
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="crh-btn-primary px-4 py-2.5 text-xs"
          >
            <Plus className="w-4 h-4" /> Thêm Store Đối thủ Đầu tiên
          </button>
        </div>
      ) : filteredStores.length === 0 ? (
        <div className="crh-card p-8 text-center space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {search
              ? `Không tìm thấy Store nào khớp với từ khóa "${search}"`
              : showArchived
                ? 'Chưa có Store nào được lưu trữ'
                : 'Mọi Store đều đang được lưu trữ'}
          </h3>
          {search && <button
            type="button"
            onClick={() => setSearch('')}
            className="crh-btn-secondary px-3.5 py-1.5 text-xs"
          >
            Xóa từ khóa tìm kiếm
          </button>}
        </div>
      ) : (
        <div data-tour="stores-list" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredStores.map((store) => {
            const primaryCountry = store.targetMarkets[0] || 'US';
            const metaUrl = generateMetaAdLibraryUrl(store.name, primaryCountry);
            const googleUrl = generateGoogleTransparencyUrl(store.domain, primaryCountry);
            const tiktokUrl = generateTikTokCreativeCenterUrl(primaryCountry);

            return (
              <div
                key={store.id}
                className={`crh-card-interactive relative overflow-hidden p-5 flex flex-col justify-between ${store.isOwnStore ? 'border-coral-400/80 ring-1 ring-coral-500/15' : ''}`}
              >
                {store.isOwnStore && (
                  <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-coral-500 to-amber-400" />
                )}
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                        {store.name}
                        {store.isOwnStore && <span className="px-1.5 py-0.5 rounded bg-coral-500 text-white text-[10px] font-bold whitespace-nowrap">CÔNG TY</span>}
                        {store.niche && <span className="px-2 py-0.5 rounded-md bg-cerulean-50 text-cerulean-700 border border-cerulean-200/80 text-[10px] font-semibold whitespace-nowrap">{store.niche}</span>}
                      </h3>
                      <a
                        href={store.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-mono text-coral-600 hover:underline flex items-center gap-1 mt-0.5"
                      >
                        {store.domain} <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {renderShopifyBadge(store.shopifyStatus, store.shopifyConfidence)}
                  </div>

                  {onToggleOwnStore && (
                    <label className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={!!store.isOwnStore} onChange={() => void onToggleOwnStore(store)} className="accent-coral-500" />
                      Store của công ty (làm mốc so sánh giá)
                    </label>
                  )}

                  {store.notes && (
                    <p className="text-xs text-slate-600 mt-3 line-clamp-3 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      {store.notes}
                    </p>
                  )}

                  {/* Shopify Evidence List */}
                  {store.shopifyEvidence && store.shopifyEvidence.length > 0 && (
                    <div className="mt-3">
                      <span className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider">
                        Bằng chứng kỹ thuật:
                      </span>
                      <ul className="mt-1 space-y-1">
                        {store.shopifyEvidence.slice(0, 3).map((ev, idx) => (
                          <li key={idx} className="text-[11px] text-slate-600 flex items-start gap-1.5">
                            <span className="text-emerald-500 font-bold">•</span>
                            <span>{ev}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {/* Research Links & Footer */}
                <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
                  <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                    Mở trang tra cứu quảng cáo chính thức ({primaryCountry}):
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={metaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition"
                    >
                      Meta Ad Library <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={tiktokUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 text-slate-800 hover:bg-slate-200 text-xs font-medium transition"
                    >
                      TikTok Top Ads <ExternalLink className="w-3 h-3" />
                    </a>
                    <a
                      href={googleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-medium transition"
                    >
                      Google Ads Center <ExternalLink className="w-3 h-3" />
                    </a>
                    {onInspectGoogleAdvertiser && (
                      <button
                        type="button"
                        onClick={() => onInspectGoogleAdvertiser(store)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-coral-50 text-coral-700 hover:bg-coral-100 border border-coral-200/80 text-xs font-semibold transition"
                      >
                        <Building2 className="w-3 h-3" /> Soi Pháp nhân QC
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2">
                    <span>
                      Quốc gia:{' '}
                      <strong>
                        {store.targetMarkets
                          .map((code) => {
                            const m = getMarketInfo(code);
                            return m ? `${m.flag} ${m.code}` : code;
                          })
                          .join(', ')}
                      </strong>
                    </span>
                    <span>Phụ trách: {store.owner || 'Chưa gán'}</span>
                  </div>

                  {(onCrawlStore || onViewStoreProducts) && (() => {
                    const last = latestCrawl(store);
                    const active = last && [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(last.state as any);
                    const storeProdCount = productCountByStore[store.id] || 0;
                    return (
                      <div className="pt-3 border-t border-slate-100 space-y-2 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-slate-600">
                            <strong className="font-mono text-slate-900">{storeProdCount.toLocaleString('en-US')}</strong> sản phẩm · crawl gần nhất: {store.lastCollectedAt ? new Date(store.lastCollectedAt).toLocaleString('vi-VN') : 'chưa có'}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {onToggleArchived && (
                              <button
                                type="button"
                                onClick={() => void onToggleArchived(store)}
                                title={store.isArchived ? 'Khôi phục: store quay lại danh sách và lịch crawl' : 'Lưu trữ: ngừng crawl định kỳ, ẩn khỏi danh sách. Dữ liệu giữ nguyên.'}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 font-semibold transition-colors"
                              >
                                {store.isArchived ? <ArchiveRestore className="w-3 h-3" aria-hidden /> : <Archive className="w-3 h-3" aria-hidden />}
                                {store.isArchived ? 'Khôi phục' : 'Lưu trữ'}
                              </button>
                            )}
                            {onViewStoreProducts && (
                              <button
                                type="button"
                                onClick={() => onViewStoreProducts(store)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-coral-300 text-slate-800 font-semibold transition-colors"
                              >
                                <ShoppingBag className="w-3 h-3 text-coral-500" aria-hidden />
                                Xem SP
                              </button>
                            )}
                            {onCrawlStore && !store.isArchived && (
                              <button type="button" disabled={!!active || crawling === store.id} onClick={() => crawl(store)} className="crh-btn-secondary hover:border-coral-300 hover:text-coral-600 px-2.5 py-1 text-[11px] shrink-0">
                                {active ? 'Đang crawl...' : 'Crawl sản phẩm'}
                              </button>
                            )}
                          </div>
                        </div>
                        {last && !active && (
                          <div className={last.state === JobState.SUCCEEDED ? 'text-emerald-700' : 'text-amber-800'}>
                            {last.resultSummary || (last.errorCode ? `${JOB_ERROR_LABELS[last.errorCode] || JOB_STATE_LABELS[last.state]}. ${last.errorMessage || ''}` : JOB_STATE_LABELS[last.state])}
                          </div>
                        )}
                        {crawlError[store.id] && <div role="alert" className="text-rose-700">{crawlError[store.id]}</div>}
                      </div>
                    );
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Add Store (Portal-anchored) */}
      <ModalDialog
        open={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Thêm Store Đối thủ Mới"
        description="Nhập thông tin cửa hàng để theo dõi sản phẩm, giá bán và quảng cáo"
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="store-name-input" className="block text-xs font-medium text-slate-700">
              Tên thương hiệu / Store *
            </label>
            <input
              id="store-name-input"
              type="text"
              required
              placeholder="Ví dụ: Gymshark / Finisterre"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="store-domain-input" className="block text-xs font-medium text-slate-700">
                Tên miền (Domain) *
              </label>
              <input
                id="store-domain-input"
                type="text"
                required
                placeholder="gymshark.com"
                value={formData.domain}
                onChange={(e) => {
                  const domain = e.target.value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
                  // Keep the URL in step with the domain until the user types a different URL.
                  const autoUrl = !formData.url || formData.url === `https://${formData.domain}`;
                  setFormData({ ...formData, domain, url: autoUrl && domain ? `https://${domain}` : formData.url });
                }}
                className="mt-1 crh-input w-full px-3 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="store-market-select" className="block text-xs font-medium text-slate-700">
                Quốc gia mục tiêu (ISO)
              </label>
              <select
                id="store-market-select"
                value={formData.targetMarkets}
                onChange={(e) => setFormData({ ...formData, targetMarkets: e.target.value })}
                className="mt-1 crh-input w-full px-3 py-2 text-xs bg-white"
              >
                {SUPPORTED_MARKETS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {getMarketDisplay(m.code)} ({m.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="store-url-input" className="block text-xs font-medium text-slate-700">
              URL Website đầy đủ *
            </label>
            <input
              id="store-url-input"
              type="url"
              required
              placeholder="https://gymshark.com"
              value={formData.url}
              onChange={(e) => setFormData({ ...formData, url: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 text-xs font-mono"
            />
          </div>

          <div>
            <label htmlFor="store-niche-input" className="block text-xs font-medium text-slate-700">
              Ngách sản phẩm (Niche)
            </label>
            <input
              id="store-niche-input"
              list="store-niche-presets"
              type="text"
              placeholder="Ví dụ: Mỹ phẩm & Làm đẹp, Thời trang & Phụ kiện, Quà tặng & POD..."
              value={formData.niche}
              onChange={(e) => setFormData({ ...formData, niche: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 text-xs"
            />
            <datalist id="store-niche-presets">
              {NICHE_PRESETS.map((n) => (
                <option key={n.id} value={n.label} />
              ))}
            </datalist>
          </div>

          <div>
            <label htmlFor="store-notes-input" className="block text-xs font-medium text-slate-700">
              Ghi chú nghiên cứu
            </label>
            <textarea
              id="store-notes-input"
              rows={3}
              placeholder="Điểm mạnh sản phẩm, định vị giá, góc tiếp cận ad creative chính..."
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="mt-1 crh-input w-full px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="crh-btn-secondary px-4 py-2 text-xs"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="crh-btn-primary px-4 py-2 text-xs"
            >
              {submitting ? 'Đang lưu...' : 'Lưu Store'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
