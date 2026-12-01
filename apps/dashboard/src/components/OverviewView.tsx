'use client';

import React from 'react';
import {
  Workspace,
  Store,
  Product,
  Ad,
  Experiment,
  CollectionJob,
  WORKFLOW_STATE_LABELS,
  OBSERVATION_STATUS_LABELS,
  EVIDENCE_STATUS_LABELS,
  getMarketDisplay,
} from '@crh/shared';
import { RankedOpportunityCandidate } from '@crh/analysis';
import { CostScenarioRecord } from '@crh/db';
import {
  Store as StoreIcon,
  ShoppingBag,
  Megaphone,
  FlaskConical,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Plus,
  Calculator,
  Award,
  FileSpreadsheet,
  Clock,
  Sparkles,
} from 'lucide-react';

interface OverviewProps {
  workspace: Workspace | null;
  stores: Store[];
  products: Product[];
  ads: Ad[];
  experiments: Experiment[];
  jobs: CollectionJob[];
  rankedCandidates: RankedOpportunityCandidate[];
  costScenarios: CostScenarioRecord[];
  onNavigateTab: (tab: string) => void;
  onOpenProductInTab: (product: Product, tab: 'profit-calc' | 'opportunity' | 'products') => void;
  /** Shown under the competitor dashboard: skip the workspace banner and KPI cards it already covers. */
  embedded?: boolean;
}

