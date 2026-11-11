'use client';

import React, { useState } from 'react';
import { CollectionJob, JobState } from '@crh/shared';
import {
  Activity,
  ShieldAlert,
  Play,
  RotateCw,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';

interface JobsViewProps {
  jobs: CollectionJob[];
  onEnqueueJob: (job: any) => Promise<void>;
}

export function JobsView({ jobs, onEnqueueJob }: JobsViewProps) {
  const [targetUrl, setTargetUrl] = useState('');
  const [kind, setKind] = useState<'product_scrape' | 'store_check' | 'price_refresh'>('product_scrape');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const parsed = new URL(targetUrl);
      await onEnqueueJob({
        targetUrl,
        domain: parsed.hostname,
        kind,
        market: 'US',
        state: JobState.QUEUED,
        priority: 1,
        attemptCount: 0,
        maxAttempts: 3,
      });
      setTargetUrl('');
    } catch (err: any) {
      setErrorMsg(err.message || 'URL không hợp lệ');
    } finally {
      setSubmitting(false);
    }
  };

  const getJobBadge = (state: string) => {
    switch (state) {
      case JobState.SUCCEEDED:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">● Hoàn thành</span>;
      case JobState.RUNNING:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 animate-pulse">● Đang chạy</span>;
      case JobState.BLOCKED:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">■ Bị chặn (Chuyển Extension)</span>;
      case JobState.RETRY_SCHEDULED:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800">↺ Chờ retry</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">Đang chờ</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200/90 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Hàng đợi Thu thập & Giám sát Nguồn (Collection Jobs & Circuit Breaker)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Quản lý tác vụ chạy nền, bảo vệ chống quá tải tên miền (Rate Limiter) và tự ngắt khi gặp tường lửa (Circuit Breaker)
          </p>
        </div>
      </div>

      {/* Grid: Add Job Form & Circuit Breaker Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form Add Job */}
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide pb-2 border-b border-slate-100">
            Khởi tạo Job thu thập mới
          </h3>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium text-slate-700">URL Mục tiêu (Public Web) *</label>
              <input
                type="url"
                required
                placeholder="https://example.com/products/item"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 font-mono text-[11px]"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Chỉ chấp nhận HTTP/HTTPS công khai. Chặn tự động địa chỉ nội bộ (SSRF).
              </span>
            </div>

            <div>
              <label className="block font-medium text-slate-700">Loại tác vụ (Job Kind)</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as any)}
                className="mt-1 w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500 bg-white"
              >
                <option value="product_scrape">Trích xuất sản phẩm & JSON-LD (Product Scrape)</option>
                <option value="store_check">Kiểm tra chữ ký Shopify store (Store Check)</option>
                <option value="price_refresh">Cập nhật snapshot giá mới (Price Refresh)</option>
              </select>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-[11px]">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg font-bold flex items-center justify-center gap-1.5 transition shadow-sm"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Đang kiểm tra an toàn...' : 'Đưa vào Hàng đợi'}
            </button>
          </form>
        </div>

        {/* Circuit Breaker Status */}
        <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wide">
              Trạng thái Circuit Breaker theo Tên miền
            </h3>
            <span className="text-xs text-slate-500">Tự động ngắt khi gặp 2 lần chặn liên tiếp</span>
          </div>

          <div className="space-y-3">
            {[
              {
                domain: 'carawayhome.com',
                state: 'CLOSED',
                failures: 0,
                lastSuccess: '10/11/2026 15:30:05',
                note: 'Hoạt động bình thường. Tỷ lệ thành công 100%.',
              },
              {
                domain: 'ridge.com',
                state: 'CLOSED',
                failures: 0,
                lastSuccess: '11/11/2026 08:00:08',
                note: 'Hoạt động bình thường.',
              },
              {
                domain: 'protected-anti-bot-store.example.com',
                state: 'OPEN (NGẮT DÒNG)',
                failures: 2,
                lastSuccess: 'Chưa có',
                note: 'Phát hiện Cloudflare Turnstile Challenge (HTTP 200). Đã tạm dừng hàng đợi, không bypass trái phép. Chuyển sang lưu qua Chrome Extension.',
              },
            ].map((d, i) => (
              <div
                key={i}
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                  d.state.includes('OPEN')
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-slate-900 font-mono">{d.domain}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        d.state.includes('OPEN')
                          ? 'bg-rose-200 text-rose-900'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {d.state}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-1">{d.note}</p>
                </div>

                <div className="text-[11px] text-slate-500 sm:text-right shrink-0">
                  <div>Lần thử lỗi liên tiếp: {d.failures}</div>
                  <div>Thành công gần nhất: {d.lastSuccess}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Jobs Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50/70 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
            Nhật ký Hàng đợi Tác vụ (Job History)
          </h3>
          <span className="text-xs text-slate-500 font-mono">{jobs.length} jobs</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 font-semibold bg-slate-50/40">
                <th className="p-3.5">ID Tác vụ</th>
                <th className="p-3.5">Loại (Kind)</th>
                <th className="p-3.5">Tên miền & Target URL</th>
                <th className="p-3.5">Trạng thái</th>
                <th className="p-3.5">Số lần thử</th>
                <th className="p-3.5">Ghi chú lỗi / Chi tiết</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.map((job) => (
                <tr key={job.id} className="hover:bg-slate-50/60 transition">
                  <td className="p-3.5 font-mono text-slate-500">{job.id.slice(0, 8)}...</td>
                  <td className="p-3.5 font-semibold text-slate-800">{job.kind}</td>
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900 font-mono">{job.domain}</div>
                    <div className="text-[11px] text-slate-500 truncate max-w-xs">{job.targetUrl}</div>
                  </td>
                  <td className="p-3.5">{getJobBadge(job.state)}</td>
                  <td className="p-3.5 font-mono">
                    {job.attemptCount} / {job.maxAttempts}
                  </td>
                  <td className="p-3.5 text-slate-600 max-w-sm">
                    {job.errorMessage ? (
                      <span className="text-rose-700 font-medium text-[11px]">{job.errorMessage}</span>
                    ) : (
                      <span className="text-slate-400">Không có lỗi</span>
                    )}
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

