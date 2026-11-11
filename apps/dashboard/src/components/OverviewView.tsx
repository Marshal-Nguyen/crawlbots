'use client';

import React from 'react';
import { Store, Product, Ad, Experiment } from '@crh/shared';
import {
  TrendingUp,
  Store as StoreIcon,
  ShoppingBag,
  Megaphone,
  FlaskConical,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ArrowRight,
} from 'lucide-react';

interface OverviewProps {
  stores: Store[];
  products: Product[];
  ads: Ad[];
  experiments: Experiment[];
  onNavigateTab: (tab: string) => void;
}

export function OverviewView({ stores, products, ads, experiments, onNavigateTab }: OverviewProps) {
  const activeAdsCount = ads.filter((a) => a.status === 'observed_active').length;
  const testingProducts = products.filter((p) => p.workflowState === 'testing' || p.workflowState === 'proposed').length;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm hover:border-teal-500/30 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              Store đối thủ theo dõi
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <StoreIcon className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{stores.length}</span>
            <span className="text-xs text-emerald-600 font-medium">100% Shopify verified</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Thị trường US, UK, Australia</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm hover:border-teal-500/30 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              Sản phẩm quan sát
            </span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{products.length}</span>
            <span className="text-xs text-teal-600 font-medium">{testingProducts} ứng viên cao</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Đã trích xuất giá & review có nguồn</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm hover:border-teal-500/30 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              Ad Creatives đang chạy
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{activeAdsCount}</span>
            <span className="text-xs text-purple-600 font-medium">Meta & TikTok Top Ads</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Có phân loại hook & benefit</p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm hover:border-teal-500/30 transition">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider">
              Thử nghiệm giả thuyết
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FlaskConical className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{experiments.length}</span>
            <span className="text-xs text-emerald-600 font-medium">2 đang chạy thực tế</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">Đã đo lường chi phí CPA & ROAS</p>
        </div>
      </div>

      {/* Grid: Workflow Funnel & Collection Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Workflow Lifecycle Funnel */}
        <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Vòng đời nghiên cứu sản phẩm (Research Lifecycle)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Quy trình chuẩn: Khám phá → Nghiên cứu giá → Nguồn hàng → Đề xuất → Thử nghiệm → Đánh giá
              </p>
            </div>
            <button
              onClick={() => onNavigateTab('products')}
              className="text-xs font-semibold text-teal-600 hover:text-teal-700 flex items-center gap-1"
            >
              Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-5">
            {[
              { state: 'discovered', label: '1. Khám phá', count: 0, color: 'bg-slate-100 text-slate-700' },
              { state: 'researching', label: '2. Nghiên cứu', count: 1, color: 'bg-blue-50 text-blue-700' },
              { state: 'sourcing', label: '3. Nguồn hàng', count: 0, color: 'bg-amber-50 text-amber-700' },
              { state: 'proposed', label: '4. Đề xuất', count: 1, color: 'bg-teal-50 text-teal-700 font-semibold' },
              { state: 'testing', label: '5. Thử nghiệm ads', count: 1, color: 'bg-emerald-50 text-emerald-700 font-semibold' },
            ].map((step) => (
              <div key={step.state} className={`p-3 rounded-lg border border-slate-200/70 ${step.color}`}>
                <div className="text-[11px] font-medium">{step.label}</div>
                <div className="text-xl font-bold font-mono mt-1">{step.count}</div>
              </div>
            ))}
          </div>

          {/* Featured Candidate Spotlight */}
          <div className="mt-6 p-4 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-start justify-between">
              <div>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-teal-100 text-teal-800">
                  <CheckCircle2 className="w-3 h-3" /> Ứng viên điểm cao nhất (4.45 / 5.0)
                </span>
                <h4 className="text-sm font-bold text-slate-900 mt-1">
                  The Ridge Minimalist Slim Metal RFID Wallet (Gunmetal)
                </h4>
                <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                  Ví kim loại siêu mỏng chặn sóng RFID đánh cắp dữ liệu thẻ tín dụng. Biên lợi nhuận gộp ước tính 78%, Pre-ad contribution $42.20, Break-even ROAS 1.80x.
                </p>
              </div>
              <button
                onClick={() => onNavigateTab('profit-calc')}
                className="shrink-0 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold transition"
              >
                Mở Unit Economics
              </button>
            </div>
          </div>
        </div>

        {/* Collection & System Guard */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
            Giám sát thu thập & Bảo vệ nguồn
          </h2>

          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="flex items-center gap-2.5">
                <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></div>
                <div>
                  <div className="text-xs font-bold text-emerald-900">Circuit Breaker: CLOSED (Bình thường)</div>
                  <div className="text-[11px] text-emerald-700">Tất cả tên miền chính đều sẵn sàng</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="text-slate-600">Giới hạn tần suất (Rate Limit):</span>
              <span className="font-mono font-semibold text-slate-800">1 req / 2.5s</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="text-slate-600">Cơ chế phát hiện Bot:</span>
              <span className="font-semibold text-teal-700">Cloudflare Turnstile, DataDome, 429</span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
              <span className="text-slate-600">Bảo vệ mạng (SSRF Prevention):</span>
              <span className="font-semibold text-emerald-700">Bật (Chặn dải IP nội bộ)</span>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100">
            <button
              onClick={() => onNavigateTab('jobs')}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5"
            >
              Xem nhật ký hàng đợi Job <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

