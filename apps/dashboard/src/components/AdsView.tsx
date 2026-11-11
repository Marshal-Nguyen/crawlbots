'use client';

import React, { useState } from 'react';
import { Ad, AdPlatform, CreativeFormat, ObservationStatus } from '@crh/shared';
import {
  Megaphone,
  ExternalLink,
  Plus,
  Play,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  Sparkles,
  Search,
} from 'lucide-react';

interface AdsViewProps {
  ads: Ad[];
  onAddAd: (ad: any) => Promise<void>;
}

export function AdsView({ ads, onAddAd }: AdsViewProps) {
  const [platformFilter, setPlatformFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    advertiserName: '',
    platform: AdPlatform.META,
    format: CreativeFormat.VIDEO,
    headline: '',
    adCopy: '',
    hookText: '',
    problemStated: '',
    benefitClaimed: '',
    proofMechanism: '',
    cta: 'Shop Now',
    landingUrl: '',
    sourceUrl: '',
    country: 'US',
  });
  const [submitting, setSubmitting] = useState(false);

  const filtered = ads.filter((ad) => {
    const matchPlatform = platformFilter === 'ALL' || ad.platform === platformFilter;
    const matchSearch =
      ad.advertiserName.toLowerCase().includes(search.toLowerCase()) ||
      (ad.headline && ad.headline.toLowerCase().includes(search.toLowerCase())) ||
      (ad.hookText && ad.hookText.toLowerCase().includes(search.toLowerCase()));
    return matchPlatform && matchSearch;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.advertiserName || !formData.sourceUrl) return;
    setSubmitting(true);
    try {
      await onAddAd({
        ...formData,
        status: ObservationStatus.OBSERVED_ACTIVE,
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
      });
      setIsModalOpen(false);
      setFormData({
        advertiserName: '',
        platform: AdPlatform.META,
        format: CreativeFormat.VIDEO,
        headline: '',
        adCopy: '',
        hookText: '',
        problemStated: '',
        benefitClaimed: '',
        proofMechanism: '',
        cta: 'Shop Now',
        landingUrl: '',
        sourceUrl: '',
        country: 'US',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const getPlatformBadge = (platform: string) => {
    switch (platform) {
      case AdPlatform.META:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">META ADS</span>;
      case AdPlatform.TIKTOK:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 text-white">TIKTOK TOP ADS</span>;
      case AdPlatform.GOOGLE:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">GOOGLE TRANSPARENCY</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800">{platform.toUpperCase()}</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Ad Intelligence & Phân tích Creative (Hook / Proof / Offer)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lưu giữ góc tiếp cận quảng cáo đối thủ có nguồn dẫn chứng; phân loại hook 3s đầu và cơ chế chứng minh
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Tìm hook, copy, thương hiệu..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <select
            aria-label="Lọc theo nền tảng quảng cáo"
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value)}
            className="text-xs border border-slate-300 rounded-lg px-3 py-1.5 bg-white focus:outline-none"
          >
            <option value="ALL">Tất cả nền tảng</option>
            <option value={AdPlatform.META}>Meta Ads</option>
            <option value={AdPlatform.TIKTOK}>TikTok Ads</option>
            <option value={AdPlatform.GOOGLE}>Google Ads</option>
          </select>

          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-sm transition"
          >
            <Plus className="w-4 h-4" /> Ghi nhận Ad Mới
          </button>
        </div>
      </div>

      {/* Ads Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((ad) => (
          <div
            key={ad.id}
            className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition"
          >
            <div>
              {/* Header */}
              <div className="p-4 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {getPlatformBadge(ad.platform)}
                  <span className="text-xs font-bold text-slate-900">{ad.advertiserName}</span>
                </div>
                <span className="text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {ad.status === 'observed_active' ? '● Đang chạy' : '○ Không thấy'}
                </span>
              </div>

              {/* Creative Thumbnail or Preview */}
              {ad.creativeMediaUrl && (
                <div className="relative h-40 bg-slate-900 overflow-hidden">
                  <img
                    src={ad.creativeMediaUrl}
                    alt={ad.headline || 'Creative Media'}
                    className="w-full h-full object-cover opacity-90"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent flex items-end p-3">
                    <span className="text-white text-xs font-bold line-clamp-1">{ad.headline}</span>
                  </div>
                </div>
              )}

              {/* Breakdown Fields */}
              <div className="p-4 space-y-3 text-xs">
                {/* Hook Text */}
                {ad.hookText && (
                  <div className="bg-amber-50/60 p-2.5 rounded-lg border border-amber-200/70">
                    <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider block">
                      ⚡ Hook 3 giây đầu (Attention Grabber):
                    </span>
                    <p className="text-slate-800 font-medium mt-0.5 leading-snug">"{ad.hookText}"</p>
                  </div>
                )}

                {/* Problem & Benefit */}
                {ad.problemStated && (
                  <div>
                    <span className="text-[11px] font-semibold text-rose-700 block">
                      Vấn đề nêu ra (Pain Point):
                    </span>
                    <p className="text-slate-600 mt-0.5">{ad.problemStated}</p>
                  </div>
                )}

                {ad.benefitClaimed && (
                  <div>
                    <span className="text-[11px] font-semibold text-teal-700 block">
                      Lợi ích hứa hẹn (Core Benefit):
                    </span>
                    <p className="text-slate-600 mt-0.5">{ad.benefitClaimed}</p>
                  </div>
                )}

                {/* Proof Mechanism */}
                {ad.proofMechanism && (
                  <div>
                    <span className="text-[11px] font-semibold text-indigo-700 block">
                      Bằng chứng / Cơ chế (Proof Mechanism):
                    </span>
                    <p className="text-slate-600 mt-0.5">{ad.proofMechanism}</p>
                  </div>
                )}

                {/* Ad Copy */}
                {ad.adCopy && (
                  <div className="pt-2 border-t border-slate-100">
                    <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block">
                      Nội dung bài viết (Ad Copy):
                    </span>
                    <p className="text-slate-600 mt-1 line-clamp-3 italic">"{ad.adCopy}"</p>
                  </div>
                )}
              </div>
            </div>

            {/* Footer with External Link */}
            <div className="p-4 pt-0">
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs">
                <span className="font-semibold text-slate-700">CTA: {ad.cta || 'Shop Now'}</span>
                <a
                  href={ad.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-teal-600 hover:text-teal-700"
                >
                  Nguồn dẫn chứng <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Modal Add Ad */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-slate-900">Ghi nhận Ad Creative đối thủ</h3>
            <p className="text-xs text-slate-500 mt-1">
              Phân tích cấu trúc quảng cáo và lưu nguồn dẫn chứng chính thức
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Nhà quảng cáo *</label>
                  <input
                    type="text"
                    required
                    placeholder="The Ridge / Caraway"
                    value={formData.advertiserName}
                    onChange={(e) => setFormData({ ...formData, advertiserName: e.target.value })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Nền tảng</label>
                  <select
                    value={formData.platform}
                    onChange={(e) => setFormData({ ...formData, platform: e.target.value as any })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                  >
                    <option value={AdPlatform.META}>Meta Ads</option>
                    <option value={AdPlatform.TIKTOK}>TikTok Top Ads</option>
                    <option value={AdPlatform.GOOGLE}>Google Ads</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">⚡ Hook 3 giây đầu *</label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Đừng ngồi lên chiếc ví dày cộp làm hỏng cột sống của bạn..."
                  value={formData.hookText}
                  onChange={(e) => setFormData({ ...formData, hookText: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Vấn đề nêu ra (Pain Point)</label>
                <input
                  type="text"
                  placeholder="Đau lưng, rủi ro bị trộm sóng RFID..."
                  value={formData.problemStated}
                  onChange={(e) => setFormData({ ...formData, problemStated: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Lợi ích cốt lõi (Core Benefit)</label>
                <input
                  type="text"
                  placeholder="Siêu mỏng, bỏ túi trước, bảo hành trọn đời..."
                  value={formData.benefitClaimed}
                  onChange={(e) => setFormData({ ...formData, benefitClaimed: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Bằng chứng / Kiểm nghiệm (Proof Mechanism)</label>
                <input
                  type="text"
                  placeholder="Kiểm tra không chứa PFAS, xe tải cán qua không hỏng..."
                  value={formData.proofMechanism}
                  onChange={(e) => setFormData({ ...formData, proofMechanism: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">URL Nguồn Ad Library (Source URL) *</label>
                <input
                  type="url"
                  required
                  placeholder="https://www.facebook.com/ads/library/?id=..."
                  value={formData.sourceUrl}
                  onChange={(e) => setFormData({ ...formData, sourceUrl: e.target.value })}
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
                  {submitting ? 'Đang lưu...' : 'Lưu Ad Creative'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

