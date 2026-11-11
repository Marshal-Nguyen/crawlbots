'use client';

import React, { useState, useEffect } from 'react';
import { Product, INDUSTRY_CHECKLISTS, IndustryKey, OPPORTUNITY_WEIGHTS } from '@crh/shared';
import { calculateOpportunityScore, ScoreCriteriaInput, OpportunityScoreResult } from '@crh/analysis';
import {
  Award,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  ShieldAlert,
  Save,
  CheckSquare,
  Square,
  Sparkles,
} from 'lucide-react';

interface OpportunityViewProps {
  products: Product[];
  selectedProduct: Product | null;
  onSelectProduct: (product: Product) => void;
  onSaveScorecard: (productId: string, input: ScoreCriteriaInput) => Promise<void>;
}

export function OpportunityView({
  products,
  selectedProduct,
  onSelectProduct,
  onSaveScorecard,
}: OpportunityViewProps) {
  const currentProduct = selectedProduct || products[0];

  const [scores, setScores] = useState<ScoreCriteriaInput>({
    demand: 4.8,
    margin: 4.5,
    sourcing: 4.0,
    differentiation: 4.2,
    creative: 4.6,
    risk: 4.0,
  });

  const [selectedIndustry, setSelectedIndustry] = useState<IndustryKey>('home_goods');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const result: OpportunityScoreResult = calculateOpportunityScore(scores);

  const handleScoreChange = (key: keyof ScoreCriteriaInput, value: number | null) => {
    setScores((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleSave = async () => {
    if (!currentProduct) return;
    setSaving(true);
    try {
      await onSaveScorecard(currentProduct.id, scores);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const toggleChecklist = (id: string) => {
    setCheckedItems((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Product Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Hệ thống Đánh giá Cơ hội Sản phẩm (Opportunity Scorecard)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Mô hình chấm điểm chuẩn hóa 6 trọng số (tổng 100%) kèm danh mục rà soát tuân thủ chuyên ngành
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="font-medium text-slate-600">Sản phẩm đánh giá:</span>
          <select
            aria-label="Chọn sản phẩm để chấm điểm cơ hội"
            value={currentProduct?.id}
            onChange={(e) => {
              const p = products.find((prod) => prod.id === e.target.value);
              if (p) onSelectProduct(p);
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Sliders Input Panel */}
        <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Bộ tiêu chuẩn 6 chỉ số đánh giá (Thang điểm 0 - 5.0)
            </h3>
            <button
              onClick={() =>
                setScores({
                  demand: null,
                  margin: null,
                  sourcing: null,
                  differentiation: null,
                  creative: null,
                  risk: null,
                })
              }
              className="text-xs text-slate-500 hover:text-slate-700 underline"
            >
              Đặt lại giá trị trống (Test Incomplete)
            </button>
          </div>

          <div className="space-y-4">
            {/* 1. Demand 20% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  1. Nhu cầu thị trường & Xu hướng tìm kiếm (Demand 20%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.demand !== null ? `${scores.demand} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Độ lớn thị trường mục tiêu (TAM/SAM), volume Google Trends ổn định hoặc tăng trưởng.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.demand ?? 0}
                  onChange={(e) => handleScoreChange('demand', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('demand', scores.demand === null ? 3.5 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.demand === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>

            {/* 2. Margin 25% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  2. Biên lợi nhuận gộp & Unit Economics (Margin 25%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.margin !== null ? `${scores.margin} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Chênh lệch giữa giá bán lẻ và giá vốn (COGS) sau khi trừ chi phí đóng gói & cổng thanh toán.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.margin ?? 0}
                  onChange={(e) => handleScoreChange('margin', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('margin', scores.margin === null ? 4.0 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.margin === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>

            {/* 3. Sourcing & Fulfillment 20% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  3. Nguồn cung ứng & Tính khả thi giao vận (Sourcing 20%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.sourcing !== null ? `${scores.sourcing} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Nhà cung cấp ổn định, thời gian sản xuất (lead-time) ngắn, rủi ro vỡ/hỏng trong vận chuyển thấp.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.sourcing ?? 0}
                  onChange={(e) => handleScoreChange('sourcing', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('sourcing', scores.sourcing === null ? 3.8 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.sourcing === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>

            {/* 4. Differentiation 15% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  4. Điểm khác biệt & Rào cản cạnh tranh (Differentiation 15%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.differentiation !== null ? `${scores.differentiation} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Tính năng độc đáo, thiết kế thương hiệu hoặc bằng phát minh khó bị đối thủ copy nhanh trong 6 tháng.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.differentiation ?? 0}
                  onChange={(e) => handleScoreChange('differentiation', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('differentiation', scores.differentiation === null ? 3.5 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.differentiation === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>

            {/* 5. Creative Potential 10% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  5. Tiềm năng làm Ad Creative & Video Hook (Creative 10%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.creative !== null ? `${scores.creative} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Dễ quay video UGC, hiệu quả thị giác trước/sau (Before/After) rõ ràng trong 3 giây đầu.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.creative ?? 0}
                  onChange={(e) => handleScoreChange('creative', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('creative', scores.creative === null ? 4.5 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.creative === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>

            {/* 6. Low Risk 10% */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex justify-between items-center text-xs">
                <span className="font-bold text-slate-800">
                  6. Mức độ rủi ro thấp / An toàn pháp lý (Low Risk 10%)
                </span>
                <span className="font-mono font-bold text-teal-700">
                  {scores.risk !== null ? `${scores.risk} / 5.0` : 'Chưa đánh giá (null)'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Không vướng bản quyền thương hiệu (IP/Trademark), không yêu cầu chứng chỉ kiểm định y tế ngặt nghèo.
              </p>
              <div className="mt-2 flex items-center gap-3">
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={scores.risk ?? 0}
                  onChange={(e) => handleScoreChange('risk', parseFloat(e.target.value))}
                  className="w-full accent-teal-600 cursor-pointer"
                />
                <button
                  onClick={() => handleScoreChange('risk', scores.risk === null ? 4.2 : null)}
                  className="px-2 py-0.5 rounded text-[10px] font-medium border border-slate-300 hover:bg-slate-200"
                >
                  {scores.risk === null ? 'Gán điểm' : 'Xóa (null)'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Score Summary & Industry Checklist */}
        <div className="space-y-6">
          {/* Result Card */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Kết quả Tổng hợp
            </h3>

            {result.status === 'complete' && result.score !== null ? (
              <div className="text-center py-4 bg-teal-50/60 rounded-xl border border-teal-200/80">
                <span className="text-xs font-semibold text-teal-800 block">
                  ĐIỂM CƠ HỘI SẢN PHẨM (0 - 5.0)
                </span>
                <div className="text-4xl font-extrabold text-teal-900 font-mono mt-1">
                  {result.score}
                  <span className="text-sm font-normal text-slate-500 ml-1">/ 5.0</span>
                </div>
                <div className="mt-2 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-teal-600 text-white">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {result.recommendation === 'strong_candidate'
                    ? 'Ứng viên xuất sắc (Strong Candidate)'
                    : result.recommendation === 'promising'
                    ? 'Có triển vọng (Promising)'
                    : 'Cần hoàn thiện thêm'}
                </div>
              </div>
            ) : (
              <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>Trạng thái: INCOMPLETE (Chưa đủ điều kiện)</span>
                </div>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  Theo quy chuẩn nghiên cứu, không thay thế giá trị chưa biết (null) bằng 0 hoặc số tùy đoán.
                  Độ bao phủ hiện tại: <span className="font-bold">{result.coveragePercent}%</span>.
                </p>
                <div className="text-[11px] font-semibold text-amber-900 pt-1">
                  Chỉ số còn thiếu:
                </div>
                <ul className="text-[11px] text-amber-800 list-disc list-inside">
                  {result.missingCriteria.map((c) => (
                    <li key={c.key}>
                      {c.name} ({c.weightPercent}%)
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button
              onClick={handleSave}
              disabled={saving}
              className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Đang lưu...' : savedSuccess ? 'Đã lưu điểm thành công!' : 'Lưu Scorecard vào Lịch sử'}
            </button>
          </div>

          {/* Industry Research Checklist */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
                Checklist Nghiên cứu Chuyên ngành
              </h3>
              <select
                aria-label="Chọn chuyên ngành để hiển thị checklist"
                value={selectedIndustry}
                onChange={(e) => setSelectedIndustry(e.target.value as IndustryKey)}
                className="text-xs border border-slate-300 rounded px-2 py-1 bg-white font-medium"
              >
                <option value="home_goods">Đồ gia dụng (Home)</option>
                <option value="fashion">Thời trang (Fashion)</option>
                <option value="cosmetics">Mỹ phẩm (Cosmetics)</option>
                <option value="electronics">Điện tử (Electronics)</option>
                <option value="food">Thực phẩm (Food)</option>
              </select>
            </div>

            <p className="text-[11px] text-slate-500">
              Danh mục câu hỏi kỹ thuật cần xác minh trước khi tiến hành đàm phán sourcing hoặc mở chiến dịch testing.
            </p>

            <div className="space-y-2.5">
              {INDUSTRY_CHECKLISTS[selectedIndustry].map((item) => {
                const isChecked = !!checkedItems[item.id];
                return (
                  <div
                    key={item.id}
                    onClick={() => toggleChecklist(item.id)}
                    className="flex items-start gap-2.5 p-2 rounded-lg hover:bg-slate-50 cursor-pointer transition text-xs"
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-teal-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <span className={isChecked ? 'line-through text-slate-400' : 'text-slate-700'}>
                      {item.label}{' '}
                      {item.required && <span className="text-rose-600 font-bold">*</span>}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

