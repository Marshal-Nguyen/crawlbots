'use client';

import React, { useMemo, useState } from 'react';
import { Product, Ad, getMarketInfo, resolveCurrentRank, ResearchWorkflowState } from '@crh/shared';

/** Start from what the team is working on (shortlist), else the best trusted sellers; never arbitrary catalog order. */
function defaultCompareIds(products: Product[]): string[] {
  const shortlisted = products.filter(
    (p) => p.workflowState && p.workflowState !== ResearchWorkflowState.DISCOVERED && p.workflowState !== ResearchWorkflowState.REJECT
  );
  if (shortlisted.length > 0) return shortlisted.slice(0, 3).map((p) => p.id);
  return products
    .map((p) => ({ id: p.id, r: resolveCurrentRank(p.observations, 'salesRank').value }))
    .filter((x): x is { id: string; r: number } => x.r != null)
    .sort((a, b) => a.r - b.r)
    .slice(0, 3)
    .map((x) => x.id);
}

const MISSING = <span className="text-slate-400">—</span>;
import { generateGoogleTrendsUrl } from '@crh/connectors';
import {
  GitCompare,
  TrendingUp,
  ExternalLink,
  Star,
  AlertTriangle,
  Search,
  X,
} from 'lucide-react';

interface CompareViewProps {
  products: Product[];
  ads: Ad[];
  initialSelectedIds?: string[];
}

