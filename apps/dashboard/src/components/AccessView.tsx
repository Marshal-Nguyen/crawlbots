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
    <main className="min-h-screen grid lg:grid-cols-12 bg-obsidian-950 text-slate-900">
      {/* Left Brand Showcase Panel with Bespoke Telemetry Artwork */}
      <section className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between p-10 xl:p-14 overflow-hidden bg-obsidian-900 border-r border-slate-800/70">
        <img
          src="/images/auth-hero-bg.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-90 select-none"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050811] via-[#050811]/55 to-[#050811]/30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#050811]/90 via-[#050811]/45 to-transparent"
        />

        {/* Brand Lockup */}
        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src="/images/brand-mark.png"
            alt="Commerce Research Hub"
            className="w-11 h-11 rounded-xl border border-teal-400/25 shadow-crh-glow object-cover"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-bold tracking-[0.18em] text-teal-300 uppercase">
                COMMERCE RESEARCH HUB
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-teal-500/15 border border-teal-400/25 text-[10px] font-mono font-semibold text-teal-300">
                <span className="w-1.5 h-1.5 rounded-full bg-teal-400" aria-hidden />
                v1.0
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Enterprise Competitor Intelligence &amp; Unified Crawler
            </p>
          </div>
        </div>

        {/* Editorial Headline & Telemetry Capabilities */}
        <div className="relative z-10 max-w-xl space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-medium text-teal-200 backdrop-blur-sm">
              <Radar className="w-3.5 h-3.5 text-teal-400" aria-hidden />
              US · UK · AU · EU Multi-Market Intelligence
            </div>
            <h2 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-white leading-[1.15]">
              Giám sát giá đối thủ, bóc tách Unit Economics &amp; ra quyết định bằng dữ liệu thật.
            </h2>
            <p className="text-sm text-slate-300/90 leading-relaxed max-w-lg">
              Thu thập danh mục Shopify, Sitemap đa nền tảng, chấm điểm cơ hội 6 tiêu chí và chạy kịch bản biên lợi nhuận 3 tầng trong một trạm điều hành duy nhất.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3.5">
            {[
              {
                icon: Globe2,
                title: 'Unified Crawler',
                desc: 'Shopify JSON, Sitemap .xml.gz & JS fallback',
              },
              {
                icon: BarChart3,
                title: 'Unit Economics',
                desc: '3 kịch bản CPA / ROAS hòa vốn chính xác',
              },
              {
                icon: ShieldCheck,
                title: 'Zero-Trust Ready',
                desc: 'RBAC theo workspace, SSRF pin IP & audit',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 backdrop-blur-md"
                >
                  <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-400/20 flex items-center justify-center text-teal-300 mb-3">
                    <Icon className="w-4 h-4" aria-hidden />
                  </div>
                  <div className="text-xs font-bold text-white">{item.title}</div>
                  <p className="mt-1 text-[11px] text-slate-400 leading-snug">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Caption */}
        <div className="relative z-10 flex items-center justify-between text-[11px] text-slate-500 border-t border-white/10 pt-5">
          <span>Bản quyền nội bộ doanh nghiệp · PostgreSQL &amp; Redis Telemetry</span>
          <span className="font-mono text-slate-400">RFC 9309 Compliant</span>
        </div>
      </section>

      {/* Right Auth Form Column */}
      <section className="lg:col-span-6 xl:col-span-5 flex items-center justify-center p-5 sm:p-10 bg-[#f4f6fa] relative overflow-hidden">
        <div
          aria-hidden="true"
          className="lg:hidden pointer-events-none absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-obsidian-900 to-transparent"
        />

        <div className="relative w-full max-w-[420px] crh-view-enter">
          {/* Mobile Brand Header */}
          <div className="lg:hidden flex justify-center mb-6">
            <div className="inline-flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-900/95 border border-slate-800 shadow-md">
              <img
                src="/images/brand-mark.png"
                alt="Commerce Research Hub"
                className="w-10 h-10 rounded-xl border border-teal-400/30 shadow-crh-glow object-cover"
              />
              <div>
                <p className="font-mono text-xs font-bold tracking-[0.16em] text-teal-300 uppercase">
                  COMMERCE RESEARCH HUB
                </p>
                <p className="text-[11px] text-slate-300">Competitor Intelligence</p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-slate-200/90 bg-white p-8 sm:p-9 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.18)]">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-100 text-[11px] font-semibold text-slate-600">
                <Lock className="w-3 h-3 text-teal-600" aria-hidden />
                Truy cập nội bộ
              </div>
              <img
                src="/images/brand-mark.png"
                alt=""
                aria-hidden="true"
                className="hidden lg:block w-8 h-8 rounded-lg object-cover border border-slate-200"
              />
            </div>

            <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900">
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
                  className="w-full rounded-xl border border-slate-300/90 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition-[background-color,border-color,box-shadow] duration-150"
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
                  className="w-full rounded-xl border border-slate-300/90 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition-[background-color,border-color,box-shadow] duration-150"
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
                <Globe2 className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
                <span>Sitemap + JS</span>
              </div>
              <div className="flex items-center gap-1.5">
                <BarChart3 className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
                <span>So sánh giá</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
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
    <main className="min-h-screen flex items-center justify-center bg-[#f3f5f9] p-5 relative overflow-hidden">
      <div className="w-full max-w-xl rounded-3xl border border-slate-200/90 bg-white overflow-hidden shadow-[0_24px_60px_-24px_rgba(15,23,42,0.16)] crh-view-enter">
        {/* Obsidian Visual Header */}
        <div className="relative px-8 py-7 bg-obsidian-900 text-white overflow-hidden border-b border-slate-800">
          <img
            src="/images/cockpit-banner-bg.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-80"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070b14] via-[#070b14]/80 to-transparent"
          />
          <div className="relative z-10 flex items-center gap-3">
            <img
              src="/images/brand-mark.png"
              alt="CRH"
              className="w-10 h-10 rounded-xl border border-teal-400/25 shadow-crh-glow object-cover"
            />
            <div>
              <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-teal-300 uppercase">
                COMMERCE RESEARCH HUB
              </p>
              <h1 className="text-xl font-extrabold tracking-tight text-white mt-0.5">
                Tạo không gian nghiên cứu
              </h1>
            </div>
          </div>
          <p className="relative z-10 mt-3 text-xs text-slate-300/90 max-w-md leading-relaxed">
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
              className="w-full rounded-xl border border-slate-300/90 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition-[background-color,border-color,box-shadow] duration-150"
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
              className="w-full rounded-xl border border-slate-300/90 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-600 transition-[border-color,box-shadow] duration-150"
            >
              {SUPPORTED_MARKETS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.flag} {m.code} · {m.defaultCurrency}
                </option>
              ))}
            </select>
            {selectedMarketInfo && (
              <div className="mt-2.5 flex items-center gap-2 text-[11px] text-slate-500">
                <Layers className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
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
