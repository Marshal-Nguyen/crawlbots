'use client';

import React, { useMemo, useState, useEffect } from 'react';
import {
  Ad,
  Product,
  INDUSTRY_CHECKLISTS,
  IndustryKey,
  OPPORTUNITY_WEIGHTS,
  ScoreWeightsInput,
  ScoreCriteriaInput,
  DATA_MODE_LABELS,
} from '@crh/shared';
import {
  calculateOpportunityScore,
  OpportunityScoreResult,
  CRITERIA_NAMES,
} from '@crh/analysis';
import { CostScenarioRecord, ScorecardRecord } from '@crh/db';
import {
  Award,
  CheckCircle2,
  Save,
  CheckSquare,
  Square,
  History,
  Scale,
  Sparkles,
  Search,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from 'lucide-react';

interface OpportunityViewProps {
  products: Product[];
  ads?: Ad[];
  costScenarios?: CostScenarioRecord[];
  selectedProduct: Product | null;
  scorecard: ScorecardRecord | null;
  onSelectProduct: (product: Product) => void;
  onSaveScorecard: (
    productId: string,
    input: ScoreCriteriaInput,
    options?: {
      weights?: ScoreWeightsInput;
      evidenceNote?: string | null;
      evidenceUrl?: string | null;
      dataMode?: string;
    }
  ) => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

const CRITERIA_GUIDES: Array<{
  key: keyof ScoreCriteriaInput;
  question: string;
  lowHint: string;
  highHint: string;
}> = [
  {
    key: 'demand',
    question: 'Nhu cầu mua có rõ ràng và đang lên trend không?',
    lowHint: 'Ít người tìm / chưa rõ sức mua',
    highHint: 'Top R/TR mạnh, nhiều đối thủ bán chạy',
  },
  {
    key: 'margin',
    question: 'Giá bán có đủ cao so với giá vốn để gánh tiền Ads không?',
    lowHint: 'Giá rẻ, biên mỏng khó chạy Ads',
    highHint: 'Giá bán gấp 3–4x giá vốn, biên dày',
  },
  {
    key: 'sourcing',
    question: 'Có dễ tìm xưởng / POD làm nhanh và ship gọn nhẹ không?',
    lowHint: 'Hàng cồng kềnh, dễ vỡ hoặc MOQ cao',
    highHint: 'Sẵn xưởng/POD, nhẹ, dễ đóng gói',
  },
  {
    key: 'differentiation',
    question: 'Mẫu này có điểm riêng hoặc dễ nâng cấp hơn đối thủ không?',
    lowHint: 'Hàng đại trà ai cũng bán giống hệt',
    highHint: 'Dễ cá nhân hóa / cải tiến thiết kế',
  },
  {
    key: 'creative',
    question: 'Có dễ làm ảnh / video Ads thu hút trong 3 giây đầu không?',
    lowHint: 'Khó minh họa công dụng bằng hình ảnh',
    highHint: 'Nhìn là thích / Before-After cực rõ',
  },
  {
    key: 'risk',
    question: 'Độ an toàn pháp lý & vận hành (điểm càng cao càng ít rủi ro)?',
    lowHint: 'Dễ dính bản quyền, pin, chứng chỉ y tế',
    highHint: 'Sạch bản quyền, ít lỗi vỡ, dễ bán',
  },
];

const SCORE_LEVELS = [
  { value: 1, label: '1', caption: 'Rất yếu' },
  { value: 2, label: '2', caption: 'Yếu' },
  { value: 3, label: '3', caption: 'Trung bình' },
  { value: 4, label: '4', caption: 'Tốt' },
  { value: 5, label: '5', caption: 'Rất mạnh' },
] as const;

export function OpportunityView({
  products,
  ads = [],
  costScenarios = [],
  selectedProduct,
  scorecard,
  onSelectProduct,
  onSaveScorecard,
  onNavigateTab,
}: OpportunityViewProps) {
  const currentProduct = selectedProduct || products[0] || null;
  const [productQuery, setProductQuery] = useState('');

  const filteredProducts = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return products.slice(0, 120);
    return products
      .filter((p) => p.title.toLowerCase().includes(q) || (p.niche || '').toLowerCase().includes(q))
      .slice(0, 120);
  }, [products, productQuery]);

  const [scores, setScores] = useState<ScoreCriteriaInput>({
    demand: null,
    margin: null,
    sourcing: null,
    differentiation: null,
    creative: null,
    risk: null,
  });

  const [weights, setWeights] = useState<Record<keyof ScoreCriteriaInput, number>>({
    demand: OPPORTUNITY_WEIGHTS.demand,
    margin: OPPORTUNITY_WEIGHTS.margin,
    sourcing: OPPORTUNITY_WEIGHTS.sourcing,
    differentiation: OPPORTUNITY_WEIGHTS.differentiation,
    creative: OPPORTUNITY_WEIGHTS.creative,
    risk: OPPORTUNITY_WEIGHTS.risk,
  });
  const [showWeightCustomizer, setShowWeightCustomizer] = useState(false);
  const [showEvidenceBox, setShowEvidenceBox] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);

  const [evidenceNote, setEvidenceNote] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [dataMode, setDataMode] = useState('user_entered');
  const [autoSuggestNote, setAutoSuggestNote] = useState('');

  const [selectedIndustry, setSelectedIndustry] = useState<IndustryKey>('home_goods');
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});

  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (scorecard) {
      setScores({
        demand: scorecard.input.demand ?? null,
        margin: scorecard.input.margin ?? null,
        sourcing: scorecard.input.sourcing ?? null,
        differentiation: scorecard.input.differentiation ?? null,
        creative: scorecard.input.creative ?? null,
        risk: scorecard.input.risk ?? null,
      });
      if (scorecard.weights) {
        setWeights({
          demand: scorecard.weights.demand ?? OPPORTUNITY_WEIGHTS.demand,
          margin: scorecard.weights.margin ?? OPPORTUNITY_WEIGHTS.margin,
          sourcing: scorecard.weights.sourcing ?? OPPORTUNITY_WEIGHTS.sourcing,
          differentiation: scorecard.weights.differentiation ?? OPPORTUNITY_WEIGHTS.differentiation,
          creative: scorecard.weights.creative ?? OPPORTUNITY_WEIGHTS.creative,
          risk: scorecard.weights.risk ?? OPPORTUNITY_WEIGHTS.risk,
        });
      }
      setEvidenceNote(scorecard.evidenceNote || '');
      setEvidenceUrl(scorecard.evidenceUrl || '');
      setDataMode(scorecard.dataMode || 'user_entered');
    } else if (currentProduct) {
      setScores({
        demand: null,
        margin: null,
        sourcing: null,
        differentiation: null,
        creative: null,
        risk: null,
      });
      setEvidenceNote('');
      setEvidenceUrl('');
      setDataMode('user_entered');
    }
    setAutoSuggestNote('');
    setSaveSuccess(false);
    setSaveError('');
  }, [currentProduct?.id, scorecard]);

  const totalWeightPercent = Math.round(
    ((weights.demand ?? 0) +
      (weights.margin ?? 0) +
      (weights.sourcing ?? 0) +
      (weights.differentiation ?? 0) +
      (weights.creative ?? 0) +
      (weights.risk ?? 0)) *
      100
  );

  const result: OpportunityScoreResult = calculateOpportunityScore(scores, weights);
  const scoredCount = Object.values(scores).filter((v) => v !== null).length;

  const handleScoreChange = (key: keyof ScoreCriteriaInput, val: number | null) => {
    setScores((prev) => ({ ...prev, [key]: val }));
    setDataMode('user_entered');
  };

  const handleAutoSuggestFromCrawl = () => {
    if (!currentProduct) return;
    const r = currentProduct.salesRank ?? null;
    const tr = currentProduct.trendingRank ?? null;
    const price = currentProduct.salePrice ?? 0;
    const relatedAds = ads.filter(
      (a) => a.productId === currentProduct.id || (currentProduct.storeId && a.storeId === currentProduct.storeId)
    );
    const savedCost = costScenarios.find((c) => c.productId === currentProduct.id);

    // Transparent heuristic starting scores (whole integers 1..5 matching tap buttons)
    const demand =
      r != null && r <= 20 && tr != null && tr <= 20
        ? 5
        : (r != null && r <= 50) || (tr != null && tr <= 30)
          ? 4
          : relatedAds.length > 0
            ? 4
            : 3;

    const margin = savedCost?.productCostCOGS
      ? price / Math.max(savedCost.productCostCOGS, 0.01) >= 3.5
        ? 5
        : price / Math.max(savedCost.productCostCOGS, 0.01) >= 2.5
          ? 4
          : 3
      : price >= 40
        ? 4
        : price >= 25
          ? 3
          : 2;

    const variantCount = currentProduct.variants?.length || 0;
    const sourcing = variantCount <= 12 ? 4 : 3;
    const titleLower = currentProduct.title.toLowerCase();
    const isCustomOrPersonal = /custom|personaliz|photo|name|gift|portrait/.test(titleLower);
    const differentiation = isCustomOrPersonal ? 4 : 3;
    const creative = relatedAds.length >= 2 || isCustomOrPersonal ? 4 : 3;
    const hasRiskyTerms = /battery|lithium|medical|supplement|fda|disney|marvel|pokemon|nike/.test(titleLower);
    const risk = hasRiskyTerms ? 2 : 4;

    setScores({ demand, margin, sourcing, differentiation, creative, risk });
    setDataMode('ai_inferred');
    const reasons = [
      r != null || tr != null ? `Rank R=${r ?? '—'}, TR=${tr ?? '—'}` : 'chưa có R/TR',
      price > 0 ? `giá bán ${price} ${currentProduct.currency}` : 'chưa rõ giá',
      relatedAds.length > 0 ? `${relatedAds.length} mẫu Ads liên quan` : null,
      hasRiskyTerms ? 'lưu ý từ khóa nhạy cảm bản quyền/chứng chỉ' : null,
    ].filter(Boolean);
    const note = `Gợi ý tự động từ dữ liệu đã crawl (${reasons.join(' · ')}) — hãy chỉnh lại theo đánh giá thực tế của bạn.`;
    setAutoSuggestNote(note);
    if (!evidenceNote) setEvidenceNote(note);
  };

  const handleWeightChange = (key: keyof ScoreWeightsInput, val: number) => {
    setWeights((prev) => ({ ...prev, [key]: Number.isNaN(val) ? 0 : val }));
  };

  const handleResetWeights = () => {
    setWeights({
      demand: OPPORTUNITY_WEIGHTS.demand,
      margin: OPPORTUNITY_WEIGHTS.margin,
      sourcing: OPPORTUNITY_WEIGHTS.sourcing,
      differentiation: OPPORTUNITY_WEIGHTS.differentiation,
      creative: OPPORTUNITY_WEIGHTS.creative,
      risk: OPPORTUNITY_WEIGHTS.risk,
    });
  };

  const handleSave = async () => {
    if (!currentProduct) return;
    setSaveError('');
    if (totalWeightPercent !== 100) {
      setSaveError(`Tổng trọng số phải bằng 100% (hiện tại là ${totalWeightPercent}%).`);
      return;
    }
    setSaving(true);
    try {
      await onSaveScorecard(currentProduct.id, scores, {
        weights,
        evidenceNote: evidenceNote || null,
        evidenceUrl: evidenceUrl || undefined,
        dataMode,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3500);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Không thể lưu bảng điểm.');
    } finally {
      setSaving(false);
    }
  };

  const toggleChecklist = (id: string) => {
    setCheckedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="space-y-6">
      {/* Header & Searchable Product Picker */}
      <section className="crh-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2">
              <Award className="w-4 h-4 text-coral-500" aria-hidden />
              Chấm điểm chọn kèo — Có nên làm sản phẩm này không?
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Chọn nhanh mức <strong className="text-slate-700">1 → 5</strong> cho 6 tiêu chí (hoặc bấm{' '}
              <strong className="text-coral-600">Gợi ý nhanh từ dữ liệu crawl</strong>) để quyết định ngay:{' '}
              <strong className="text-emerald-700">Làm ngay</strong>,{' '}
              <strong className="text-amber-700">Test nhỏ</strong> hay{' '}
              <strong className="text-rose-700">Bỏ qua</strong>.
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
                  aria-label="Tìm nhanh sản phẩm để chấm điểm"
                  className="crh-input pl-8 pr-3 py-1.5 text-xs w-full sm:w-44"
                />
              </div>
              <select
                id="opp-product-select"
                aria-label="Chọn sản phẩm để chấm điểm cơ hội"
                value={currentProduct?.id || ''}
                onChange={(e) => {
                  const p = products.find((prod) => prod.id === e.target.value);
                  if (p) onSelectProduct(p);
                }}
                className="crh-select font-bold text-slate-900 text-xs max-w-xs truncate"
              >
                {currentProduct && !filteredProducts.some((p) => p.id === currentProduct.id) && (
                  <option value={currentProduct.id}>{currentProduct.title}</option>
                )}
                {filteredProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Selected Product Context Bar + 1-Click Auto-Suggest */}
        {currentProduct && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="font-bold text-slate-900 truncate max-w-md">{currentProduct.title}</span>
              {currentProduct.salePrice != null && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-700 font-semibold">
                  {currentProduct.salePrice} {currentProduct.currency}
                </span>
              )}
              {(currentProduct.salesRank != null || currentProduct.trendingRank != null) && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-md bg-cerulean-50 border border-cerulean-200 text-cerulean-700 font-semibold">
                  R: {currentProduct.salesRank != null ? `#${currentProduct.salesRank}` : '—'} · TR:{' '}
                  {currentProduct.trendingRank != null ? `#${currentProduct.trendingRank}` : '—'}
                </span>
              )}
              {scorecard && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  Đã lưu v{scorecard.version} · {DATA_MODE_LABELS[scorecard.dataMode] || 'Đã chấm'}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleAutoSuggestFromCrawl}
              className="crh-btn-primary px-3.5 py-2 text-xs shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden />
              Gợi ý nhanh từ dữ liệu crawl
            </button>
          </div>
        )}

        {autoSuggestNote && (
          <div className="p-3 rounded-xl bg-coral-50/70 border border-coral-200 text-xs text-slate-800 flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-coral-500 shrink-0 mt-0.5" aria-hidden />
            <span>{autoSuggestNote}</span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Intuitive 5-Level Tap Scoring Cards */}
        <div className="lg:col-span-2 crh-card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Chọn điểm cho 6 yếu tố ({scoredCount}/6 đã chọn)
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Bấm chọn nhanh từ <strong>1 (Rất yếu)</strong> đến <strong>5 (Rất mạnh)</strong>.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setShowWeightCustomizer((v) => !v)}
                className="inline-flex items-center gap-1 text-slate-600 hover:text-coral-600 font-semibold"
              >
                <Scale className="w-3.5 h-3.5" aria-hidden />
                Trọng số %
              </button>
              {scoredCount > 0 && (
                <button
                  type="button"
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
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden />
                  Làm lại
                </button>
              )}
            </div>
          </div>

          {/* Optional Weight Customizer */}
          {showWeightCustomizer && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  Tùy chỉnh trọng số (%) · Tổng hiện tại: {totalWeightPercent}%
                </span>
                <button
                  type="button"
                  onClick={handleResetWeights}
                  className="text-[11px] text-coral-600 hover:underline font-semibold"
                >
                  Mặc định (20 / 25 / 20 / 15 / 10 / 10)
                </button>
              </div>
              {totalWeightPercent !== 100 && (
                <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold">
                  Tổng trọng số cần đúng 100% trước khi lưu.
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
                {(Object.keys(weights) as Array<keyof ScoreWeightsInput>).map((key) => (
                  <div key={key}>
                    <label className="block text-[10px] font-semibold text-slate-600 truncate">
                      {CRITERIA_NAMES[key]}
                    </label>
                    <div className="mt-1 relative">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={Math.round(weights[key] * 100)}
                        onChange={(e) => handleWeightChange(key, parseFloat(e.target.value) / 100)}
                        className="w-full px-2 py-1 border border-slate-300 rounded font-mono text-xs bg-white"
                      />
                      <span className="absolute right-2 top-1 text-slate-400 font-mono">%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6 Tap-to-Score Rows */}
          <div data-tour="opportunity-criteria" className="space-y-3.5">
            {CRITERIA_GUIDES.map((item, idx) => {
              const currentVal = scores[item.key];
              const roundedSelected = currentVal !== null ? Math.round(currentVal) : null;
              return (
                <div
                  key={item.key}
                  className={`p-4 rounded-xl border transition-colors space-y-2.5 ${
                    currentVal !== null
                      ? 'bg-white border-coral-200/80'
                      : 'bg-slate-50/70 border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        {idx + 1}. {CRITERIA_NAMES[item.key]}{' '}
                        <span className="font-mono text-[10px] font-semibold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded ml-1">
                          {Math.round(weights[item.key] * 100)}%
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-0.5">{item.question}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        type="number"
                        min={0}
                        max={5}
                        step={0.5}
                        aria-label={`Điểm chi tiết ${CRITERIA_NAMES[item.key]}`}
                        value={currentVal ?? ''}
                        placeholder="0–5"
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            handleScoreChange(item.key, null);
                            return;
                          }
                          const n = Number(raw);
                          if (Number.isFinite(n)) {
                            handleScoreChange(item.key, Math.max(0, Math.min(5, Math.round(n * 2) / 2)));
                          }
                        }}
                        className="w-16 px-2 py-0.5 rounded-lg border border-slate-200 bg-white text-center font-mono text-xs font-bold text-slate-800 focus:outline-none focus:border-coral-500"
                      />
                      <span
                        className={`font-mono text-xs font-bold shrink-0 px-2 py-0.5 rounded-md ${
                          currentVal !== null
                            ? 'bg-coral-50 text-coral-700 border border-coral-200/80'
                            : 'bg-slate-100 text-slate-400'
                        }`}
                      >
                        {currentVal !== null ? `${currentVal} / 5` : 'Chưa chọn'}
                      </span>
                    </div>
                  </div>

                  {/* 5 Clear Tap Buttons */}
                  <div className="grid grid-cols-5 gap-2">
                    {SCORE_LEVELS.map((lvl) => {
                      const active = roundedSelected === lvl.value;
                      return (
                        <button
                          key={lvl.value}
                          type="button"
                          onClick={() => handleScoreChange(item.key, lvl.value)}
                          className={`py-2 px-1 rounded-xl border text-center transition ${
                            active
                              ? 'bg-coral-500 text-white border-coral-500 shadow-crh-pill'
                              : 'bg-white hover:bg-coral-50/60 border-slate-200 text-slate-700 hover:border-coral-300'
                          }`}
                        >
                          <div className="font-mono text-sm font-extrabold leading-none">{lvl.label}</div>
                          <div
                            className={`text-[10px] mt-1 font-medium leading-none ${
                              active ? 'text-coral-100' : 'text-slate-500'
                            }`}
                          >
                            {lvl.caption}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span>1 = {item.lowHint}</span>
                    <span>5 = {item.highHint}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Optional Evidence & Notes (Collapsible) */}
          <div className="pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowEvidenceBox((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-coral-600"
            >
              {showEvidenceBox ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              Ghi chú căn cứ &amp; link bằng chứng (tùy chọn)
            </button>
            {showEvidenceBox && (
              <div className="mt-3 space-y-3 text-xs">
                <div>
                  <label htmlFor="opp-evidence-note" className="block text-[11px] font-medium text-slate-600">
                    Ghi chú nhanh lý do chấm điểm:
                  </label>
                  <textarea
                    id="opp-evidence-note"
                    rows={2}
                    placeholder="VD: Đối thủ chạy 12 ads liên tục 30 ngày, xưởng báo giá 7$..."
                    value={evidenceNote}
                    onChange={(e) => setEvidenceNote(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="opp-evidence-url" className="block text-[11px] font-medium text-slate-600">
                    Link tham khảo (nếu có):
                  </label>
                  <input
                    id="opp-evidence-url"
                    type="url"
                    placeholder="https://..."
                    value={evidenceUrl}
                    onChange={(e) => setEvidenceUrl(e.target.value)}
                    className="mt-1 w-full px-3 py-1.5 border border-slate-300 rounded-xl font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Clear Traffic-Light Verdict & Next Actions */}
        <div className="space-y-5">
          <div data-tour="opportunity-verdict" className="crh-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Kết luận chọn kèo</h2>
              <span className="font-mono text-[11px] font-bold text-slate-500">
                {scoredCount}/6 tiêu chí
              </span>
            </div>

            {/* Clean Progress Bar */}
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-coral-500 to-emerald-500 transition-[width] duration-200"
                style={{ width: `${Math.round((scoredCount / 6) * 100)}%` }}
              />
            </div>

            {result.isComplete && result.score !== null ? (() => {
              const pct = Math.max(0, Math.min(100, (result.score / 5) * 100));
              const r = 42;
              const circ = 2 * Math.PI * r;
              const rec = result.recommendation;
              const strokeHex =
                rec === 'strong_candidate'
                  ? '#159B69'
                  : rec === 'promising'
                    ? '#D9941A'
                    : '#E24D2E';
              const boxClass =
                rec === 'strong_candidate'
                  ? 'bg-emerald-50/60 border-emerald-200'
                  : rec === 'promising'
                    ? 'bg-amber-50/60 border-amber-200'
                    : 'bg-rose-50/60 border-rose-200';
              const pillClass =
                rec === 'strong_candidate'
                  ? 'bg-emerald-600 text-white'
                  : rec === 'promising'
                    ? 'bg-amber-500 text-white'
                    : rec === 'high_risk'
                      ? 'bg-rose-600 text-white'
                      : 'bg-coral-500 text-white';
              const badgeText =
                rec === 'strong_candidate'
                  ? 'Nên làm / Test ngay'
                  : rec === 'promising'
                    ? 'Cân nhắc test ngân sách nhỏ'
                    : rec === 'high_risk'
                      ? 'Cảnh báo rủi ro cao (IP / Pháp lý)'
                      : 'Nên bỏ qua / tìm mẫu khác';
              const guidanceText =
                rec === 'strong_candidate'
                  ? 'Kèo mạnh (≥ 4.0): hãy chuyển sang Tính lợi nhuận để kiểm tra biên lời trước khi chạy Ads.'
                  : rec === 'promising'
                    ? 'Kèo tiềm năng (≥ 3.2): chỉ nên test nếu biên lợi nhuận tốt và có góc creative khác biệt.'
                    : rec === 'high_risk'
                      ? 'Điểm An toàn / Rủi ro ≤ 2.0: dù tổng điểm cao, sản phẩm có rủi ro bản quyền, hoàn trả hoặc vi phạm chính sách Ads — cần rà soát kỹ trước khi chạy.'
                      : 'Kèo yếu (< 3.2): rủi ro cao hoặc biên mỏng, nên ưu tiên sản phẩm khác trong Radar.';
              return (
              <div className={`text-center p-5 rounded-2xl border space-y-2.5 ${boxClass}`}>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Tổng điểm cơ hội
                </div>
                {/* Dribbble-style Circular Radial Score Gauge */}
                <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
                  <svg width="112" height="112" viewBox="0 0 112 112" className="-rotate-90" aria-hidden="true">
                    <circle cx="56" cy="56" r={r} fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="9" />
                    <circle
                      cx="56"
                      cy="56"
                      r={r}
                      fill="none"
                      stroke={strokeHex}
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={circ * (1 - pct / 100)}
                      className="transition-[stroke-dashoffset] duration-300"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-extrabold font-mono text-slate-900 tabular-nums leading-none">
                      {result.score}
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 mt-0.5">/ 5.0</span>
                  </div>
                </div>
                <div className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${pillClass}`}>
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
                  {badgeText}
                </div>
                <p className="text-[11px] text-slate-600 pt-1">{guidanceText}</p>
              </div>
              );
            })() : (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
                <p className="font-semibold text-slate-800">
                  Chọn đủ 6 tiêu chí để ra kết luận (còn {6 - scoredCount} mục)
                </p>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Mẹo nhanh: bấm nút <strong className="text-coral-600">Gợi ý nhanh từ dữ liệu crawl</strong> ở trên để hệ thống điền sẵn điểm tham khảo, sau đó bạn chỉ cần bấm sửa lại ý mình.
                </p>
              </div>
            )}

            {saveError && (
              <div role="alert" className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                {saveError}
              </div>
            )}

            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="crh-btn-primary w-full py-2.5 text-xs justify-center"
            >
              <Save className="w-4 h-4" aria-hidden />
              {saving
                ? 'Đang lưu...'
                : saveSuccess
                  ? '✓ Đã lưu bảng điểm!'
                  : 'Lưu bảng điểm sản phẩm'}
            </button>

            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('profit-calc')}
                className="crh-btn-secondary w-full py-2 text-xs justify-center"
              >
                Bước tiếp theo: Tính lợi nhuận <ArrowRight className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
          </div>

          {/* Version History (Only if saved before) */}
          {scorecard?.history && scorecard.history.length > 0 && (
            <div className="crh-card p-5 space-y-3">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-coral-500" aria-hidden />
                Lịch sử chấm điểm ({scorecard.history.length} lần)
              </h3>
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {scorecard.history.map((ver) => (
                  <div key={ver.version} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between font-semibold">
                      <span className="text-coral-600">Lần v{ver.version}</span>
                      <span className="font-mono text-slate-900">
                        {ver.result.score !== null ? `${ver.result.score}/5.0` : 'Chưa đủ 6 mục'}
                      </span>
                    </div>
                    <div className="text-slate-500 text-[10px]">
                      {new Date(ver.createdAt).toLocaleString('vi-VN')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Optional Industry Risk Checklist (Collapsible so screen stays clean) */}
          <div className="crh-card p-5 space-y-3">
            <button
              type="button"
              onClick={() => setShowChecklist((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-slate-800"
            >
              <span>Checklist rà soát rủi ro theo ngành hàng</span>
              {showChecklist ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
            </button>

            {showChecklist && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <select
                  aria-label="Chọn chuyên ngành để hiển thị checklist"
                  value={selectedIndustry}
                  onChange={(e) => setSelectedIndustry(e.target.value as IndustryKey)}
                  className="w-full text-xs border border-slate-300 rounded-xl px-2.5 py-1.5 bg-white font-medium"
                >
                  <option value="home_goods">Đồ gia dụng (Home)</option>
                  <option value="fashion">Thời trang (Fashion)</option>
                  <option value="cosmetics">Mỹ phẩm (Cosmetics)</option>
                  <option value="electronics">Điện tử (Electronics)</option>
                  <option value="food">Thực phẩm (Food)</option>
                </select>
                <div className="space-y-2">
                  {INDUSTRY_CHECKLISTS[selectedIndustry].map((item) => {
                    const isChecked = !!checkedItems[item.id];
                    return (
                      <div
                        key={item.id}
                        onClick={() => toggleChecklist(item.id)}
                        className="flex items-start gap-2 p-2 rounded-lg hover:bg-slate-50 cursor-pointer transition text-xs"
                      >
                        {isChecked ? (
                          <CheckSquare className="w-4 h-4 text-coral-500 shrink-0 mt-0.5" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <span className={isChecked ? 'line-through text-slate-400' : 'text-slate-700'}>
                          {item.label} {item.required && <span className="text-rose-600 font-bold">*</span>}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