export function OverviewView({
  workspace,
  stores,
  products,
  ads,
  experiments,
  jobs,
  rankedCandidates,
  costScenarios,
  onNavigateTab,
  onOpenProductInTab,
  embedded = false,
}: OverviewProps) {
  // Dynamically compute all metrics strictly from the current workspace
  const shopifyConfirmedCount = stores.filter((s) => s.shopifyStatus === 'confirmed').length;
  const demoProductsCount = products.filter((p) => p.isDemo || p.dataMode === 'demo').length;
  const userProductsCount = products.length - demoProductsCount;

  const observedActiveAdsCount = ads.filter((a) => a.status === 'observed_active').length;
  const unverifiedAdsCount = ads.filter(
    (a) => a.evidenceStatus === 'unverified' || a.evidenceStatus === 'needs_review'
  ).length;

  const demoExperimentsCount = experiments.filter((e) => e.isDemo || e.dataMode === 'demo').length;
  const realExperimentsCount = experiments.length - demoExperimentsCount;

  // Dynamic lifecycle funnel counts from current workspace products
  const funnelSteps = [
    {
      state: 'discovered',
      label: WORKFLOW_STATE_LABELS.discovered,
      count: products.filter((p) => p.workflowState === 'discovered').length,
      color: 'bg-slate-100 text-slate-700',
    },
    {
      state: 'researching',
      label: WORKFLOW_STATE_LABELS.researching,
      count: products.filter((p) => p.workflowState === 'researching').length,
      color: 'bg-blue-50 text-blue-700',
    },
    {
      state: 'sourcing',
      label: WORKFLOW_STATE_LABELS.sourcing,
      count: products.filter((p) => p.workflowState === 'sourcing').length,
      color: 'bg-amber-50 text-amber-800',
    },
    {
      state: 'proposed',
      label: WORKFLOW_STATE_LABELS.proposed,
      count: products.filter((p) => p.workflowState === 'proposed').length,
      color: 'bg-teal-50 text-teal-800 font-semibold',
    },
    {
      state: 'testing',
      label: WORKFLOW_STATE_LABELS.testing,
      count: products.filter((p) => p.workflowState === 'testing' || p.workflowState === 'continue').length,
      color: 'bg-emerald-50 text-emerald-800 font-semibold',
    },
  ];

  // Top candidate strictly from current workspace's completed scorecards
  const topCandidate = rankedCandidates.find((c) => c.isComplete && c.opportunityScore !== null) || null;
  const topCandidateProduct = topCandidate
    ? products.find((p) => p.id === topCandidate.productId) || null
    : null;
  const topCandidateCost = topCandidate
    ? costScenarios.find((c) => c.productId === topCandidate.productId) || null
    : null;

  // Action items for the Researcher Action Center (D6)
  const productsMissingCost = products.filter(
    (p) => !costScenarios.some((cs) => cs.productId === p.id)
  );
  const incompleteScoreCandidates = rankedCandidates.filter((c) => !c.isComplete);
  // Only pages whose latest crawl still failed; an old failure that a later crawl fixed is not work to do.
  const latestByUrl = new Map<string, CollectionJob>();
  for (const j of jobs) {
    const prev = latestByUrl.get(j.targetUrl);
    if (!prev || Date.parse(j.createdAt || '') > Date.parse(prev.createdAt || '')) latestByUrl.set(j.targetUrl, j);
  }
  const blockedJobs = [...latestByUrl.values()].filter((j) => j.state === 'blocked' || j.state === 'failed');

  return (
    <div className="space-y-6">
      {!embedded && (<>
      {/* Workspace Context Banner & Quick Actions (D6) */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded border border-teal-200">
              {workspace ? getMarketDisplay(workspace.targetMarket) : 'Workspace'}
            </span>
            <span className="text-xs text-slate-500 font-mono">
              Tiền tệ báo cáo: <strong>{workspace?.reportingCurrency || 'USD'}</strong>
            </span>
            <span className="text-xs text-slate-500">
              · Phụ trách: <strong>{workspace?.leadOwner || 'Chưa gán'}</strong>
            </span>
          </div>
          <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-1.5">
            {workspace?.name || 'Tổng quan Nghiên cứu Thị trường'}
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">{workspace?.objective}</p>
        </div>

        {/* Researcher Quick CTAs */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('stores')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition"
          >
            <Plus className="w-3.5 h-3.5 text-teal-600" /> Thêm Store
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('products')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white shadow-sm transition"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm Sản phẩm
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('ads')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition"
          >
            <Plus className="w-3.5 h-3.5 text-purple-600" /> Ghi nhận Ad
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('reports')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" /> Nhập / Xuất CSV
          </button>
        </div>
      </div>

      {/* KPI Cards (Strictly Scoped to Active Workspace + Honest DataMode Labels) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Store đối thủ trong Workspace
            </span>
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <StoreIcon className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{stores.length}</span>
            <span className="text-xs text-emerald-700 font-medium">
              {stores.length > 0
                ? `${shopifyConfirmedCount}/${stores.length} xác nhận Shopify`
                : 'Chưa có store'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {stores.length > 0
              ? `Thị trường: ${Array.from(new Set(stores.flatMap((s) => s.targetMarkets))).join(', ')}`
              : 'Nhấn "+ Thêm Store" để bắt đầu theo dõi'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Sản phẩm quan sát
            </span>
            <div className="w-8 h-8 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{products.length}</span>
            <span className="text-xs text-teal-700 font-medium">
              {products.length > 0
                ? `${products.length} sản phẩm`
                : 'Trống (0 sản phẩm)'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {products.length > 0
              ? `${products.length - productsMissingCost.length}/${products.length} đã có bảng tính giá vốn`
              : 'Chưa có sản phẩm nào trong Workspace này'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Ad Creatives đã lưu
            </span>
            <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
              <Megaphone className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{ads.length}</span>
            <span className="text-xs text-purple-700 font-medium">
              {ads.length > 0
                ? `${observedActiveAdsCount} quan sát thấy đang chạy`
                : 'Chưa ghi nhận ad'}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {ads.length > 0
              ? `${unverifiedAdsCount} mẫu cần kiểm chứng thêm bằng chứng`
              : 'Lưu từ Meta Ad Library / TikTok / Google'}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Thử nghiệm giả thuyết
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <FlaskConical className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 font-mono">{experiments.length}</span>
            <span className="text-xs text-amber-700 font-medium">
              {experiments.length === 0
                ? 'Chưa có chiến dịch'
                : realExperimentsCount > 0
                ? `${experiments.length} thử nghiệm`
                : `${experiments.length} thử nghiệm`}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {experiments.length > 0
              ? 'Đánh giá tách biệt mục tiêu CPA & ROAS'
              : 'Tạo thử nghiệm khi đã duyệt Unit Economics'}
          </p>
        </div>
      </div>

      </>)}

      {/* Main Grid: Lifecycle Funnel + Top Candidate vs Researcher Action Center */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Research Lifecycle & Top Candidate Spotlight */}
        <div className="lg:col-span-2 crh-card p-6 space-y-6">
          <div>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                  Phễu Vòng đời Nghiên cứu Sản phẩm ({products.length} sản phẩm)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Số liệu tính trực tiếp từ các sản phẩm thuộc Workspace hiện tại
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('products')}
                className="text-xs font-semibold text-teal-700 hover:text-teal-800 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg hover:bg-teal-50 transition-colors"
              >
                Quản lý sản phẩm <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-4">
              {funnelSteps.map((step, idx) => (
                <div
                  key={step.state}
                  className={`p-3.5 rounded-xl border border-slate-200/75 ${step.color} flex flex-col justify-between transition-colors`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold leading-tight">{step.label}</span>
                    <span className="font-mono text-[10px] opacity-55">0{idx + 1}</span>
                  </div>
                  <div className="text-2xl font-extrabold font-mono tabular-nums mt-2.5">{step.count}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Top Candidate Spotlight */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-50 to-teal-50/35 border border-slate-200/90">
            {topCandidate && topCandidateProduct ? (
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-600 text-white shadow-xs">
                      <CheckCircle2 className="w-3 h-3" /> Ứng viên Hạng #1 ({topCandidate.opportunityScore} / 5.0)
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800">
                      Dữ liệu nghiên cứu
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Độ đầy đủ: <strong className="font-mono text-slate-800">{topCandidate.completenessPercent}%</strong> · Người chấm:{' '}
                      <strong className="text-slate-800">{topCandidate.assessedBy}</strong>
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-slate-900 tracking-tight">{topCandidateProduct.title}</h3>
                  <p className="text-xs text-slate-600 line-clamp-2">{topCandidateProduct.description}</p>

                  {topCandidateCost ? (
                    <div className="pt-2 flex flex-wrap gap-2 text-[11px] text-slate-700 font-mono tabular-nums">
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">
                        Giá bán: <strong className="text-slate-900">{topCandidateCost.sellingPrice} {topCandidateCost.currency}</strong>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200/80">
                        COGS: <strong className="text-slate-900">{topCandidateCost.productCostCOGS} {topCandidateCost.currency}</strong>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200/80">
                        Pre-ad:{' '}
                        <strong className="text-teal-800">
                          {topCandidateCost.scenarios.base.preAdContribution} {topCandidateCost.currency}
                        </strong>
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200/80">
                        BE ROAS:{' '}
                        <strong className="text-indigo-800">
                          {topCandidateCost.scenarios.base.breakEvenROAS}x
                        </strong>
                      </span>
                    </div>
                  ) : (
                    <p className="text-[11px] text-amber-700 font-semibold pt-1">
                      ⚠ Sản phẩm này chưa có kịch bản giá vốn (Unit Economics).
                    </p>
                  )}
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProductInTab(topCandidateProduct, 'profit-calc')}
                    className="crh-btn-primary px-3.5 py-2 text-xs"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Mở Unit Economics
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenProductInTab(topCandidateProduct, 'opportunity')}
                    className="crh-btn-secondary px-3.5 py-2 text-xs"
                  >
                    <Award className="w-3.5 h-3.5 text-teal-600" /> Xem Scorecard
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center py-6 space-y-2.5">
                <p className="text-xs font-bold text-slate-800">
                  Chưa có sản phẩm nào hoàn tất chấm điểm cơ hội (6/6 tiêu chí) trong Workspace này
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Hãy thêm sản phẩm vào Workspace hoặc hoàn thành chấm điểm 6 tiêu chí trong tab Điểm cơ hội để hệ thống xếp hạng ứng viên tự động.
                </p>
                <div className="pt-2 flex items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('products')}
                    className="crh-btn-primary px-3.5 py-2 text-xs"
                  >
                    + Thêm / Chọn Sản phẩm
                  </button>
                  {products.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenProductInTab(products[0], 'opportunity')}
                      className="crh-btn-secondary px-3.5 py-2 text-xs"
                    >
                      Chấm điểm sản phẩm đầu tiên
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Researcher Action Center */}
        <div className="crh-card p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="pb-3 border-b border-slate-100">
              <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-teal-600" />
                Việc cần xử lý trong Workspace
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Danh sách dữ liệu còn khuyết hoặc cần Researcher kiểm chứng
              </p>
            </div>

            {products.length === 0 && stores.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
                <div className="font-bold text-slate-800">Workspace mới chưa có dữ liệu sản phẩm</div>
                <p>
                  Bạn có thể bắt đầu bằng cách thêm Store đối thủ, tạo sản phẩm thủ công hoặc tải file CSV vào hệ thống.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {/* 1. Missing Cost Scenarios */}
                <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-200 space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-amber-900">
                    <span>Sản phẩm thiếu giá vốn (COGS)</span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-amber-200/70 text-amber-900">
                      {productsMissingCost.length}
                    </span>
                  </div>
                  {productsMissingCost.length > 0 ? (
                    <div className="space-y-1">
                      {productsMissingCost.slice(0, 2).map((p) => (
                        <div key={p.id} className="flex items-center justify-between gap-2 text-[11px] text-amber-800">
                          <span className="truncate">• {p.title}</span>
                          <button
                            type="button"
                            onClick={() => onOpenProductInTab(p, 'profit-calc')}
                            className="shrink-0 font-semibold text-teal-700 hover:underline"
                          >
                            Nhập COGS →
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-700">{products.length === 0 ? 'Chưa có sản phẩm để đánh giá.' : 'Tất cả sản phẩm đã có kịch bản chi phí.'}</p>
                  )}
                </div>

                {/* 2. Incomplete Opportunity Scorecards */}
                <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-blue-900">
                    <span>Scorecard chưa chấm đủ 6 tiêu chí</span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-blue-200/70 text-blue-900">
                      {incompleteScoreCandidates.length}
                    </span>
                  </div>
                  {incompleteScoreCandidates.length > 0 ? (
                    <div className="space-y-1">
                      {incompleteScoreCandidates.slice(0, 2).map((c) => {
                        const prod = products.find((p) => p.id === c.productId);
                        return (
                          <div key={c.productId} className="flex items-center justify-between gap-2 text-[11px] text-blue-800">
                            <span className="truncate">
                              • {c.productTitle} ({c.completenessPercent}%)
                            </span>
                            {prod && (
                              <button
                                type="button"
                                onClick={() => onOpenProductInTab(prod, 'opportunity')}
                                className="shrink-0 font-semibold text-teal-700 hover:underline"
                              >
                                Chấm tiếp →
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-emerald-700">{products.length === 0 ? 'Chưa có sản phẩm để đánh giá.' : 'Tất cả sản phẩm đã chấm đủ 6/6 tiêu chí.'}</p>
                  )}
                </div>

                {/* 3. Unverified Ad Claims */}
                <div className="p-3 rounded-lg bg-purple-50/70 border border-purple-200 space-y-1">
                  <div className="flex items-center justify-between font-bold text-purple-900">
                    <span>Tuyên bố quảng cáo cần kiểm chứng</span>
                    <span className="font-mono px-1.5 py-0.5 rounded bg-purple-200/70 text-purple-900">
                      {unverifiedAdsCount}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-purple-800">
                    <span>Phân tách rõ claim quảng cáo & bằng chứng</span>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('ads')}
                      className="font-semibold text-teal-700 hover:underline"
                    >
                      Rà soát Ads →
                    </button>
                  </div>
                </div>

                {/* 4. Blocked Collection Jobs */}
                {blockedJobs.length > 0 && (
                  <div className="p-3 rounded-lg bg-rose-50/70 border border-rose-200 space-y-1">
                    <div className="flex items-center justify-between font-bold text-rose-900">
                      <span>Trang crawl gần nhất bị dừng</span>
                      <span className="font-mono px-1.5 py-0.5 rounded bg-rose-200/70 text-rose-900">
                        {blockedJobs.length}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-rose-800">
                      <span>Xem lý do; có thể crawl lại hoặc nhập tay</span>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('jobs')}
                        className="font-semibold text-rose-900 hover:underline"
                      >
                        Xem lịch sử crawl →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5"
            >
              Xem Bảng Xếp hạng Đầy đủ & Xuất Báo cáo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
