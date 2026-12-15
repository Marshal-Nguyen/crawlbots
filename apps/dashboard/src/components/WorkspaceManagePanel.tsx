'use client';

import React, { useEffect, useState } from 'react';
import {
  SUPPORTED_CURRENCIES,
  SUPPORTED_MARKETS,
  Workspace,
  WorkspaceUpdateInput,
  getMarketInfo,
} from '@crh/shared';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Layers,
  Lock,
  Save,
  Trash2,
} from 'lucide-react';
import { ModalDialog } from './ui/Drawer';

export interface WorkspaceDataSummary {
  products: number;
  stores: number;
  niches: number;
  ads: number;
  experiments: number;
  jobs: number;
  runningJobs: number;
  scorecards: number;
  costScenarios: number;
}

interface WorkspaceFormProps {
  workspace: Workspace;
  isAdmin: boolean;
  onSave: (workspaceId: string, updates: WorkspaceUpdateInput) => Promise<Workspace>;
  onSuccess?: () => void;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
  footerLeft?: React.ReactNode;
  idPrefix?: string;
}

function WorkspaceEditForm({
  workspace,
  isAdmin,
  onSave,
  onSuccess,
  onCancel,
  onBusyChange,
  footerLeft,
  idPrefix = 'ws-edit',
}: WorkspaceFormProps) {
  const [name, setName] = useState(workspace.name);
  const [targetMarket, setTargetMarket] = useState(workspace.targetMarket || 'US');
  const [reportingCurrency, setReportingCurrency] = useState(workspace.reportingCurrency || 'USD');
  const [industry, setIndustry] = useState(workspace.industry || 'General E-commerce');
  const [leadOwner, setLeadOwner] = useState(workspace.leadOwner || '');
  const [objective, setObjective] = useState(workspace.objective || '');
  const [tagsText, setTagsText] = useState((workspace.tags || []).join(', '));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const formattedWorkspaceTags = (workspace.tags || []).join(', ');

  useEffect(() => {
    setName(workspace.name);
    setTargetMarket(workspace.targetMarket || 'US');
    setReportingCurrency(workspace.reportingCurrency || 'USD');
    setIndustry(workspace.industry || 'General E-commerce');
    setLeadOwner(workspace.leadOwner || '');
    setObjective(workspace.objective || '');
    setTagsText(formattedWorkspaceTags);
  }, [
    workspace.name,
    workspace.targetMarket,
    workspace.reportingCurrency,
    workspace.industry,
    workspace.leadOwner,
    workspace.objective,
    workspace.updatedAt,
    formattedWorkspaceTags,
  ]);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  const parsedTags = Array.from(
    new Set(
      tagsText
        .split(/[,;\n]+/)
        .map((t) => t.trim())
        .filter(Boolean)
    )
  );

  const normalizedOriginalTags = (workspace.tags || []).join(',');
  const hasChanges =
    name.trim() !== workspace.name.trim() ||
    targetMarket !== (workspace.targetMarket || 'US') ||
    reportingCurrency !== (workspace.reportingCurrency || 'USD') ||
    industry.trim() !== (workspace.industry || 'General E-commerce').trim() ||
    leadOwner.trim() !== (workspace.leadOwner || '').trim() ||
    objective.trim() !== (workspace.objective || '').trim() ||
    parsedTags.join(',') !== normalizedOriginalTags;

  const handleMarketChange = (nextMarket: string) => {
    const prevDefault = getMarketInfo(targetMarket)?.defaultCurrency;
    const nextDefault = getMarketInfo(nextMarket)?.defaultCurrency;
    setTargetMarket(nextMarket);
    if (nextDefault && reportingCurrency === prevDefault) {
      setReportingCurrency(nextDefault);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFeedback({ tone: 'err', text: 'Tên workspace không được để trống.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await onSave(workspace.id, {
        name: trimmedName,
        targetMarket,
        reportingCurrency,
        industry: industry.trim() || 'General E-commerce',
        leadOwner: leadOwner.trim(),
        objective: objective.trim(),
        tags: parsedTags,
      });
      setFeedback({ tone: 'ok', text: 'Đã cập nhật thông tin workspace.' });
      onSuccess?.();
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Không thể cập nhật workspace.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!isAdmin && (
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
          <span>
            Chỉ <strong>Quản trị viên workspace</strong> mới có quyền chỉnh sửa thông tin hoặc xóa workspace này.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-name`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Tên workspace <span className="text-rose-600">*</span>
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            maxLength={150}
            disabled={!isAdmin || busy}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ví dụ: US Pet Accessories Q4 2026"
            className="crh-input w-full disabled:opacity-60 disabled:bg-slate-50"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-market`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Thị trường mục tiêu
          </label>
          <select
            id={`${idPrefix}-market`}
            disabled={!isAdmin || busy}
            value={targetMarket}
            onChange={(e) => handleMarketChange(e.target.value)}
            className="crh-select w-full disabled:opacity-60 disabled:bg-slate-50"
          >
            {SUPPORTED_MARKETS.map((m) => (
              <option key={m.code} value={m.code}>
                {m.flag} {m.name} ({m.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-currency`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Tiền tệ báo cáo
          </label>
          <select
            id={`${idPrefix}-currency`}
            disabled={!isAdmin || busy}
            value={reportingCurrency}
            onChange={(e) => setReportingCurrency(e.target.value)}
            className="crh-select w-full font-mono disabled:opacity-60 disabled:bg-slate-50"
          >
            {SUPPORTED_CURRENCIES.map((cur) => (
              <option key={cur} value={cur}>
                {cur}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={`${idPrefix}-industry`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Ngành hàng / Nhóm sản phẩm
          </label>
          <input
            id={`${idPrefix}-industry`}
            type="text"
            maxLength={100}
            disabled={!isAdmin || busy}
            value={industry}
            onChange={(e) => setIndustry(e.target.value)}
            placeholder="General E-commerce, POD, Thời trang..."
            className="crh-input w-full disabled:opacity-60 disabled:bg-slate-50"
          />
        </div>

        <div>
          <label htmlFor={`${idPrefix}-owner`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Phụ trách chính
          </label>
          <input
            id={`${idPrefix}-owner`}
            type="text"
            maxLength={150}
            disabled={!isAdmin || busy}
            value={leadOwner}
            onChange={(e) => setLeadOwner(e.target.value)}
            placeholder="Tên trưởng nhóm / researcher"
            className="crh-input w-full disabled:opacity-60 disabled:bg-slate-50"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-objective`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Mục tiêu dự án
          </label>
          <textarea
            id={`${idPrefix}-objective`}
            rows={2}
            maxLength={1000}
            disabled={!isAdmin || busy}
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            placeholder="Mô tả ngắn mục tiêu nghiên cứu, phạm vi đối thủ hoặc mốc thời gian..."
            className="crh-input w-full resize-none disabled:opacity-60 disabled:bg-slate-50"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor={`${idPrefix}-tags`} className="block text-xs font-semibold text-slate-700 mb-1.5">
            Thẻ phân loại (ngăn cách bởi dấu phẩy)
          </label>
          <input
            id={`${idPrefix}-tags`}
            type="text"
            maxLength={400}
            disabled={!isAdmin || busy}
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="Ví dụ: Q4, POD, ưu-tiên-cao"
            className="crh-input w-full disabled:opacity-60 disabled:bg-slate-50"
          />
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
          className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
            feedback.tone === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {feedback.tone === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" aria-hidden />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" aria-hidden />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div>{footerLeft}</div>
        <div className="flex items-center gap-2.5">
          {onCancel && (
            <button type="button" onClick={onCancel} disabled={busy} className="crh-btn-secondary px-4 py-2 text-xs">
              Đóng
            </button>
          )}
          {isAdmin && (
            <button
              type="submit"
              disabled={busy || !hasChanges || !name.trim()}
              className="crh-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" aria-hidden />
              {busy ? 'Đang lưu...' : 'Lưu thay đổi'}
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

export function WorkspaceManagePanel({
  workspace,
  summary,
  isAdmin,
  onSave,
  onRequestDelete,
  onNavigateTab,
}: {
  workspace: Workspace;
  summary: WorkspaceDataSummary;
  isAdmin: boolean;
  onSave: (workspaceId: string, updates: WorkspaceUpdateInput) => Promise<Workspace>;
  onRequestDelete: () => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const marketInfo = getMarketInfo(workspace.targetMarket);
  const totalDataCount =
    summary.products +
    summary.stores +
    summary.niches +
    summary.ads +
    summary.experiments +
    summary.jobs +
    summary.scorecards +
    summary.costScenarios;

  return (
    <section aria-labelledby="workspace-manage-title" className="crh-card p-5 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center shrink-0">
            <Layers className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <h2 id="workspace-manage-title" className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900">
              Thông tin &amp; Quản lý Workspace
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Chỉnh sửa tên dự án, thị trường mục tiêu, tiền tệ báo cáo hoặc dọn dẹp workspace đã hoàn thành.
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900 text-white text-[11px] font-mono shrink-0 self-start sm:self-center">
          <span>{marketInfo?.flag || '🌐'}</span>
          <span className="font-semibold text-slate-200">{workspace.targetMarket}</span>
          <span className="text-slate-600">·</span>
          <span className="font-bold text-coral-300">{workspace.reportingCurrency}</span>
        </div>
      </div>

      <WorkspaceEditForm key={workspace.id} workspace={workspace} isAdmin={isAdmin} onSave={onSave} idPrefix="settings-ws" />

      {/* Data Footprint & Danger Zone */}
      <div className="pt-6 border-t border-slate-200/80 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-slate-500" aria-hidden />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Quy mô dữ liệu trong workspace hiện tại
            </h3>
          </div>
          <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 tabular-nums">
            {totalDataCount.toLocaleString('en-US')} bản ghi
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { label: 'Sản phẩm', value: summary.products },
            { label: 'Store đối thủ', value: summary.stores },
            { label: 'Ngách', value: summary.niches },
            { label: 'Quảng cáo', value: summary.ads },
            { label: 'Thử nghiệm Ads', value: summary.experiments },
            { label: 'Tiến trình Crawl', value: summary.jobs },
          ].map((stat) => (
            <div
              key={stat.label}
              className="p-3 rounded-xl bg-slate-50/90 border border-slate-200/80 text-center"
            >
              <div className="font-mono text-base font-extrabold text-slate-900 tabular-nums">
                {stat.value.toLocaleString('en-US')}
              </div>
              <div className="text-[11px] font-medium text-slate-500 mt-0.5">{stat.label}</div>
            </div>
          ))}
        </div>

        {isAdmin && (
          <div className="p-4 rounded-2xl border border-rose-200/90 bg-rose-50/45 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden />
                Xóa vĩnh viễn workspace &amp; toàn bộ dữ liệu liên quan
              </div>
              <p className="text-xs text-rose-800/85 leading-relaxed">
                Phù hợp khi dự án nghiên cứu đã hoàn thành và cần giải phóng dữ liệu crawl, sản phẩm, phân tích và quảng cáo. Hành động này không thể hoàn tác.
              </p>
              {summary.runningJobs > 0 && (
                <p className="text-[11px] font-semibold text-amber-800">
                  Lưu ý: Hiện có {summary.runningJobs.toLocaleString('en-US')} tiến trình crawl đang chạy hoặc chờ trong workspace này.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onNavigateTab && totalDataCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('reports')}
                  className="crh-btn-secondary px-3.5 py-2 text-xs bg-white"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-coral-600" aria-hidden />
                  Xuất Excel trước
                </button>
              )}
              <button
                type="button"
                onClick={onRequestDelete}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors active:scale-[0.985]"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                Xóa workspace
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function WorkspaceEditModal({
  open,
  onClose,
  workspace,
  isAdmin,
  onSave,
  onSwitchToDelete,
}: {
  open: boolean;
  onClose: () => void;
  workspace: Workspace | null;
  isAdmin: boolean;
  onSave: (workspaceId: string, updates: WorkspaceUpdateInput) => Promise<Workspace>;
  onSwitchToDelete?: () => void;
}) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) setBusy(false);
  }, [open]);

  if (!workspace) return null;

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Chỉnh sửa Workspace"
      description="Cập nhật tên dự án, thị trường mục tiêu, tiền tệ báo cáo và thông tin phân loại."
      maxWidthClass="max-w-2xl"
    >
      <WorkspaceEditForm
        key={workspace.id}
        workspace={workspace}
        isAdmin={isAdmin}
        onSave={onSave}
        onBusyChange={setBusy}
        onSuccess={onClose}
        onCancel={onClose}
        idPrefix="modal-ws"
        footerLeft={
          isAdmin && onSwitchToDelete ? (
            <button
              type="button"
              disabled={busy}
              onClick={onSwitchToDelete}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors disabled:opacity-45"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden />
              Xóa workspace này
            </button>
          ) : null
        }
      />
    </ModalDialog>
  );
}

export function WorkspaceDeleteModal({
  open,
  onClose,
  workspace,
  summary,
  onConfirmDelete,
  onNavigateToExport,
}: {
  open: boolean;
  onClose: () => void;
  workspace: Workspace | null;
  summary: WorkspaceDataSummary;
  onConfirmDelete: (workspaceId: string, confirmName: string) => Promise<void>;
  onNavigateToExport?: () => void;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setConfirmText('');
      setError('');
      setBusy(false);
    }
  }, [open, workspace?.id]);

  if (!workspace) return null;

  const isMatched = confirmText.trim() === workspace.name.trim();
  const totalDataCount =
    summary.products +
    summary.stores +
    summary.niches +
    summary.ads +
    summary.experiments +
    summary.jobs +
    summary.scorecards +
    summary.costScenarios;

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isMatched || busy) return;
    setBusy(true);
    setError('');
    try {
      await onConfirmDelete(workspace.id, confirmText.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa workspace. Vui lòng thử lại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      title="Xác nhận xóa vĩnh viễn Workspace"
      description="Toàn bộ dữ liệu crawl, sản phẩm, phân tích và kết nối thuộc workspace này sẽ bị xóa khỏi hệ thống."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleDelete} className="space-y-4">
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden />
            <div className="text-xs text-rose-900 space-y-1">
              <p className="font-bold">
                Bạn sắp xóa workspace <span className="underline">{workspace.name}</span> ({workspace.targetMarket} ·{' '}
                {workspace.reportingCurrency}).
              </p>
              <p className="text-rose-800/90 leading-relaxed">
                Thao tác này không thể khôi phục và sẽ xóa sạch toàn bộ dữ liệu sau:
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] font-mono text-rose-900">
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Sản phẩm &amp; lịch sử giá</span>
              <strong className="tabular-nums">{summary.products.toLocaleString('en-US')}</strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Store đối thủ</span>
              <strong className="tabular-nums">{summary.stores.toLocaleString('en-US')}</strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Ngách nghiên cứu</span>
              <strong className="tabular-nums">{summary.niches.toLocaleString('en-US')}</strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Quảng cáo &amp; Thử nghiệm</span>
              <strong className="tabular-nums">
                {(summary.ads + summary.experiments).toLocaleString('en-US')}
              </strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Tiến trình Crawl</span>
              <strong className="tabular-nums">{summary.jobs.toLocaleString('en-US')}</strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-white/80 border border-rose-200/70 flex justify-between">
              <span className="font-sans text-slate-600">Kịch bản &amp; Bảng điểm</span>
              <strong className="tabular-nums">
                {(summary.costScenarios + summary.scorecards).toLocaleString('en-US')}
              </strong>
            </div>
          </div>
        </div>

        {summary.runningJobs > 0 && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-medium">
            Đang có <strong>{summary.runningJobs.toLocaleString('en-US')}</strong> tiến trình crawl đang chạy hoặc chờ trong hàng đợi — toàn bộ sẽ bị hủy khi xóa workspace.
          </div>
        )}

        {onNavigateToExport && totalDataCount > 0 && (
          <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <span className="text-slate-600">Cần giữ lại bản sao phân tích trước khi xóa?</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                onClose();
                onNavigateToExport();
              }}
              className="inline-flex items-center gap-1 font-bold text-coral-600 hover:text-coral-700 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden />
              Xuất Excel
            </button>
          </div>
        )}

        <div>
          <label htmlFor="delete-workspace-confirm" className="block text-xs font-semibold text-slate-700 mb-1.5">
            Nhập chính xác tên workspace <strong className="font-mono text-slate-900">{workspace.name}</strong> để xác nhận:
          </label>
          <input
            id="delete-workspace-confirm"
            type="text"
            autoComplete="off"
            disabled={busy}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={workspace.name}
            className="crh-input w-full focus:border-rose-500 focus:ring-rose-500/20"
          />
        </div>

        {error && (
          <p role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
            {error}
          </p>
        )}

        <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="crh-btn-secondary px-4 py-2 text-xs"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={!isMatched || busy}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs transition-colors disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.985]"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden />
            {busy ? 'Đang xóa dữ liệu...' : 'Xóa vĩnh viễn workspace'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
