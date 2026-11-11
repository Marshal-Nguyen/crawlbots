'use client';

import React, { useState } from 'react';
import { Experiment, Product, AdPlatform } from '@crh/shared';
import {
  FlaskConical,
  Plus,
  TrendingUp,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Upload,
  Info,
} from 'lucide-react';

interface ExperimentsViewProps {
  experiments: Experiment[];
  products: Product[];
  onAddExperiment: (exp: any) => Promise<void>;
  onUpdateExperiment: (id: string, updates: any) => Promise<void>;
}

export function ExperimentsView({
  experiments,
  products,
  onAddExperiment,
  onUpdateExperiment,
}: ExperimentsViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formData, setFormData] = useState({
    productId: products[0]?.id || '',
    productTitle: products[0]?.title || '',
    hypothesis: '',
    market: 'US',
    adPlatform: AdPlatform.TIKTOK,
    maxBudget: 1000,
    currency: 'USD',
    targetCPA: 25.0,
    targetROAS: 2.5,
    owner: 'Trần Mai Anh',
  });
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.hypothesis) return;
    setSubmitting(true);
    try {
      await onAddExperiment({
        ...formData,
        currentSpend: 0,
        currentOrders: 0,
        currentRevenue: 0,
        status: 'testing',
      });
      setIsModalOpen(false);
      setFormData({
        productId: products[0]?.id || '',
        productTitle: products[0]?.title || '',
        hypothesis: '',
        market: 'US',
        adPlatform: AdPlatform.TIKTOK,
        maxBudget: 1000,
        currency: 'USD',
        targetCPA: 25.0,
        targetROAS: 2.5,
        owner: 'Trần Mai Anh',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Theo dõi Thử nghiệm Giả thuyết & Đo lường Kết quả (Experiments & Own Results)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Xác minh hiệu quả thực tế: hypothesis, ngân sách tối đa, ngưỡng CPA/ROAS mục tiêu và bài học rút ra
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-sm transition self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" /> Mở Thử nghiệm Mới
        </button>
      </div>

      {/* Experiments Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {experiments.map((exp) => {
          const actualCpa =
            exp.currentOrders > 0
              ? Math.round((exp.currentSpend / exp.currentOrders) * 100) / 100
              : 0;
          const actualRoas =
            exp.currentSpend > 0
              ? Math.round((exp.currentRevenue / exp.currentSpend) * 100) / 100
              : 0;
          const isWinning = exp.currentOrders > 0 && actualCpa <= exp.targetCPA;

          return (
            <div
              key={exp.id}
              className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-5 space-y-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-900 text-white uppercase">
                      {exp.adPlatform} ADS
                    </span>
                    <h3 className="text-sm font-bold text-slate-900">{exp.productTitle}</h3>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                      exp.status === 'continue'
                        ? 'bg-emerald-100 text-emerald-800'
                        : exp.status === 'testing'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {exp.status === 'continue'
                      ? '● Scale / Tiếp tục'
                      : exp.status === 'testing'
                      ? '● Đang chạy'
                      : exp.status}
                  </span>
                </div>

                {/* Hypothesis Box */}
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-200/80 mt-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    Giả thuyết thử nghiệm (Hypothesis):
                  </span>
                  <p className="text-xs text-slate-800 font-medium mt-1 leading-relaxed">
                    "{exp.hypothesis}"
                  </p>
                </div>

                {/* Metrics Matrix */}
                <div className="grid grid-cols-4 gap-2 mt-4 text-center">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">Ngân sách / Đã chi</div>
                    <div className="text-xs font-bold font-mono text-slate-900 mt-0.5">
                      ${exp.currentSpend} / ${exp.maxBudget}
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">Đơn hàng thu được</div>
                    <div className="text-xs font-bold font-mono text-slate-900 mt-0.5">
                      {exp.currentOrders} đơn
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">CPA Thực tế / Mục tiêu</div>
                    <div
                      className={`text-xs font-bold font-mono mt-0.5 ${
                        isWinning ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      ${actualCpa} <span className="text-[10px] text-slate-400">(${exp.targetCPA})</span>
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <div className="text-[10px] text-slate-500">ROAS Thực tế / Target</div>
                    <div
                      className={`text-xs font-bold font-mono mt-0.5 ${
                        actualRoas >= exp.targetROAS ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {actualRoas}x <span className="text-[10px] text-slate-400">({exp.targetROAS}x)</span>
                    </div>
                  </div>
                </div>

                {/* Decision Notes & Lessons Learned */}
                {exp.decisionNotes && (
                  <div className="mt-3 text-xs text-slate-600 bg-teal-50/60 p-2.5 rounded-lg border border-teal-100">
                    <span className="font-bold text-teal-900 block">Đánh giá & Quyết định:</span>
                    <p className="mt-0.5">{exp.decisionNotes}</p>
                  </div>
                )}

                {exp.lessonsLearned && (
                  <div className="mt-2 text-xs text-slate-600 bg-amber-50/60 p-2.5 rounded-lg border border-amber-100">
                    <span className="font-bold text-amber-900 block">Bài học rút ra:</span>
                    <p className="mt-0.5">{exp.lessonsLearned}</p>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                <span>Người phụ trách: {exp.owner || 'Chưa gán'}</span>
                <span>Thị trường: {exp.market} ({exp.currency})</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Shopify vs Ad Attribution Disclaimer Panel */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <Info className="w-4 h-4 text-teal-600" />
              Đồng bộ Doanh thu Shopify & Báo cáo Quảng cáo Song song
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Quy tắc đối soát: Hiển thị nền tảng và Shopify song song, không cộng trùng, không giả định attribution giống nhau.
            </p>
          </div>
          <button className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="w-3.5 h-3.5" /> Nhập CSV Số liệu Ads
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-800 block">1. Shopify Admin Store (Công ty)</span>
            <div className="text-slate-600">Đơn hàng hoàn tất đã thanh toán: <strong className="font-mono text-slate-900">57 đơn</strong></div>
            <div className="text-slate-600">Doanh thu thực tế (Net Sales): <strong className="font-mono text-slate-900">$10,086.00 USD</strong></div>
            <div className="text-[11px] text-slate-400">Đã trừ các đơn hoàn trả và hủy.</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-800 block">2. Meta Advantage+ Campaign</span>
            <div className="text-slate-600">Tổng chi phí ad spend: <strong className="font-mono text-slate-900">$1,950.00 USD</strong></div>
            <div className="text-slate-600">Conversions ghi nhận (7-day click): <strong className="font-mono text-slate-900">21 purchases</strong></div>
            <div className="text-[11px] text-slate-400">Mô hình phân bổ 7-day click / 1-day view của Meta.</div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <span className="font-bold text-slate-800 block">3. TikTok Top Ads Campaign</span>
            <div className="text-slate-600">Tổng chi phí ad spend: <strong className="font-mono text-slate-900">$840.00 USD</strong></div>
            <div className="text-slate-600">Conversions ghi nhận (1-day click): <strong className="font-mono text-slate-900">36 purchases</strong></div>
            <div className="text-[11px] text-slate-400">Tracking pixel phía client kết hợp TikTok Events API.</div>
          </div>
        </div>
      </div>

      {/* Modal Add Experiment */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <h3 className="text-base font-bold text-slate-900">Mở Thử nghiệm Giả thuyết Mới</h3>
            <p className="text-xs text-slate-500 mt-1">
              Thiết lập giả thuyết, giới hạn ngân sách và ngưỡng CPA mục tiêu trước khi chạy
            </p>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700">Sản phẩm thử nghiệm</label>
                <select
                  value={formData.productId}
                  onChange={(e) => {
                    const p = products.find((prod) => prod.id === e.target.value);
                    setFormData({
                      ...formData,
                      productId: e.target.value,
                      productTitle: p?.title || '',
                    });
                  }}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Nền tảng chạy ads</label>
                <select
                  value={formData.adPlatform}
                  onChange={(e) => setFormData({ ...formData, adPlatform: e.target.value as any })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
                >
                  <option value={AdPlatform.TIKTOK}>TikTok Ads</option>
                  <option value={AdPlatform.META}>Meta Ads</option>
                  <option value={AdPlatform.GOOGLE}>Google Ads</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Giả thuyết kiểm chứng (Hypothesis) *</label>
                <textarea
                  required
                  rows={3}
                  placeholder="Ví dụ: Video UGC tập trung vào nỗi đau đau lưng sẽ giảm CPA xuống dưới $25 so với video so sánh vật liệu..."
                  value={formData.hypothesis}
                  onChange={(e) => setFormData({ ...formData, hypothesis: e.target.value })}
                  className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Ngân sách tối đa ($)</label>
                  <input
                    type="number"
                    min="100"
                    value={formData.maxBudget}
                    onChange={(e) => setFormData({ ...formData, maxBudget: parseFloat(e.target.value) })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Ngưỡng CPA Mục tiêu ($)</label>
                  <input
                    type="number"
                    step="0.5"
                    value={formData.targetCPA}
                    onChange={(e) => setFormData({ ...formData, targetCPA: parseFloat(e.target.value) })}
                    className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
                  />
                </div>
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
                  {submitting ? 'Đang tạo...' : 'Lưu Thử nghiệm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

