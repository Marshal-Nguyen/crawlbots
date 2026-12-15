'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CollectionJob,
  JobState,
  JOB_STATE_LABELS,
  JOB_KIND_LABELS,
  JOB_ERROR_LABELS,
  SUPPORTED_MARKETS,
  apiErrorMessage,
} from '@crh/shared';
import {
  Plus,
  ShieldCheck,
  ShieldAlert,
  Globe2,
  X,
  Search,
  RotateCcw,
  Cpu,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Layers,
  Store,
  Package,
  CircleDashed,
} from 'lucide-react';
import { jobTotalsFromList, summarizeJobTotals, type JobTotals } from '../lib/job-totals';

interface CollectionSettings {
  enabled: boolean;
  envHosts: string[];
  managedHosts: string[];
  autoRecrawlHours: number;
  jsRenderFallbackEnabled?: boolean;
}

interface JobsViewProps {
  /** Active jobs plus the most recent finished ones. */
  jobs: CollectionJob[];
  /** Counts over the whole history; every number on this screen comes from here. */
  jobTotals?: JobTotals;
  workspaceId: string;
  defaultMarket?: string;
  isAdmin: boolean;
  workerHealth?: { online: boolean; lastSeenAt: string | null } | null;
  onEnqueueJob: (job: any) => Promise<void>;
}

type StatusFilter = 'all' | 'active' | 'succeeded' | 'partial' | 'issues';

