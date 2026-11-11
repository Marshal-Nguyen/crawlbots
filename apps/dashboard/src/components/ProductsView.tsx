'use client';

import React, { useState } from 'react';
import { Product, ResearchWorkflowState } from '@crh/shared';
import {
  Search,
  Filter,
  ExternalLink,
  Star,
  CheckCircle2,
  Clock,
  ArrowRight,
  TrendingDown,
  Calculator,
  Award,
  Layers,
  ChevronRight,
  X,
} from 'lucide-react';

interface ProductsViewProps {
  products: Product[];
  onUpdateWorkflowState: (productId: string, newState: ResearchWorkflowState) => Promise<void>;
  onSelectForProfitCalc: (product: Product) => void;
  onSelectForScoring: (product: Product) => void;
}

export function ProductsView({
  products,
  onUpdateWorkflowState,
  onSelectForProfitCalc,
  onSelectForScoring,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [selectedMarket, setSelectedMarket] = useState('ALL');
  const [selectedState, setSelectedState] = useState('ALL');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);

  const filtered = products.filter((p) => {
    const matchSearch =
      p.title.toLowerCase().includes(search.toLowerCase()) ||
      (p.brand && p.brand.toLowerCase().includes(search.toLowerCase()));
    const matchMarket = selectedMarket === 'ALL' || p.market === selectedMarket;
    const matchState = selectedState === 'ALL' || p.workflowState === selectedState;
    return matchSearch && matchMarket && matchState;
  });

  const getWorkflowBadge = (state: string) => {
    switch (state) {
      case ResearchWorkflowState.TESTING:
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800">5. Đang thử nghiệm ads</span>;
      case ResearchWorkflowState.PROPOSED:
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-teal-100 text-teal-800">4. Đề xuất phát triển</span>;
      case ResearchWorkflowState.SOURCING:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-100 text-amber-800">3. Đang tìm nguồn</span>;
      case ResearchWorkflowState.RESEARCHING:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-blue-100 text-blue-800">2. Đang phân tích</span>;
      case ResearchWorkflowState.CONTINUE:
        return <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-green-100 text-green-800">Scale / Tiếp tục</span>;
      case ResearchWorkflowState.PAUSE:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-yellow-100 text-yellow-800">Tạm dừng</span>;
      case ResearchWorkflowState.REJECT:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-rose-100 text-rose-800">Từ chối</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-700">1. Khám phá mới</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/90 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm theo tên sản phẩm, thương hiệu..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 pr-3 py-1.5 w-full text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <span>Thị trường:</span>
            <select
              aria-label="Lọc theo thị trường"
              value={selectedMarket}
              onChange={(e) => setSelectedMarket(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white focus:outline-none"
            >
              <option value="ALL">Tất cả thị trường</option>
              <option value="US">🇺🇸 Hoa Kỳ (US)</option>
              <option value="GB">🇬🇧 Anh (GB)</option>
              <option value="AU">🇦🇺 Úc (AU)</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 text-xs text-slate-600">
            <span>Trạng thái:</span>
            <select
              aria-label="Lọc theo trạng thái"
              value={selectedState}
              onChange={(e) => setSelectedState(e.target.value)}
              className="text-xs border border-slate-300 rounded-md px-2 py-1 bg-white focus:outline-none"
            >
              <option value="ALL">Tất cả giai đoạn</option>
              <option value="discovered">Khám phá</option>
              <option value="researching">Đang nghiên cứu</option>
              <option value="proposed">Đã đề xuất</option>
              <option value="testing">Đang thử nghiệm</option>
            </select>
          </div>
        </div>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {filtered.map((product) => {
          const discountPercent =
            product.originalPrice && product.salePrice
              ? Math.round(((product.originalPrice - product.salePrice) / product.originalPrice) * 100)
              : null;

          return (
            <div
              key={product.id}
              className="bg-white rounded-xl border border-slate-200/90 shadow-sm overflow-hidden flex flex-col justify-between hover:shadow-md transition"
            >
              <div>
                {/* Product Image Header */}
                <div className="relative h-44 bg-slate-100 overflow-hidden group">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                      Không có ảnh
                    </div>
                  )}
                  <div className="absolute top-2.5 left-2.5">
                    {getWorkflowBadge(product.workflowState)}
                  </div>
                  <div className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-slate-900/80 backdrop-blur-sm text-white text-[10px] font-mono font-medium">
                    {product.market} · {product.currency}
                  </div>
                </div>

                {/* Content */}
                <div className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold text-teal-700">{product.brand || product.storeName}</span>
                    <span className="flex items-center gap-1 text-amber-600 font-medium">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {product.reviewRating} ({product.reviewCount?.toLocaleString()})
                    </span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                    {product.title}
                  </h3>

                  {/* Pricing Box */}
                  <div className="flex items-baseline gap-2 pt-1">
                    <span className="text-lg font-bold text-slate-900 font-mono">
                      {product.salePrice ? `${product.salePrice} ${product.currency}` : 'Chưa có giá'}
                    </span>
                    {product.originalPrice && product.originalPrice > (product.salePrice || 0) && (
                      <>
                        <span className="text-xs text-slate-400 line-through font-mono">
                          {product.originalPrice} {product.currency}
                        </span>
                        {discountPercent && (
                          <span className="text-[10px] font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded">
                            -{discountPercent}%
                          </span>
                        )}
                      </>
                    )}
                  </div>

                  {/* Completeness Bar */}
                  <div className="space-y-1 pt-1">
                    <div className="flex justify-between text-[10px] text-slate-500">
                      <span>Độ đầy đủ thông tin:</span>
                      <span className="font-mono font-bold text-teal-700">{product.completenessScore}%</span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-teal-500 h-1.5 rounded-full"
                        style={{ width: `${product.completenessScore}%` }}
                      ></div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="p-4 pt-0 space-y-2">
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                  <button
                    onClick={() => onSelectForProfitCalc(product)}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 bg-slate-100 hover:bg-teal-50 hover:text-teal-700 text-slate-700 rounded-lg text-xs font-semibold transition"
                  >
                    <Calculator className="w-3.5 h-3.5" /> Unit Economics
                  </button>
                  <button
                    onClick={() => onSelectForScoring(product)}
                    className="flex items-center justify-center gap-1.5 py-1.5 px-2 bg-slate-100 hover:bg-teal-50 hover:text-teal-700 text-slate-700 rounded-lg text-xs font-semibold transition"
                  >
                    <Award className="w-3.5 h-3.5" /> Điểm cơ hội
                  </button>
                </div>

                <button
                  onClick={() => setSelectedProduct(product)}
                  className="w-full py-1.5 text-center text-xs font-semibold text-slate-600 hover:text-teal-600 flex items-center justify-center gap-1 transition"
                >
                  Xem chi tiết & Snapshot lịch sử <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Product Detail Drawer / Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-4 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-semibold text-teal-700 uppercase tracking-wide">
                  {selectedProduct.brand || selectedProduct.storeName}
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-0.5">{selectedProduct.title}</h3>
                <a
                  href={selectedProduct.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-teal-600 hover:underline flex items-center gap-1 mt-1 font-mono"
                >
                  {selectedProduct.url} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <button
                onClick={() => setSelectedProduct(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs text-slate-700">
              {/* Description */}
              <div>
                <h4 className="font-bold text-slate-900">Mô tả sản phẩm trích xuất:</h4>
                <p className="mt-1 text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-100">
                  {selectedProduct.description || 'Chưa có mô tả chi tiết.'}
                </p>
              </div>

              {/* Offer & Policy */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <span className="font-bold text-slate-900 block">Ưu đãi / Offer quan sát:</span>
                  <span className="text-slate-600 mt-1 block">
                    {selectedProduct.offerText || 'Không có ghi nhận offer đặc biệt'}
                  </span>
                </div>
                <div className="bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <span className="font-bold text-slate-900 block">Chính sách giao hàng / Đổi trả:</span>
                  <span className="text-slate-600 mt-1 block">
                    {selectedProduct.shippingInfo || selectedProduct.returnPolicy || 'Tiêu chuẩn'}
                  </span>
                </div>
              </div>

              {/* Variants */}
              {selectedProduct.variants && selectedProduct.variants.length > 0 && (
                <div>
                  <h4 className="font-bold text-slate-900 mb-2">Các biến thể quan sát (Variants):</h4>
                  <div className="space-y-1.5">
                    {selectedProduct.variants.map((v, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-100"
                      >
                        <span className="font-medium text-slate-800">{v.title}</span>
                        <span className="font-mono font-bold text-slate-900">
                          {v.salePrice} {v.currency}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Workflow State Modifier */}
              <div className="pt-3 border-t border-slate-100">
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Cập nhật giai đoạn nghiên cứu:
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    ResearchWorkflowState.DISCOVERED,
                    ResearchWorkflowState.RESEARCHING,
                    ResearchWorkflowState.SOURCING,
                    ResearchWorkflowState.PROPOSED,
                    ResearchWorkflowState.TESTING,
                    ResearchWorkflowState.CONTINUE,
                    ResearchWorkflowState.PAUSE,
                    ResearchWorkflowState.REJECT,
                  ].map((st) => (
                    <button
                      key={st}
                      onClick={async () => {
                        await onUpdateWorkflowState(selectedProduct.id, st);
                        setSelectedProduct({ ...selectedProduct, workflowState: st });
                      }}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                        selectedProduct.workflowState === st
                          ? 'bg-teal-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

