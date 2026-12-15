'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShopifyConnectionPanel } from './ShopifyConnectionPanel';
import { WorkspaceAccessPanel } from './WorkspaceAccessPanel';
import { WorkspaceManagePanel, type WorkspaceDataSummary } from './WorkspaceManagePanel';
import { CAPABILITY_MATRIX, PLUGGABLE_PROVIDERS, TOOL_IMPORT_PRESETS } from '@crh/connectors';
import { DATA_MODE_LABELS, Workspace, WorkspaceUpdateInput, apiErrorMessage } from '@crh/shared';
import {
  ExternalLink,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
  Server,
  Plug,
  FileSpreadsheet,
  Eye,
  EyeOff,
  Trash2,
  Zap,
  Save,
  ArrowRight,
  KeyRound,
} from 'lucide-react';

interface KeySlotStatus {
  keyName: string;
  configured: boolean;
  source: 'ui' | 'env' | null;
  maskedHint: string | null;
  updatedAt: string | null;
}

interface ProviderStatus {
  id: string;
  name: string;
  categoryLabel: string;
  envKeys: string[];
  keyMode?: 'alternative' | 'pair';
  keyLabels?: Record<string, string>;
  setupHint?: string;
  testable?: boolean;
  description: string;
  capabilities: string[];
  docsUrl: string;
  configured: boolean;
  activeEnvKey: string | null;
  source?: 'ui' | 'env' | null;
  maskedHint?: string | null;
  keyStatuses?: Record<string, KeySlotStatus>;
}

interface CardFeedback {
  tone: 'ok' | 'err';
  text: string;
}

