'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ad,
  CollectionJob,
  JobState,
  NicheDefinition,
  Product,
  Store,
  Workspace,
  getMarketInfo,
} from '@crh/shared';
import {
  Bell,
  ChevronRight,
  Flame,
  HelpCircle,
  Layers,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Pencil,
  Plus,
  Search,
  Store as StoreIcon,
  X,
} from 'lucide-react';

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
  products?: Product[];
  stores?: Store[];
  niches?: NicheDefinition[];
  ads?: Ad[];
  jobs?: CollectionJob[];
  /** Blocked + failed jobs over the whole history (the jobs list only holds recent ones). */
  issueJobsCount?: number;
  workerOnline?: boolean;
  onOpenProduct?: (product: Product) => void;
  onOpenStore?: (store: Store) => void;
  onOpenNiche?: (nicheName: string) => void;
  onSearchAllProducts?: (query: string) => void;
  onNavigateTab?: (tab: string) => void;
  onOpenGuide?: () => void;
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
  crawlProgress,
  onOpenJobs,
  products = [],
  stores = [],
  niches = [],
  ads = [],
  jobs = [],
  issueJobsCount: issueJobsTotal,
  workerOnline = false,
  onOpenProduct,
  onOpenStore,
  onOpenNiche,
  onSearchAllProducts,
  onNavigateTab,
  onOpenGuide,
}: HeaderProps) {
  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);

  // Cmd+K / Ctrl+K shortcut focuses global search pill
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setBellOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const allMatchedProducts = products.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.storeName || '').toLowerCase().includes(q) ||
        (p.niche || '').toLowerCase().includes(q)
    );
    const allMatchedStores = stores
      .filter((s) => !s.isArchived && (s.name.toLowerCase().includes(q) || s.domain.toLowerCase().includes(q)));
    const allMatchedNiches = niches.filter(
      (n) =>
        n.name.toLowerCase().includes(q) ||
        (n.keywords || []).some((k) => k.toLowerCase().includes(q))
    );
    const allMatchedAds = ads.filter(
      (a) =>
        a.advertiserName.toLowerCase().includes(q) ||
        (a.hookText || '').toLowerCase().includes(q) ||
        (a.headline || '').toLowerCase().includes(q)
    );
    return {
      products: allMatchedProducts.slice(0, 6),
      productsTotal: allMatchedProducts.length,
      stores: allMatchedStores.slice(0, 5),
      storesTotal: allMatchedStores.length,
      niches: allMatchedNiches.slice(0, 4),
      nichesTotal: allMatchedNiches.length,
      ads: allMatchedAds.slice(0, 4),
      adsTotal: allMatchedAds.length,
      total:
        allMatchedProducts.length +
        allMatchedStores.length +
        allMatchedNiches.length +
        allMatchedAds.length,
    };
  }, [searchQuery, products, stores, niches, ads]);

  const issueJobsCount = useMemo(
    () => issueJobsTotal ?? jobs.filter((j) => j.state === JobState.BLOCKED || j.state === JobState.FAILED).length,
    [jobs, issueJobsTotal]
  );
  const recentJobs = useMemo(
    () =>
      [...jobs]
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''))
        .slice(0, 5),
    [jobs]
  );

  return (
    <header className="sticky top-0 z-30 h-16 bg-[var(--crh-shell)]/90 backdrop-blur-xl">
      <div className="h-full px-4 sm:px-6 lg:px-7 flex items-center justify-between gap-3">
        {/* Left: Mobile menu button + Dribbble-inspired rounded pill Global Search */}
        <div className="flex items-center gap-2.5 flex-1 min-w-0 max-w-md">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={mobileMenuOpen ? 'Đóng menu điều hướng' : 'Mở menu điều hướng'}
            className="lg:hidden w-9 h-9 rounded-full bg-[var(--crh-surface)] shadow-crh-pill text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] flex items-center justify-center shrink-0 transition-colors"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <div ref={searchBoxRef} data-tour="header-search" className="relative flex-1 min-w-0">
            <div className="relative flex items-center min-w-0">
              <span className="pointer-events-none absolute left-1.5 w-7 h-7 rounded-full bg-[var(--crh-surface)] shadow-xs flex items-center justify-center text-[var(--crh-ink-muted)]">
                <Search className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden />
              </span>
              <input
                ref={searchInputRef}
                type="text"
                role="searchbox"
                aria-label="Tìm nhanh sản phẩm, store, ngách hoặc quảng cáo"
                placeholder="Tìm sản phẩm, store, ngách..."
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim() && onSearchAllProducts) {
                    e.preventDefault();
                    onSearchAllProducts(searchQuery.trim());
                    setSearchOpen(false);
                  }
                }}
                className="w-full min-w-0 h-10 pl-10 pr-9 sm:pr-12 rounded-full bg-[var(--crh-surface)]/80 hover:bg-[var(--crh-surface)] focus:bg-[var(--crh-surface)] border border-[var(--crh-border)] focus:border-coral-400 text-xs text-[var(--crh-ink)] placeholder:text-[var(--crh-ink-muted)] shadow-xs focus:outline-none focus:ring-2 focus:ring-coral-500/15 transition-[background-color,border-color,box-shadow] duration-150"
              />
              {searchQuery ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  className="absolute right-2.5 p-1 rounded-full text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex absolute right-3 px-1.5 py-0.5 rounded-md bg-[var(--crh-surface-subtle)] text-[10px] font-mono text-[var(--crh-ink-muted)] pointer-events-none">
                  ⌘K
                </kbd>
              )}
            </div>

            {searchOpen && searchQuery.trim().length > 0 && searchResults && (
              <div
                role="listbox"
                aria-label="Kết quả tìm kiếm nhanh"
                className="absolute left-0 right-0 mt-2 rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-crh-pop overflow-hidden z-50 max-h-[70vh] overflow-y-auto"
              >
                {searchResults.total === 0 ? (
                  <div className="p-5 text-center text-xs text-[var(--crh-ink-muted)]">
                    Không tìm thấy kết quả khớp &ldquo;{searchQuery}&rdquo; trong workspace hiện tại.
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--crh-border)] text-xs">
                    {searchResults.products.length > 0 && (
                      <div className="p-2">
                        <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--crh-ink-muted)]">
                          <span>
                            Sản phẩm ({searchResults.productsTotal.toLocaleString('en-US')})
                          </span>
                          {onSearchAllProducts && searchResults.productsTotal > searchResults.products.length && (
                            <button
                              type="button"
                              onClick={() => {
                                onSearchAllProducts(searchQuery.trim());
                                setSearchOpen(false);
                              }}
                              className="normal-case tracking-normal text-[11px] font-bold text-coral-600 hover:underline"
                            >
                              Xem tất cả ({searchResults.productsTotal.toLocaleString('en-US')}) →
                            </button>
                          )}
                        </div>
                        {searchResults.products.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              onOpenProduct?.(p);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--crh-surface-tonal)] flex items-center justify-between gap-2 text-left transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Package className="w-3.5 h-3.5 text-coral-500 shrink-0" />
                              <span className="truncate font-medium text-[var(--crh-ink)]">{p.title}</span>
                            </span>
                            {p.salePrice != null && (
                              <span className="font-mono text-[11px] font-semibold text-[var(--crh-ink-secondary)] shrink-0 tabular-nums">
                                {p.salePrice} {p.currency}
                              </span>
                            )}
                          </button>
                        ))}
                        {onSearchAllProducts && searchResults.productsTotal > searchResults.products.length && (
                          <button
                            type="button"
                            onClick={() => {
                              onSearchAllProducts(searchQuery.trim());
                              setSearchOpen(false);
                            }}
                            className="mt-1 w-full px-2.5 py-2 rounded-xl bg-[var(--crh-surface-tonal)] hover:bg-coral-50 text-center text-[11px] font-bold text-coral-600 transition-colors"
                          >
                            Xem tất cả {searchResults.productsTotal.toLocaleString('en-US')} sản phẩm khớp &ldquo;{searchQuery.trim()}&rdquo; →
                          </button>
                        )}
                      </div>
                    )}

                    {searchResults.stores.length > 0 && (
                      <div className="p-2">
                        <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--crh-ink-muted)]">
                          <span>Store đối thủ ({searchResults.storesTotal})</span>
                          {onNavigateTab && searchResults.storesTotal > searchResults.stores.length && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigateTab('stores');
                                setSearchOpen(false);
                              }}
                              className="normal-case tracking-normal text-[11px] font-bold text-coral-600 hover:underline"
                            >
                              Xem tất cả →
                            </button>
                          )}
                        </div>
                        {searchResults.stores.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => {
                              onOpenStore?.(s);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--crh-surface-tonal)] flex items-center justify-between gap-2 text-left transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <StoreIcon className="w-3.5 h-3.5 text-cerulean-500 shrink-0" />
                              <span className="truncate font-medium text-[var(--crh-ink)]">{s.name}</span>
                            </span>
                            <span className="font-mono text-[10px] text-[var(--crh-ink-muted)] shrink-0">
                              {s.domain}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.niches.length > 0 && (
                      <div className="p-2">
                        <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--crh-ink-muted)]">
                          <span>Ngách ({searchResults.nichesTotal})</span>
                          {onNavigateTab && searchResults.nichesTotal > searchResults.niches.length && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigateTab('niche-radar');
                                setSearchOpen(false);
                              }}
                              className="normal-case tracking-normal text-[11px] font-bold text-coral-600 hover:underline"
                            >
                              Xem tất cả →
                            </button>
                          )}
                        </div>
                        {searchResults.niches.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              onOpenNiche?.(n.name);
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--crh-surface-tonal)] flex items-center justify-between gap-2 text-left transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                              <span className="truncate font-medium text-[var(--crh-ink)]">{n.name}</span>
                            </span>
                            <ChevronRight className="w-3.5 h-3.5 text-[var(--crh-ink-muted)] shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}

                    {searchResults.ads.length > 0 && (
                      <div className="p-2">
                        <div className="px-2.5 py-1 flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--crh-ink-muted)]">
                          <span>Quảng cáo ({searchResults.adsTotal})</span>
                          {onNavigateTab && searchResults.adsTotal > searchResults.ads.length && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigateTab('ads');
                                setSearchOpen(false);
                              }}
                              className="normal-case tracking-normal text-[11px] font-bold text-coral-600 hover:underline"
                            >
                              Xem tất cả →
                            </button>
                          )}
                        </div>
                        {searchResults.ads.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              onNavigateTab?.('ads');
                              setSearchOpen(false);
                              setSearchQuery('');
                            }}
                            className="w-full px-2.5 py-2 rounded-xl hover:bg-[var(--crh-surface-tonal)] flex items-center justify-between gap-2 text-left transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Megaphone className="w-3.5 h-3.5 text-coral-500 shrink-0" />
                              <span className="truncate font-medium text-[var(--crh-ink)]">
                                {a.advertiserName} · {a.hookText || a.headline || a.platform}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Crawl Pill, Workspace Pill, Bell Popover, User Avatar & Sign Out */}
        <div className="flex items-center gap-2 min-w-0 shrink">
          {crawlProgress && crawlProgress.active > 0 && onOpenJobs && (
            <button
              type="button"
              onClick={onOpenJobs}
              title="Xem tiến độ crawl trực tiếp"
              className="hidden md:inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-coral-100 hover:bg-coral-200/70 border border-coral-200 text-xs font-semibold text-coral-700 shrink-0 transition-colors"
            >
              <span className="relative flex h-2 w-2" aria-hidden>
                <span className="absolute inline-flex h-full w-full rounded-full bg-coral-500 crh-pulse-ring" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-coral-500" />
              </span>
              <span className="font-mono text-[11px] font-bold tabular-nums">
                Đang crawl {(crawlProgress.total - crawlProgress.active).toLocaleString('en-US')}/{crawlProgress.total.toLocaleString('en-US')}
              </span>
            </button>
          )}

          {/* Workspace Switcher Pill */}
          <div data-tour="header-workspace" className="flex items-center gap-1.5 bg-[var(--crh-surface)] px-2.5 sm:px-3 h-9 rounded-full shadow-crh-pill min-w-0 overflow-hidden max-w-[120px] sm:max-w-[235px]">
            <Layers className="w-3.5 h-3.5 text-coral-500 shrink-0" strokeWidth={1.8} aria-hidden />
            <select
              id="workspace-switcher"
              aria-label="Chọn không gian nghiên cứu (Workspace)"
              value={activeWorkspaceId}
              onChange={(e) => onSelectWorkspace(e.target.value)}
              className="bg-transparent text-xs font-semibold text-[var(--crh-ink)] focus:outline-none cursor-pointer min-w-0 flex-1 truncate"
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
                className="pl-2 border-l border-[var(--crh-border)] text-[var(--crh-ink-muted)] hover:text-coral-600 shrink-0 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden />
              </button>
            )}
          </div>

          {userRole !== 'viewer' && (
            <button
              type="button"
              onClick={onCreateWorkspace}
              aria-label="Tạo workspace mới"
              title="Tạo workspace mới"
              className="w-9 h-9 rounded-full bg-[var(--crh-surface)] hover:bg-coral-50 text-[var(--crh-ink-secondary)] hover:text-coral-600 shadow-crh-pill inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.96]"
            >
              <Plus className="w-4 h-4" strokeWidth={1.9} aria-hidden />
            </button>
          )}

          {onOpenGuide && (
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label="Hướng dẫn sử dụng & Sổ tay RnD"
              title="Hướng dẫn sử dụng & Sổ tay RnD"
              className="h-9 w-9 xl:w-auto xl:px-3 rounded-full bg-[var(--crh-surface)] hover:bg-coral-50 text-[var(--crh-ink-secondary)] hover:text-coral-700 shadow-crh-pill inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors active:scale-[0.96]"
            >
              <HelpCircle className="w-4 h-4 text-coral-600" strokeWidth={1.9} aria-hidden />
              <span className="hidden xl:inline text-xs font-semibold">Hướng dẫn</span>
            </button>
          )}

          {/* Circular Notification Bell (Crawler & Alerts) */}
          <div ref={bellRef} className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setBellOpen((v) => !v)}
              aria-label="Trạng thái thu thập & thông báo"
              title="Trạng thái thu thập & thông báo"
              className="relative w-9 h-9 rounded-full bg-[var(--crh-surface)] hover:bg-[var(--crh-surface-tonal)] shadow-crh-pill flex items-center justify-center text-[var(--crh-ink-secondary)] hover:text-[var(--crh-ink)] transition-colors"
            >
              <Bell className="w-4 h-4" strokeWidth={1.7} aria-hidden />
              {(issueJobsCount > 0 || (crawlProgress && crawlProgress.active > 0)) && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-coral-500 ring-2 ring-[var(--crh-surface)]" />
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-crh-pop overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-[var(--crh-border)] flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--crh-ink)]">Hoạt động Crawl</span>
                  <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold text-[var(--crh-ink-secondary)]">
                    <span className={`w-1.5 h-1.5 rounded-full ${workerOnline ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                    {workerOnline ? 'Worker Online' : 'Worker Sẵn sàng'}
                  </span>
                </div>
                {recentJobs.length === 0 ? (
                  <div className="p-5 text-center text-xs text-[var(--crh-ink-muted)]">
                    Chưa có tiến trình crawl nào gần đây.
                  </div>
                ) : (
                  <ul className="divide-y divide-[var(--crh-border)] max-h-64 overflow-y-auto text-xs">
                    {recentJobs.map((j) => (
                      <li key={j.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-[var(--crh-ink)] truncate">{j.domain}</div>
                          <div className="text-[10px] text-[var(--crh-ink-muted)] truncate">
                            {j.resultSummary || j.state}
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            j.state === JobState.SUCCEEDED
                              ? 'bg-emerald-50 text-emerald-700'
                              : j.state === JobState.BLOCKED || j.state === JobState.FAILED
                                ? 'bg-coral-100 text-coral-700'
                                : 'bg-cerulean-100 text-cerulean-700'
                          }`}
                        >
                          {j.state}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {onOpenJobs && (
                  <div className="p-2.5 border-t border-[var(--crh-border)] bg-[var(--crh-surface-tonal)]">
                    <button
                      type="button"
                      onClick={() => {
                        setBellOpen(false);
                        onOpenJobs();
                      }}
                      className="w-full py-1.5 rounded-xl bg-[var(--crh-surface)] hover:bg-coral-50 border border-[var(--crh-border)] text-xs font-semibold text-coral-600 transition-colors"
                    >
                      Mở trung tâm Tiến trình Crawl →
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Circular User Avatar + Minimal Sign Out Icon Button */}
          <div className="flex items-center gap-1.5 pl-0.5">
            <div
              title={`${userName} (${userRole})`}
              className="hidden md:flex w-9 h-9 rounded-full bg-gradient-to-br from-slate-800 to-slate-950 text-white text-[11px] font-bold font-mono items-center justify-center shadow-crh-pill ring-2 ring-[var(--crh-surface)] shrink-0"
            >
              {userName.slice(0, 2).toUpperCase()}
            </div>

            <button
              type="button"
              onClick={onLogout}
              aria-label="Đăng xuất"
              title="Đăng xuất"
              className="w-9 h-9 rounded-full bg-[var(--crh-surface)] hover:bg-coral-50 text-[var(--crh-ink-muted)] hover:text-coral-600 shadow-crh-pill inline-flex items-center justify-center shrink-0 transition-colors active:scale-[0.96]"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.8} aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
