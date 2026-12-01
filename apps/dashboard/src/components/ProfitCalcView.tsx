'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  Product,
  ProfitCalculatorInput,
  DATA_MODE_LABELS,
} from '@crh/shared';
import {
  calculateThreeScenarios,
  ProfitScenarioResult,
} from '@crh/analysis';
import { CostScenarioRecord } from '@crh/db';
import {
  Calculator,
  AlertTriangle,
  CheckCircle2,
  Save,
  ChevronDown,
  ChevronUp,
  Search,
  Sparkles,
  ArrowRight,
  Target,
  TrendingUp,
  Wallet,
  ShieldAlert,
} from 'lucide-react';

interface ProfitCalcViewProps {
  products: Product[];
  selectedProduct: Product | null;
  invalidProductId?: string | null;
  costScenarios: CostScenarioRecord[];
  onSelectProduct: (product: Product) => void;
  onSaveCostScenario: (productId: string, input: ProfitCalculatorInput) => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

function fmtMoney(amount: number, currency: string) {
  const zeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((currency || '').toUpperCase());
  return `${zeroDec ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2)} ${currency}`;
}

export function ProfitCalcView({
  products,
  selectedProduct,
  invalidProductId,
  costScenarios,
  onSelectProduct,
  onSaveCostScenario,
  onNavigateTab,
}: ProfitCalcViewProps) {
  const currentProduct = selectedProduct || products[0] || null;
  const savedScenario = currentProduct
    ? costScenarios.find((c) => c.productId === currentProduct.id) || null
    : null;

  const [productQuery, setProductQuery] = useState('');
  const [showAdvancedCosts, setShowAdvancedCosts] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 120);
    return products
      .filter((p) => p.title.toLowerCase().includes(q) || (p.niche || '').toLowerCase().includes(q))
      .slice(0, 120);
  }, [products, productQuery]);

  const [input, setInput] = useState<any>({
    market: currentProduct?.market || 'US',
    currency: currentProduct?.currency || 'USD',
    sellingPrice: currentProduct?.salePrice || 0,
    shippingChargedToCustomer: 0,
    productCostCOGS: undefined,
    inboundFreightPerUnit: 0,
    warehouseFulfillmentFee: 0,
    outboundShippingCost: 0,
    packagingCost: 0,
    paymentGatewayFeePercent: 2.9,
    paymentGatewayFixedFee: 0.3,
    platformFeePercent: 0,
    expectedRefundRatePercent: 3.0,
    expectedCPA: undefined,
    otherVariableCost: 0,
    targetContributionMarginPercent: 15.0,
    isDemoOrTemplate: false,
    dataMode: 'user_entered',
    sourceNote: '',
    owner: '',
  });

  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Sync form state whenever currentProduct or its savedScenario changes
  useEffect(() => {
    if (!currentProduct) return;
    const matchedScenario = costScenarios.find((c) => c.productId === currentProduct.id);
    if (matchedScenario) {
      setInput({
        productId: currentProduct.id,
        workspaceId: currentProduct.workspaceId,
        market: matchedScenario.market || currentProduct.market,
        currency: matchedScenario.currency || currentProduct.currency,
        sellingPrice: matchedScenario.sellingPrice ?? currentProduct.salePrice ?? 0,
        shippingChargedToCustomer: matchedScenario.shippingChargedToCustomer ?? 0,
        productCostCOGS: matchedScenario.productCostCOGS,
        inboundFreightPerUnit: matchedScenario.inboundFreightPerUnit,
        warehouseFulfillmentFee: matchedScenario.warehouseFulfillmentFee,
        outboundShippingCost: matchedScenario.outboundShippingCost,
        packagingCost: matchedScenario.packagingCost,
        paymentGatewayFeePercent: matchedScenario.paymentGatewayFeePercent,
        paymentGatewayFixedFee: matchedScenario.paymentGatewayFixedFee,
        platformFeePercent: matchedScenario.platformFeePercent,
        expectedRefundRatePercent: matchedScenario.expectedRefundRatePercent,
        expectedCPA: matchedScenario.expectedCPA ?? undefined,
        otherVariableCost: matchedScenario.otherVariableCost ?? 0,
        targetContributionMarginPercent: matchedScenario.targetContributionMarginPercent ?? 15.0,
        isDemoOrTemplate: false,
        dataMode: matchedScenario.dataMode || 'user_entered',
        sourceNote: matchedScenario.sourceNote || '',
        owner: matchedScenario.owner || 'Researcher',
      });
    } else {
      setInput({
        productId: currentProduct.id,
        workspaceId: currentProduct.workspaceId,
        market: currentProduct.market || 'US',
        currency: currentProduct.currency || 'USD',
        sellingPrice: currentProduct.salePrice || 0,
        shippingChargedToCustomer: 0,
        productCostCOGS: undefined,
        inboundFreightPerUnit: 0,
        warehouseFulfillmentFee: 0,
        outboundShippingCost: 0,
        packagingCost: 0,
        paymentGatewayFeePercent: 2.9,
        paymentGatewayFixedFee: 0.3,
        platformFeePercent: 0,
        expectedRefundRatePercent: 3.0,
        expectedCPA: undefined,
        otherVariableCost: 0,
        targetContributionMarginPercent: 15.0,
        isDemoOrTemplate: false,
        dataMode: 'estimated',
        sourceNote: '',
        owner: '',
      });
    }
    setIsDirty(false);
    setSaveMessage(null);
  }, [currentProduct?.id, costScenarios]);

  const { conservative, base, optimistic } = calculateThreeScenarios(input);
  const hasCogs = input.productCostCOGS != null && Number.isFinite(input.productCostCOGS) && input.productCostCOGS >= 0;

  const handleNumericChange = (field: keyof ProfitCalculatorInput, rawValue: string) => {
    const trimmed = rawValue.trim();
    if (trimmed === '' && (field === 'productCostCOGS' || field === 'expectedCPA')) {
      setInput((prev: any) => ({
        ...prev,
        [field]: undefined,
        isDemoOrTemplate: false,
        dataMode: 'user_entered',
      }));
      setIsDirty(true);
      return;
    }
    const val = parseFloat(rawValue);
    setInput((prev: any) => ({
      ...prev,
      [field]: Number.isNaN(val) ? (field === 'productCostCOGS' || field === 'expectedCPA' ? undefined : 0) : val,
      isDemoOrTemplate: false,
      dataMode: 'user_entered',
    }));
    setIsDirty(true);
  };

  const applyQuickEstimate = (ratio: number, label: string, defaultShip: number) => {
    const price = Number(input.sellingPrice) || 0;
    if (price <= 0) return;
    const isZeroDec = ['VND', 'JPY', 'KRW', 'IDR'].includes((input.currency || '').toUpperCase());
    const estCogs = isZeroDec ? Math.round(price * ratio) : Number((price * ratio).toFixed(2));
    const estShip = isZeroDec ? Math.round(defaultShip * 25000) : defaultShip;
    setInput((prev: any) => ({
      ...prev,
      productCostCOGS: estCogs,
      outboundShippingCost: prev.outboundShippingCost > 0 ? prev.outboundShippingCost : estShip,
      dataMode: 'estimated',
      sourceNote: `Ước tính nhanh (${label}) — cần thay bằng báo giá xưởng thực tế`,
    }));
    setIsDirty(true);
  };

  const handleProductSwitch = (nextProductId: string) => {
    const nextProd = products.find((p) => p.id === nextProductId);
    if (!nextProd) return;
    if (isDirty) {
      const proceed = window.confirm(
        'Bạn có thay đổi chi phí chưa lưu cho sản phẩm hiện tại. Chuyển sang sản phẩm khác?'
      );
      if (!proceed) return;
    }
    onSelectProduct(nextProd);
  };

  const handleSave = async () => {
    if (!currentProduct) return;
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveCostScenario(currentProduct.id, {
        ...input,
        productId: currentProduct.id,
        workspaceId: currentProduct.workspaceId,
      });
      setIsDirty(false);
      setSaveMessage({ tone: 'ok', text: 'Đã lưu bảng tính lợi nhuận cho sản phẩm này!' });
      setTimeout(() => setSaveMessage(null), 4000);
    } catch (err) {
      setSaveMessage({ tone: 'err', text: err instanceof Error ? err.message : 'Không thể lưu kịch bản.' });
    } finally {
      setSaving(false);
    }
  };

  const getViabilityBadge = (result: ProfitScenarioResult) => {
    switch (result.viabilityLabel) {
      case 'feasible':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
            ✓ Đạt mục tiêu lợi nhuận
          </span>
        );
      case 'demo_estimate':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
            Ước tính tạm · cần báo giá thật
          </span>
        );
      case 'target_unmet':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">
            Có lãi nhưng dưới biên mục tiêu
          </span>
        );
      case 'invalid_input':
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
            {input.productCostCOGS == null ? 'Chờ nhập giá vốn' : 'Kiểm tra lại số liệu'}
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
            Đang lỗ với mức chi phí này
          </span>
        );
    }
  };

  const renderScenarioCard = (
    title: string,
    subtitle: string,
    result: ProfitScenarioResult,
    highlight: boolean = false
  ) => (
    <div
      className={`relative overflow-hidden rounded-2xl border p-5 flex flex-col justify-between ${
        highlight
          ? 'bg-gradient-to-b from-teal-50/50 to-white border-teal-500/60 shadow-sm ring-1 ring-teal-500/15'
          : 'crh-card'
      }`}
    >
      {highlight && (
        <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-teal-500 to-emerald-400" />
      )}
      <div className="space-y-4">
        <div className="space-y-1.5 pb-3 border-b border-slate-100">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-slate-900">{title}</h3>
            {getViabilityBadge(result)}
          </div>
          <p className="text-[11px] text-slate-500">{subtitle}</p>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Doanh thu ròng 1 đơn (sau trừ hoàn):</span>
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {fmtMoney(result.netRevenueAfterRefunds, input.currency)}
            </span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Tổng giá vốn + ship + phí cổng:</span>
            <span className="font-mono text-rose-600 tabular-nums">
              -{fmtMoney(result.totalVariableCosts, input.currency)}
            </span>
          </div>
          <div className="flex justify-between items-baseline pt-2 border-t border-slate-100 font-bold">
            <span className="text-slate-900">Tiền dư trước Ads:</span>
            <span
              className={`font-mono text-sm tabular-nums ${
                result.preAdContribution > 0 ? 'text-teal-700' : 'text-rose-600'
              }`}
            >
              {fmtMoney(result.preAdContribution, input.currency)} ({result.preAdMarginPercent}%)
            </span>
          </div>
          <div className="flex justify-between items-baseline font-bold">
            <span className="text-slate-900">Lời / lỗ sau Ads (CPA đã nhập):</span>
            <span
              className={`font-mono text-sm tabular-nums ${
                result.postAdAtEnteredCPA == null
                  ? 'text-slate-500 font-normal text-xs'
                  : result.postAdAtEnteredCPA >= 0
                    ? 'text-emerald-700'
                    : 'text-rose-600'
              }`}
            >
              {result.postAdAtEnteredCPA == null
                ? 'Chưa nhập CPA'
                : `${result.postAdAtEnteredCPA >= 0 ? '+' : ''}${fmtMoney(result.postAdAtEnteredCPA, input.currency)}`}
            </span>
          </div>

          <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5 text-[11px]">
            <div className="flex justify-between font-semibold text-slate-800">
              <span>Chạy Ads tối đa (Hòa vốn):</span>
              <span className="font-mono text-teal-800 font-bold tabular-nums">
                {result.breakEvenCPA > 0 ? `≤ ${fmtMoney(result.breakEvenCPA, input.currency)}` : 'Không có biên'}
              </span>
            </div>
            <div className="flex justify-between font-semibold text-slate-800">
              <span>Chạy Ads để lời {input.targetContributionMarginPercent}%:</span>
              <span className="font-mono text-indigo-700 font-bold tabular-nums">
                {result.targetCPA > 0 ? `≤ ${fmtMoney(result.targetCPA, input.currency)}` : 'Chưa đạt biên'}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>ROAS tối thiểu (Hòa vốn / Mục tiêu):</span>
              <span className="font-mono font-semibold text-slate-800 tabular-nums">
                {result.breakEvenROAS !== null ? `${result.breakEvenROAS}x` : '—'} /{' '}
                {result.targetROAS !== null ? `${result.targetROAS}x` : '—'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {result.warnings.length > 0 && (
        <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-amber-800 font-medium">
          • {result.warnings[0]}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {invalidProductId && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>Không tìm thấy sản phẩm yêu cầu trong workspace — đã chuyển về sản phẩm đầu tiên.</span>
        </div>
      )}

      {/* Clear Plain-Vietnamese Header + Searchable Product Switcher */}
      <section className="crh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-teal-600" aria-hidden />
              Tính nhanh lời / lỗ &amp; ngân sách Ads cho sản phẩm
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Chỉ cần nhập <strong className="text-slate-700">Giá bán</strong> và{' '}
              <strong className="text-slate-700">Giá vốn nhập (COGS)</strong> → hệ thống tự tính ngay{' '}
              <strong className="text-teal-700">mỗi đơn dư bao nhiêu</strong> và{' '}
              <strong className="text-teal-700">được phép chạy Ads tối đa bao nhiêu tiền / đơn</strong> để không bị lỗ.
            </p>
          </div>

          {products.length > 0 && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" aria-hidden />
                <input
                  type="text"
                  value={productQuery}
                  onChange={(e) => setProductQuery(e.target.value)}
                  placeholder="Tìm nhanh sản phẩm..."
                  aria-label="Tìm nhanh sản phẩm để tính lợi nhuận"
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-xl bg-white w-full sm:w-44 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                />
              </div>
              <select
                id="profit-product-select"
                aria-label="Chọn sản phẩm tham chiếu để tính lợi nhuận"
                value={currentProduct?.id || ''}
                onChange={(e) => handleProductSwitch(e.target.value)}
                className="border border-slate-300 rounded-xl px-3 py-1.5 bg-white text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 max-w-xs truncate"
              >
                {currentProduct && !filteredProducts.some((p) => p.id === currentProduct.id) && (
                  <option value={currentProduct.id}>
                    {currentProduct.title} ({currentProduct.salePrice ?? '—'} {currentProduct.currency})
                  </option>
                )}
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.salePrice ?? '—'} {p.currency})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Saved Status Bar (Calm & Informative) */}
        {currentProduct && savedScenario && (
          <div className="px-3.5 py-2.5 rounded-xl bg-teal-50/70 border border-teal-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <CheckCircle2 className="w-4 h-4 text-teal-600 shrink-0" aria-hidden />
              <span className="font-semibold text-teal-950">Đã có kịch bản lưu (v{savedScenario.version})</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-teal-200 text-teal-800">
                {DATA_MODE_LABELS[savedScenario.dataMode] || 'Người dùng nhập'}
              </span>
              {savedScenario.sourceNote && (
                <span className="text-slate-600 truncate max-w-md">· {savedScenario.sourceNote}</span>
              )}
            </div>
            {isDirty && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-bold">
                ● Có thay đổi chưa lưu
              </span>
            )}
          </div>
        )}
      </section>

      {/* Step 1: 4 Simple Core Inputs */}
      <section className="crh-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              1. Nhập 4 con số cơ bản cho 1 đơn hàng
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Các chi phí phụ (phí cổng thanh toán {input.paymentGatewayFeePercent}% + {input.paymentGatewayFixedFee}$, tỷ lệ hoàn {input.expectedRefundRatePercent}%) đã được cài sẵn theo chuẩn thực tế.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {saveMessage && (
              <span
                className={`text-xs font-semibold flex items-center gap-1 ${
                  saveMessage.tone === 'ok' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> {saveMessage.text}
              </span>
            )}
            {currentProduct && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="crh-btn-primary px-4 py-2 text-xs"
              >
                <Save className="w-3.5 h-3.5" aria-hidden />
                {saving ? 'Đang lưu...' : 'Lưu bảng tính này'}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          {/* Core 1: Selling Price */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
            <label htmlFor="uc-selling-price" className="block font-bold text-slate-800">
              Giá bán cho khách *
            </label>
            <div className="relative">
              <input
                id="uc-selling-price"
                type="number"
                step="0.01"
                value={input.sellingPrice}
                onChange={(e) => handleNumericChange('sellingPrice', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
              />
              <span className="absolute right-3 top-2.5 text-slate-400 font-mono text-xs">{input.currency}</span>
            </div>
            <p className="text-[11px] text-slate-500">Tự điền theo giá bán đối thủ đã crawl.</p>
          </div>

          {/* Core 2: COGS */}
          <div className="p-3.5 rounded-xl bg-teal-50/40 border border-teal-200/90 space-y-1.5">
            <label htmlFor="uc-cogs" className="block font-bold text-slate-900">
              Giá vốn nhập / sản xuất (COGS) *
            </label>
            <div className="relative">
              <input
                id="uc-cogs"
                type="number"
                step="0.01"
                placeholder="VD: 8.50"
                value={input.productCostCOGS ?? ''}
                onChange={(e) => handleNumericChange('productCostCOGS', e.target.value)}
                className="w-full px-3 py-2 border border-teal-400 rounded-xl bg-white font-mono text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
              <span className="absolute right-3 top-2.5 text-slate-400 font-mono text-xs">{input.currency}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1 pt-0.5">
              <span className="text-[10px] text-slate-500">Thử nhanh:</span>
              <button
                type="button"
                onClick={() => applyQuickEstimate(0.35, 'POD ~35% giá bán', 4.5)}
                className="px-1.5 py-0.5 rounded bg-white hover:bg-teal-50 border border-teal-200 text-[10px] font-semibold text-teal-800"
              >
                POD 35%
              </button>
              <button
                type="button"
                onClick={() => applyQuickEstimate(0.3, 'Dropship ~30% giá bán', 4.0)}
                className="px-1.5 py-0.5 rounded bg-white hover:bg-teal-50 border border-teal-200 text-[10px] font-semibold text-teal-800"
              >
                Dropship 30%
              </button>
              <button
                type="button"
                onClick={() => applyQuickEstimate(0.25, 'Nhập sỉ ~25% giá bán', 3.5)}
                className="px-1.5 py-0.5 rounded bg-white hover:bg-teal-50 border border-teal-200 text-[10px] font-semibold text-teal-800"
              >
                Nhập sỉ 25%
              </button>
            </div>
          </div>

          {/* Core 3: Outbound Shipping */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
            <label htmlFor="uc-outbound" className="block font-bold text-slate-800">
              Phí ship giao khách (Outbound)
            </label>
            <div className="relative">
              <input
                id="uc-outbound"
                type="number"
                step="0.01"
                value={input.outboundShippingCost}
                onChange={(e) => handleNumericChange('outboundShippingCost', e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
              />
              <span className="absolute right-3 top-2.5 text-slate-400 font-mono text-xs">{input.currency}</span>
            </div>
            <p className="text-[11px] text-slate-500">Bằng 0 nếu giá vốn POD/xưởng đã bao ship.</p>
          </div>

          {/* Core 4: Expected CPA */}
          <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5">
            <label htmlFor="uc-expected-cpa" className="block font-bold text-slate-800">
              Tiền Ads dự kiến / 1 đơn (CPA)
            </label>
            <div className="relative">
              <input
                id="uc-expected-cpa"
                type="number"
                step="0.5"
                placeholder="Tùy chọn..."
                value={input.expectedCPA ?? ''}
                onChange={(e) => handleNumericChange('expectedCPA', e.target.value)}
                className="w-full pl-3 pr-12 py-2 border border-slate-300 rounded-xl bg-white font-mono text-sm font-bold text-indigo-700 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
              />
              <span className="absolute right-3 top-2.5 text-slate-400 font-mono text-xs">{input.currency}</span>
            </div>
            <p className="text-[11px] text-slate-500">Không bắt buộc — bỏ trống để xem mức tối đa.</p>
          </div>
        </div>

        {/* Collapsible Advanced Costs */}
        <div className="pt-1">
          <button
            type="button"
            onClick={() => setShowAdvancedCosts((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 hover:text-teal-700 transition"
          >
            {showAdvancedCosts ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {showAdvancedCosts ? 'Thu gọn chi phí nâng cao' : 'Mở chi phí nâng cao (Ship thu khách, Kho 3PL, Bao bì, Phí cổng TT, Tỷ lệ hoàn)'}
          </button>

          {showAdvancedCosts && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <label htmlFor="uc-shipping-charged" className="block font-medium text-slate-700">
                  Phí ship thu thêm từ khách
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-shipping-charged"
                    type="number"
                    step="0.01"
                    value={input.shippingChargedToCustomer}
                    onChange={(e) => handleNumericChange('shippingChargedToCustomer', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-refund-rate" className="block font-medium text-slate-700">
                  Tỷ lệ hoàn / đổi trả (%)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-refund-rate"
                    type="number"
                    step="0.5"
                    value={input.expectedRefundRatePercent}
                    onChange={(e) => handleNumericChange('expectedRefundRatePercent', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400">%</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-gateway-pct" className="block font-medium text-slate-700">
                  Phí cổng thanh toán (%)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-gateway-pct"
                    type="number"
                    step="0.1"
                    value={input.paymentGatewayFeePercent}
                    onChange={(e) => handleNumericChange('paymentGatewayFeePercent', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400">
                    % + {input.paymentGatewayFixedFee}$
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-target-margin" className="block font-medium text-slate-700">
                  Biên lợi nhuận mục tiêu (%)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-target-margin"
                    type="number"
                    step="1"
                    value={input.targetContributionMarginPercent}
                    onChange={(e) => handleNumericChange('targetContributionMarginPercent', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono font-bold text-teal-700"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400">%</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-inbound" className="block font-medium text-slate-700">
                  Cước nhập hàng (Inbound / unit)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-inbound"
                    type="number"
                    step="0.01"
                    value={input.inboundFreightPerUnit}
                    onChange={(e) => handleNumericChange('inboundFreightPerUnit', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-fulfillment" className="block font-medium text-slate-700">
                  Phí xử lý kho 3PL (Pick &amp; Pack)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-fulfillment"
                    type="number"
                    step="0.01"
                    value={input.warehouseFulfillmentFee}
                    onChange={(e) => handleNumericChange('warehouseFulfillmentFee', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-packaging" className="block font-medium text-slate-700">
                  Hộp &amp; bao bì (Packaging)
                </label>
                <div className="mt-1 relative">
                  <input
                    id="uc-packaging"
                    type="number"
                    step="0.01"
                    value={input.packagingCost}
                    onChange={(e) => handleNumericChange('packagingCost', e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono"
                  />
                  <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
                </div>
              </div>

              <div>
                <label htmlFor="uc-source-note" className="block font-medium text-slate-700">
                  Ghi chú báo giá / xưởng
                </label>
                <input
                  id="uc-source-note"
                  type="text"
                  placeholder="VD: Báo giá Printify / Xưởng A..."
                  value={input.sourceNote || ''}
                  onChange={(e) => {
                    setInput((prev: any) => ({ ...prev, sourceNote: e.target.value }));
                    setIsDirty(true);
                  }}
                  className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Step 2: Plain-Vietnamese Instant Verdict */}
      <section className="crh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-900">
            2. Kết quả tính nhanh (Kịch bản Cơ sở)
          </h2>
          {onNavigateTab && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigateTab('opportunity')}
                className="crh-btn-secondary px-3 py-1.5 text-xs"
              >
                Chấm điểm kèo này <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onNavigateTab('experiments')}
                className="crh-btn-secondary px-3 py-1.5 text-xs"
              >
                Lên thử nghiệm Ads <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            </div>
          )}
        </div>

        {!hasCogs ? (
          <div className="p-5 rounded-2xl bg-teal-50/60 border border-teal-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Sparkles className="w-5 h-5 text-teal-600 shrink-0 mt-0.5" aria-hidden />
              <div className="space-y-1 text-xs">
                <div className="font-bold text-teal-950">
                  Nhập Giá vốn (COGS) ở ô trên để xem ngay tiền lời và ngân sách Ads tối đa
                </div>
                <p className="text-teal-800/90">
                  Chưa có báo giá xưởng? Bấm 1 trong 3 nút <strong>POD 35%</strong>, <strong>Dropship 30%</strong> hoặc <strong>Nhập sỉ 25%</strong> để chạy thử ngay con số tham khảo.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => applyQuickEstimate(0.35, 'POD ~35% giá bán', 4.5)}
              className="crh-btn-primary px-4 py-2 text-xs shrink-0"
            >
              Thử nhanh mức POD 35%
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
                <span>Tiền dư trước Ads / đơn</span>
                <Wallet className="w-4 h-4 text-teal-600" aria-hidden />
              </div>
              <div
                className={`text-2xl font-extrabold font-mono tabular-nums ${
                  base.preAdContribution > 0 ? 'text-teal-800' : 'text-rose-600'
                }`}
              >
                {fmtMoney(base.preAdContribution, input.currency)}
              </div>
              <p className="text-[11px] text-slate-500">
                Biên trước Ads: <strong className="text-slate-700">{base.preAdMarginPercent}%</strong>
              </p>
            </div>

            <div
              className={`p-4 rounded-2xl border space-y-1 ${
                base.breakEvenCPA > 0
                  ? 'bg-emerald-50/60 border-emerald-200/80'
                  : 'bg-rose-50/70 border-rose-200/90'
              }`}
            >
              <div
                className={`flex items-center justify-between text-[11px] font-bold uppercase ${
                  base.breakEvenCPA > 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                <span>Chạy Ads tối đa (Hòa vốn)</span>
                <ShieldAlert
                  className={`w-4 h-4 ${base.breakEvenCPA > 0 ? 'text-emerald-600' : 'text-rose-600'}`}
                  aria-hidden
                />
              </div>
              <div
                className={`text-2xl font-extrabold font-mono tabular-nums ${
                  base.breakEvenCPA > 0 ? 'text-emerald-900' : 'text-rose-700'
                }`}
              >
                {base.breakEvenCPA > 0 ? `≤ ${fmtMoney(base.breakEvenCPA, input.currency)}` : 'Lỗ vốn'}
              </div>
              <p className={`text-[11px] ${base.breakEvenCPA > 0 ? 'text-emerald-800/80' : 'text-rose-700/90'}`}>
                ROAS tối thiểu: <strong>{base.breakEvenROAS !== null ? `${base.breakEvenROAS}x` : '—'}</strong> · vượt CPA này là lỗ
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-indigo-50/60 border border-indigo-200/80 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-indigo-800 uppercase">
                <span>CPA để lời {input.targetContributionMarginPercent}%</span>
                <Target className="w-4 h-4 text-indigo-600" aria-hidden />
              </div>
              <div className="text-2xl font-extrabold font-mono text-indigo-900 tabular-nums">
                {base.targetCPA > 0 ? `≤ ${fmtMoney(base.targetCPA, input.currency)}` : 'Chưa đủ biên'}
              </div>
              <p className="text-[11px] text-indigo-800/80">
                ROAS mục tiêu: <strong>{base.targetROAS !== null ? `${base.targetROAS}x` : '—'}</strong>
              </p>
            </div>

            <div
              className={`p-4 rounded-2xl border space-y-1 ${
                base.postAdAtEnteredCPA == null
                  ? 'bg-slate-50 border-slate-200/80'
                  : base.postAdAtEnteredCPA >= 0
                    ? 'bg-emerald-50/80 border-emerald-300'
                    : 'bg-rose-50/80 border-rose-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 uppercase">
                <span>Lời / lỗ thực mỗi đơn</span>
                <TrendingUp className="w-4 h-4 text-slate-500" aria-hidden />
              </div>
              {base.postAdAtEnteredCPA == null ? (
                <>
                  <div className="text-lg font-bold text-slate-700 pt-1">Chưa nhập CPA</div>
                  <p className="text-[11px] text-slate-500">
                    Điền tiền Ads / đơn ở ô trên để xem lời ròng cụ thể.
                  </p>
                </>
              ) : (
                <>
                  <div
                    className={`text-2xl font-extrabold font-mono tabular-nums ${
                      base.postAdAtEnteredCPA >= 0 ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                  >
                    {base.postAdAtEnteredCPA >= 0 ? '+' : ''}
                    {fmtMoney(base.postAdAtEnteredCPA, input.currency)}
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Biên ròng sau Ads: <strong>{base.postAdMarginPercent ?? '—'}%</strong>
                  </p>
                </>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Step 3: 3 Stress-Test Scenarios (Only shown once COGS is filled, or inside clean collapsible) */}
      {hasCogs && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              3. Kiểm tra độ bền lợi nhuận theo 3 kịch bản (Giá bán giữ nguyên)
            </h2>
            <span className="text-[11px] text-slate-500">
              So sánh khi chi phí xưởng/ship/hoàn biến động ±10%
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {renderScenarioCard(
              'Kịch bản Thận trọng',
              'Khi chi phí nhập/ship hoặc tỷ lệ hoàn tăng xấu hơn dự kiến',
              conservative,
              false
            )}
            {renderScenarioCard(
              'Kịch bản Cơ sở (Chính)',
              'Theo đúng các con số bạn vừa nhập ở trên',
              base,
              true
            )}
            {renderScenarioCard(
              'Kịch bản Tích cực',
              'Khi tối ưu được giá nhập xưởng & vận hành số lượng lớn',
              optimistic,
              false
            )}
          </div>
        </section>
      )}
    </div>
  );
}