export function SettingsView({
  workspaceId,
  workspace,
  workspaceSummary,
  userRole: _userRole,
  isAdmin = false,
  onNavigateTab,
  onUpdateWorkspace,
  onRequestDeleteWorkspace,
}: {
  workspaceId: string;
  workspace?: Workspace | null;
  workspaceSummary?: WorkspaceDataSummary;
  userRole: string;
  isAdmin?: boolean;
  onNavigateTab?: (tab: string) => void;
  onUpdateWorkspace?: (workspaceId: string, updates: WorkspaceUpdateInput) => Promise<Workspace>;
  onRequestDeleteWorkspace?: () => void;
}) {
  const [providers, setProviders] = useState<ProviderStatus[]>(
    PLUGGABLE_PROVIDERS.map((p) => ({ ...p, configured: false, activeEnvKey: null }))
  );
  const [loadingProviders, setLoadingProviders] = useState(true);
  // Selected alternative key tab per provider (e.g. SERPER_API_KEY vs TAVILY_API_KEY)
  const [selectedKeyByProvider, setSelectedKeyByProvider] = useState<Record<string, string>>({});
  // Draft input values keyed by envKey name
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedbackByProvider, setFeedbackByProvider] = useState<Record<string, CardFeedback>>({});

  const loadProviders = useCallback(async () => {
    if (!workspaceId) return;
    setLoadingProviders(true);
    try {
      const res = await fetch(`/api/system/integrations?workspaceId=${encodeURIComponent(workspaceId)}`).then((r) =>
        r.json()
      );
      if (res.success && Array.isArray(res.data?.providers)) {
        setProviders(res.data.providers);
      }
    } catch {
      // Keep default provider definitions visible
    } finally {
      setLoadingProviders(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  const setProviderFeedback = (providerId: string, fb: CardFeedback) => {
    setFeedbackByProvider((prev) => ({ ...prev, [providerId]: fb }));
  };

  const handleSaveKey = async (providerId: string, keyName: string) => {
    const val = (draftValues[keyName] || '').trim();
    if (!val) {
      setProviderFeedback(providerId, { tone: 'err', text: 'Hãy dán API key vào ô trước khi bấm Lưu.' });
      return;
    }
    setBusyKey(`save:${keyName}`);
    try {
      const res = await fetch('/api/system/integrations', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, keyName, value: val }),
      }).then((r) => r.json());
      if (!res.success) {
        setProviderFeedback(providerId, { tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      if (Array.isArray(res.data?.providers)) {
        setProviders(res.data.providers);
      }
      setDraftValues((prev) => ({ ...prev, [keyName]: '' }));
      setProviderFeedback(providerId, {
        tone: 'ok',
        text: `Đã lưu & mã hóa an toàn (${res.data?.maskedHint || '••••'}) — áp dụng ngay lập tức!`,
      });
    } catch {
      setProviderFeedback(providerId, { tone: 'err', text: 'Lỗi kết nối máy chủ khi lưu key.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleTestKey = async (providerId: string, keyName: string) => {
    const draft = (draftValues[keyName] || '').trim();
    setBusyKey(`test:${keyName}`);
    try {
      const res = await fetch('/api/system/integrations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, keyName, value: draft || undefined }),
      }).then((r) => r.json());
      if (!res.success) {
        setProviderFeedback(providerId, { tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      setProviderFeedback(providerId, {
        tone: res.data?.ok ? 'ok' : 'err',
        text: res.data?.message || (res.data?.ok ? 'Kết nối thành công!' : 'Key không hợp lệ.'),
      });
    } catch {
      setProviderFeedback(providerId, { tone: 'err', text: 'Không kiểm tra được kết nối lúc này.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteKey = async (providerId: string, keyName: string) => {
    setBusyKey(`del:${keyName}`);
    try {
      const res = await fetch('/api/system/integrations', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, keyName }),
      }).then((r) => r.json());
      if (!res.success) {
        setProviderFeedback(providerId, { tone: 'err', text: apiErrorMessage(res.error) });
        return;
      }
      if (Array.isArray(res.data?.providers)) {
        setProviders(res.data.providers);
      }
      setProviderFeedback(providerId, { tone: 'ok', text: 'Đã gỡ API key khỏi workspace.' });
    } catch {
      setProviderFeedback(providerId, { tone: 'err', text: 'Không thể gỡ key lúc này.' });
    } finally {
      setBusyKey(null);
    }
  };

  const getApprovalBadge = (status: string) => {
    switch (status) {
      case 'approved':
      case 'configured':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
            ✓ ĐÃ PHÊ DUYỆT
          </span>
        );
      case 'manual_only':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
            THỦ CÔNG (EXTENSION)
          </span>
        );
      case 'requires_configuration':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">
            CẦN CẤU HÌNH TOKEN
          </span>
        );
      case 'pending_approval':
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
            CHỜ PHÊ DUYỆT BẢN QUYỀN
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
            CHƯA HỖ TRỢ
          </span>
        );
    }
  };

  const activeCount = providers.filter((p) => p.configured).length;

  return (
    <div className="space-y-6">
      {/* Workspace Profile, Data Footprint & Delete Danger Zone */}
      {workspace && workspaceSummary && onUpdateWorkspace && onRequestDeleteWorkspace && (
        <WorkspaceManagePanel
          workspace={workspace}
          summary={workspaceSummary}
          isAdmin={isAdmin}
          onSave={onUpdateWorkspace}
          onRequestDelete={onRequestDeleteWorkspace}
          onNavigateTab={onNavigateTab}
        />
      )}

      {/* Primary Section: Plug-and-Play API Key Hub right on Web UI */}
      <section aria-labelledby="pluggable-tools-title" className="crh-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="space-y-1">
            <h1
              id="pluggable-tools-title"
              className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 flex items-center gap-2"
            >
              <Plug className="w-4 h-4 text-teal-600" aria-hidden />
              Cắm Tool &amp; API mở rộng trực tiếp (Không cần sửa file .env)
            </h1>
            <p className="text-xs text-slate-500 max-w-2xl leading-relaxed">
              Dán trực tiếp API Key vào ô bên dưới để kích hoạt ngay — hệ thống tự mã hóa{' '}
              <strong className="text-slate-700">AES-256-GCM</strong> trong cơ sở dữ liệu workspace, không cần đụng code hay khởi động lại máy chủ.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800">
              <Lock className="w-3 h-3" aria-hidden />
              Mã hóa an toàn
            </span>
            <span className="font-mono text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
              {loadingProviders ? 'Đang kiểm tra...' : `${activeCount}/${providers.length} cổng đang bật`}
            </span>
          </div>
        </div>

        {!isAdmin && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-400 shrink-0" aria-hidden />
            <span>
              Bạn đang ở quyền xem/nghiên cứu. Chỉ <strong>Quản trị viên workspace</strong> mới có quyền dán hoặc gỡ API key.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {providers.map((p) => {
            const isPair = p.keyMode === 'pair';
            const activeTabKey =
              selectedKeyByProvider[p.id] ||
              p.activeEnvKey ||
              p.envKeys[0];
            const keysToRender = isPair ? p.envKeys : [activeTabKey];
            const feedback = feedbackByProvider[p.id];

            return (
              <div
                key={p.id}
                className={`p-5 rounded-2xl border transition-colors flex flex-col justify-between space-y-4 ${
                  p.configured
                    ? 'border-emerald-200/90 bg-emerald-50/20'
                    : 'border-slate-200/90 bg-slate-50/50'
                }`}
              >
                <div className="space-y-3">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-teal-700">
                        {p.categoryLabel}
                      </div>
                      <h2 className="text-sm font-bold text-slate-900 mt-0.5">{p.name}</h2>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap shrink-0 ${
                        p.configured
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                          : 'bg-slate-200/80 text-slate-700'
                      }`}
                    >
                      {p.configured ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" aria-hidden />
                          {p.source === 'ui' ? 'Đang bật (Lưu trên web)' : 'Đang bật (Máy chủ)'}
                        </>
                      ) : (
                        'Chưa cắm (tùy chọn)'
                      )}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{p.description}</p>

                  {p.setupHint && (
                    <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 text-[11px] text-slate-600 flex items-start justify-between gap-2">
                      <span>{p.setupHint}</span>
                      <a
                        href={p.docsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-bold text-teal-700 hover:underline shrink-0"
                      >
                        Lấy key <ExternalLink className="w-3 h-3" aria-hidden />
                      </a>
                    </div>
                  )}

                  {/* Alternative Key Switcher (e.g. Serper vs Tavily, Gemini vs OpenAI) */}
                  {!isPair && p.envKeys.length > 1 && (
                    <div className="inline-flex rounded-xl bg-white border border-slate-200 p-0.5 text-[11px]">
                      {p.envKeys.map((k) => {
                        const slot = p.keyStatuses?.[k];
                        const shortName = k.split('_')[0];
                        const isSelected = activeTabKey === k;
                        return (
                          <button
                            key={k}
                            type="button"
                            onClick={() =>
                              setSelectedKeyByProvider((prev) => ({ ...prev, [p.id]: k }))
                            }
                            className={`px-3 py-1 rounded-lg font-semibold transition flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-teal-600 text-white shadow-2xs'
                                : 'text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            <span>{shortName}</span>
                            {slot?.configured && (
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  isSelected ? 'bg-emerald-200' : 'bg-emerald-500'
                                }`}
                                aria-label="Đã cấu hình"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Interactive Key Inputs (Admin) */}
                  {isAdmin && (
                    <div className="space-y-2.5 pt-1">
                      {keysToRender.map((keyName) => {
                        const slot = p.keyStatuses?.[keyName];
                        const label = p.keyLabels?.[keyName] || keyName;
                        const draft = draftValues[keyName] || '';
                        const revealed = !!revealedKeys[keyName];
                        const isSaving = busyKey === `save:${keyName}`;
                        const isTesting = busyKey === `test:${keyName}`;
                        const isDeleting = busyKey === `del:${keyName}`;

                        return (
                          <div key={keyName} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <label
                                htmlFor={`key-input-${keyName}`}
                                className="font-semibold text-slate-700 flex items-center gap-1.5"
                              >
                                <KeyRound className="w-3 h-3 text-teal-600 shrink-0" aria-hidden />
                                {label}
                              </label>
                              {slot?.configured && (
                                <span className="font-mono text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md">
                                  Đã lưu: {slot.maskedHint || '••••••••'}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                              <div className="relative flex-1 min-w-[180px]">
                                <input
                                  id={`key-input-${keyName}`}
                                  type={revealed ? 'text' : 'password'}
                                  autoComplete="off"
                                  spellCheck={false}
                                  placeholder={
                                    slot?.configured
                                      ? 'Dán key mới để thay thế...'
                                      : 'Dán API key vào đây...'
                                  }
                                  value={draft}
                                  onChange={(e) =>
                                    setDraftValues((prev) => ({
                                      ...prev,
                                      [keyName]: e.target.value,
                                    }))
                                  }
                                  className="w-full pl-3 pr-9 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600"
                                />
                                <button
                                  type="button"
                                  aria-label={revealed ? 'Ẩn key' : 'Hiện key'}
                                  onClick={() =>
                                    setRevealedKeys((prev) => ({
                                      ...prev,
                                      [keyName]: !prev[keyName],
                                    }))
                                  }
                                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                                >
                                  {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              </div>

                              <button
                                type="button"
                                disabled={isSaving || !draft.trim()}
                                onClick={() => handleSaveKey(p.id, keyName)}
                                className="crh-btn-primary px-3 py-2 text-xs shrink-0 disabled:opacity-50"
                              >
                                <Save className="w-3.5 h-3.5" aria-hidden />
                                {isSaving ? 'Đang lưu...' : 'Lưu key'}
                              </button>

                              {p.testable && (draft.trim() || slot?.configured) && (
                                <button
                                  type="button"
                                  disabled={isTesting}
                                  onClick={() => handleTestKey(p.id, keyName)}
                                  className="crh-btn-secondary px-2.5 py-2 text-xs shrink-0 disabled:opacity-50"
                                  title="Kiểm tra xem key có hoạt động không"
                                >
                                  <Zap className="w-3.5 h-3.5 text-teal-600" aria-hidden />
                                  {isTesting ? 'Đang thử...' : 'Kiểm tra'}
                                </button>
                              )}

                              {slot?.source === 'ui' && (
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => handleDeleteKey(p.id, keyName)}
                                  aria-label={`Gỡ ${label}`}
                                  title="Gỡ key đã lưu"
                                  className="p-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 transition shrink-0 disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {feedback && (
                    <div
                      role={feedback.tone === 'err' ? 'alert' : 'status'}
                      className={`p-2.5 rounded-xl text-xs font-medium flex items-start gap-2 ${
                        feedback.tone === 'ok'
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border border-rose-200 text-rose-800'
                      }`}
                    >
                      {feedback.tone === 'ok' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                      )}
                      <span>{feedback.text}</span>
                    </div>
                  )}
                </div>

                {/* Capability Pills */}
                <div className="pt-2.5 border-t border-slate-200/70 flex flex-wrap gap-1.5">
                  {p.capabilities.map((cap) => (
                    <span
                      key={cap}
                      className="px-2 py-0.5 rounded-md bg-white border border-slate-200/80 text-[10px] font-medium text-slate-600"
                    >
                      {cap}
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Ready-to-use CSV Presets for External Spy Tools */}
        <div className="p-4 rounded-xl bg-teal-50/50 border border-teal-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <div className="text-xs font-bold text-teal-900 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-teal-700" aria-hidden />
              Không cần API Key? Nhập thẳng file CSV từ {TOOL_IMPORT_PRESETS.length} định dạng tool Spy phổ biến
            </div>
            <div className="flex flex-wrap gap-1.5">
              {TOOL_IMPORT_PRESETS.map((preset) => (
                <span
                  key={preset.id}
                  className="px-2.5 py-1 rounded-lg bg-white border border-teal-200/80 text-[11px] font-semibold text-slate-800"
                >
                  {preset.name}
                </span>
              ))}
            </div>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('reports')}
              className="crh-btn-secondary px-3.5 py-2 text-xs shrink-0"
            >
              Mở trang Nhập CSV <ArrowRight className="w-3.5 h-3.5" aria-hidden />
            </button>
          )}
        </div>
      </section>

      {/* Workspace Access & Optional Own Shopify Store */}
      <WorkspaceAccessPanel workspaceId={workspaceId} isAdmin={isAdmin} />
      {isAdmin && <ShopifyConnectionPanel workspaceId={workspaceId} />}

      {/* Collapsible Technical Specs (Kept out of sight for non-technical users) */}
      <details className="group space-y-6">
        <summary className="crh-card cursor-pointer select-none px-5 py-3.5 text-xs sm:text-sm font-bold text-slate-800 hover:border-slate-300 transition-colors flex items-center justify-between">
          <span>Thông tin kỹ thuật nâng cao: ma trận nguồn dữ liệu &amp; môi trường máy chủ</span>
          <span className="font-mono text-[11px] text-teal-700">Mở rộng ▾</span>
        </summary>
        <div className="space-y-6 mt-6">
          <div className="crh-card overflow-hidden">
            <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Bảng Ma trận Năng lực Nguồn Dữ liệu ({CAPABILITY_MATRIX.length} Connectors)
              </h3>
              <span className="text-xs text-slate-500 font-mono">Phiên bản Audit chuẩn hóa</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/40">
                    <th className="p-3.5">Nguồn &amp; Connector</th>
                    <th className="p-3.5">Mục đích dữ liệu</th>
                    <th className="p-3.5">Phương thức truy cập &amp; Tần suất</th>
                    <th className="p-3.5">Quốc gia hỗ trợ (ISO)</th>
                    <th className="p-3.5">Phê duyệt &amp; Trạng thái</th>
                    <th className="p-3.5">Chế độ dữ liệu</th>
                    <th className="p-3.5">Phương án Fallback</th>
                    <th className="p-3.5">Tài liệu chính thức</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {CAPABILITY_MATRIX.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/60 transition">
                      <td className="p-3.5">
                        <div className="font-bold text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.source}</div>
                      </td>
                      <td className="p-3.5 text-slate-600 max-w-xs">{c.purpose}</td>
                      <td className="p-3.5">
                        <div className="font-medium text-slate-800">{c.accessMethod}</div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">{c.rateLimit}</div>
                      </td>
                      <td className="p-3.5 font-mono text-[11px] text-slate-700">
                        {c.countries.slice(0, 5).join(', ')}
                        {c.countries.length > 5 && ` (+${c.countries.length - 5})`}
                      </td>
                      <td className="p-3.5">
                        {getApprovalBadge(c.status)}
                        <div className="mt-1 text-[10px] text-slate-500">
                          {c.implementationStatus} · {c.connectionStatus}
                          <br />
                          {c.statusDetails}
                          <br />
                          Kiểm chứng: {c.lastVerifiedAt || 'Chưa có bằng chứng live'}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-700">
                          {DATA_MODE_LABELS[c.dataMode] || c.dataMode}
                        </span>
                      </td>
                      <td className="p-3.5 text-slate-600 text-[11px] max-w-xs">{c.fallbackMethod}</td>
                      <td className="p-3.5">
                        {c.documentationUrl ? (
                          <a
                            href={c.documentationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-teal-600 hover:text-teal-700 font-semibold flex items-center gap-1"
                          >
                            Docs <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Nội bộ / Spec</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide pb-2 border-b border-slate-100 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-teal-600" />
                Tích hợp AI &amp; Đạo đức Thu thập Dữ liệu
              </h3>
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                  <span className="font-bold text-slate-800 block">Hoạt động độc lập không bắt buộc API</span>
                  <p className="text-slate-600 leading-relaxed">
                    Mọi quy trình cốt lõi (Radar R/TR, Tính lợi nhuận 3 kịch bản, Chấm điểm cơ hội, Chrome Extension) đều chạy độc lập ngay cả khi chưa dán API key bên ngoài.
                  </p>
                </div>
              </div>
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide pb-2 border-b border-slate-100 flex items-center gap-2">
                <Server className="w-4 h-4 text-teal-600" />
                Thông tin Kỹ thuật Môi trường Runtime
              </h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-600">Kiến trúc Runtime:</span>
                  <span className="font-mono font-bold text-slate-900">Next.js · PostgreSQL · Redis</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-600">Lưu trữ API Key:</span>
                  <span className="font-mono font-bold text-emerald-700">AES-256-GCM (crh_connections)</span>
                </div>
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <span className="text-slate-600">Cổng Web UI:</span>
                  <span className="font-mono font-bold text-teal-700">
                    {typeof window !== 'undefined' ? window.location.origin : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}