function buildTrendsKeyword(product: Product): string {
  const raw = (product.title || '')
    .replace(/[•|–—]/g, ' ')
    .replace(/\b(custom|personalized|personalised|for|with|the|and|new|2025|2026)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = raw.split(' ').filter((w) => w.length >= 2).slice(0, 4);
  return words.join(' ') || product.brand || product.title.slice(0, 40);
}

export function CompareView({ products, ads, initialSelectedIds }: CompareViewProps) {
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(
    initialSelectedIds && initialSelectedIds.length > 0
      ? initialSelectedIds.slice(0, 4)
      : defaultCompareIds(products)
  );
  const [pickerSearch, setPickerSearch] = useState('');

  React.useEffect(() => {
    if (initialSelectedIds && initialSelectedIds.length > 0) {
      setSelectedProductIds(initialSelectedIds.slice(0, 4));
    } else if (products.length > 0 && selectedProductIds.every((id) => !products.some((p) => p.id === id))) {
      setSelectedProductIds(defaultCompareIds(products));
    }
  }, [initialSelectedIds, products]);

  const selectedProducts = useMemo(
    () => products.filter((p) => selectedProductIds.includes(p.id)),
    [products, selectedProductIds]
  );

  const visiblePickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const matched = q
      ? products.filter((p) =>
          `${p.title} ${p.brand || ''} ${p.storeName || ''} ${p.category || ''}`.toLowerCase().includes(q)
        )
      : products;
    // Always keep currently selected items pinned at front, cap total rendered chips to 24 for snappy DOM
    const pinned = selectedProducts;
    const pinnedIds = new Set(pinned.map((p) => p.id));
    const rest = matched.filter((p) => !pinnedIds.has(p.id)).slice(0, Math.max(0, 24 - pinned.length));
    return {
      items: [...pinned, ...rest],
      totalMatched: matched.length,
    };
  }, [products, selectedProducts, pickerSearch]);

  const toggleSelect = (id: string) => {
    if (selectedProductIds.includes(id)) {
      if (selectedProductIds.length > 1) {
        setSelectedProductIds(selectedProductIds.filter((item) => item !== id));
      }
    } else {
      if (selectedProductIds.length < 4) {
        setSelectedProductIds([...selectedProductIds, id]);
      }
    }
  };

  // Currency & Market cross-check (D2)
  const distinctCurrencies = Array.from(new Set(selectedProducts.map((p) => p.currency)));
  const distinctMarkets = Array.from(new Set(selectedProducts.map((p) => p.market)));
  const hasCurrencyMismatch = distinctCurrencies.length > 1;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="crh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">
              Bảng So sánh Sản phẩm &amp; Xu hướng Tìm kiếm
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Đặt lên bàn cân 2–4 sản phẩm đối thủ: So sánh giá, offer, biến thể, review và số lượng ad creative
            </p>
          </div>
          {products.length > 0 && (
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={`Tìm trong ${products.length.toLocaleString('en-US')} sản phẩm...`}
                className="crh-input w-full pl-8 pr-7 py-1.5 text-xs"
              />
              {pickerSearch && (
                <button
                  type="button"
                  onClick={() => setPickerSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {products.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>
                Đang chọn <strong className="text-slate-900 font-mono">{selectedProducts.length}/4</strong> sản phẩm để so sánh
              </span>
              <span>
                Hiển thị <strong className="font-mono">{visiblePickerProducts.items.length}</strong> /{' '}
                <strong className="font-mono">{visiblePickerProducts.totalMatched.toLocaleString('en-US')}</strong> sản phẩm phù hợp
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {visiblePickerProducts.items.map((p) => {
                const active = selectedProductIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => toggleSelect(p.id)}
                    title={p.title}
                    className={`px-3 py-1 rounded-xl text-xs font-semibold transition-colors max-w-[240px] truncate ${
                      active
                        ? 'bg-coral-500 text-white border border-coral-500 shadow-xs'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-transparent'
                    }`}
                  >
                    {p.title.slice(0, 32)}{p.title.length > 32 ? '…' : ''}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Currency / Market Mismatch Warning (D2) */}
      {hasCurrencyMismatch && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300/80 text-amber-900 text-xs flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>Cảnh báo chênh lệch đơn vị tiền tệ:</strong> Bạn đang so sánh các sản phẩm từ nhiều thị trường khác nhau ({distinctMarkets.join(', ')}) với các đồng tiền khác nhau ({distinctCurrencies.join(', ')}). Vui lòng quy đổi tỷ giá tương đương trước khi so sánh biên lợi nhuận tuyệt đối.
          </div>
        </div>
      )}

      {/* Empty State (D1) */}
      {products.length === 0 ? (
        <div className="crh-card p-12 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center mx-auto">
            <GitCompare className="w-7 h-7" />
          </div>
          <h3 className="text-base font-bold text-slate-900">
            Workspace này chưa có đủ sản phẩm để so sánh
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Cần ít nhất 2 sản phẩm để hiển thị ma trận so sánh đối đầu. Hãy thêm sản phẩm trong tab Sản phẩm.
          </p>
        </div>
      ) : selectedProducts.length === 0 ? (
        <div className="crh-card p-8 text-center space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Chưa chọn sản phẩm để so sánh</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Tìm và chọn sản phẩm ở ô phía trên, hoặc thêm sản phẩm vào Shortlist để chúng tự xuất hiện ở đây.
          </p>
        </div>
      ) : (
        /* Comparison Matrix Table */
        <div className="crh-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="p-4 font-bold text-slate-700 uppercase tracking-wider w-48">
                    Tiêu chí so sánh
                  </th>
                  {selectedProducts.map((p) => {
                    const mInfo = getMarketInfo(p.market);
                    return (
                      <th key={p.id} className="p-4 font-bold text-slate-900 min-w-[220px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-coral-600">{p.brand || p.storeName}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200 text-slate-800 font-mono">
                            {mInfo ? `${mInfo.flag} ${mInfo.code}` : p.market}
                          </span>
                        </div>
                        <div className="mt-1 line-clamp-1 text-slate-900 font-bold">{p.title}</div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {/* Product Image */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Hình ảnh sản phẩm</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4">
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt={p.title}
                          className="w-24 h-24 object-cover rounded-lg border border-slate-200 shadow-sm"
                        />
                      ) : (
                        <div className="w-24 h-24 bg-slate-100 rounded-lg flex items-center justify-center text-slate-400">
                          N/A
                        </div>
                      )}
                    </td>
                  ))}
                </tr>

                {/* Price & Currency */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Giá bán quan sát</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4">
                      <span className="text-base font-bold font-mono text-slate-900">
                        {p.salePrice} {p.currency}
                      </span>
                      {p.originalPrice && p.originalPrice > (p.salePrice || 0) && (
                        <span className="block text-slate-400 line-through font-mono text-[11px]">
                          Gốc: {p.originalPrice} {p.currency}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* Offer & Bundle */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Offer / Khuyến mãi</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4 text-slate-700">
                      {p.offerText || MISSING}
                    </td>
                  ))}
                </tr>

                {/* Shipping & Return */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Vận chuyển & Đổi trả</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4 text-slate-700 space-y-1">
                      {/* Only what was observed on the store: a default here would read as the competitor's policy. */}
                      <div>{p.shippingInfo || MISSING}</div>
                      <div className="text-[11px] text-emerald-700 font-medium">
                        {p.returnPolicy || MISSING}
                      </div>
                    </td>
                  ))}
                </tr>

                {/* Reviews */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Review & Đánh giá</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4">
                      {p.reviewRating ? (
                        <div className="flex items-center gap-1 font-bold text-amber-600">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>{p.reviewRating}</span>
                          <span className="text-slate-400 font-normal">
                            ({p.reviewCount?.toLocaleString()} reviews)
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400">Chưa có review</span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* Tracked Ads Count */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Ad Creatives đã lưu</td>
                  {selectedProducts.map((p) => {
                    const productAds = ads.filter(
                      (a) => a.productId === p.id || a.advertiserName.toLowerCase() === (p.brand || '').toLowerCase()
                    );
                    return (
                      <td key={p.id} className="p-4">
                        <span className="font-mono font-bold bg-cerulean-50 text-cerulean-700 px-2.5 py-1 rounded-md border border-cerulean-200">
                          {productAds.length} mẫu quảng cáo
                        </span>
                      </td>
                    );
                  })}
                </tr>

                {/* Completeness Score */}
                <tr>
                  <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Độ đầy đủ hồ sơ</td>
                  {selectedProducts.map((p) => (
                    <td key={p.id} className="p-4">
                      <span className="font-mono font-bold text-coral-600">{p.completenessScore}%</span>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Dynamic Google Trends Links for Selected Products */}
      <div className="crh-card p-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-coral-500" />
              Kiểm tra Xu hướng Tìm kiếm thực tế (Google Trends)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động trích từ khóa tìm kiếm trực tiếp từ các sản phẩm bạn đang so sánh — bấm mở Google Trends để xem biểu đồ nhu cầu theo mùa (0–100) tại đúng thị trường đích.
            </p>
          </div>
        </div>

        {selectedProducts.length === 0 ? (
          <p className="text-xs text-slate-500">Chọn ít nhất 1 sản phẩm ở trên để tạo liên kết tra cứu Google Trends theo đúng từ khóa và quốc gia.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {selectedProducts.map((p) => {
              const keyword = buildTrendsKeyword(p);
              const market = p.market || 'US';
              return (
                <div key={p.id} className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-coral-300/80 transition-colors flex flex-col justify-between space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 line-clamp-1" title={keyword}>
                        {keyword}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-900 text-white shrink-0">
                        {market}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 line-clamp-2">{p.title}</p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      {p.salePrice != null && (
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-semibold">
                          {p.salePrice} {p.currency}
                        </span>
                      )}
                      {(() => {
                        // Same trust rules as Radar: ranks only from real sales/trending lists.
                        const hasObs = (p.observations?.length ?? 0) > 0;
                        const r = hasObs ? resolveCurrentRank(p.observations, 'salesRank').value : p.salesRank;
                        const tr = hasObs ? resolveCurrentRank(p.observations, 'trendingRank').value : p.trendingRank;
                        return (
                          <>
                            {r != null && (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                                R#{r}
                              </span>
                            )}
                            {tr != null && (
                              <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-bold">
                                TR#{tr}
                              </span>
                            )}
                          </>
                        );
                      })()}
                    </div>
                    <a
                      href={generateGoogleTrendsUrl(keyword, market)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="crh-btn-primary w-full px-3 py-1.5 text-[11px]"
                    >
                      <TrendingUp className="w-3.5 h-3.5" /> Mở Google Trends <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
