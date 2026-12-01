'use client';

import React from 'react';
import { Workspace, getMarketInfo } from '@crh/shared';
import { Layers, Menu, X, Plus, LogOut, ChevronRight, Pencil } from 'lucide-react';

interface HeaderProps {
  userName: string;
  userRole: string;
  onLogout: () => void;
  onCreateWorkspace: () => void;
  onEditWorkspace?: () => void;
  isWorkspaceAdmin?: boolean;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onSelectWorkspace: (id: string) => void;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  sectionLabel?: string;
  tabLabel?: string;
  crawlProgress?: { active: number; total: number; succeeded: number };
  onOpenJobs?: () => void;
}

export function Header({
  userName,
  userRole,
  onLogout,
  onCreateWorkspace,
  onEditWorkspace,
  isWorkspaceAdmin = false,
  workspaces,
  activeWorkspaceId,
  onSelectWorkspace,
  mobileMenuOpen,
  onToggleMobileMenu,
  sectionLabel,
  tabLabel,
  crawlProgress,
  onOpenJobs,
}: HeaderProps) {
  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const marketInfo = currentWs ? getMarketInfo(currentWs.targetMarket) : null;

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur-xl border-b border-slate-200/85">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        {/* Left: Mobile Trigger + Brand (mobile) OR Breadcrumb Context (desktop) */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            className="lg:hidden p-2 rounded-xl text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Compact Brand for Mobile/Tablet (Desktop brand lives in Obsidian Sidebar) */}
          <div className="flex lg:hidden items-center gap-2 shrink-0">
            <img
              src="/images/brand-mark.png"
              alt="CRH"
              className="w-8 h-8 shrink-0 rounded-lg border border-slate-800/15 object-cover"
            />
            <span className="hidden sm:inline font-bold text-sm text-slate-900 tracking-tight">
              CRH
            </span>
          </div>

          {/* Desktop Active Breadcrumb */}
          <div className="hidden lg:flex items-center gap-2 text-xs min-w-0 shrink-0">
            <span className="font-semibold text-slate-400">CRH</span>
            {sectionLabel && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden />
                <span className="font-semibold text-slate-600 whitespace-nowrap">{sectionLabel}</span>
              </>
            )}
            {tabLabel && tabLabel !== sectionLabel && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" aria-hidden />
                <span className="font-bold text-slate-900 whitespace-nowrap">{tabLabel}</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Live Crawl Pill, Workspace Switcher, Market Pill, User Chip & Sign Out */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
          {crawlProgress && crawlProgress.active > 0 && onOpenJobs && (
            <button
              type="button"
              onClick={onOpenJobs}
              title="Xem tiến độ crawl trực tiếp"
              className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200/90 text-xs font-semibold text-teal-900 shrink-0 transition-colors"
            >
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-teal-500 crh-pulse-ring" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-600" />
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums">
                Đang crawl {(crawlProgress.total - crawlProgress.active).toLocaleString('en-US')}/{crawlProgress.total.toLocaleString('en-US')}
              </span>
            </button>
          )}
          {userRole !== 'viewer' && (
            <button
              type="button"
              onClick={onCreateWorkspace}
              aria-label="Tạo workspace mới"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100/90 border border-teal-200/80 text-xs font-semibold text-teal-800 shrink-0 transition-colors active:scale-[0.98]"
            >
              <Plus className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
              <span className="hidden sm:inline">Workspace</span>
            </button>
          )}

          <div className="flex items-center gap-1 sm:gap-1.5 bg-slate-50 hover:bg-slate-100/80 px-2 sm:px-2.5 py-1.5 rounded-xl border border-slate-200/90 transition-colors min-w-0 overflow-hidden max-w-[160px] sm:max-w-[260px]">
            <Layers className="w-3.5 h-3.5 text-teal-600 shrink-0" aria-hidden />
            <label
              htmlFor="workspace-switcher"
              className="text-[11px] text-slate-400 font-semibold hidden 2xl:inline shrink-0"
            >
              Workspace
            </label>
            <select
              id="workspace-switcher"
              aria-label="Chọn không gian nghiên cứu (Workspace)"
              value={activeWorkspaceId}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer min-w-0 flex-1 truncate"
            >
              {workspaces.map((w) => {
                const m = getMarketInfo(w.targetMarket);
                return (
                  <option key={w.id} value={w.id} className="bg-white text-slate-900">
                    {m ? m.flag : '🌐'} {w.name} ({w.targetMarket} · {w.reportingCurrency})
                  </option>
                );
              })}
            </select>
            {isWorkspaceAdmin && currentWs && onEditWorkspace && (
              <button
                type="button"
                onClick={onEditWorkspace}
                aria-label="Chỉnh sửa hoặc xóa workspace hiện tại"
                title="Chỉnh sửa / Xóa workspace"
                className="pl-2 pr-0.5 py-0.5 border-l border-slate-200 text-slate-500 hover:text-teal-700 shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
          </div>

          {currentWs && marketInfo && (
            <div className="hidden 2xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-mono shrink-0 shadow-xs">
              <span>{marketInfo.flag}</span>
              <span className="text-slate-200 font-semibold">{currentWs.targetMarket}</span>
              <span className="text-slate-600">·</span>
              <span className="text-teal-300 font-bold">{currentWs.reportingCurrency}</span>
            </div>
          )}

          <div className="hidden md:flex items-center gap-2.5 pl-2.5 border-l border-slate-200/90 shrink-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-obsidian-850 to-slate-800 border border-teal-500/30 flex items-center justify-center text-teal-300 text-[11px] font-bold font-mono shadow-xs">
              {userName.slice(0, 2).toUpperCase()}
            </div>
            <div className="text-left leading-tight hidden lg:block">
              <div className="text-xs font-bold text-slate-900">{userName}</div>
              <div className="text-[10px] text-teal-700 font-mono font-semibold uppercase tracking-wide">
                {userRole}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] sm:text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200/80 whitespace-nowrap shrink-0 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 hidden sm:inline" aria-hidden />
            Đăng xuất
          </button>
        </div>
      </div>
    </header>
  );
}
