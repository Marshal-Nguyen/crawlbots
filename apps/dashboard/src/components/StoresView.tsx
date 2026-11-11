'use client';

import React, { useState } from 'react';
import { Store, ShopifyDetectionStatus } from '@crh/shared';
import {
  generateMetaAdLibraryUrl,
  generateGoogleTransparencyUrl,
  generateTikTokCreativeCenterUrl,
} from '@crh/connectors';
import {
  Store as StoreIcon,
  ShieldCheck,
  ExternalLink,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  XCircle,
  Clock,
  Sparkles,
} from 'lucide-react';

interface StoresViewProps {
  stores: Store[];
  onAddStore: (store: any) => Promise<void>;
}

export function StoresView({ stores, onAddStore }: StoresViewProps) {
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    domain: '',
    url: '',
    notes: '',
    targetMarkets: 'US',
    currency: 'USD',
  });
  const [submitting, setSubmitting] = useState(false);

  const filteredStores = stores.filter(
    (s) =>
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.domain.toLowerCase().includes(search.toLowerCase())
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.domain || !formData.url) return;
    setSubmitting(true);
    try {
      await onAddStore({
        ...formData,
        targetMarkets: [formData.targetMarkets],
        shopifyStatus: ShopifyDetectionStatus.UNKNOWN,
        shopifyConfidence: 0,
        shopifyEvidence: ['Được thêm thủ công bởi Researcher'],
      });
      setIsModalOpen(false);
      setFormData({ name: '', domain: '', url: '', notes: '', targetMarkets: 'US', currency: 'USD' });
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
            Nghi vấn Shopify ({Math.round(confidence * 100)}%)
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
            Chưa xác định
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Quản lý Store & Đối thủ cạnh tranh (Competitors & Stores)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Theo dõi hạ tầng kỹ thuật, chữ ký Shopify, kênh bán hàng và link tìm kiếm quảng cáo chính thức
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm tên hoặc domain..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Thêm Store
          </button>
        </div>
      </div>

      {/* Stores List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filteredStores.map((store) => {
          const metaUrl = generateMetaAdLibraryUrl(store.name, store.targetMarkets[0] || 'US');
          const googleUrl = generateGoogleTransparencyUrl(store.domain, store.targetMarkets[0] || 'US');
          const tiktokUrl = generateTikTokCreativeCenterUrl(store.targetMarkets[0] || 'US');

          return (
            <div
              key={store.id}
              className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-5 flex flex-col justify-between hover:shadow-md transition"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{store.name}</h3>
                    <a
                      href={store.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-mono text-teal-600 hover:underline flex items-center gap-1 mt-0.5"
                    >
                      {store.domain} <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {renderShopifyBadge(store.shopifyStatus, store.shopifyConfidence)}
                </div>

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
                      {store.shopifyEvidence.slice(0, 2).map((ev, idx) => (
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
                  Workflow mở trang nguồn chính thức:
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
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2">
                  <span>Thị trường: {store.targetMarkets.join(', ')}</span>
                  <span>Phụ trách: {store.owner || 'Chưa gán'}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Add Store */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">Thêm Store Đối thủ mới</h3>
            <p className="text-xs text-slate-500 mt-1">
              Nhập thông tin cửa hàng để bắt đầu theo dõi sản phẩm, giá và quảng cáo
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">Tên thương hiệu / Store *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Ridge Daily Carry"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Domain *</label>
                  <input
                    type="text"
                    required
                    placeholder="ridge.com"
                    value={formData.domain}
                    onChange={(e) => setFormData({ ...formData, domain: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Thị trường chính</label>
                  <select
                    value={formData.targetMarkets}
                    onChange={(e) => setFormData({ ...formData, targetMarkets: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                  >
                    <option value="US">🇺🇸 Hoa Kỳ (US)</option>
                    <option value="GB">🇬🇧 Vương quốc Anh (GB)</option>
                    <option value="AU">🇦🇺 Úc (AU)</option>
                    <option value="DE">🇩🇪 Đức (DE)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">URL Website đầy đủ *</label>
                <input
                  type="url"
                  required
                  placeholder="https://ridge.com"
                  value={formData.url}
                  onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Ghi chú nghiên cứu</label>
                <textarea
                  rows={3}
                  placeholder="Điểm mạnh sản phẩm, góc tiếp cận ad creative chính..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white rounded-lg transition shadow-sm"
                >
                  {submitting ? 'Đang lưu...' : 'Lưu Store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

