'use client';

import React, { useState } from 'react';
import { Store, ShopifyDetectionStatus, SUPPORTED_MARKETS, apiErrorMessage } from '@crh/shared';
import { Globe2, Zap, ArrowRight, CheckCircle2, AlertTriangle, Package, Store as StoreIcon } from 'lucide-react';

interface QuickCrawlBarProps {
  workspaceId: string;
  stores: Store[];
  defaultMarket?: string;
  defaultCurrency?: string;
  isAdmin?: boolean;
  onStoreCreated?: (store: Store) => void;
  onJobEnqueued?: (job: any) => void;
  onOpenJobs?: () => void;
  onOpenRadar?: () => void;
  variant?: 'dark' | 'light';
}

function deriveStoreName(hostname: string): string {
  const clean = hostname.replace(/^www\./i, '').split('.')[0] || hostname;
  return clean.length <= 4 ? clean.toUpperCase() : clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * 1-Click Crawl Bar: paste any store or product URL → auto-allowlists (if admin),
 * auto-registers the store if missing, and starts a full-catalog crawl immediately.
 */
export function QuickCrawlBar({
  workspaceId,
  stores,
  defaultMarket = 'US',
  defaultCurrency = 'USD',
  isAdmin = false,
  onStoreCreated,
  onJobEnqueued,
  onOpenJobs,
  onOpenRadar,
  variant = 'dark',
}: QuickCrawlBarProps) {
  const [rawUrl, setRawUrl] = useState('');
  const [mode, setMode] = useState<'store_check' | 'product_scrape'>('store_check');
  const [market, setMarket] = useState(defaultMarket);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const handleQuickCrawl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = rawUrl.trim();
    if (!trimmed) return;
    setBusy(true);
    setFeedback(null);

    try {
      const normalizedInput = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      let parsed: URL;
      try {
        parsed = new URL(normalizedInput);
      } catch {
        throw new Error('URL không hợp lệ. Ví dụ: https://example-store.com');
      }
      const host = parsed.hostname.toLowerCase();
      const bareHost = host.replace(/^www\./, '');
      const inferredMarket = host.endsWith('.vn') ? 'VN' : market;
      const inferredCurrency =
        SUPPORTED_MARKETS.find((m) => m.code === inferredMarket)?.defaultCurrency || defaultCurrency;

      // 1. Auto-allowlist host + www.host if user is admin and not yet allowed
      if (isAdmin) {
        const cfgRes = await fetch(
          `/api/system/collection?workspaceId=${encodeURIComponent(workspaceId)}`
        ).then((r) => r.json());
        if (cfgRes.success && cfgRes.data) {
          const allAllowed = new Set<string>([
            ...(cfgRes.data.envHosts || []),
            ...(cfgRes.data.managedHosts || []),
          ]);
          const toAdd = [bareHost, `www.${bareHost}`].filter((h) => !allAllowed.has(h));
          if (toAdd.length > 0) {
            await fetch('/api/system/collection', {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                workspaceId,
                hosts: [...(cfgRes.data.managedHosts || []), ...toAdd],
              }),
            });
          }
        }
      }

      // 2. Ensure Store exists for store_check
      let storeId: string | undefined;
      const existingStore = stores.find(
        (s) => s.domain.toLowerCase().replace(/^www\./, '') === bareHost
      );
      if (existingStore) {
        storeId = existingStore.id;
      } else if (mode === 'store_check') {
        const createStoreRes = await fetch('/api/stores', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId,
            name: deriveStoreName(host),
            domain: host,
            url: parsed.origin,
            currency: inferredCurrency,
            targetMarkets: [inferredMarket],
            shopifyStatus: ShopifyDetectionStatus.UNKNOWN,
            shopifyConfidence: 0,
            shopifyEvidence: ['Tự động tạo từ Quick Crawl'],
            tags: [inferredMarket],
            isArchived: false,
          }),
        }).then((r) => r.json());
        if (createStoreRes.success && createStoreRes.data) {
          storeId = createStoreRes.data.id;
          onStoreCreated?.(createStoreRes.data);
        }
      }

      // 3. Enqueue crawl job
      const targetUrl = mode === 'store_check' ? parsed.origin : parsed.href;
      const jobRes = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          targetUrl,
          kind: mode,
          market: inferredMarket,
          storeId,
        }),
      }).then((r) => r.json());

      if (!jobRes.success) {
        throw new Error(apiErrorMessage(jobRes.error));
      }

      onJobEnqueued?.(jobRes.data);
      setRawUrl('');
      setFeedback({
        tone: 'ok',
        text:
          mode === 'store_check'
            ? `Đã bắt đầu crawl store ${host}! Dữ liệu sản phẩm & bảng xếp hạng R/TR sẽ tự động cập nhật trong 10–30 giây.`
            : `Đã xếp hàng đợi crawl trang sản phẩm ${host}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'err',
        text: err instanceof Error ? err.message : 'Không thể bắt đầu crawl.',
      });
    } finally {
      setBusy(false);
    }
  };

  const isDark = variant === 'dark';

  return (
    <form onSubmit={handleQuickCrawl} className="space-y-2.5">
      <div
        className={`flex flex-col md:flex-row items-stretch md:items-center gap-2 p-2 rounded-2xl border ${
          isDark
            ? 'bg-white/[0.06] border-white/15 backdrop-blur-md'
            : 'bg-slate-50 border-slate-200/90'
        }`}
      >
        {/* Mode Switcher */}
        <div
          className={`inline-flex rounded-xl p-0.5 shrink-0 ${
            isDark ? 'bg-obsidian-950/70 border border-white/10' : 'bg-white border border-slate-200'
          }`}
        >
          <button
            type="button"
            onClick={() => setMode('store_check')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'store_check'
                ? 'bg-coral-500 text-white shadow-xs'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <StoreIcon className="w-3.5 h-3.5" aria-hidden />
            Toàn bộ Store
          </button>
          <button
            type="button"
            onClick={() => setMode('product_scrape')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              mode === 'product_scrape'
                ? 'bg-coral-500 text-white shadow-xs'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Package className="w-3.5 h-3.5" aria-hidden />
            1 Sản phẩm
          </button>
        </div>

        {/* URL Input */}
        <div className="relative flex-1 min-w-0">
          <Globe2
            className={`w-4 h-4 absolute left-3 top-2.5 ${isDark ? 'text-coral-300' : 'text-slate-400'}`}
            aria-hidden
          />
          <input
            type="text"
            aria-label="Dán URL website hoặc trang sản phẩm cần crawl"
            placeholder={
              mode === 'store_check'
                ? 'Dán link website đối thủ (vd: https://example-store.com) — tự cấp phép & crawl sản phẩm + R/TR...'
                : 'Dán link trang sản phẩm cụ thể...'
            }
            value={rawUrl}
            onChange={(e) => setRawUrl(e.target.value)}
            className={`w-full pl-9 pr-3 py-2 rounded-xl text-xs font-mono focus:outline-none ${
              isDark
                ? 'bg-transparent text-white placeholder:text-slate-400'
                : 'bg-white border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-coral-500'
            }`}
          />
        </div>

        {/* Market selector */}
        <select
          aria-label="Thị trường crawl"
          value={market}
          onChange={(e) => setMarket(e.target.value)}
          className={`px-2.5 py-2 rounded-xl text-xs font-semibold focus:outline-none shrink-0 ${
            isDark
              ? 'bg-obsidian-950/70 border border-white/10 text-slate-200'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          {SUPPORTED_MARKETS.map((m) => (
            <option key={m.code} value={m.code} className="bg-white text-slate-900">
              {m.flag} {m.code}
            </option>
          ))}
        </select>

        {/* 1-Click Launch CTA */}
        <button
          type="submit"
          disabled={busy || !rawUrl.trim()}
          className="crh-btn-primary px-4 py-2 text-xs shrink-0"
        >
          <Zap className="w-3.5 h-3.5" aria-hidden />
          {busy ? 'Đang khởi chạy...' : 'Crawl ngay'}
        </button>
      </div>

      {feedback && (
        <div
          role={feedback.tone === 'err' ? 'alert' : 'status'}
          className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl text-xs font-medium ${
            feedback.tone === 'ok'
              ? isDark
                ? 'bg-emerald-500/15 border border-emerald-400/30 text-emerald-200'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : isDark
                ? 'bg-rose-500/15 border border-rose-400/30 text-rose-200'
                : 'bg-rose-50 border border-rose-200 text-rose-700'
          }`}
        >
          <span className="inline-flex items-center gap-1.5">
            {feedback.tone === 'ok' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            {feedback.text}
          </span>
          {feedback.tone === 'ok' && (onOpenRadar || onOpenJobs) && (
            <div className="inline-flex items-center gap-3 shrink-0">
              {onOpenRadar && (
                <button
                  type="button"
                  onClick={onOpenRadar}
                  className="inline-flex items-center gap-1 font-bold underline shrink-0"
                >
                  Mở Radar Ngách <ArrowRight className="w-3 h-3" />
                </button>
              )}
              {onOpenJobs && (
                <button
                  type="button"
                  onClick={onOpenJobs}
                  className="inline-flex items-center gap-1 font-semibold opacity-90 hover:opacity-100 underline shrink-0"
                >
                  Xem tiến độ <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
