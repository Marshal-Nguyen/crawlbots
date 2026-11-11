'use client';

import React from 'react';
import { Product, Ad, Store } from '@crh/shared';
import {
  FileSpreadsheet,
  Download,
  ShieldCheck,
  Award,
  Layers,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';

interface ReportsViewProps {
  products: Product[];
  ads: Ad[];
  stores: Store[];
}

export function ReportsView({ products, ads, stores }: ReportsViewProps) {
  const handleDownload = (type: 'products' | 'ads') => {
    window.open(`/api/exports?type=${type}`, '_blank');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Báo cáo Nghiên cứu & Xuất Dữ liệu (Reports & Data Export)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng hợp dữ liệu nghiên cứu đối thủ, bảng xếp hạng ứng viên tiềm năng và xuất file bảng tính an toàn
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-semibold border border-emerald-200">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Chống CSV Formula Injection đã kích hoạt
        </div>
      </div>

      {/* Export Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-600 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Xuất Danh sách Sản phẩm Quan sát (Products CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Bao gồm tiêu đề, giá bán, giá gốc, danh mục, số lượng review, điểm đánh giá và đường dẫn nguồn.
            </p>
          </div>
          <button
            onClick={() => handleDownload('products')}
            className="w-full py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition shadow-sm"
          >
            <Download className="w-4 h-4" /> Tải File CSV Sản phẩm (UTF-8)
          </button>
        </div>

        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="w-10 h-10 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Xuất Dữ liệu Ad Creatives & Hooks (Ads CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Bao gồm nhà quảng cáo, nền tảng (Meta/TikTok), phân loại hook 3s đầu, vấn đề nêu ra và bằng chứng.
            </p>
          </div>
          <button
            onClick={() => handleDownload('ads')}
            className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition shadow-sm"
          >
            <Download className="w-4 h-4" /> Tải File CSV Ad Creatives
          </button>
        </div>
      </div>

      {/* Executive Ranking Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Bảng Xếp hạng Ứng viên Sản phẩm Tiềm năng (Opportunity Candidate Ranking)
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/40">
                <th className="p-3.5">Thứ hạng</th>
                <th className="p-3.5">Tên sản phẩm</th>
                <th className="p-3.5">Thương hiệu / Store</th>
                <th className="p-3.5">Giá bán lẻ</th>
                <th className="p-3.5">Độ đầy đủ</th>
                <th className="p-3.5">Giai đoạn nghiên cứu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p, idx) => (
                <tr key={p.id} className="hover:bg-slate-50/60 transition">
                  <td className="p-3.5 font-bold font-mono text-slate-700">#{idx + 1}</td>
                  <td className="p-3.5 font-bold text-slate-900">{p.title}</td>
                  <td className="p-3.5 text-teal-700 font-semibold">{p.brand || p.storeName}</td>
                  <td className="p-3.5 font-mono font-bold text-slate-900">
                    {p.salePrice} {p.currency}
                  </td>
                  <td className="p-3.5 font-mono text-teal-700 font-semibold">{p.completenessScore}%</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 uppercase">
                      {p.workflowState}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

