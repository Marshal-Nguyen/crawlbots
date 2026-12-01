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
} from 'lucide-react';

interface CollectionSettings {
  enabled: boolean;
  envHosts: string[];
  managedHosts: string[];
  autoRecrawlHours: number;
  jsRenderFallbackEnabled?: boolean;
}

interface JobsViewProps {
  jobs: CollectionJob[];
  workspaceId: string;
  defaultMarket?: string;
  isAdmin: boolean;
  workerHealth?: { online: boolean; lastSeenAt: string | null } | null;
  onEnqueueJob: (job: any) => Promise<void>;
}

type StatusFilter = 'all' | 'active' | 'succeeded' | 'partial' | 'issues';

export function JobsView({
  jobs,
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
    let active = 0;
    let succeeded = 0;
    let partial = 0;
    let issues = 0;
    let retryableCount = 0;
    for (const j of jobs) {
      if ([JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any)) active++;
      else if (j.state === JobState.SUCCEEDED) succeeded++;
      else if (j.state === JobState.PARTIAL) {
        partial++;
        if (j.errorCode !== 'PAGE_LIMIT') retryableCount++;
      } else {
        issues++;
        if (j.state !== JobState.CANCELLED) retryableCount++;
      }
    }
    return { total: jobs.length, active, succeeded, partial, issues, retryableCount };
  }, [jobs]);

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
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap bg-teal-50 text-teal-800 border-teal-200/80">
          <span className="w-1.5 h-1.5 rounded-full bg-teal-500" aria-hidden />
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
      {/* Unified Crawl Engine Obsidian Header */}
      <div className="crh-obsidian-banner p-6 space-y-4">
        <img
          src="/images/cockpit-banner-bg.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-80 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14] via-[#070b14]/88 to-transparent"
        />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Trung tâm Crawl dữ liệu đối thủ
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-teal-500/20 border border-teal-400/30 text-[10px] font-mono font-bold text-teal-300 uppercase tracking-wider">
                Unified Engine
              </span>
            </div>
            <p className="text-xs text-slate-300/90 mt-1.5 max-w-2xl leading-relaxed">
              Thu thập giá, giá gốc, biến thể và ảnh từ Shopify JSON, Sitemap đa nền tảng (.xml / .xml.gz) và HTML có cấu trúc. Tôn trọng robots.txt &amp; giãn cách tự thích ứng.
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border shrink-0 backdrop-blur-sm ${
              collectorReady
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                : 'bg-amber-500/15 text-amber-200 border-amber-400/30'
            }`}
          >
            {collectorReady ? <ShieldCheck className="w-4 h-4 text-emerald-400" /> : <ShieldAlert className="w-4 h-4 text-amber-400" />}
            <span>
              {!settings ? 'Đang kiểm tra...' : !settings.enabled ? 'Collector đang tắt' : workerHealth?.online ? 'Collector sẵn sàng' : 'Worker chưa chạy'}
            </span>
          </div>
        </div>

        {/* Built-in Engine Capability Chips */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 pt-3.5 border-t border-white/10 text-[11px]">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-slate-200 font-medium">
            <Cpu className="w-3.5 h-3.5 text-teal-400" aria-hidden />
            Shopify JSON + Sitemap Đa nền tảng
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10 text-slate-200 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-teal-400" aria-hidden />
            robots.txt RFC 9309 · SSRF Pin IP · .xml.gz
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-medium ${
              settings?.jsRenderFallbackEnabled
                ? 'bg-teal-500/20 border-teal-400/30 text-teal-200'
                : 'bg-white/[0.04] border-white/10 text-slate-400'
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
          <div className="crh-card p-4 sm:p-5 space-y-2.5 border-teal-500/35">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <span className="relative flex h-2.5 w-2.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full rounded-full bg-teal-400 crh-pulse-ring" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-600" />
                </span>
                Đang crawl toàn bộ danh mục…
              </div>
              <div className="font-mono text-[11px] font-bold text-slate-700 tabular-nums">
                {processed.toLocaleString('en-US')} / {stats.total.toLocaleString('en-US')} job ({pct}%) ·{' '}
                <span className="text-emerald-700">{stats.succeeded.toLocaleString('en-US')} xong</span> ·{' '}
                <span className="text-sky-700">{stats.active.toLocaleString('en-US')} còn lại</span>
              </div>
            </div>
            <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-400 transition-[width] duration-300"
                style={{ width: `${Math.max(2, pct)}%` }}
              />
            </div>
          </div>
        );
      })()}

      {/* KPI Filter Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { key: 'all' as StatusFilter, label: 'Tổng số job', value: stats.total, icon: Layers, tone: 'text-slate-700 bg-slate-100' },
          { key: 'active' as StatusFilter, label: 'Đang chạy / Chờ', value: stats.active, icon: Clock, tone: 'text-sky-700 bg-sky-100' },
          { key: 'succeeded' as StatusFilter, label: 'Hoàn thành', value: stats.succeeded, icon: CheckCircle2, tone: 'text-emerald-700 bg-emerald-100' },
          { key: 'issues' as StatusFilter, label: 'Bị chặn / Lỗi', value: stats.issues, icon: AlertTriangle, tone: 'text-rose-700 bg-rose-100' },
        ].map((kpi) => {
          const Icon = kpi.icon;
          const active = statusFilter === kpi.key;
          return (
            <button
              key={kpi.key}
              type="button"
              onClick={() => setStatusFilter(kpi.key)}
              className={`text-left p-4 rounded-2xl border bg-white transition shadow-sm hover:shadow ${
                active ? 'border-teal-500 ring-2 ring-teal-500/15' : 'border-slate-200/90 hover:border-slate-300'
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
                      ? 'bg-teal-50 border-teal-500 text-teal-900'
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
                      ? 'bg-teal-50 border-teal-500 text-teal-900'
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
                className="w-full px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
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
                className="mt-1 w-full px-3 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 font-mono text-[11px]"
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
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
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
              className="w-full py-2.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition shadow-sm shadow-teal-600/20"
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
                <Globe2 className="w-4 h-4 text-teal-600" />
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-teal-50 border border-teal-200 font-mono text-[11px] text-teal-900"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500" aria-hidden />
                  {h}
                  {isAdmin && (
                    <button
                      type="button"
                      aria-label={`Bỏ ${h}`}
                      onClick={() => saveHosts(settings.managedHosts.filter((x) => x !== h))}
                      className="text-teal-700 hover:text-rose-600 transition"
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
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-xl font-mono text-[11px] focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600"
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
              <span className="font-mono text-teal-700 bg-teal-50 px-2 py-0.5 rounded-md border border-teal-100">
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
              Lịch sử crawl ({filteredJobs.length.toLocaleString('en-US')}/{jobs.length.toLocaleString('en-US')})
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
                  : `Chạy lại các job lỗi (${stats.retryableCount.toLocaleString('en-US')})`}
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
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500/30 w-44 sm:w-56"
              />
            </div>

            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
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
                  className={`px-2 py-1 rounded-md font-semibold transition ${
                    statusFilter === key ? 'bg-teal-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {bulkStatusMsg && (
          <div role="status" className="px-5 py-2.5 bg-teal-50 border-b border-teal-200 text-xs font-semibold text-teal-800">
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
              className="text-teal-700 font-semibold underline"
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
