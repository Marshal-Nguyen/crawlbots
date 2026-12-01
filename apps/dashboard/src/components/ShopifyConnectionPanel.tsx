'use client';

import React, { useState, useEffect } from 'react';
import { apiErrorMessage } from '@crh/shared';
import { ShoppingBag, RefreshCw, Unplug, Link2, CheckCircle2, AlertTriangle } from 'lucide-react';

export function ShopifyConnectionPanel({ workspaceId }: { workspaceId: string }) {
  const [shop, setShop] = useState('');
  const [connection, setConnection] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const response = await fetch(`/api/connections/shopify?workspaceId=${encodeURIComponent(workspaceId)}`);
    if (response.ok) setConnection((await response.json()).data);
  }

  useEffect(() => {
    setConnection(null);
    void load();
  }, [workspaceId]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setBusy(true);
    try {
      const response = await fetch('/api/connections/shopify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId, shop }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(result.error));
      window.location.href = result.data.authorizationUrl;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể kết nối.');
    } finally {
      setBusy(false);
    }
  }

  async function sync() {
    setMessage('');
    setBusy(true);
    try {
      const response = await fetch('/api/connections/shopify/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(result.error));
      setMessage(
        result.data.status === 'partial'
          ? 'Đã lưu một phần. Bấm Đồng bộ để tiếp tục từ trang kế tiếp.'
          : 'Đồng bộ hoàn tất. Tải lại dashboard để xem dữ liệu mới.'
      );
      await load();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không thể đồng bộ.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!window.confirm('Ngắt kết nối Shopify? Dữ liệu đã lưu được giữ nguyên.')) return;
    await fetch('/api/connections/shopify', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId }),
    });
    await load();
  }

  return (
    <section className="crh-card p-6 space-y-4">
      <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Shopify của công ty</h2>
            <p className="mt-0.5 text-xs text-slate-500 max-w-2xl">
              Đọc danh mục và đối soát đơn hàng/hoàn tiền từ store được cấp quyền. Chỉ đọc — không thay đổi sản phẩm hoặc tạo đơn hàng trên Shopify.
            </p>
          </div>
        </div>
        {connection?.account && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
            {connection.status}
          </span>
        )}
      </div>

      {connection?.account ? (
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
            <div>
              <span className="text-[11px] text-slate-500 block">Store đã kết nối</span>
              <span className="font-mono font-bold text-slate-900 mt-0.5 block">{connection.account}</span>
            </div>
            <div>
              <span className="text-[11px] text-slate-500 block">Thành công gần nhất</span>
              <span className="font-mono font-semibold text-slate-700 mt-0.5 block">
                {connection.last_success_at
                  ? new Date(connection.last_success_at).toLocaleString('vi-VN')
                  : 'Chưa có'}
              </span>
            </div>
          </div>

          {connection.error_code && (
            <p className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
              {connection.error_code}
            </p>
          )}

          <div className="flex flex-wrap gap-2.5">
            <button disabled={busy} onClick={sync} className="crh-btn-primary px-4 py-2 text-xs">
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden />
              {busy ? 'Đang đồng bộ…' : 'Đồng bộ'}
            </button>
            <button disabled={busy} onClick={disconnect} className="crh-btn-secondary px-4 py-2 text-xs">
              <Unplug className="w-3.5 h-3.5 text-slate-500" aria-hidden />
              Ngắt kết nối
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={connect} className="flex flex-col sm:flex-row sm:items-end gap-3">
          <label className="flex-1 text-xs font-semibold text-slate-700">
            Tên miền store
            <input
              aria-label="Tên miền Shopify"
              placeholder="store.myshopify.com"
              value={shop}
              onChange={(e) => setShop(e.target.value)}
              required
              className="crh-input mt-1.5 w-full font-mono text-xs"
            />
          </label>
          <button disabled={busy} className="crh-btn-primary px-4 py-2 text-xs shrink-0">
            <Link2 className="w-3.5 h-3.5" aria-hidden />
            Kết nối qua Shopify
          </button>
        </form>
      )}

      {message && (
        <p
          role="status"
          className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-700"
        >
          {message}
        </p>
      )}
    </section>
  );
}
