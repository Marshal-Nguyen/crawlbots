'use client';

import React, { useState } from 'react';
import { Product, Ad } from '@crh/shared';
import { generateGoogleTrendsUrl } from '@crh/connectors';
import {
  GitCompare,
  TrendingUp,
  ExternalLink,
  Star,
  CheckCircle2,
  DollarSign,
  Layers,
  Sparkles,
} from 'lucide-react';

interface CompareViewProps {
  products: Product[];
  ads: Ad[];
}

export function CompareView({ products, ads }: CompareViewProps) {
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(
    products.slice(0, 3).map((p) => p.id)
  );

  const selectedProducts = products.filter((p) => selectedProductIds.includes(p.id));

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

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Bảng So sánh Sản phẩm & Xu hướng Tìm kiếm (Compare & Trends)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Đặt lên bàn cân 2–4 sản phẩm đối thủ: So sánh giá, offer, biến thể, review và số lượng ad creative
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Chọn sản phẩm so sánh (tối đa 4):</span>
          <div className="flex flex-wrap gap-1.5">
            {products.map((p) => {
              const active = selectedProductIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  onClick={() => toggleSelect(p.id)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                    active
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {p.brand || p.title.slice(0, 15)}...
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Comparison Matrix Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="p-4 font-bold text-slate-700 uppercase tracking-wider w-48">
                  Tiêu chí so sánh
                </th>
                {selectedProducts.map((p) => (
                  <th key={p.id} className="p-4 font-bold text-slate-900 min-w-[220px]">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-teal-700">{p.brand || p.storeName}</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-slate-200 text-slate-800 font-mono">
                        {p.market}
                      </span>
                    </div>
                    <div className="mt-1 line-clamp-1 text-slate-900 font-bold">{p.title}</div>
                  </th>
                ))}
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
                    {p.offerText || 'Không có ưu đãi đặc biệt'}
                  </td>
                ))}
              </tr>

              {/* Shipping & Return */}
              <tr>
                <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Vận chuyển & Đổi trả</td>
                {selectedProducts.map((p) => (
                  <td key={p.id} className="p-4 text-slate-700 space-y-1">
                    <div>{p.shippingInfo || 'Giao hàng tiêu chuẩn'}</div>
                    <div className="text-[11px] text-teal-700 font-medium">
                      {p.returnPolicy || '30 ngày đổi trả'}
                    </div>
                  </td>
                ))}
              </tr>

              {/* Reviews */}
              <tr>
                <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Review & Đánh giá</td>
                {selectedProducts.map((p) => (
                  <td key={p.id} className="p-4">
                    <div className="flex items-center gap-1 font-bold text-amber-600">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{p.reviewRating}</span>
                      <span className="text-slate-400 font-normal">
                        ({p.reviewCount?.toLocaleString()} reviews)
                      </span>
                    </div>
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
                      <span className="font-mono font-bold text-slate-900 bg-purple-50 text-purple-700 px-2.5 py-1 rounded-md border border-purple-200">
                        {productAds.length} mẫu quảng cáo
                      </span>
                    </td>
                  );
                })}
              </tr>

              {/* Completeness Score */}
              <tr>
                <td className="p-4 font-semibold text-slate-600 bg-slate-50/50">Độ đầy đủ thông tin</td>
                {selectedProducts.map((p) => (
                  <td key={p.id} className="p-4">
                    <span className="font-mono font-bold text-teal-700">{p.completenessScore}%</span>
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Google Trends Relative Interest Section */}
      <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-teal-600" />
              Chỉ số Tìm kiếm Tương đối (Google Trends Relative Index)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Mức độ quan tâm tìm kiếm theo thang 0–100 chuẩn. Lưu ý: Chỉ số phản ánh xu hướng tương đối, không tự xem là doanh số hoặc đơn hàng tuyệt đối.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            { keyword: 'Ceramic Cookware', volumeIndex: 88, market: 'US', change: '+18% so với cùng kỳ' },
            { keyword: 'RFID Slim Wallet', volumeIndex: 94, market: 'US', change: '+24% mùa mua sắm' },
            { keyword: 'Sustainable Wool Apparel', volumeIndex: 68, market: 'GB', change: '+8% mùa đông' },
          ].map((item, idx) => (
            <div key={idx} className="p-4 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">{item.keyword}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                  {item.market}
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-extrabold font-mono text-teal-800">{item.volumeIndex}</span>
                <span className="text-xs text-slate-500">/ 100 max index</span>
              </div>

              <div className="text-[11px] text-emerald-600 font-semibold">{item.change}</div>

              <a
                href={generateGoogleTrendsUrl(item.keyword, item.market)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-600 hover:text-teal-700 pt-1"
              >
                Mở Google Trends chính thức <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

