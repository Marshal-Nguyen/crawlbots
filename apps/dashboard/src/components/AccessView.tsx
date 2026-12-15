'use client';

import React, { useState } from 'react';
import { apiErrorMessage, SUPPORTED_MARKETS } from '@crh/shared';
import {
  ShieldCheck,
  Globe2,
  BarChart3,
  ArrowRight,
  Lock,
  Layers,
  Sparkles,
  Radar,
} from 'lucide-react';

export function LoginView() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const result = await res.json();
      if (!res.ok) throw new Error(apiErrorMessage(result.error));
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể đăng nhập.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-12 bg-[#F2F4F7] text-slate-900">
      {/* Left Brand Showcase Panel — Quiet Precision Bento Light Studio */}
      <section className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-10 xl:p-14 overflow-hidden bg-[#EBEEF3] border-r border-slate-200/90">
        {/* Subtle Editorial Radial Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full bg-coral-500/[0.07] blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 w-[380px] h-[380px] rounded-full bg-cerulean-500/[0.08] blur-3xl"
        />

        {/* Brand Lockup */}
        <div className="relative z-10 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200/90 shadow-crh-pill flex items-center justify-center">
            <svg viewBox="0 0 28 28" className="w-6 h-6 text-slate-900" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
              <circle cx="14" cy="14" r="10.5" />
              <ellipse cx="14" cy="14" rx="4.8" ry="10.5" />
              <line x1="3.5" y1="14" x2="24.5" y2="14" />
              <path d="M5.5 8.5C8.5 10 19.5 10 22.5 8.5" />
              <path d="M5.5 19.5C8.5 18 19.5 18 22.5 19.5" />
              <circle cx="20.5" cy="7.5" r="2.2" fill="#E24D2E" stroke="none" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.16em] text-slate-900 uppercase">
                COMMERCE RESEARCH HUB
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-coral-50 border border-coral-200/80 text-[10px] font-mono font-bold text-coral-600">
                <span className="w-1.5 h-1.5 rounded-full bg-coral-500" aria-hidden />
                v2.0
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Enterprise Competitor Intelligence &amp; Unified Crawler
            </p>
          </div>
        </div>

        {/* Editorial Headline & Bento Telemetry Showcase */}
        <div className="relative z-10 max-w-xl space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-slate-200/90 shadow-2xs text-[11px] font-semibold text-slate-700">
              <Radar className="w-3.5 h-3.5 text-coral-500" aria-hidden />
              US · UK · AU · EU Multi-Market Intelligence
            </div>
            <h2 className="text-3xl xl:text-4xl font-bold tracking-tight text-slate-900 leading-[1.16]">
              Giám sát giá đối thủ, săn ngách R/TR &amp; quyết định bằng dữ liệu thật.
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed max-w-lg">
              Thu thập danh mục Shopify, Sitemap đa nền tảng, chấm điểm cơ hội 6 tiêu chí và chạy kịch bản biên lợi nhuận 3 tầng trong một trạm điều hành duy nhất.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3.5">
            {[
              {
                icon: Globe2,
                title: 'Unified Crawler',
                desc: 'Shopify JSON, Sitemap .xml.gz & JS fallback',
                accent: 'bg-coral-50 border-coral-200/80 text-coral-600',
              },
              {
                icon: BarChart3,
                title: 'Unit Economics',
                desc: '3 kịch bản CPA / ROAS hòa vốn chính xác',
                accent: 'bg-cerulean-50 border-cerulean-200/80 text-cerulean-600',
              },
              {
                icon: ShieldCheck,
                title: 'Zero-Trust Ready',
                desc: 'RBAC theo workspace, SSRF pin IP & audit',
                accent: 'bg-emerald-50 border-emerald-200/80 text-emerald-700',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white border border-slate-200/80 p-4 shadow-crh-card"
                >
                  <div className={`w-8 h-8 rounded-xl border flex items-center justify-center mb-3 ${item.accent}`}>
                    <Icon className="w-4 h-4" aria-hidden />
                  </div>
                  <div className="text-xs font-bold text-slate-900">{item.title}</div>
                  <p className="mt-1 text-[11px] text-slate-500 leading-snug">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Caption */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-200/80 pt-5">
          <span>Bản quyền nội bộ doanh nghiệp · PostgreSQL &amp; Redis Telemetry</span>
          <span className="font-mono text-slate-600">RFC 9309 Compliant</span>
        </div>
      </section>

      {/* Right Auth Form Column */}
      <section className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-5 sm:p-10 bg-[#F2F4F7] relative overflow-hidden">
        <div className="relative w-full max-w-[420px] crh-view-enter">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex justify-center mb-6">
            <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-slate-200/90 shadow-crh-pill">
              <div className="w-9 h-9 rounded-xl bg-coral-50 border border-coral-200/80 flex items-center justify-center text-coral-600">
                <Radar className="w-5 h-5" aria-hidden />
              </div>
              <div>
                <p className="font-mono text-xs font-bold tracking-[0.14em] text-slate-900 uppercase">
                  COMMERCE RESEARCH HUB
                </p>
                <p className="text-[11px] text-slate-500">Competitor Intelligence</p>
              </div>
            </div>
          </div>

          <div className="rounded-[24px] border border-slate-200/80 bg-white p-8 sm:p-9 shadow-crh-pop">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-coral-50 border border-coral-200/80 text-[11px] font-semibold text-coral-700">
                <Lock className="w-3 h-3 text-coral-500" aria-hidden />
                Truy cập nội bộ
              </div>
              <span className="font-mono text-[10px] font-bold text-slate-400">CRH STUDIO</span>
            </div>

            <h1 className="mt-6 text-2xl font-bold tracking-tight text-slate-900">
              Đăng nhập
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Truy cập không gian nghiên cứu và crawl dữ liệu của công ty.
            </p>

            <form onSubmit={submit} className="mt-7 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="admin@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="crh-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Mật khẩu
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={256}
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="crh-input w-full px-3.5 py-2.5 text-sm"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"
                >
                  {error}
                </p>
              )}

              <button
                disabled={busy}
                className="crh-btn-primary w-full px-4 py-3 text-sm mt-2"
              >
                {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
                {!busy && <ArrowRight className="w-4 h-4" aria-hidden />}
              </button>
            </form>

            <div className="mt-7 pt-5 border-t border-slate-100 grid grid-cols-3 gap-2 text-[11px] text-slate-500">
              <div className="flex items-center gap-1.5">
                <Globe2 className="w-3.5 h-3.5 text-coral-500 shrink-0" aria-hidden />
                <span>Sitemap + JS</span>
              </div>
              <div className="flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-cerulean-600 shrink-0" aria-hidden />
                <span>So sánh giá</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden />
                <span>RBAC · SSRF</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

export function CreateWorkspaceView({ onCancel }: { onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [market, setMarket] = useState('US');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/workspaces', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          targetMarket: market,
          reportingCurrency:
            SUPPORTED_MARKETS.find((m) => m.code === market)?.defaultCurrency || 'USD',
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(result.error));
      window.location.href = `/?workspace=${encodeURIComponent(result.data.id)}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tạo workspace.');
    } finally {
      setBusy(false);
    }
  }

  const selectedMarketInfo = SUPPORTED_MARKETS.find((m) => m.code === market);

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#F2F4F7] p-5 relative overflow-hidden">
      <div className="w-full max-w-xl rounded-[24px] border border-slate-200/80 bg-white overflow-hidden shadow-crh-pop crh-view-enter">
        {/* Quiet Precision Bento Header */}
        <div className="relative px-8 py-6 bg-[#F8F9FB] border-b border-slate-200/80">
          <div aria-hidden className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-coral-500 via-amber-400 to-cerulean-400" />
          <div className="relative z-10 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" aria-hidden />
            </div>
            <div>
              <p className="font-mono text-[10px] font-bold tracking-[0.16em] text-coral-600 uppercase">
                COMMERCE RESEARCH HUB
              </p>
              <h1 className="text-xl font-bold tracking-tight text-slate-900 mt-0.5">
                Tạo không gian nghiên cứu
              </h1>
            </div>
          </div>
          <p className="relative z-10 mt-2.5 text-xs text-slate-500 max-w-md leading-relaxed">
            Chọn thị trường mục tiêu và đơn vị tiền tệ để bắt đầu săn ngách, theo dõi đối thủ và lọc sản phẩm Win / Trend.
          </p>
        </div>

        <form onSubmit={submit} className="p-8 space-y-5">
          <div>
            <label
              htmlFor="workspace-name"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Tên workspace
            </label>
            <input
              id="workspace-name"
              required
              maxLength={150}
              placeholder="Ví dụ: US Pet Accessories 2026"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="crh-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label
              htmlFor="workspace-market"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Thị trường
            </label>
            <select
              id="workspace-market"
              value={market}
              onChange={(e) => setMarket(e.target.value)}
              className="crh-select w-full px-3.5 py-2.5 text-sm"
            >
              {SUPPORTED_MARKETS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.flag} {m.code} · {m.defaultCurrency}
                </option>
              ))}
            </select>
            {selectedMarketInfo && (
              <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500">
                <Layers className="w-3.5 h-3.5 text-coral-500 shrink-0" aria-hidden />
                <span>
                  Tiền tệ báo cáo mặc định:{' '}
                  <strong className="font-mono text-slate-800">
                    {selectedMarketInfo.defaultCurrency}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="crh-btn-secondary px-4 py-2.5 text-sm"
              >
                Hủy
              </button>
            )}
            <button
              disabled={busy}
              className="crh-btn-primary px-5 py-2.5 text-sm"
            >
              <Sparkles className="w-4 h-4" aria-hidden />
              {busy ? 'Đang tạo…' : 'Tạo workspace'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
