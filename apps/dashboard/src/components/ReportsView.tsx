'use client';

import React, { useState, useEffect } from 'react';
import { Product, Ad, Store, NicheDefinition, DATA_MODE_LABELS, apiErrorMessage } from '@crh/shared';
import { TOOL_IMPORT_PRESETS, type ToolImportPresetId } from '@crh/connectors';
import { RankedOpportunityCandidate } from '@crh/analysis';
import {
  FileSpreadsheet,
  Download,
  ShieldCheck,
  Award,
  Upload,
  CheckCircle2,
  AlertTriangle,
  X,
  FileText,
  Filter,
  Loader2,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

interface ReportsViewProps {
  workspaceId: string;
  products: Product[];
  ads: Ad[];
  stores: Store[];
  customNiches?: NicheDefinition[];
  rankedCandidates: RankedOpportunityCandidate[];
  onImportSuccess: () => Promise<void>;
}

export function ReportsView({
  workspaceId,
  products,
  ads,
  stores,
  customNiches = [],
  rankedCandidates,
  onImportSuccess,
}: ReportsViewProps) {

  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importType, setImportType] = useState<'products' | 'ads'>('products');
  const [importPreset, setImportPreset] = useState<ToolImportPresetId>('auto');
  const [importDefaultNiche, setImportDefaultNiche] = useState('');
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [previewRows, setPreviewRows] = useState<Record<string, unknown>[] | null>(null);
  const [importResult, setImportResult] = useState<{
    importedCount: number;
    skippedCount: number;
    errors: string[];
  } | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isImportModalOpen) {
        setIsImportModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isImportModalOpen]);

  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [rankingSearch, setRankingSearch] = useState('');
  const [rankingStatusFilter, setRankingStatusFilter] = useState<'all' | 'complete' | 'incomplete'>('all');
  const [rankingPage, setRankingPage] = useState(1);
  const RANKING_PAGE_SIZE = 25;

  const handleDownload = async (type: 'products' | 'ads' | 'opportunities' | 'analysis_xlsx' | 'niche_trends') => {
    const storeFilter = type === 'analysis_xlsx' && selectedStoreIds.length && selectedStoreIds.length < stores.length ? `&storeIds=${selectedStoreIds.join(',')}` : '';
    const url = `/api/exports?type=${type}&workspaceId=${encodeURIComponent(workspaceId)}${storeFilter}`;
    setDownloadingType(type);
    setExportError(null);
    try {
      const response = await fetch(url);
      if (!response.ok) {
        const errJson = await response.json().catch(() => null);
        throw new Error(errJson?.error ? apiErrorMessage(errJson.error) : `Không thể xuất tệp (HTTP ${response.status}).`);
      }
      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') || '';
      const utf8Match = disposition.match(/filename\*=UTF-8''([^;\n]+)/i);
      const plainMatch = disposition.match(/filename="?([^";\n]+)"?/i);
      const fallbackExt = type === 'analysis_xlsx' ? 'xlsx' : 'csv';
      const filename = utf8Match
        ? decodeURIComponent(utf8Match[1])
        : plainMatch
          ? plainMatch[1]
          : `crh_${type}_${Date.now()}.${fallbackExt}`;

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Lỗi khi tải tệp báo cáo.');
    } finally {
      setDownloadingType(null);
    }
  };

  // All stores by default; the company's own stores stay selected unless unticked, so comparisons have a baseline.
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  useEffect(() => { setSelectedStoreIds(stores.map((s) => s.id)); }, [workspaceId, stores.length]);
  const productCount = (storeId: string) => products.filter((p) => p.storeId === storeId).length;
  const toggleStore = (id: string) => setSelectedStoreIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const ownSelected = stores.some((s) => s.isOwnStore && selectedStoreIds.includes(s.id));

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    setImporting(true);
    setImportResult(null);
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          entityType: importType,
          preset: importPreset,
          defaultNiche: importDefaultNiche.trim() || undefined,
          preview: previewRows === null,
          ...(importText.trim().startsWith('[') || importText.trim().startsWith('{') ? { jsonText: importText } : { csvText: importText }),
        }),
      }).then((r) => r.json());

      if (res.success && res.data.preview) {
        setPreviewRows(res.data.preview);
      } else if (res.success) {
        setPreviewRows(null);
        setImportResult(res.data);
        await onImportSuccess();
      } else {
        setImportResult({
          importedCount: 0,
          skippedCount: 0,
          errors: [apiErrorMessage(res.error)],
        });
      }
    } catch (err: any) {
      setImportResult({
        importedCount: 0,
        skippedCount: 0,
        errors: [err.message],
      });
    } finally {
      setImporting(false);
    }
  };

  const filteredRanked = rankedCandidates.filter((c) => {
    if (rankingStatusFilter === 'complete' && !c.isComplete) return false;
    if (rankingStatusFilter === 'incomplete' && c.isComplete) return false;
    if (rankingSearch.trim()) {
      const q = rankingSearch.trim().toLowerCase();
      const hay = `${c.productTitle} ${c.brand || ''} ${c.market || ''} ${c.assessedBy || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const totalRankingPages = Math.max(1, Math.ceil(filteredRanked.length / RANKING_PAGE_SIZE));
  const safeRankingPage = Math.min(rankingPage, totalRankingPages);
  const pagedRanked = filteredRanked.slice(
    (safeRankingPage - 1) * RANKING_PAGE_SIZE,
    safeRankingPage * RANKING_PAGE_SIZE
  );

  useEffect(() => {
    setRankingPage(1);
  }, [rankingSearch, rankingStatusFilter, workspaceId]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="crh-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900">
            Báo cáo Nghiên cứu &amp; Xuất Nhập Dữ liệu
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Bảng xếp hạng cơ hội dùng chung một quy tắc xếp hạng duy nhất, kiểm tra an toàn CSV Injection.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-tour="reports-import"
            onClick={() => {
              setIsImportModalOpen(true);
              setImportResult(null);
              setPreviewRows(null);
            }}
            className="crh-btn-secondary px-3.5 py-2 text-xs"
          >
            <Upload className="w-3.5 h-3.5 text-coral-500" /> Nhập CSV / JSON
          </button>
        </div>
      </div>

      {/* Analysis workbook: featured Signal Coral export */}
      <div data-tour="reports-export" className="crh-card relative overflow-hidden p-6 border-coral-300/70 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-coral-500 via-amber-400 to-cerulean-400" />
        <div className="space-y-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </span>
            File phân tích đối thủ (Excel / Google Sheets)
          </h3>
          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            Một file gồm: tổng quan từng store, so sánh theo nhóm sản phẩm, bảng sản phẩm, biến thể và lịch sử giá. Các bảng có bộ lọc sẵn; số tổng hợp là công thức nên tự tính lại khi lọc hoặc sửa.
          </p>
          <p className="text-[11px] text-slate-500">Google Sheets: tải file rồi kéo vào Google Drive, mở bằng Google Sheets.</p>
          {stores.length > 0 && (
            <fieldset className="pt-2">
              <legend className="text-[11px] font-bold text-slate-700">Store đưa vào file</legend>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {stores.map((store) => (
                  <label key={store.id} className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-medium cursor-pointer transition-colors ${selectedStoreIds.includes(store.id) ? 'border-coral-300 bg-coral-50 text-coral-800' : 'border-slate-200 text-slate-500 hover:bg-slate-50'}`}>
                    <input type="checkbox" checked={selectedStoreIds.includes(store.id)} onChange={() => toggleStore(store.id)} className="accent-coral-500" />
                    {store.name}{store.isOwnStore ? ' (công ty)' : ''} · {productCount(store.id)} SP
                  </label>
                ))}
              </div>
              {!stores.some((s) => s.isOwnStore) && <p className="mt-1.5 text-[11px] text-amber-700">Chưa đánh dấu store của công ty (mục Đối thủ → Store &amp; crawl), nên file sẽ chưa có cột so sánh giá với công ty.</p>}
              {stores.some((s) => s.isOwnStore) && !ownSelected && <p className="mt-1.5 text-[11px] text-amber-700">Store của công ty đang bị bỏ chọn, nên file sẽ không có cột so sánh với công ty.</p>}
            </fieldset>
          )}
        </div>
        <button
          type="button"
          disabled={(stores.length > 0 && selectedStoreIds.length === 0) || downloadingType === 'analysis_xlsx'}
          onClick={() => void handleDownload('analysis_xlsx')}
          className="crh-btn-primary shrink-0 self-start md:self-center px-5 py-2.5 text-xs"
        >
          {downloadingType === 'analysis_xlsx' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {downloadingType === 'analysis_xlsx' ? 'Đang tạo file (.xlsx)...' : 'Tải file phân tích (.xlsx)'}
        </button>
      </div>

      {exportError && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            {exportError}
          </span>
          <button type="button" onClick={() => setExportError(null)} className="text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Export Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="crh-card-interactive p-5 space-y-3 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-3">
              Xuất Xu hướng Ngách &amp; Rank (R / TR CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Gồm ngách, tín hiệu Win/Creative, chuỗi R14/R7/R3/R1, TR14/TR7/TR3/TR1, tăng bậc 7d và số Ads/Campaign.
            </p>
          </div>
          <button
            type="button"
            disabled={downloadingType === 'niche_trends'}
            onClick={() => void handleDownload('niche_trends')}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 active:scale-[0.985] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 shadow-sm"
          >
            {downloadingType === 'niche_trends' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {downloadingType === 'niche_trends' ? 'Đang tải...' : 'Tải CSV Ngách & Rank (R/TR)'}
          </button>
        </div>

        <div className="crh-card-interactive p-5 space-y-3 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-coral-50 border border-coral-200/70 text-coral-600 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-3">
              Xuất Danh sách Sản phẩm (Products CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Bao gồm tiêu đề, giá bán, giá gốc, danh mục, review, liên kết nguồn và nhãn DataMode.
            </p>
          </div>
          <button
            type="button"
            disabled={downloadingType === 'products'}
            onClick={() => void handleDownload('products')}
            className="crh-btn-primary w-full py-2.5 text-xs"
          >
            {downloadingType === 'products' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {downloadingType === 'products' ? 'Đang tải...' : 'Tải CSV Sản phẩm (UTF-8)'}
          </button>
        </div>

        <div className="crh-card-interactive p-5 space-y-3 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-cerulean-50 border border-cerulean-200/70 text-cerulean-600 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-3">
              Xuất Dữ liệu Ad Creatives (Ads CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Bao gồm nhà quảng cáo, nền tảng, hook 3s đầu, vấn đề, lợi ích và trạng thái kiểm chứng.
            </p>
          </div>
          <button
            type="button"
            disabled={downloadingType === 'ads'}
            onClick={() => void handleDownload('ads')}
            className="w-full py-2.5 bg-cerulean-500 hover:bg-cerulean-600 disabled:opacity-50 active:scale-[0.985] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-[background-color,transform] duration-150 shadow-sm"
          >
            {downloadingType === 'ads' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {downloadingType === 'ads' ? 'Đang tải...' : 'Tải CSV Ad Creatives'}
          </button>
        </div>

        <div className="crh-card-interactive p-5 space-y-3 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-700 flex items-center justify-center">
              <Award className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 mt-3">
              Xuất Bảng Xếp hạng Cơ hội (Ranking CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Bao gồm thứ hạng, điểm cơ hội (/5.0), độ đầy đủ (%), trạng thái và người thẩm định.
            </p>
          </div>
          <button
            type="button"
            disabled={downloadingType === 'opportunities'}
            onClick={() => void handleDownload('opportunities')}
            className="crh-btn-obsidian w-full py-2.5 text-xs"
          >
            {downloadingType === 'opportunities' ? <Loader2 className="w-4 h-4 animate-spin text-coral-300" /> : <Download className="w-4 h-4 text-coral-300" />}
            {downloadingType === 'opportunities' ? 'Đang tải...' : 'Tải CSV Bảng Xếp hạng'}
          </button>
        </div>
      </div>

      {/* Unified Executive Ranking Table (B1) */}
      <div className="crh-card overflow-hidden space-y-0">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Bảng Xếp hạng Ứng viên Tiềm năng (Unified Opportunity Candidate Ranking)
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Quy tắc chuẩn: Ưu tiên scorecard hoàn tất (6/6 tiêu chí) theo điểm cơ hội giảm dần; sau đó đến các sản phẩm chưa đủ dữ liệu theo độ đầy đủ giảm dần.
              </p>
            </div>
            <span className="text-xs font-mono text-slate-600 font-semibold shrink-0">
              {filteredRanked.length.toLocaleString('en-US')} ứng viên
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rankingSearch}
                onChange={(e) => setRankingSearch(e.target.value)}
                placeholder="Tìm tên sản phẩm, thương hiệu..."
                className="crh-input w-full pl-8 pr-3 py-1.5 text-xs bg-white"
              />
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              {(
                [
                  ['all', 'Tất cả'],
                  ['complete', 'Đã chấm (6/6)'],
                  ['incomplete', 'Chưa chấm xong'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setRankingStatusFilter(val)}
                  className={`px-2.5 py-1.5 rounded-lg border font-semibold transition ${
                    rankingStatusFilter === val
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredRanked.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Chưa có sản phẩm hoặc scorecard nào phù hợp trong bộ lọc hiện tại.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/40">
                    <th className="p-3.5">Thứ hạng</th>
                    <th className="p-3.5">Tên sản phẩm</th>
                    <th className="p-3.5">Thương hiệu</th>
                    <th className="p-3.5">Thị trường &amp; Giá bán</th>
                    <th className="p-3.5">Điểm cơ hội (0–5.0)</th>
                    <th className="p-3.5" title="Tỷ lệ hoàn thành 6 tiêu chí chấm điểm cơ hội (khác với Độ đầy đủ hồ sơ crawl)">Tiêu chí chấm điểm</th>
                    <th className="p-3.5">Trạng thái đánh giá</th>
                    <th className="p-3.5">Người thẩm định</th>
                    <th className="p-3.5">Loại dữ liệu</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedRanked.map((c) => (
                    <tr key={c.productId} className="hover:bg-slate-50/60 transition">
                      <td className="p-3.5 font-bold font-mono text-slate-800">{c.rank ? `#${c.rank}` : '—'}</td>
                      <td className="p-3.5 font-bold text-slate-900 max-w-xs">{c.productTitle}</td>
                      <td className="p-3.5 text-cerulean-700 font-semibold">{c.brand}</td>
                      <td className="p-3.5 font-mono text-slate-900">
                        {c.salePrice} {c.currency} ({c.market})
                      </td>
                      <td className="p-3.5 font-mono">
                        {c.opportunityScore !== null ? (
                          <span className="font-bold text-coral-600 text-sm">
                            {c.opportunityScore} <span className="text-[10px] text-slate-400 font-normal">/ 5.0</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Chưa tính (Incomplete)</span>
                        )}
                      </td>
                      <td className="p-3.5 font-mono text-slate-800 font-bold">{c.completenessPercent}%</td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            c.isComplete
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {c.statusLabel}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600">{c.assessedBy}</td>
                      <td className="p-3.5">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                          {DATA_MODE_LABELS[c.dataMode] || c.dataMode}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalRankingPages > 1 && (
              <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Hiển thị{' '}
                  <strong className="font-mono">
                    {((safeRankingPage - 1) * RANKING_PAGE_SIZE + 1).toLocaleString('en-US')}–
                    {Math.min(safeRankingPage * RANKING_PAGE_SIZE, filteredRanked.length).toLocaleString('en-US')}
                  </strong>{' '}
                  / {filteredRanked.length.toLocaleString('en-US')} ứng viên
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeRankingPage <= 1}
                    onClick={() => setRankingPage((p) => Math.max(1, p - 1))}
                    className="crh-btn-secondary px-2.5 py-1 text-xs disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" /> Trước
                  </button>
                  <span className="px-2 font-mono font-semibold">
                    Trang {safeRankingPage} / {totalRankingPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeRankingPage >= totalRankingPages}
                    onClick={() => setRankingPage((p) => Math.min(totalRankingPages, p + 1))}
                    className="crh-btn-secondary px-2.5 py-1 text-xs disabled:opacity-40 inline-flex items-center gap-1"
                  >
                    Sau <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Working CSV/JSON Importer Modal (C1) */}
      {isImportModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
        >
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 id="import-modal-title" className="text-base font-bold text-slate-900">
                  Nhập Dữ liệu Sản phẩm hoặc Ads từ CSV / JSON
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dán nội dung bảng tính CSV hoặc mảng JSON để thêm dữ liệu hàng loạt vào Workspace
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng hộp thoại nhập dữ liệu"
                onClick={() => setIsImportModalOpen(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {importResult && (
              <div
                className={`mt-4 p-3 rounded-lg text-xs space-y-1 ${
                  importResult.errors.length > 0 && importResult.importedCount === 0
                    ? 'bg-rose-50 border border-rose-200 text-rose-800'
                    : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                }`}
              >
                <div className="font-bold">
                  Kết quả: Nhập thành công {importResult.importedCount} bản ghi, bỏ qua {importResult.skippedCount} dòng.
                </div>
                {importResult.errors.length > 0 && (
                  <ul className="list-disc list-inside space-y-0.5 pt-1 text-[11px]">
                    {importResult.errors.slice(0, 3).map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <form onSubmit={handleImportSubmit} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700">Loại thực thể cần nhập:</label>
                <div className="mt-1 flex gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importType"
                      value="products"
                      checked={importType === 'products'}
                      onChange={() => { setImportType('products'); setPreviewRows(null); }}
                      className="accent-coral-500"
                    />
                    <span>Sản phẩm quan sát (Products)</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="importType"
                      value="ads"
                      checked={importType === 'ads'}
                      onChange={() => { setImportType('ads'); setPreviewRows(null); }}
                      className="accent-coral-500"
                    />
                    <span>Ad Creatives & Hooks (Ads)</span>
                  </label>
                </div>
              </div>

              {importType === 'products' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                  <div>
                    <label htmlFor="import-tool-preset" className="block font-semibold text-slate-700 mb-1">
                      Định dạng Tool nguồn (Auto-map cột)
                    </label>
                    <select
                      id="import-tool-preset"
                      value={importPreset}
                      onChange={(e) => {
                        setImportPreset(e.target.value as ToolImportPresetId);
                        setPreviewRows(null);
                      }}
                      className="crh-select w-full bg-white text-[11px]"
                    >
                      {TOOL_IMPORT_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="import-default-niche" className="block font-semibold text-slate-700 mb-1">
                      Gắn mặc định vào Ngách (tuỳ chọn)
                    </label>
                    <input
                      id="import-default-niche"
                      list="import-niche-options"
                      value={importDefaultNiche}
                      onChange={(e) => setImportDefaultNiche(e.target.value)}
                      placeholder="VD: Skincare Hàn Quốc..."
                      className="crh-input w-full bg-white text-[11px]"
                    />
                    <datalist id="import-niche-options">
                      {customNiches.map((cn) => (
                        <option key={cn.id} value={cn.name} />
                      ))}
                    </datalist>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="import-file" className="block font-medium text-slate-700">Chọn file CSV/JSON (tối đa 2 MB)</label>
                <input
                  id="import-file"
                  type="file"
                  accept=".csv,.json,text/csv,application/json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    if (file.size > 2 * 1024 * 1024) { e.target.value = ''; window.alert('File lớn hơn 2 MB. Chia nhỏ file rồi nhập lại.'); return; }
                    setImportText(await file.text());
                    setPreviewRows(null);
                  }}
                  className="mt-1 mb-3 block w-full text-[11px] file:mr-3 file:rounded file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-white"
                />
                <label htmlFor="import-textarea" className="block font-medium text-slate-700">
                  Hoặc dán nội dung CSV (kèm dòng tiêu đề cột) *
                </label>
                <p className="text-[11px] text-slate-500">
                  Cột sản phẩm hỗ trợ: <code className="font-mono">title, brand, niche, salePrice, originalPrice, url, category, market, currency, salesRank, trendingRank, r1, r3, r7, r14, tr1, tr3, tr7, tr14</code>.
                </p>
                <textarea
                  id="import-textarea"
                  required
                  rows={8}
                  placeholder={
                    importType === 'products'
                      ? 'title,brand,niche,salePrice,originalPrice,url,category,salesRank,trendingRank,r1,r3,r7,r14,tr1,tr3,tr7,tr14\nSerum Vitamin C 20%,GlowLab,Mỹ phẩm & Làm đẹp,29.99,39.99,https://example.com/serum,Skincare,14,6,18,29,64,140,8,15,42,95'
                      : 'advertiserName,headline,hookText,sourceUrl\nNhà quảng cáo,Tiêu đề,Nội dung,https://www.facebook.com/ads/library/'
                  }
                  value={importText}
                  onChange={(e) => { setImportText(e.target.value); setPreviewRows(null); }}
                  className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-[11px]"
                />
              </div>

              {previewRows && <div className="rounded-lg bg-slate-50 p-3 text-xs" role="status">
                <p>Xem trước {previewRows.length} dòng. Dòng không hợp lệ/trùng sẽ bị bỏ qua và báo riêng sau khi xác nhận.</p>
                <div className="mt-2 max-h-48 overflow-auto rounded border border-slate-200 bg-white">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-100 sticky top-0">
                      <tr>{Object.keys(previewRows[0] || {}).slice(0, 8).map((key) => <th key={key} className="px-2 py-1 text-left font-semibold">{key}</th>)}</tr>
                    </thead>
                    <tbody>
                      {previewRows.slice(0, 20).map((row, i) => (
                        <tr key={i} className="border-t border-slate-100">{Object.keys(previewRows[0] || {}).slice(0, 8).map((key) => <td key={key} className="px-2 py-1 max-w-[180px] truncate">{String(row[key] ?? '')}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {previewRows.length > 20 && <p className="mt-1 text-slate-500">Hiển thị 20 / {previewRows.length} dòng.</p>}
              </div>}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsImportModalOpen(false)}
                  className="px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={importing}
                  className="crh-btn-primary px-4 py-2 text-xs"
                >
                  {importing ? 'Đang xử lý...' : previewRows ? 'Xác nhận Nhập' : 'Xem trước'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