export function JobsView({
  jobs,
  jobTotals,
  workspaceId,
  defaultMarket = 'US',
  isAdmin,
  onEnqueueJob,
  workerHealth,
}: JobsViewProps) {
  const [targetUrl, setTargetUrl] = useState('');
  const [kind, setKind] = useState<'product_scrape' | 'store_check'>('product_scrape');
  const [market, setMarket] = useState(defaultMarket);
  const [submitting, setSubmitting] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [settings, setSettings] = useState<CollectionSettings | null>(null);
  const [newHost, setNewHost] = useState('');
  const [hostError, setHostError] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [visibleJobsCount, setVisibleJobsCount] = useState(50);
  const [retryingAll, setRetryingAll] = useState(false);
  const [bulkStatusMsg, setBulkStatusMsg] = useState('');

  useEffect(() => {
    if (!workspaceId) return;
    fetch(`/api/system/collection?workspaceId=${encodeURIComponent(workspaceId)}`)
      .then((r) => r.json())
      .then((res) => {
        if (res.success) setSettings(res.data);
      })
      .catch(() => setSettings(null));
  }, [workspaceId]);

  const allowed = useMemo(
    () => (settings ? Array.from(new Set([...settings.envHosts, ...settings.managedHosts])) : []),
    [settings]
  );

  // Instant allowlist feedback as user types/pastes a URL
  const parsedInputHost = useMemo(() => {
    if (!targetUrl.trim()) return null;
    try {
      return new URL(targetUrl.trim()).hostname.toLowerCase();
    } catch {
      return null;
    }
  }, [targetUrl]);
  const inputHostAllowed = parsedInputHost ? allowed.includes(parsedInputHost) : null;

  const stats = useMemo(() => {
    const t = summarizeJobTotals(jobTotals ?? jobTotalsFromList(jobs));
    return { total: t.total, active: t.active, succeeded: t.succeeded, partial: t.partial, issues: t.issues, retryableCount: t.retryable };
  }, [jobs, jobTotals]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...jobs]
      .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
      .filter((job) => {
        if (statusFilter === 'active' && ![JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(job.state as any)) return false;
        if (statusFilter === 'succeeded' && job.state !== JobState.SUCCEEDED) return false;
        if (statusFilter === 'partial' && job.state !== JobState.PARTIAL) return false;
        if (statusFilter === 'issues' && ![JobState.BLOCKED, JobState.FAILED, JobState.CANCELLED].includes(job.state as any)) return false;
        if (q && !job.domain.toLowerCase().includes(q) && !job.targetUrl.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [jobs, statusFilter, searchQuery]);

  const saveHosts = async (hosts: string[]) => {
    setHostError('');
    const res = await fetch('/api/system/collection', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId, hosts }),
    }).then((r) => r.json());
    if (!res.success) {
      setHostError(apiErrorMessage(res.error));
      return false;
    }
    setSettings(res.data);
    return true;
  };

  const addHost = async (e: React.FormEvent) => {
    e.preventDefault();
    const host = newHost.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!host || !settings) return;
    if (await saveHosts([...settings.managedHosts, host])) setNewHost('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const parsed = new URL(targetUrl);
      await onEnqueueJob({
        targetUrl: kind === 'store_check' ? parsed.origin : targetUrl,
        domain: parsed.hostname,
        kind,
        market,
      });
      setTargetUrl('');
    } catch (err: any) {
      setErrorMsg(err.message || 'URL không hợp lệ hoặc bị từ chối.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRerunJob = async (job: CollectionJob) => {
    setRetryingId(job.id);
    setErrorMsg('');
    try {
      await onEnqueueJob({
        targetUrl: job.targetUrl,
        domain: job.domain,
        kind: job.kind === 'ad_check' ? 'product_scrape' : job.kind,
        market: job.market || defaultMarket,
        productId: job.productId,
        storeId: job.storeId,
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể chạy lại job này.');
    } finally {
      setRetryingId(null);
    }
  };

  const handleRetryAllIncomplete = async () => {
    setRetryingAll(true);
    setErrorMsg('');
    setBulkStatusMsg('');
    try {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, action: 'retry_incomplete' }),
      }).then((r) => r.json());
      if (!res.success) {
        setErrorMsg(apiErrorMessage(res.error));
      } else {
        setBulkStatusMsg(`Đã xếp lại ${res.data?.requeued ?? 0} job vào hàng đợi để crawl lại.`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Không thể chạy lại hàng loạt.');
    } finally {
      setRetryingAll(false);
    }
  };

  const getJobBadge = (state: string, errorCode?: string | null) => {
    if (state === JobState.PARTIAL && errorCode === 'PAGE_LIMIT') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap bg-cerulean-50 text-cerulean-700 border-cerulean-200/80">
          <span className="w-1.5 h-1.5 rounded-full bg-cerulean-500" aria-hidden />
          Đã lấy đủ mẫu
        </span>
      );
    }
    const label = JOB_STATE_LABELS[state] || state;
    const tone: Record<string, { badge: string; dot: string }> = {
      [JobState.SUCCEEDED]: { badge: 'bg-emerald-50 text-emerald-800 border-emerald-200/80', dot: 'bg-emerald-500' },
      [JobState.PARTIAL]: { badge: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
      [JobState.RUNNING]: { badge: 'bg-sky-50 text-sky-800 border-sky-200/80', dot: 'bg-sky-500 animate-ping' },
      [JobState.BLOCKED]: { badge: 'bg-rose-50 text-rose-800 border-rose-200/80', dot: 'bg-rose-500' },
      [JobState.RETRY_SCHEDULED]: { badge: 'bg-amber-50 text-amber-800 border-amber-200/80', dot: 'bg-amber-500' },
      [JobState.FAILED]: { badge: 'bg-rose-50 text-rose-800 border-rose-200/80', dot: 'bg-rose-500' },
    };
    const style = tone[state] || { badge: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400' };
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap ${style.badge}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${style.dot}`} aria-hidden />
        {label}
      </span>
    );
  };

  const collectorReady = settings?.enabled && workerHealth?.online;

  return (
    <div className="space-y-6">
      {/* Unified Crawl Engine Quiet Bento Header */}
      <div className="crh-banner p-5 sm:p-6 space-y-4">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                Trung tâm Crawl dữ liệu đối thủ
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-coral-50 border border-coral-200/80 text-[10px] font-mono font-bold text-coral-600 uppercase tracking-wider">
                Unified Engine
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1.5 max-w-2xl leading-relaxed">
              Thu thập giá, giá gốc, biến thể và ảnh từ Shopify JSON, Sitemap đa nền tảng (.xml / .xml.gz) và HTML có cấu trúc. Tôn trọng robots.txt &amp; giãn cách tự thích ứng.
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-semibold border shrink-0 ${
              collectorReady
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                : 'bg-amber-50 text-amber-800 border-amber-200/80'
            }`}
          >
            {collectorReady ? <ShieldCheck className="w-4 h-4 text-emerald-600" /> : <ShieldAlert className="w-4 h-4 text-amber-600" />}
            <span>
              {!settings ? 'Đang kiểm tra...' : !settings.enabled ? 'Collector đang tắt' : workerHealth?.online ? 'Collector sẵn sàng' : 'Worker chưa chạy'}
            </span>
          </div>
        </div>

        {/* Built-in Engine Capability Chips */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 pt-3.5 border-t border-slate-200/70 text-[11px]">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700 font-medium">
            <Cpu className="w-3.5 h-3.5 text-coral-500" aria-hidden />
            Shopify JSON + Sitemap Đa nền tảng
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/80 text-slate-700 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" aria-hidden />
            robots.txt RFC 9309 · SSRF Pin IP · .xml.gz
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium ${
              settings?.jsRenderFallbackEnabled
                ? 'bg-cerulean-50 border-cerulean-200 text-cerulean-700'
                : 'bg-slate-50 border-slate-200/80 text-slate-500'
            }`}
          >
            Playwright JS Fallback: {settings?.jsRenderFallbackEnabled ? 'Đang bật (Nội bộ)' : 'Tắt (HTML nhanh)'}
          </span>
        </div>
      </div>

      {settings && !settings.enabled && (
        <div role="status" className="p-4 rounded-xl border border-amber-200 bg-amber-50/90 text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden />
          <div>
            Thu thập tự động đang tắt trên máy chủ, nên chưa thể tạo job. Quản trị hệ thống bật bằng{' '}
            <code className="font-mono font-semibold bg-amber-100 px-1 py-0.5 rounded">CRH_COLLECTION_ENABLED=true</code> trong cấu hình rồi khởi động lại.
          </div>
        </div>
      )}

      {/* Live Full-Store Crawl Progress Strip */}
      {stats.active > 0 && stats.total > 0 && (() => {
        const processed = stats.total - stats.active;
        const pct = Math.min(100, Math.round((processed / stats.total) * 100));
        return (
          <div className="crh-card p-4 sm:p-5 space-y-2.5 border-coral-300/80">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <span className="relative flex h-2.5 w-2.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full rounded-full bg-coral-400 crh-pulse-ring" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-coral-500" />
                </span>
                Đang crawl toàn bộ danh mục…
              </div>
              <div className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                {processed.toLocaleString('en-US')} / {stats.total.toLocaleString('en-US')} job ({pct}%) ·{' '}
                <span className="text-emerald-700">{stats.succeeded.toLocaleString('en-US')} xong</span> ·{' '}
                <span className="text-cerulean-600">{stats.active.toLocaleString('en-US')} còn lại</span>
              </div>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-coral-500 to-amber-400 transition-[width] duration-300"
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* KPI Filter Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { key: 'all' as StatusFilter, label: 'Tổng số job', value: stats.total, icon: Layers, tone: 'text-slate-700 bg-slate-100' },
          { key: 'active' as StatusFilter, label: 'Đang chạy / Chờ', value: stats.active, icon: Clock, tone: 'text-sky-700 bg-sky-100' },
          { key: 'succeeded' as StatusFilter, label: 'Hoàn thành', value: stats.succeeded, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-100' },
          { key: 'partial' as StatusFilter, label: 'Một phần', value: stats.partial, icon: CircleDashed, tone: 'text-amber-700 bg-amber-100' },
          { key: 'issues' as StatusFilter, label: 'Bị chặn / Lỗi', value: stats.issues, icon: AlertTriangle, tone: 'text-rose-700 bg-rose-100' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          const active = statusFilter === kpi.key;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => setStatusFilter(kpi.key)}
              className={`crh-card-interactive text-left p-4 transition ${
                active ? 'border-coral-500 ring-2 ring-coral-500/15' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">{kpi.label}</span>
                <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${kpi.tone}`}>
                  <Icon className="w-3.5 h-3.5" aria-hidden />
                </span>
              </div>
              <div className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">{kpi.value}</div>
            </button>
          );
        })}
      </div>

      {/* Action Row: Create Job + Allowed Hosts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white p-6 rounded-2xl border border-slate-200/90 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">Tạo job crawl mới</h3>
            <span className="text-[11px] text-slate-400">Hàng đợi tự giãn cách</span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div>
              <label htmlFor="job-kind-select" className="block font-semibold text-slate-700 mb-1.5">
                Cần crawl gì?
              </label>
              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => setKind('product_scrape')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                    kind === 'product_scrape'
                      ? 'bg-coral-50 border-coral-400 text-coral-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" aria-hidden /> 1 Sản phẩm
                </button>
                <button
                  type="button"
                  onClick={() => setKind('store_check')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl border text-xs font-semibold transition ${
                    kind === 'store_check'
                      ? 'bg-coral-50 border-coral-400 text-coral-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" aria-hidden /> Toàn bộ Store
                </button>
              </div>
              <select
                id="job-kind-select"
                value={kind}
                onChange={(e) => setKind(e.target.value as any)}
                className="crh-select w-full px-3 py-2"
              >
                <option value="product_scrape">Một trang sản phẩm (mọi nền tảng)</option>
                <option value="store_check">Toàn bộ sản phẩm của store (Shopify / Sitemap)</option>
              </select>
            </div>

            <div>
              <label htmlFor="job-target-url" className="block font-semibold text-slate-700">
                {kind === 'store_check' ? 'Địa chỉ store *' : 'URL trang sản phẩm *'}
              </label>
              <input
                id="job-target-url"
                type="url"
                required
                placeholder={kind === 'store_check' ? 'https://store-doi-thu.com' : 'https://store-doi-thu.com/products/ten-san-pham'}
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="mt-1 crh-input w-full px-3 py-2.5 font-mono text-[11px]"
              />
              {parsedInputHost && (
                <div className={`mt-1.5 text-[11px] flex items-center gap-1.5 ${inputHostAllowed ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {inputHostAllowed ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span>
                        Tên miền <code className="font-mono font-semibold">{parsedInputHost}</code> đã nằm trong danh sách cho phép.
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span>
                        Tên miền <code className="font-mono font-semibold">{parsedInputHost}</code> chưa được duyệt bên phải.
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div>
              <label htmlFor="job-market-select" className="block font-semibold text-slate-700">
                Thị trường lưu vào
              </label>
              <select
                id="job-market-select"
                value={market}
                onChange={(e) => setMarket(e.target.value)}
                className="mt-1 crh-select w-full px-3 py-2"
              >
                {SUPPORTED_MARKETS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.flag} {m.code}
                  </option>
                ))}
              </select>
            </div>

            {errorMsg && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-medium">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || settings?.enabled === false}
              className="crh-btn-primary w-full py-2.5 text-xs"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Đang kiểm tra...' : 'Bắt đầu crawl'}
            </button>
          </form>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200/90 bg-white p-6 text-xs text-slate-600 flex flex-col justify-between shadow-sm space-y-4">
          <div className="space-y-3.5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-coral-500" />
                Tên miền được phép crawl ({allowed.length})
              </h3>
              <span className="text-[11px] font-mono text-slate-400">Allowlist chặt</span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Chỉ crawl các tên miền công ty đã xác nhận được phép thu thập. Ghi chính xác hostname (<code className="font-mono text-slate-700">store.com</code> và{' '}
              <code className="font-mono text-slate-700">www.store.com</code> là hai tên miền tách biệt).
            </p>

            <div className="flex flex-wrap gap-2 min-h-[2.25rem] p-3 rounded-xl bg-slate-50/80 border border-slate-200/70">
              {allowed.length === 0 && <span className="text-slate-400 text-[11px]">Chưa có tên miền nào được cấp phép.</span>}
              {settings?.envHosts.map((h) => (
                <span
                  key={`env-${h}`}
                  title="Cấu hình từ biến môi trường máy chủ"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-slate-700 shadow-2xs"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-400" aria-hidden />
                  {h}
                </span>
              ))}
              {settings?.managedHosts.map((h) => (
                <span
                  key={h}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cerulean-50 border border-cerulean-200 font-mono text-[11px] text-cerulean-800"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-cerulean-500" aria-hidden />
                  {h}
                  {isAdmin && (
                    <button
                      type="button"
                      aria-label={`Bỏ ${h}`}
                      onClick={() => saveHosts(settings.managedHosts.filter((x) => x !== h))}
                      className="text-cerulean-600 hover:text-rose-600 transition"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>

            {isAdmin ? (
              <form onSubmit={addHost} className="flex gap-2">
                <label htmlFor="allow-host" className="sr-only">
                  Thêm tên miền
                </label>
                <input
                  id="allow-host"
                  value={newHost}
                  onChange={(e) => setNewHost(e.target.value)}
                  placeholder="store-doi-thu.com"
                  className="crh-input flex-1 px-3 py-2 font-mono text-[11px]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold transition shadow-sm"
                >
                  Cho phép
                </button>
              </form>
            ) : (
              <p className="text-slate-400 text-[11px]">Cần thêm tên miền mới? Liên hệ quản trị viên hệ thống.</p>
            )}
            {hostError && (
              <p role="alert" className="text-rose-700 font-medium">
                {hostError}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${workerHealth?.online ? 'bg-emerald-500' : 'bg-amber-400'}`} aria-hidden />
              Worker: <strong className="text-slate-700">{workerHealth?.online ? 'đang chạy' : 'chưa chạy'}</strong> · liên lạc gần nhất{' '}
              {workerHealth?.lastSeenAt ? new Date(workerHealth.lastSeenAt).toLocaleString('vi-VN') : '—'}
            </span>
            {settings && settings.autoRecrawlHours > 0 && (
              <span className="font-mono text-cerulean-700 bg-cerulean-50 px-2 py-0.5 rounded-md border border-cerulean-200/70">
                Tự crawl lại: mỗi {settings.autoRecrawlHours}h
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Job History Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:px-5 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
              Lịch sử crawl ({filteredJobs.length.toLocaleString('en-US')}/{stats.total.toLocaleString('en-US')})
            </h3>
            <span className="text-[11px] text-slate-500 hidden md:inline">· Lỗi không bao giờ xóa giá cũ</span>
            {stats.retryableCount > 0 && settings?.enabled !== false && (
              <button
                type="button"
                disabled={retryingAll}
                onClick={handleRetryAllIncomplete}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-semibold text-amber-900 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className={`w-3 h-3 ${retryingAll ? 'animate-spin' : ''}`} aria-hidden />
                {retryingAll
                  ? 'Đang xếp lại...'
                  : `Chạy lại job lỗi / một phần (${stats.retryableCount.toLocaleString('en-US')})`}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" aria-hidden />
              <input
                type="text"
                aria-label="Lọc lịch sử crawl theo domain hoặc URL"
                placeholder="Tìm domain / URL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="crh-input pl-8 pr-3 py-1.5 text-xs w-44 sm:w-56"
              />
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-0.5 text-[11px]">
              {(
                [
                  ['all', 'Tất cả'],
                  ['active', 'Đang chạy'],
                  ['succeeded', 'Xong'],
                  ['partial', 'Một phần'],
                  ['issues', 'Lỗi'],
                ] as Array<[StatusFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setStatusFilter(key);
                    setVisibleJobsCount(50);
                  }}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                    statusFilter === key ? 'bg-white text-slate-900 shadow-crh-pill' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {bulkStatusMsg && (
          <div role="status" className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-xs font-semibold text-emerald-800">
            {bulkStatusMsg}
          </div>
        )}

        {jobs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Globe2 className="w-7 h-7 mx-auto text-slate-300" aria-hidden />
            <p className="text-xs font-semibold text-slate-700">Chưa có job crawl nào</p>
            <p className="text-xs text-slate-500">Thêm tên miền được phép rồi tạo job crawl sản phẩm hoặc toàn bộ store đầu tiên.</p>
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Không có job nào khớp bộ lọc hiện tại.{' '}
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="text-coral-600 font-semibold underline"
            >
              Xem tất cả
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/50">
                  <th className="px-3 py-3 whitespace-nowrap">Loại</th>
                  <th className="px-3 py-3">Nguồn</th>
                  <th className="px-3 py-3 whitespace-nowrap">Trạng thái</th>
                  <th className="px-3 py-3 whitespace-nowrap">Lần chạy</th>
                  <th className="px-3 py-3">Kết quả</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredJobs.slice(0, visibleJobsCount).map((job) => {
                  const isPending = [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(job.state as any);
                  return (
                    <tr key={job.id} className="hover:bg-slate-50/80 transition align-top">
                      <td className="px-3 py-3 font-semibold text-slate-800 whitespace-nowrap">
                        {JOB_KIND_LABELS[job.kind] || job.kind}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-bold text-slate-900 font-mono">{job.domain}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[220px] xl:max-w-xs" title={job.targetUrl}>
                          {job.targetUrl}
                        </div>
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">{getJobBadge(job.state, job.errorCode)}</td>
                      <td className="px-3 py-3 text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {job.lastAttemptedAt ? new Date(job.lastAttemptedAt).toLocaleString('vi-VN') : 'Chưa chạy'}
                        <div className="font-mono text-slate-400">
                          lần {job.attemptCount}/{job.maxAttempts}
                        </div>
                        {job.state === JobState.RETRY_SCHEDULED && job.runAfter && (
                          <div className="text-amber-700">thử lại lúc {new Date(job.runAfter).toLocaleTimeString('vi-VN')}</div>
                        )}
                      </td>
                      <td className="px-3 py-3 min-w-[200px] max-w-sm text-[11px] leading-snug">
                        {job.resultSummary && <div className="text-emerald-800 font-medium">{job.resultSummary}</div>}
                        {job.errorCode && (
                          <div
                            className={
                              job.errorCode === 'PAGE_LIMIT'
                                ? 'text-slate-500 mt-0.5'
                                : job.state === JobState.PARTIAL
                                  ? 'text-amber-800'
                                  : 'text-rose-700'
                            }
                          >
                            {job.errorCode === 'PAGE_LIMIT' ? (
                              <>
                                <strong className="text-slate-700">{JOB_ERROR_LABELS.PAGE_LIMIT}.</strong>{' '}
                                {(job.errorMessage || '').replace(/\s*Tăng CRH_STORE_CRAWL_MAX_PAGES nếu cần\.?/g, '')}
                              </>
                            ) : (
                              <>
                                <strong>{JOB_ERROR_LABELS[job.errorCode] || JOB_ERROR_LABELS[job.errorCategory || ''] || job.errorCode}.</strong>{' '}
                                {job.errorMessage}
                              </>
                            )}
                          </div>
                        )}
                        {!job.resultSummary && !job.errorCode && (
                          <span className="text-slate-500">
                            {job.state === JobState.QUEUED
                              ? workerHealth?.online
                                ? 'Đang chờ đến lượt (giãn cách theo tên miền).'
                                : 'Đang chờ worker khởi động.'
                              : job.state === JobState.RUNNING
                                ? 'Đang crawl...'
                                : '—'}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {!isPending && settings?.enabled !== false && job.kind !== 'ad_check' && (
                          <button
                            type="button"
                            disabled={retryingId === job.id}
                            onClick={() => handleRerunJob(job)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 disabled:opacity-50 transition"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden />
                            {retryingId === job.id ? 'Đang xếp...' : 'Chạy lại'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filteredJobs.length > visibleJobsCount && (
              <div className="p-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-center gap-3">
                <span className="text-[11px] font-mono text-slate-500">
                  Đang hiển thị {visibleJobsCount.toLocaleString('en-US')} / {filteredJobs.length.toLocaleString('en-US')} job
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleJobsCount((n) => n + 100)}
                  className="crh-btn-secondary px-3.5 py-1.5 text-xs"
                >
                  Hiện thêm (+100 job)
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
