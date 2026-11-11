'use client';

import React, { useState } from 'react';
import { Product, ProfitCalculatorInput } from '@crh/shared';
import { calculateThreeScenarios, ProfitCalculationOutput } from '@crh/analysis';
import {
  Calculator,
  TrendingUp,
  DollarSign,
  AlertTriangle,
  CheckCircle2,
  Percent,
  Layers,
  ArrowRight,
  Info,
} from 'lucide-react';

interface ProfitCalcViewProps {
  products: Product[];
  selectedProduct: Product | null;
  onSelectProduct: (product: Product) => void;
}

export function ProfitCalcView({ products, selectedProduct, onSelectProduct }: ProfitCalcViewProps) {
  const currentProduct = selectedProduct || products[0];

  const [input, setInput] = useState<ProfitCalculatorInput>({
    scenarioName: 'base',
    market: currentProduct?.market || 'US',
    currency: currentProduct?.currency || 'USD',
    orderQuantity: 1,
    grossProductRevenue: currentProduct?.salePrice || 76.0,
    shippingChargedToCustomer: 0,
    discounts: 0,
    expectedRefundRatePercent: 3.0,
    taxRatePercent: 0,
    cogsPerUnit: 14.5,
    inboundShippingPerUnit: 2.5,
    fulfillmentFeePerOrder: 3.5,
    outboundShippingPerOrder: 6.8,
    packagingCostPerOrder: 1.2,
    paymentFeePercent: 2.9,
    paymentFeeFixed: 0.3,
    platformFeePercent: 0,
    otherVariableCost: 1.0,
    targetNetProfitMarginPercent: 20,
  });

  const { conservative, base, optimistic } = calculateThreeScenarios(input);

  const handleInputChange = (field: keyof ProfitCalculatorInput, value: number) => {
    setInput((prev) => ({
      ...prev,
      [field]: isNaN(value) ? 0 : value,
    }));
  };

  const renderScenarioCard = (
    title: string,
    subtitle: string,
    result: ProfitCalculationOutput,
    highlight: boolean = false
  ) => {
    return (
      <div
        className={`rounded-xl border p-5 flex flex-col justify-between ${
          highlight
            ? 'bg-teal-50/50 border-teal-500/50 shadow-md ring-1 ring-teal-500/20'
            : 'bg-white border-slate-200/90 shadow-sm'
        }`}
      >
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">{title}</h3>
              <p className="text-[11px] text-slate-500">{subtitle}</p>
            </div>
            {result.isFeasible ? (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                KHẢ THI
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                LỖ TRƯỚC ADS
              </span>
            )}
          </div>

          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex justify-between text-slate-600">
              <span>Doanh thu ròng (Net Order Rev):</span>
              <span className="font-mono font-bold text-slate-900">
                {result.netOrderRevenue} {result.currency}
              </span>
            </div>

            <div className="flex justify-between text-slate-600">
              <span>Tổng chi phí biến đổi:</span>
              <span className="font-mono text-rose-600">
                -{result.totalVariableCosts} {result.currency}
              </span>
            </div>

            <div className="flex justify-between items-baseline pt-2 border-t border-slate-100 font-bold">
              <span className="text-slate-900">Pre-ad Contribution:</span>
              <span
                className={`font-mono text-base ${
                  result.preAdContribution > 0 ? 'text-teal-700' : 'text-rose-600'
                }`}
              >
                {result.preAdContribution} {result.currency}
              </span>
            </div>

            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>Tỷ lệ biên đóng góp (%):</span>
              <span className="font-mono font-semibold">{result.contributionMarginPercent}%</span>
            </div>

            {/* Metrics highlight */}
            <div className="mt-4 p-3 rounded-lg bg-slate-50 border border-slate-200/80 space-y-2">
              <div className="flex justify-between text-xs font-semibold text-slate-800">
                <span>Ngưỡng hòa vốn CPA tối đa:</span>
                <span className="font-mono text-teal-800 font-bold">
                  {result.breakEvenCPA > 0 ? `${result.breakEvenCPA} ${result.currency}` : 'N/A (Lỗ)'}
                </span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-slate-800">
                <span>CPA Mục tiêu (Target CPA):</span>
                <span className="font-mono text-indigo-700 font-bold">
                  {result.targetCPA > 0 ? `${result.targetCPA} ${result.currency}` : 'Không đạt mục tiêu'}
                </span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-slate-800">
                <span>Hòa vốn ROAS tối thiểu:</span>
                <span className="font-mono text-teal-800 font-bold">
                  {result.breakEvenROAS !== null ? `${result.breakEvenROAS}x` : 'N/A'}
                </span>
              </div>
              <div className="flex justify-between text-xs font-semibold text-slate-800">
                <span>ROAS Mục tiêu (Target ROAS):</span>
                <span className="font-mono text-indigo-700 font-bold">
                  {result.targetROAS !== null ? `${result.targetROAS}x` : 'N/A'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <p className="mt-4 text-[11px] text-slate-500 leading-normal italic">
          {result.statusMessage}
        </p>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Công cụ Tính toán Lợi nhuận & Unit Economics (Profit Calculator)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mô phỏng 3 kịch bản: Thận trọng (+15% chi phí), Cơ sở, Tích cực (-10% giá vốn). Tính toán chính xác CPA & ROAS.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">Sản phẩm tham chiếu:</span>
          <select
            aria-label="Chọn sản phẩm tham chiếu để tính lợi nhuận"
            value={currentProduct?.id}
            onChange={(e) => {
              const p = products.find((prod) => prod.id === e.target.value);
              if (p) {
                onSelectProduct(p);
                setInput((prev) => ({
                  ...prev,
                  grossProductRevenue: p.salePrice || prev.grossProductRevenue,
                  currency: p.currency || prev.currency,
                  market: p.market || prev.market,
                }));
              }
            }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 bg-white font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500 max-w-xs truncate"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Inputs Form */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide pb-3 border-b border-slate-100">
          Thông số Đầu vào Đơn hàng (Giả định cơ sở)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4 mt-4 text-xs">
          {/* Revenue fields */}
          <div>
            <label className="block font-medium text-slate-700">Giá bán sản phẩm (Gross Rev) *</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.grossProductRevenue}
                onChange={(e) => handleInputChange('grossProductRevenue', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold text-slate-900"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Phí ship thu từ khách</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.shippingChargedToCustomer}
                onChange={(e) => handleInputChange('shippingChargedToCustomer', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Giảm giá khuyến mãi (Discount)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.discounts}
                onChange={(e) => handleInputChange('discounts', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Tỷ lệ hoàn trả ước tính (%)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.5"
                value={input.expectedRefundRatePercent}
                onChange={(e) => handleInputChange('expectedRefundRatePercent', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400">%</span>
            </div>
          </div>

          {/* Cost fields */}
          <div>
            <label className="block font-medium text-slate-700">Giá vốn hàng bán (COGS/unit) *</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.cogsPerUnit}
                onChange={(e) => handleInputChange('cogsPerUnit', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold text-rose-700"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Cước vận chuyển inbound</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.inboundShippingPerUnit}
                onChange={(e) => handleInputChange('inboundShippingPerUnit', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Phí kho vận 3PL (Fulfillment)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.fulfillmentFeePerOrder}
                onChange={(e) => handleInputChange('fulfillmentFeePerOrder', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Cước chuyển phát khách (Outbound)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.outboundShippingPerOrder}
                onChange={(e) => handleInputChange('outboundShippingPerOrder', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Đóng gói, hộp, bao bì</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.packagingCostPerOrder}
                onChange={(e) => handleInputChange('packagingCostPerOrder', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Phí cổng thanh toán (Stripe/Shopify)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.paymentFeePercent}
                onChange={(e) => handleInputChange('paymentFeePercent', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400">% + 0.30$</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Biến phí khác (Customer support...)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="0.1"
                value={input.otherVariableCost}
                onChange={(e) => handleInputChange('otherVariableCost', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono"
              />
              <span className="absolute right-3 top-1.5 text-slate-400 font-mono">{input.currency}</span>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Lợi nhuận ròng mục tiêu (%)</label>
            <div className="mt-1 relative rounded-md shadow-sm">
              <input
                type="number"
                step="1"
                value={input.targetNetProfitMarginPercent}
                onChange={(e) => handleInputChange('targetNetProfitMarginPercent', parseFloat(e.target.value))}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono font-bold text-teal-700"
              />
              <span className="absolute right-3 top-1.5 text-slate-400">%</span>
            </div>
          </div>
        </div>
      </div>

      {/* 3 Scenarios Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {renderScenarioCard(
          '1. Kịch bản Thận trọng',
          '+15% COGS, +25% shipping, tỷ lệ refund cao',
          conservative,
          false
        )}
        {renderScenarioCard(
          '2. Kịch bản Cơ sở (Base)',
          'Thông số thực tế theo khảo sát nhà cung cấp',
          base,
          true
        )}
        {renderScenarioCard(
          '3. Kịch bản Tích cực',
          '-10% COGS do đặt số lượng lớn, giảm phí ship',
          optimistic,
          false
        )}
      </div>
    </div>
  );
}

