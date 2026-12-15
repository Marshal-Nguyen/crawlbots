'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Ad,
  Experiment,
  NicheDefinition,
  Product,
  Store,
  ResearchWorkflowState,
  SUPPORTED_MARKETS,
  NICHE_PRESETS,
  WORKFLOW_STATE_LABELS,
  DATA_MODE_LABELS,
  getMarketDisplay,
  getMarketInfo,
} from '@crh/shared';
import {
  classifyProductGroup,
  classifyProductNiche,
  extractDualRankMetrics,
  computeProductFacets,
  OCCASION_LABELS,
  RECIPIENT_LABELS,
  type OccasionId,
  type RecipientId,
} from '@crh/analysis';
import { buildStoreCatalogSummaries, type StoreCatalogSummary } from '../lib/store-catalog';
import { useRankThresholds } from '../lib/rank-thresholds';
import { SignalBadge } from './NicheRadarView';
import {
  generateCsv,
  generateGoogleTransparencyUrl,
  generateGoogleTrendsUrl,
  generateMetaAdLibraryUrl,
  generateTikTokCreativeCenterUrl,
} from '@crh/connectors';
import { SlideOverDrawer, ModalDialog } from './ui/Drawer';
import { TrendSeasonalityPanel } from './TrendSeasonalityPanel';
import {
  Search,
  ExternalLink,
  Star,
  Calculator,
  Award,
  Plus,
  History,
  ShoppingBag,
  LayoutGrid,
  List,
  RefreshCw,
  Trash2,
  Pencil,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  Store as StoreIcon,
  GitCompare,
  Tag,
  Layers,
  Check,
  Package,
  ArrowUpDown,
  Megaphone,
  FlaskConical,
  Sparkles,
  TrendingUp,
  Download,
  Gift,
  ArrowUp,
  ArrowDown,
  Calendar,
  Compass,
  X,
} from 'lucide-react';

interface ProductsViewProps {
  /** Scopes the shared R/TR thresholds (same signal as Overview and Radar). */
  workspaceId?: string;
  /** Custom niches, so products get the same niche label as in Radar. */
  customNiches?: NicheDefinition[];
  products: Product[];
  stores: Store[];
  ads?: Ad[];
  experiments?: Experiment[];
  defaultMarket?: string;
  defaultCurrency?: string;
  onAddProduct: (product: any) => Promise<Product | void>;
  onUpdateWorkflowState: (productId: string, newState: ResearchWorkflowState, decisionReason?: string) => Promise<void>;
  onAddObservation: (productId: string, obs: any) => Promise<Product | null>;
  onSelectForProfitCalc: (product: Product) => void;
  onSelectForScoring: (product: Product) => void;
  onRefreshPrice?: (product: Product) => Promise<void>;
  onUpdateProduct?: (productId: string, updates: Partial<Product>) => Promise<Product | null>;
  onDeleteProduct?: (productId: string) => Promise<void>;
  onCompareProducts?: (productIds: string[]) => void;
  onLaunchExperiment?: (product: Product) => void;
  onOpenAds?: () => void;
  focusedProductId?: string | null;
  onFocusedProductConsumed?: () => void;
  selectedStoreId?: string;
  onSelectStoreId?: (storeId: string) => void;
  /** Add-on / service listings removed upstream (shipping protection, gift wrap…), shown as a note. */
  hiddenAddOnCount?: number;
  /** One-shot occasion filter requested by another screen (e.g. Overview "Dịp sắp tới"). */
  occasionIntent?: OccasionId | null;
  onOccasionIntentConsumed?: () => void;
  /** One-shot search query requested by Global Search ("Xem tất cả"). */
  searchIntent?: string | null;
  onSearchIntentConsumed?: () => void;
  canEdit?: boolean;
  onHuntOccasion?: (occasion: OccasionId) => void;
  /** Bumped after external ingest (e.g. NicheHunterDrawer) so server pagination refetches immediately. */
  productsRefreshNonce?: number;
}

const SERVER_PAGINATION_THRESHOLD = 200;

/** Shortlist = the team has moved the product past discovery and has not rejected it (same rule as Compare). */
const isShortlisted = (p: Product) =>
  !!p.workflowState && p.workflowState !== ResearchWorkflowState.DISCOVERED && p.workflowState !== ResearchWorkflowState.REJECT;

type SortKey =
  | 'newest'
  | 'launch_newest'
  | 'tr_best'
  | 'r_best'
  | 'price_asc'
  | 'price_desc'
  | 'discount_desc'
  | 'variants_desc'
  | 'title_asc';

const PAGE_SIZE = 48;
const STORE_PREVIEW_COUNT = 8;

function formatPrice(amount: number, currency?: string) {
  const zeroDecimal = ['VND', 'JPY', 'KRW', 'IDR'].includes((currency || '').toUpperCase());
  return zeroDecimal ? Math.round(amount).toLocaleString('en-US') : amount.toFixed(2);
}

export function ProductsView({
  workspaceId = '',
  customNiches = [],
  products,
  stores,
  ads = [],
  experiments = [],
  defaultMarket = 'US',
  defaultCurrency = 'USD',
  onAddProduct,
  onUpdateWorkflowState,
  onAddObservation,
  onSelectForProfitCalc,
  onSelectForScoring,
  onRefreshPrice,
  onUpdateProduct,
  onDeleteProduct,
  onCompareProducts,
  onLaunchExperiment,
  onOpenAds,
  focusedProductId,
  onFocusedProductConsumed,
  selectedStoreId,
  onSelectStoreId,
  hiddenAddOnCount = 0,
  occasionIntent,
  onOccasionIntentConsumed,
  searchIntent,
  onSearchIntentConsumed,
  canEdit = true,
  onHuntOccasion,
  productsRefreshNonce = 0,
}: ProductsViewProps) {
  // Filtering & Exploration State
  const [search, setSearch] = useState('');
  const [internalSelectedStore, setInternalSelectedStore] = useState('ALL');
  const selectedStore = selectedStoreId !== undefined ? selectedStoreId : internalSelectedStore;
  const setSelectedStore = (nextStoreId: string) => {
    if (onSelectStoreId) onSelectStoreId(nextStoreId);
    else setInternalSelectedStore(nextStoreId);
  };
  const [selectedGroup, setSelectedGroup] = useState('ALL');
  const [selectedMarket, setSelectedMarket] = useState('ALL');
  const [selectedState, setSelectedState] = useState('ALL');
  const [onlyDiscounted, setOnlyDiscounted] = useState(false);
  const [onlyWithVariants, setOnlyWithVariants] = useState(false);
  const [selectedOccasion, setSelectedOccasion] = useState<'ALL' | OccasionId>(() => occasionIntent ?? 'ALL');
  const [selectedRecipient, setSelectedRecipient] = useState<'ALL' | RecipientId>('ALL');
  const [onlyPersonalised, setOnlyPersonalised] = useState(false);
  const [onlyRanked, setOnlyRanked] = useState(false);
  const [onlyShortlist, setOnlyShortlist] = useState(false);
  const [showArchivedStores, setShowArchivedStores] = useState(false);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');

  // View & Pagination State
  const [viewMode, setViewMode] = useState<'grid' | 'table' | 'by_store'>('grid');
  const [collapsedStores, setCollapsedStores] = useState<Record<string, boolean>>({});
  const [expandedStoreLimits, setExpandedStoreLimits] = useState<Record<string, number>>({});
  const [sortBy, setSortBy] = useState<SortKey>('newest');
  const [page, setPage] = useState(1);

  // Compare Selection
  const [compareIds, setCompareIds] = useState<string[]>([]);

  // Inspector Drawer State
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [inspectorTab, setInspectorTab] = useState<'overview' | 'variants' | 'history' | 'ads' | 'edit'>('overview');
  const [activeImage, setActiveImage] = useState<string>('');
  const [detailMessage, setDetailMessage] = useState('');
  const [detailBusy, setDetailBusy] = useState(false);

  // Edit & Observation Forms
  const [editForm, setEditForm] = useState({ title: '', brand: '', niche: '', category: '', storeId: '' });
  const [obsForm, setObsForm] = useState({ salePrice: 0, originalPrice: 0, salesRank: '', trendingRank: '', offerText: '', notes: '' });
  const [submittingObs, setSubmittingObs] = useState(false);

  // Add Product Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newProdForm, setNewProdForm] = useState({
    title: '',
    brand: '',
    niche: '',
    storeId: '',
    category: '',
    market: defaultMarket,
    currency: defaultCurrency,
    salePrice: '',
    originalPrice: '',
    salesRank: '',
    trendingRank: '',
    url: '',
    offerText: '',
    description: '',
  });
  const [submittingNewProd, setSubmittingNewProd] = useState(false);
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    if (!isAddModalOpen) return;
    const t = setTimeout(() => document.getElementById('prod-title-input')?.focus(), 40);
    return () => clearTimeout(t);
  }, [isAddModalOpen]);

  // Keep detailProduct synced when background worker refreshes products
  useEffect(() => {
    if (!detailProduct) return;
    const fresh = products.find((p) => p.id === detailProduct.id);
    if (fresh) setDetailProduct(fresh);
  }, [products]);

  // Open Inspector Drawer automatically when navigated here from Overview/Dashboard
  useEffect(() => {
    if (!focusedProductId) return;
    const target = products.find((p) => p.id === focusedProductId);
    if (target) {
      setDetailProduct(target);
      setInspectorTab('overview');
      onFocusedProductConsumed?.();
    }
  }, [focusedProductId, products, onFocusedProductConsumed]);

  useEffect(() => {
    if (!detailProduct) return;
    setActiveImage(detailProduct.imageUrl || detailProduct.additionalImages?.[0] || '');
    setDetailMessage('');
    setDecisionReason('');
    setEditForm({
      title: detailProduct.title || '',
      brand: detailProduct.brand || '',
      niche: detailProduct.niche || '',
      category: detailProduct.category || '',
      storeId: detailProduct.storeId || '',
    });
    setObsForm({
      salePrice: detailProduct.salePrice || 0,
      originalPrice: detailProduct.originalPrice || 0,
      salesRank: detailProduct.salesRank != null ? String(detailProduct.salesRank) : '',
      trendingRank: detailProduct.trendingRank != null ? String(detailProduct.trendingRank) : '',
      offerText: detailProduct.offerText || '',
      notes: '',
    });
  }, [detailProduct?.id]);

  // Apply an occasion filter requested by another screen, then hand it back
  useEffect(() => {
    if (!occasionIntent) return;
    setSelectedOccasion(occasionIntent);
    onOccasionIntentConsumed?.();
  }, [occasionIntent, onOccasionIntentConsumed]);

  // Apply a search query requested by Global Search ("Xem tất cả")
  useEffect(() => {
    if (!searchIntent) return;
    setSearch(searchIntent);
    setPage(1);
    onSearchIntentConsumed?.();
  }, [searchIntent, onSearchIntentConsumed]);

  // Reset pagination whenever filters change
  useEffect(() => {
    setPage(1);
  }, [search, selectedStore, selectedGroup, selectedMarket, selectedState, onlyDiscounted, onlyWithVariants, selectedOccasion, selectedRecipient, onlyPersonalised, onlyRanked, onlyShortlist, showArchivedStores, priceMin, priceMax, sortBy]);

  const storeNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of stores) m.set(s.id, s.name);
    return m;
  }, [stores]);

  const storeName = (p: Product) => (p.storeId ? storeNameMap.get(p.storeId) : undefined) || p.storeName || '—';
  const discountOf = (p: Product) =>
    p.originalPrice && p.salePrice != null && p.originalPrice > p.salePrice
      ? 1 - p.salePrice / p.originalPrice
      : 0;

  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);
  const archivedStoreIds = useMemo(
    () => new Set(stores.filter((s) => s.isArchived).map((s) => s.id)),
    [stores]
  );
  const activeStoresCount = stores.length - archivedStoreIds.size;
  const effectiveShowArchived =
    showArchivedStores || (selectedStore !== 'ALL' && archivedStoreIds.has(selectedStore));
  const { thresholds: rankThresholds } = useRankThresholds(workspaceId);

  // Enrich with computed group, niche and dual-rank metrics once per product list change
  const enriched = useMemo(
    () =>
      products.map((p) => {
        const st = p.storeId ? storeById.get(p.storeId) : undefined;
        return {
          product: p,
          storeKey: st ? st.id : 'NONE',
          group: classifyProductGroup(p.title, p.category),
          niche: classifyProductNiche(p, st, customNiches),
          rankMetrics: extractDualRankMetrics(p, { thresholds: rankThresholds }),
          facets: computeProductFacets(p),
          discount: discountOf(p),
          store: storeName(p),
          updatedTs: Date.parse(p.observations?.[0]?.observedAt || p.updatedAt || '') || 0,
          launchTs: Date.parse(p.sourcePublishedAt || '') || 0,
        };
      }),
    [products, storeById, storeNameMap, customNiches, rankThresholds]
  );

  // Precomputed per-store KPIs in a single O(N) pass (company store first, then by SKU count)
  const storeSummaries = useMemo(
    () =>
      buildStoreCatalogSummaries(
        stores,
        enriched.map((e) => ({
          product: e.product,
          discount: e.discount,
          hasRank: e.rankMetrics.rCurrent !== null || e.rankMetrics.trCurrent !== null,
          isWinning: e.rankMetrics.signal === 'winning',
        })),
        defaultCurrency,
        { includeArchived: effectiveShowArchived }
      ),
    [stores, enriched, defaultCurrency, effectiveShowArchived]
  );

  const visibleCatalogCount = useMemo(
    () =>
      effectiveShowArchived
        ? products.length
        : products.filter((p) => !p.storeId || !archivedStoreIds.has(p.storeId)).length,
    [products, archivedStoreIds, effectiveShowArchived]
  );

  const storeSummaryById = useMemo(
    () => new Map<string, StoreCatalogSummary>(storeSummaries.map((s) => [s.id, s])),
    [storeSummaries]
  );

  // If URL/controlled storeId no longer exists in this workspace, treat as ALL cleanly
  const effectiveSelectedStore =
    selectedStore === 'ALL' || storeSummaryById.has(selectedStore) ? selectedStore : 'ALL';
  const activeStoreSummary =
    effectiveSelectedStore !== 'ALL' ? storeSummaryById.get(effectiveSelectedStore) || null : null;

  // Category/Group counts (scoped by Store + Market so chips stay relevant)
  const groupCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let baseTotal = 0;
    for (const item of enriched) {
      if (!effectiveShowArchived && item.product.storeId && archivedStoreIds.has(item.product.storeId)) continue;
      if (effectiveSelectedStore !== 'ALL' && item.storeKey !== effectiveSelectedStore) continue;
      if (selectedMarket !== 'ALL' && item.product.market !== selectedMarket) continue;
      baseTotal++;
      counts.set(item.group, (counts.get(item.group) || 0) + 1);
    }
    const sortedGroups = [...counts.entries()].sort((a, b) => {
      if (a[0] === 'Khác') return 1;
      if (b[0] === 'Khác') return -1;
      return b[1] - a[1];
    });
    return { total: baseTotal, groups: sortedGroups };
  }, [enriched, effectiveSelectedStore, selectedMarket, effectiveShowArchived, archivedStoreIds]);

  // Occasion / recipient counts in the same Store + Market scope, so the selects only offer what exists
  const facetCounts = useMemo(() => {
    const occasions = new Map<OccasionId, number>();
    const recipients = new Map<RecipientId, number>();
    for (const item of enriched) {
      if (!effectiveShowArchived && item.product.storeId && archivedStoreIds.has(item.product.storeId)) continue;
      if (effectiveSelectedStore !== 'ALL' && item.storeKey !== effectiveSelectedStore) continue;
      if (selectedMarket !== 'ALL' && item.product.market !== selectedMarket) continue;
      for (const o of item.facets.occasions) occasions.set(o, (occasions.get(o) || 0) + 1);
      for (const r of item.facets.recipients) recipients.set(r, (recipients.get(r) || 0) + 1);
    }
    const byCount = <K,>(m: Map<K, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]);
    return { occasions: byCount(occasions), recipients: byCount(recipients) };
  }, [enriched, effectiveSelectedStore, selectedMarket, effectiveShowArchived, archivedStoreIds]);

  // Filtered & sorted list
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const min = priceMin.trim() === '' ? null : Number(priceMin);
    const max = priceMax.trim() === '' ? null : Number(priceMax);
    const list = enriched.filter(({ product: p, storeKey, group, discount, store, facets, rankMetrics }) => {
      if (!effectiveShowArchived && p.storeId && archivedStoreIds.has(p.storeId)) return false;
      if (effectiveSelectedStore !== 'ALL' && storeKey !== effectiveSelectedStore) return false;
      if (selectedGroup !== 'ALL' && group !== selectedGroup) return false;
      if (selectedMarket !== 'ALL' && p.market !== selectedMarket) return false;
      if (selectedState !== 'ALL' && p.workflowState !== selectedState) return false;
      if (onlyDiscounted && discount <= 0) return false;
      if (onlyWithVariants && (p.variants?.length || 0) === 0) return false;
      if (selectedOccasion !== 'ALL' && !facets.occasions.includes(selectedOccasion)) return false;
      if (selectedRecipient !== 'ALL' && !facets.recipients.includes(selectedRecipient)) return false;
      if (onlyPersonalised && !facets.personalised) return false;
      if (onlyRanked && rankMetrics.rCurrent === null && rankMetrics.trCurrent === null) return false;
      if (onlyShortlist && !isShortlisted(p)) return false;
      // A price bound excludes products without a known price: "under $30" must not include unknowns.
      if (min !== null && Number.isFinite(min) && !(p.salePrice != null && p.salePrice >= min)) return false;
      if (max !== null && Number.isFinite(max) && !(p.salePrice != null && p.salePrice <= max)) return false;
      if (q) {
        const match =
          p.title.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          store.toLowerCase().includes(q) ||
          group.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'tr_best':
          return (a.rankMetrics.trCurrent ?? Infinity) - (b.rankMetrics.trCurrent ?? Infinity);
        case 'r_best':
          return (a.rankMetrics.rCurrent ?? Infinity) - (b.rankMetrics.rCurrent ?? Infinity);
        case 'price_asc':
          return (a.product.salePrice ?? Infinity) - (b.product.salePrice ?? Infinity);
        case 'price_desc':
          return (b.product.salePrice ?? -1) - (a.product.salePrice ?? -1);
        case 'discount_desc':
          return b.discount - a.discount;
        case 'variants_desc':
          return (b.product.variants?.length || 0) - (a.product.variants?.length || 0);
        case 'title_asc':
          return a.product.title.localeCompare(b.product.title, 'vi');
        case 'launch_newest':
          // Products without a store launch date go last instead of floating to the top.
          return (b.launchTs || -Infinity) - (a.launchTs || -Infinity) || b.updatedTs - a.updatedTs;
        case 'newest':
        default:
          return b.updatedTs - a.updatedTs;
      }
    });
    return list;
  }, [enriched, search, effectiveSelectedStore, selectedGroup, selectedMarket, selectedState, onlyDiscounted, onlyWithVariants, selectedOccasion, selectedRecipient, onlyPersonalised, onlyRanked, onlyShortlist, effectiveShowArchived, archivedStoreIds, priceMin, priceMax, sortBy]);

  // Grouped filtered items per store for "Theo Store" mode (preserving store ordering)
  const groupedByStore = useMemo(() => {
    const buckets = new Map<string, typeof filtered>();
    for (const item of filtered) {
      let arr = buckets.get(item.storeKey);
      if (!arr) {
        arr = [];
        buckets.set(item.storeKey, arr);
      }
      arr.push(item);
    }
    const sections: Array<{ summary: StoreCatalogSummary; items: typeof filtered }> = [];
    for (const summary of storeSummaries) {
      const items = buckets.get(summary.id);
      if (items && items.length > 0) {
        sections.push({ summary, items });
      }
    }
    return sections;
  }, [filtered, storeSummaries]);

  const useServerPagination =
    Boolean(workspaceId) && viewMode !== 'by_store' && products.length >= SERVER_PAGINATION_THRESHOLD;

  const [serverRetryNonce, setServerRetryNonce] = useState(0);
  const [serverPageState, setServerPageState] = useState<{
    items: Product[];
    page: number;
    total: number;
    totalPages: number;
    loading: boolean;
    error: string;
    ready: boolean;
  }>({ items: [], page: 1, total: 0, totalPages: 1, loading: false, error: '', ready: false });

  // Fetch paginated slice from Postgres when workspace catalog is large (avoids sorting 12k+ rows in React)
  useEffect(() => {
    if (!useServerPagination) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setServerPageState((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const params = new URLSearchParams({
          workspaceId,
          page: String(page),
          limit: String(PAGE_SIZE),
          sort: sortBy,
          excludeAddOns: '1',
        });
        if (effectiveSelectedStore !== 'ALL') params.set('storeId', effectiveSelectedStore);
        if (effectiveShowArchived) params.set('includeArchivedStores', '1');
        if (selectedMarket !== 'ALL') params.set('market', selectedMarket);
        if (selectedState !== 'ALL') params.set('workflowState', selectedState);
        if (selectedGroup !== 'ALL') params.set('group', selectedGroup);
        if (selectedOccasion !== 'ALL') params.set('occasion', selectedOccasion);
        if (selectedRecipient !== 'ALL') params.set('recipient', selectedRecipient);
        if (onlyDiscounted) params.set('onlyDiscounted', '1');
        if (onlyWithVariants) params.set('onlyWithVariants', '1');
        if (onlyPersonalised) params.set('onlyPersonalised', '1');
        if (onlyRanked) params.set('onlyRanked', '1');
        if (onlyShortlist) params.set('onlyShortlist', '1');
        if (priceMin.trim() !== '') params.set('priceMin', priceMin.trim());
        if (priceMax.trim() !== '') params.set('priceMax', priceMax.trim());
        if (search.trim() !== '') params.set('search', search.trim());

        const res = await fetch(`/api/products?${params.toString()}`, { signal: controller.signal });
        const json = await res.json();
        if (controller.signal.aborted) return;
        if (!res.ok || !json?.success) {
          throw new Error(json?.error?.message || json?.error || `HTTP ${res.status}`);
        }
        const pg = json.pagination || { page, total: (json.data || []).length, totalPages: 1 };
        setServerPageState({
          items: json.data || [],
          page: pg.page || page,
          total: pg.total ?? 0,
          totalPages: pg.totalPages || 1,
          loading: false,
          error: '',
          ready: true,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setServerPageState((prev) => ({
          ...prev,
          loading: false,
          error: err instanceof Error ? err.message : 'Không thể tải trang sản phẩm.',
          ready: false,
        }));
      }
    }, search.trim() || priceMin.trim() || priceMax.trim() ? 220 : 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    useServerPagination,
    workspaceId,
    page,
    sortBy,
    effectiveSelectedStore,
    effectiveShowArchived,
    selectedMarket,
    selectedState,
    selectedGroup,
    selectedOccasion,
    selectedRecipient,
    onlyDiscounted,
    onlyWithVariants,
    onlyPersonalised,
    onlyRanked,
    onlyShortlist,
    priceMin,
    priceMax,
    search,
    productsRefreshNonce,
    serverRetryNonce,
    products.length,
  ]);

  // Keep server-paginated rows immediately synced when local mutations (star/edit/delete) update `products`
  useEffect(() => {
    if (!useServerPagination || !serverPageState.ready) return;
    const byId = new Map(products.map((p) => [p.id, p]));
    setServerPageState((prev) => {
      let changed = false;
      const nextItems: Product[] = [];
      for (const item of prev.items) {
        const fresh = byId.get(item.id);
        if (!fresh) {
          changed = true;
          continue;
        }
        if (fresh !== item) changed = true;
        nextItems.push(fresh);
      }
      return changed ? { ...prev, items: nextItems } : prev;
    });
  }, [products, useServerPagination, serverPageState.ready]);

  const enrichProduct = (p: Product) => {
    const st = p.storeId ? storeById.get(p.storeId) : undefined;
    return {
      product: p,
      storeKey: st ? st.id : 'NONE',
      group: classifyProductGroup(p.title, p.category),
      niche: classifyProductNiche(p, st, customNiches),
      rankMetrics: extractDualRankMetrics(p, { thresholds: rankThresholds }),
      facets: computeProductFacets(p),
      discount: discountOf(p),
      store: storeName(p),
      updatedTs: Date.parse(p.observations?.[0]?.observedAt || p.updatedAt || '') || 0,
      launchTs: Date.parse(p.sourcePublishedAt || '') || 0,
    };
  };

  const serverEnrichedPageItems = useMemo(
    () => (useServerPagination && serverPageState.ready ? serverPageState.items.map(enrichProduct) : null),
    [useServerPagination, serverPageState.ready, serverPageState.items, storeById, storeNameMap, customNiches, rankThresholds]
  );

  const isServerPageActive = Boolean(serverEnrichedPageItems);
  const displayTotal = isServerPageActive ? serverPageState.total : filtered.length;
  const totalPages = isServerPageActive
    ? serverPageState.totalPages
    : Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = serverEnrichedPageItems ?? filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const toggleCompare = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 4 ? [...prev, id] : prev
    );
  };

  const openInspector = (product: Product) => {
    setInspectorTab('overview');
    setDetailProduct(product);
  };

  const runDetailAction = async (action: () => Promise<void>, success: string) => {
    setDetailMessage('');
    setDetailBusy(true);
    try {
      await action();
      setDetailMessage(success);
    } catch (err) {
      setDetailMessage(err instanceof Error ? err.message : 'Thao tác không thành công.');
    } finally {
      setDetailBusy(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingNewProd || !newProdForm.title || !newProdForm.url || newProdForm.salePrice === '') return;
    setCreateError('');
    setSubmittingNewProd(true);
    try {
      const mInfo = getMarketInfo(newProdForm.market);
      const selectedSt = stores.find((s) => s.id === newProdForm.storeId);
      await onAddProduct({
        storeId: selectedSt?.id,
        storeName: selectedSt?.name || newProdForm.brand || 'Manual Store',
        title: newProdForm.title,
        brand: newProdForm.brand || selectedSt?.name || undefined,
        niche: newProdForm.niche.trim() || selectedSt?.niche || undefined,
        category: newProdForm.category || 'General',
        description: newProdForm.description || undefined,
        url: newProdForm.url,
        canonicalUrl: newProdForm.url,
        imageUrl: undefined,
        additionalImages: [],
        market: newProdForm.market,
        currency: mInfo?.defaultCurrency || newProdForm.currency,
        salePrice: Number(newProdForm.salePrice),
        originalPrice: newProdForm.originalPrice === '' ? null : Number(newProdForm.originalPrice),
        salesRank: newProdForm.salesRank && Number(newProdForm.salesRank) >= 1 ? Math.round(Number(newProdForm.salesRank)) : null,
        trendingRank: newProdForm.trendingRank && Number(newProdForm.trendingRank) >= 1 ? Math.round(Number(newProdForm.trendingRank)) : null,
        offerText: newProdForm.offerText || undefined,
        reviewCount: 0,
        reviewRating: 0,
        completenessScore: 50,
        workflowState: ResearchWorkflowState.DISCOVERED,
        dataMode: 'user_entered',
        isDemo: false,
        variants: [],
      });
      setIsAddModalOpen(false);
      setNewProdForm({
        title: '',
        brand: '',
        niche: '',
        storeId: '',
        category: '',
        market: defaultMarket,
        currency: defaultCurrency,
        salePrice: '',
        originalPrice: '',
        salesRank: '',
        trendingRank: '',
        url: '',
        offerText: '',
        description: '',
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Không thể lưu sản phẩm.');
    } finally {
      setSubmittingNewProd(false);
    }
  };

  const handleRecordObservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailProduct) return;
    setSubmittingObs(true);
    try {
      const updated = await onAddObservation(detailProduct.id, {
        salePrice: Number(obsForm.salePrice),
        originalPrice: obsForm.originalPrice ? Number(obsForm.originalPrice) : null,
        salesRank: obsForm.salesRank && Number(obsForm.salesRank) >= 1 ? Math.round(Number(obsForm.salesRank)) : null,
        trendingRank: obsForm.trendingRank && Number(obsForm.trendingRank) >= 1 ? Math.round(Number(obsForm.trendingRank)) : null,
        rankScope: obsForm.salesRank || obsForm.trendingRank ? 'shop' : undefined,
        rankSource: obsForm.salesRank || obsForm.trendingRank ? 'manual' : undefined,
        currency: detailProduct.currency,
        offerText: obsForm.offerText || null,
        notes: obsForm.notes || 'Ghi nhận thủ công qua Product Inspector',
        sourceMethod: 'manual',
        dataMode: 'observed',
        recordedBy: 'Researcher',
      });
      if (updated) {
        setDetailProduct(updated);
        setObsForm((prev) => ({ ...prev, notes: '' }));
        setDetailMessage('Đã ghi nhận bản ghi giá mới.');
      }
    } catch (err) {
      setDetailMessage(err instanceof Error ? err.message : 'Không thể ghi nhận bản ghi giá mới.');
    } finally {
      setSubmittingObs(false);
    }
  };

  const detailGallery = useMemo(() => {
    if (!detailProduct) return [];
    const list = [detailProduct.imageUrl, ...(detailProduct.additionalImages || [])].filter(
      (u): u is string => Boolean(u)
    );
    return Array.from(new Set(list));
  }, [detailProduct]);

  const hasActiveFilters =
    search !== '' ||
    effectiveSelectedStore !== 'ALL' ||
    selectedGroup !== 'ALL' ||
    selectedMarket !== 'ALL' ||
    selectedState !== 'ALL' ||
    onlyDiscounted ||
    onlyWithVariants ||
    selectedOccasion !== 'ALL' ||
    selectedRecipient !== 'ALL' ||
    onlyPersonalised ||
    onlyRanked ||
    onlyShortlist ||
    priceMin !== '' ||
    priceMax !== '';

  const workspaceOccasionCount = useMemo(() => {
    if (selectedOccasion === 'ALL') return 0;
    let count = 0;
    for (const item of enriched) {
      if (!effectiveShowArchived && item.product.storeId && archivedStoreIds.has(item.product.storeId)) continue;
      if (item.facets.occasions.includes(selectedOccasion)) count++;
    }
    return count;
  }, [enriched, selectedOccasion, effectiveShowArchived, archivedStoreIds]);

  const resetOtherFiltersKeepOccasion = () => {
    setSearch('');
    setSelectedStore('ALL');
    setSelectedGroup('ALL');
    setSelectedMarket('ALL');
    setSelectedState('ALL');
    setOnlyDiscounted(false);
    setOnlyWithVariants(false);
    setSelectedRecipient('ALL');
    setOnlyPersonalised(false);
    setOnlyRanked(false);
    setOnlyShortlist(false);
    setPriceMin('');
    setPriceMax('');
  };

  const resetFilters = () => {
    setSearch('');
    setSelectedStore('ALL');
    setSelectedGroup('ALL');
    setSelectedMarket('ALL');
    setSelectedState('ALL');
    setOnlyDiscounted(false);
    setOnlyWithVariants(false);
    setSelectedOccasion('ALL');
    setSelectedRecipient('ALL');
    setOnlyPersonalised(false);
    setOnlyRanked(false);
    setOnlyShortlist(false);
    setPriceMin('');
    setPriceMax('');
  };

  const exportFilteredCsv = () => {
    const rows = filtered.map(({ product: p, group, store, facets, rankMetrics }) => ({
      title: p.title,
      store,
      group,
      occasions: facets.occasions.map((o) => OCCASION_LABELS[o]).join('; '),
      recipients: facets.recipients.map((r) => RECIPIENT_LABELS[r]).join('; '),
      personalised: facets.personalised ? 'Có' : '',
      market: p.market,
      currency: p.currency,
      salePrice: p.salePrice ?? '',
      originalPrice: p.originalPrice ?? '',
      r: rankMetrics.rCurrent ?? '',
      tr: rankMetrics.trCurrent ?? '',
      launchedAt: p.sourcePublishedAt ? p.sourcePublishedAt.slice(0, 10) : '',
      workflowState: WORKFLOW_STATE_LABELS[p.workflowState] || p.workflowState || '',
      url: p.url || '',
    }));
    const csv = generateCsv(rows, [
      { key: 'title', label: 'Tên sản phẩm' },
      { key: 'store', label: 'Store' },
      { key: 'group', label: 'Nhóm' },
      { key: 'occasions', label: 'Dịp' },
      { key: 'recipients', label: 'Người nhận' },
      { key: 'personalised', label: 'Cá nhân hoá' },
      { key: 'market', label: 'Thị trường' },
      { key: 'currency', label: 'Tiền tệ' },
      { key: 'salePrice', label: 'Giá bán' },
      { key: 'originalPrice', label: 'Giá gốc' },
      { key: 'r', label: 'R' },
      { key: 'tr', label: 'TR' },
      { key: 'launchedAt', label: 'Ngày đăng trên store' },
      { key: 'workflowState', label: 'Giai đoạn' },
      { key: 'url', label: 'URL' },
    ]);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `san-pham-dang-loc-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(href);
  };

  const toggleShortlist = (p: Product) =>
    onUpdateWorkflowState(
      p.id,
      isShortlisted(p) ? ResearchWorkflowState.DISCOVERED : ResearchWorkflowState.RESEARCHING
    );

  const renderShortlistStar = (p: Product, size: 'sm' | 'md' = 'sm') => {
    const on = isShortlisted(p);
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void toggleShortlist(p);
        }}
        aria-pressed={on}
        aria-label={on ? `Bỏ ${p.title} khỏi shortlist` : `Thêm ${p.title} vào shortlist`}
        title={on ? 'Bỏ khỏi shortlist (về Khám phá mới)' : 'Thêm vào shortlist (chuyển sang Đang nghiên cứu)'}
        className={`inline-flex items-center justify-center rounded-full transition-colors ${
          size === 'md' ? 'w-8 h-8' : 'w-7 h-7'
        } ${on ? 'bg-amber-50 text-amber-500 hover:bg-amber-100' : 'bg-white/90 text-slate-400 hover:text-amber-500 hover:bg-white'}`}
      >
        <Star className={size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5'} fill={on ? 'currentColor' : 'none'} aria-hidden />
      </button>
    );
  };

  const headerSort = (label: string, asc: SortKey | null, desc: SortKey | null, align: 'left' | 'right' | 'center') => {
    const active = sortBy === asc || sortBy === desc;
    const next = sortBy === desc && asc ? asc : desc || asc!;
    return (
      <th
        className={`p-3 text-${align} font-bold uppercase tracking-wider text-[10px]`}
        aria-sort={!active ? 'none' : sortBy === asc ? 'ascending' : 'descending'}
      >
        <button
          type="button"
          onClick={() => setSortBy(next)}
          className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-slate-900 ${active ? 'text-slate-900' : ''}`}
        >
          {label}
          {active ? (
            sortBy === asc ? <ArrowUp className="w-3 h-3" aria-hidden /> : <ArrowDown className="w-3 h-3" aria-hidden />
          ) : (
            <ArrowUpDown className="w-3 h-3 opacity-40" aria-hidden />
          )}
        </button>
      </th>
    );
  };

  const renderProductCard = (
    item: (typeof enriched)[number],
    options?: { hideStoreBadge?: boolean }
  ) => {
    const { product, group, niche, rankMetrics, discount, store } = item;
    const isSelected = detailProduct?.id === product.id;
    const isChecked = compareIds.includes(product.id);
    const variantCount = product.variants?.length || 0;
    return (
      <div
        key={product.id}
        onClick={() => openInspector(product)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            openInspector(product);
          }
        }}
        className={`group crh-card-interactive overflow-hidden flex flex-col cursor-pointer text-left ${
          isSelected ? 'ring-2 ring-coral-500 border-coral-500' : ''
        }`}
      >
        {/* Clean 4:3 Product Image Stage */}
        <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.title}
              loading="lazy"
              className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-300 ease-crh-enter"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1.5">
              <Package className="w-6 h-6 opacity-50" />
              <span className="text-[11px]">Không có ảnh</span>
            </div>
          )}

          {/* Top-left Badges */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
            {!options?.hideStoreBadge && (
              <span className="px-2 py-0.5 rounded-lg bg-obsidian-950/80 backdrop-blur-sm text-white text-[10px] font-bold">
                {store}
              </span>
            )}
            {discount > 0 && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-600 text-white font-mono text-[10px] font-bold shadow-xs">
                -{Math.round(discount * 100)}%
              </span>
            )}
          </div>

          {/* Top-right Compare Checkbox */}
          <button
            type="button"
            onClick={(e) => toggleCompare(product.id, e)}
            aria-label={isChecked ? 'Bỏ chọn so sánh' : 'Chọn để so sánh'}
            aria-pressed={isChecked}
            className={`absolute top-2.5 right-2.5 w-7 h-7 rounded-lg flex items-center justify-center border transition-colors ${
              isChecked
                ? 'bg-coral-500 border-coral-500 text-white shadow-sm'
                : 'bg-white/90 border-slate-200 text-slate-500 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-coral-600'
            }`}
          >
            {isChecked ? <Check className="w-3.5 h-3.5" /> : <GitCompare className="w-3.5 h-3.5" />}
          </button>

          {/* Bottom-right Shortlist Star (always shown once shortlisted) */}
          <div
            className={`absolute bottom-2.5 right-2.5 ${
              isShortlisted(product) ? '' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
            }`}
          >
            {renderShortlistStar(product)}
          </div>

          {/* Bottom-left Variant Pill */}
          {variantCount > 0 && (
            <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-md bg-white/90 backdrop-blur-sm border border-slate-200/70 text-[10px] font-mono font-bold text-slate-800">
              {variantCount} biến thể
            </span>
          )}
        </div>

        {/* Card Meta & Pricing */}
        <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 mb-1">
              <span className="font-semibold text-cerulean-700 bg-cerulean-50 px-2 py-0.5 rounded-md truncate">
                {group}
              </span>
              <span className="font-mono text-slate-400 shrink-0">{product.market}</span>
            </div>
            <h3 className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 group-hover:text-coral-600 transition-colors">
              {product.title}
            </h3>
            {(rankMetrics.rCurrent !== null || rankMetrics.trCurrent !== null) && (
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap font-mono text-[10px]">
                {rankMetrics.rCurrent !== null && (
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
                    R#{rankMetrics.rCurrent}
                  </span>
                )}
                {rankMetrics.trCurrent !== null && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200/70 font-bold">
                    TR#{rankMetrics.trCurrent}
                  </span>
                )}
                <span className="text-[10px] text-slate-400 truncate">{niche}</span>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-100 flex items-baseline justify-between gap-2">
            <div className="min-w-0">
              <div className="font-mono text-sm font-extrabold text-slate-900 tabular-nums">
                {product.salePrice != null
                  ? `${formatPrice(product.salePrice, product.currency)} ${product.currency}`
                  : '—'}
              </div>
              {discount > 0 && product.originalPrice != null && (
                <div className="font-mono text-[11px] text-slate-400 line-through tabular-nums">
                  {formatPrice(product.originalPrice, product.currency)} {product.currency}
                </div>
              )}
            </div>
            <span className="text-[11px] font-semibold text-coral-600 opacity-85 group-hover:opacity-100 shrink-0">
              Chi tiết →
            </span>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Store Switcher Strip: 1-click isolation per competitor store with live SKU & pricing KPIs */}
      {(storeSummaries.length > 0 || archivedStoreIds.size > 0) && products.length > 0 && (
        <section data-tour="products-stores" aria-label="Chia kho sản phẩm theo Store" className="crh-card p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800 flex-wrap">
              <StoreIcon className="w-4 h-4 text-coral-500 shrink-0" aria-hidden />
              <span>Chia theo Store ({storeSummaries.filter((s) => !s.isUnassigned).length} store)</span>
              {archivedStoreIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (effectiveShowArchived && selectedStore !== 'ALL' && archivedStoreIds.has(selectedStore)) {
                      setSelectedStore('ALL');
                    }
                    setShowArchivedStores((v) => !v);
                  }}
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold transition-colors ${
                    effectiveShowArchived
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {effectiveShowArchived
                    ? `Đang hiện ${archivedStoreIds.size} store đã lưu trữ · Ẩn`
                    : `+${archivedStoreIds.size} đã lưu trữ`}
                </button>
              )}
              <span className="text-[11px] font-normal text-slate-500 hidden sm:inline">
                · Chọn 1 đối thủ để tách riêng tệp sản phẩm hoặc chuyển chế độ xem &ldquo;Theo Store&rdquo;
              </span>
            </div>
            {storeSummaries.length > 1 && effectiveSelectedStore === 'ALL' && viewMode !== 'by_store' && (
              <button
                type="button"
                onClick={() => setViewMode('by_store')}
                className="text-[11px] font-bold text-coral-600 hover:text-coral-700 inline-flex items-center gap-1"
              >
                <StoreIcon className="w-3.5 h-3.5" aria-hidden />
                Gom danh sách theo từng Store →
              </button>
            )}
          </div>

          <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
            {/* All Stores Card */}
            <button
              type="button"
              onClick={() => setSelectedStore('ALL')}
              aria-pressed={effectiveSelectedStore === 'ALL'}
              className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors min-w-[148px] ${
                effectiveSelectedStore === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900 shadow-crh-pill'
                  : 'bg-slate-50/90 hover:bg-slate-100 text-slate-800 border-slate-200/90'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold truncate">Tất cả Store</span>
                <span
                  className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                    effectiveSelectedStore === 'ALL'
                      ? 'bg-coral-500/25 text-coral-200'
                      : 'bg-white text-slate-700 border border-slate-200'
                  }`}
                >
                  {visibleCatalogCount.toLocaleString('en-US')}
                </span>
              </div>
              <div
                className={`mt-1 text-[11px] font-mono tabular-nums ${
                  effectiveSelectedStore === 'ALL' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                {effectiveShowArchived ? stores.length : activeStoresCount} store · Toàn kho
              </div>
            </button>

            {storeSummaries.map((st) => {
              const isActive = effectiveSelectedStore === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setSelectedStore(isActive ? 'ALL' : st.id)}
                  aria-pressed={isActive}
                  className={`shrink-0 text-left px-3.5 py-2.5 rounded-xl border transition-colors min-w-[185px] max-w-[240px] ${
                    isActive
                      ? 'bg-coral-500 text-white border-coral-500 shadow-crh-pill'
                      : st.isOwnStore
                        ? 'bg-coral-50/50 hover:bg-coral-50 text-slate-900 border-coral-200/80'
                        : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-xs font-bold truncate">{st.name}</span>
                      {st.isOwnStore && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                            isActive ? 'bg-white/20 text-white' : 'bg-coral-500 text-white'
                          }`}
                        >
                          CÔNG TY
                        </span>
                      )}
                      {st.isArchived && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                            isActive ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          LƯU TRỮ
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-md tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-800'
                      }`}
                    >
                      {st.count.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div
                    className={`mt-1 flex items-center gap-2 text-[11px] font-mono tabular-nums truncate ${
                      isActive ? 'text-coral-100' : 'text-slate-500'
                    }`}
                  >
                    <span>
                      {st.avgPrice != null
                        ? `TB ${formatPrice(st.avgPrice, st.currency)} ${st.currency}`
                        : st.domain || 'Chưa có giá'}
                    </span>
                    {st.winningCount > 0 && (
                      <span className={isActive ? 'text-white font-bold' : 'text-emerald-700 font-bold'}>
                        · {st.winningCount} Win
                      </span>
                    )}
                    {st.winningCount === 0 && st.discountedCount > 0 && (
                      <span className={isActive ? 'text-coral-100' : 'text-rose-600'}>
                        · {st.discountedCount} sale
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Selected Store Context Banner */}
      {activeStoreSummary && (
        <div className="crh-card px-4 py-3 border-coral-200/80 bg-coral-50/35 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-coral-500 text-white flex items-center justify-center shrink-0">
              <StoreIcon className="w-4 h-4" aria-hidden />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm font-extrabold text-slate-900 truncate">{activeStoreSummary.name}</h2>
                {activeStoreSummary.isOwnStore && (
                  <span className="px-1.5 py-0.5 rounded bg-coral-500 text-white text-[10px] font-bold">
                    STORE CÔNG TY
                  </span>
                )}
                {activeStoreSummary.niche && (
                  <span className="px-2 py-0.5 rounded-md bg-white border border-cerulean-200 text-cerulean-700 text-[10px] font-semibold">
                    {activeStoreSummary.niche}
                  </span>
                )}
                {activeStoreSummary.url && activeStoreSummary.domain && (
                  <a
                    href={activeStoreSummary.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-mono text-coral-600 hover:underline"
                  >
                    {activeStoreSummary.domain} <ExternalLink className="w-3 h-3" aria-hidden />
                  </a>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 font-mono tabular-nums">
                <span>
                  <strong className="text-slate-900">{activeStoreSummary.count.toLocaleString('en-US')}</strong> SKU
                </span>
                {activeStoreSummary.avgPrice != null && (
                  <span>
                    Giá TB:{' '}
                    <strong className="text-slate-900">
                      {formatPrice(activeStoreSummary.avgPrice, activeStoreSummary.currency)} {activeStoreSummary.currency}
                    </strong>
                    {activeStoreSummary.minPrice != null && activeStoreSummary.maxPrice != null && (
                      <span className="text-slate-400">
                        {' '}
                        ({formatPrice(activeStoreSummary.minPrice, activeStoreSummary.currency)}–
                        {formatPrice(activeStoreSummary.maxPrice, activeStoreSummary.currency)})
                      </span>
                    )}
                  </span>
                )}
                {activeStoreSummary.discountedCount > 0 && (
                  <span className="text-rose-700 font-semibold">
                    {activeStoreSummary.discountedCount} đang giảm giá
                  </span>
                )}
                {activeStoreSummary.rankedCount > 0 && (
                  <span className="text-emerald-700 font-semibold">
                    {activeStoreSummary.rankedCount} có Rank/TR
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSelectedStore('ALL')}
            className="crh-btn-secondary px-3 py-1.5 text-xs bg-white shrink-0 self-start md:self-center"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
            Xem tất cả store
          </button>
        </div>
      )}

      {/* Compact Command Header & Search Bar */}
      <div data-tour="products-filters" className="crh-card p-4 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          {/* Instant Search */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 absolute left-3.5 top-2.5 text-slate-400" aria-hidden />
            <input
              type="text"
              aria-label="Tìm theo tên sản phẩm, thương hiệu hoặc danh mục"
              placeholder={
                activeStoreSummary
                  ? `Tìm trong ${activeStoreSummary.count.toLocaleString('en-US')} sản phẩm của ${activeStoreSummary.name}...`
                  : `Tìm trong ${products.length.toLocaleString('en-US')} sản phẩm theo tên, thương hiệu, nhóm, store...`
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="crh-input pl-10 pr-4 py-2 w-full text-xs sm:text-[13px]"
            />
          </div>

          {/* Primary Filters & View Toggle */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              id="product-store-filter"
              aria-label="Lọc theo store"
              value={effectiveSelectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="crh-select py-2 px-3 max-w-[190px]"
            >
              <option value="ALL">
                Tất cả store ({effectiveShowArchived ? stores.length : activeStoresCount})
              </option>
              {storeSummaries.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.isOwnStore ? '★ ' : ''}
                  {st.name}{st.isArchived ? ' [Lưu trữ]' : ''} ({st.count})
                </option>
              ))}
            </select>

            <div className="relative flex items-center">
              <ArrowUpDown className="w-3.5 h-3.5 absolute left-2.5 text-slate-400 pointer-events-none" aria-hidden />
              <select
                aria-label="Sắp xếp sản phẩm"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="crh-select pl-8 pr-3 py-2"
              >
                <option value="newest">Mới cập nhật nhất</option>
                <option value="launch_newest">Mới đăng trên store</option>
                <option value="tr_best">Trending Rank (TR thấp nhất)</option>
                <option value="r_best">Rank bán (R thấp nhất)</option>
                <option value="price_asc">Giá thấp → cao</option>
                <option value="price_desc">Giá cao → thấp</option>
                <option value="discount_desc">Giảm giá sâu nhất</option>
                <option value="variants_desc">Nhiều biến thể nhất</option>
                <option value="title_asc">Tên A → Z</option>
              </select>
            </div>

            {/* Grid vs Table vs Grouped by Store Toggle */}
            <div
              className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200/80"
              role="group"
              aria-label="Kiểu hiển thị"
            >
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-pressed={viewMode === 'grid'}
                title="Xem dạng lưới ảnh"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'grid'
                    ? 'bg-white text-slate-900 shadow-crh-pill'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden />
                <span className="hidden sm:inline">Lưới</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-pressed={viewMode === 'table'}
                title="Xem dạng bảng dữ liệu"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'table'
                    ? 'bg-white text-slate-900 shadow-crh-pill'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" aria-hidden />
                <span className="hidden sm:inline">Bảng</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('by_store')}
                aria-pressed={viewMode === 'by_store'}
                title="Chia nhóm tách biệt theo từng Store"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  viewMode === 'by_store'
                    ? 'bg-white text-slate-900 shadow-crh-pill'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <StoreIcon className="w-3.5 h-3.5" aria-hidden />
                <span className="hidden sm:inline">Theo Store</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="crh-btn-primary px-3.5 py-2 text-xs"
            >
              <Plus className="w-4 h-4" aria-hidden />
              Thêm Sản phẩm
            </button>
          </div>
        </div>

        {/* Category / Group Quick-Filter Ribbon + Instant Facets */}
        {products.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
              <button
                type="button"
                onClick={() => setSelectedGroup('ALL')}
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                  selectedGroup === 'ALL'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                }`}
              >
                Tất cả <span className="font-mono ml-1 opacity-80">{groupCounts.total.toLocaleString('en-US')}</span>
              </button>
              {groupCounts.groups.map(([group, count]) => (
                <button
                  key={group}
                  type="button"
                  onClick={() => setSelectedGroup(selectedGroup === group ? 'ALL' : group)}
                  className={`shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                    selectedGroup === group
                      ? 'bg-coral-500 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900'
                  }`}
                >
                  {group} <span className="font-mono ml-1 opacity-80">{count.toLocaleString('en-US')}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 max-w-full">
              <button
                type="button"
                onClick={() => setOnlyDiscounted((v) => !v)}
                aria-pressed={onlyDiscounted}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  onlyDiscounted
                    ? 'bg-rose-50 border-rose-300 text-rose-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Tag className="w-3 h-3" aria-hidden />
                Đang giảm giá
              </button>
              <button
                type="button"
                onClick={() => setOnlyWithVariants((v) => !v)}
                aria-pressed={onlyWithVariants}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  onlyWithVariants
                    ? 'bg-cerulean-50 border-cerulean-300 text-cerulean-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Layers className="w-3 h-3" aria-hidden />
                Có biến thể
              </button>
              <select
                id="product-state-filter"
                aria-label="Lọc theo trạng thái vòng đời"
                value={selectedState}
                onChange={(e) => setSelectedState(e.target.value)}
                className="max-w-[155px] truncate rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 focus:outline-none focus:border-coral-500"
              >
                <option value="ALL">Mọi giai đoạn</option>
                {Object.entries(WORKFLOW_STATE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo dịp"
                value={selectedOccasion}
                onChange={(e) => setSelectedOccasion(e.target.value as 'ALL' | OccasionId)}
                className={`max-w-[170px] truncate rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none focus:border-coral-500 ${
                  selectedOccasion !== 'ALL' ? 'bg-cerulean-50 border-cerulean-300 text-cerulean-700' : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <option value="ALL">Mọi dịp</option>
                {selectedOccasion !== 'ALL' && !facetCounts.occasions.some(([o]) => o === selectedOccasion) && (
                  <option value={selectedOccasion}>{OCCASION_LABELS[selectedOccasion]} (0)</option>
                )}
                {facetCounts.occasions.map(([o, n]) => (
                  <option key={o} value={o}>
                    {OCCASION_LABELS[o]} ({n.toLocaleString('en-US')})
                  </option>
                ))}
              </select>
              <select
                aria-label="Lọc theo người nhận"
                value={selectedRecipient}
                onChange={(e) => setSelectedRecipient(e.target.value as 'ALL' | RecipientId)}
                className={`max-w-[170px] truncate rounded-full border px-2.5 py-1 text-[11px] font-semibold focus:outline-none focus:border-coral-500 ${
                  selectedRecipient !== 'ALL' ? 'bg-cerulean-50 border-cerulean-300 text-cerulean-700' : 'bg-white border-slate-200 text-slate-600'
                }`}
              >
                <option value="ALL">Mọi người nhận</option>
                {facetCounts.recipients.map(([r, n]) => (
                  <option key={r} value={r}>
                    {RECIPIENT_LABELS[r]} ({n.toLocaleString('en-US')})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setOnlyPersonalised((v) => !v)}
                aria-pressed={onlyPersonalised}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  onlyPersonalised ? 'bg-cerulean-50 border-cerulean-300 text-cerulean-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Gift className="w-3 h-3" aria-hidden />
                Cá nhân hoá
              </button>
              <button
                type="button"
                onClick={() => setOnlyRanked((v) => !v)}
                aria-pressed={onlyRanked}
                title="Chỉ sản phẩm có R hoặc TR từ nguồn tin cậy"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  onlyRanked ? 'bg-cerulean-50 border-cerulean-300 text-cerulean-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <TrendingUp className="w-3 h-3" aria-hidden />
                Có R/TR
              </button>
              <button
                type="button"
                onClick={() => setOnlyShortlist((v) => !v)}
                aria-pressed={onlyShortlist}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  onlyShortlist ? 'bg-amber-50 border-amber-300 text-amber-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Star className="w-3 h-3" fill={onlyShortlist ? 'currentColor' : 'none'} aria-hidden />
                Shortlist
              </button>
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                Giá
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={priceMin}
                  onChange={(e) => setPriceMin(e.target.value)}
                  placeholder="từ"
                  aria-label="Giá tối thiểu"
                  className="w-12 bg-transparent font-mono text-slate-800 focus:outline-none"
                />
                –
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  value={priceMax}
                  onChange={(e) => setPriceMax(e.target.value)}
                  placeholder="đến"
                  aria-label="Giá tối đa"
                  className="w-12 bg-transparent font-mono text-slate-800 focus:outline-none"
                />
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-rose-600 hover:bg-rose-50 transition-colors"
                >
                  Xóa lọc
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Active Occasion Context Banner */}
      {selectedOccasion !== 'ALL' && displayTotal > 0 && (
        <div
          role="region"
          aria-label={`Bộ lọc dịp ${OCCASION_LABELS[selectedOccasion]}`}
          className="rounded-2xl border border-coral-200/80 bg-coral-50/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Calendar className="w-4 h-4 text-coral-700 shrink-0" aria-hidden />
            <span className="font-semibold text-slate-900">
              Đang lọc theo dịp:{' '}
              <strong className="text-coral-700">{OCCASION_LABELS[selectedOccasion]}</strong>
            </span>
            <span className="font-mono text-[11px] text-slate-600 tabular-nums">
              ({displayTotal.toLocaleString('en-US')} sản phẩm)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEdit && onHuntOccasion && (
              <button
                type="button"
                onClick={() => onHuntOccasion(selectedOccasion)}
                className="crh-btn-secondary px-3 py-1.5 text-[11px]"
              >
                <Compass className="w-3.5 h-3.5 text-coral-600" aria-hidden />
                Săn thêm cho dịp này
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedOccasion('ALL')}
              aria-label="Bỏ lọc dịp"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 hover:text-slate-900 hover:bg-white/80 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden />
              Bỏ lọc dịp
            </button>
          </div>
        </div>
      )}

      {/* Results Summary & Top Pagination Bar */}
      {products.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-500">
          <div>
            {viewMode === 'by_store' ? (
              <>
                Đang chia{' '}
                <strong className="font-mono text-slate-900">{filtered.length.toLocaleString('en-US')}</strong> sản phẩm
                thành <strong className="font-mono text-slate-900">{groupedByStore.length}</strong> nhóm Store tách biệt
                <span className="hidden sm:inline text-slate-400"> · Bấm &ldquo;Chỉ xem store này&rdquo; để phân tích sâu từng đối thủ</span>
              </>
            ) : (
              <>
                Hiển thị{' '}
                <strong className="font-mono text-slate-900">
                  {displayTotal === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, displayTotal)}
                </strong>{' '}
                trong <strong className="font-mono text-slate-900">{displayTotal.toLocaleString('en-US')}</strong> sản phẩm
                {useServerPagination && (
                  <span className="ml-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-mono text-slate-500">
                    {serverPageState.loading ? 'Đang tải trang...' : serverPageState.error ? 'Dự phòng bộ nhớ cục bộ' : 'Phân trang máy chủ'}
                  </span>
                )}
              </>
            )}
            {useServerPagination && serverPageState.error && (
              <span className="ml-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800">
                <span>Lỗi tải trang máy chủ: {serverPageState.error}</span>
                <button
                  type="button"
                  onClick={() => setServerRetryNonce((n) => n + 1)}
                  className="underline font-bold hover:text-amber-950"
                >
                  Thử lại
                </button>
              </span>
            )}
            {hiddenAddOnCount > 0 && (
              <span
                className="text-slate-400"
                title="Listing phụ kiện/dịch vụ (bảo hiểm vận chuyển, gói quà, phí tuỳ chọn…) không phải sản phẩm nghiên cứu"
              >
                {' '}· đã ẩn {hiddenAddOnCount.toLocaleString('en-US')} phụ kiện/dịch vụ
              </span>
            )}
            {displayTotal > 0 && (
              <button
                type="button"
                onClick={exportFilteredCsv}
                className="ml-2 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Download className="w-3 h-3" aria-hidden />
                Xuất CSV ({filtered.length.toLocaleString('en-US')})
              </button>
            )}
          </div>

          {viewMode !== 'by_store' && totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="crh-btn-secondary px-2.5 py-1 text-xs"
                aria-label="Trang trước"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono text-xs font-semibold text-slate-700 px-2 tabular-nums">
                Trang {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="crh-btn-secondary px-2.5 py-1 text-xs"
                aria-label="Trang sau"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Empty States */}
      {products.length === 0 ? (
        <div role="status" className="crh-card p-12 text-center space-y-3.5">
          <div className="w-14 h-14 rounded-2xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center mx-auto">
            {selectedOccasion !== 'ALL' ? <Calendar className="w-7 h-7" /> : <ShoppingBag className="w-7 h-7" />}
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {selectedOccasion !== 'ALL'
              ? `Chưa có sản phẩm nào cho dịp ${OCCASION_LABELS[selectedOccasion]}`
              : 'Workspace này chưa có sản phẩm nào được lưu'}
          </h3>
          <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
            {selectedOccasion !== 'ALL'
              ? `Kho hiện chưa có sản phẩm nào được gắn dịp ${OCCASION_LABELS[selectedOccasion]}. Quét ngay sản phẩm trend đa sàn (Etsy, Shopify D2C, Amazon, TikTok) và đối thủ đang chạy ads cho dịp này.`
              : 'Thêm store đối thủ rồi bấm Crawl sản phẩm để tự động kéo toàn bộ danh mục về đây, hoặc thêm thủ công sản phẩm đầu tiên.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {selectedOccasion !== 'ALL' && canEdit && onHuntOccasion ? (
              <>
                <button
                  type="button"
                  onClick={() => onHuntOccasion(selectedOccasion)}
                  className="crh-btn-primary px-4 py-2.5 text-xs"
                >
                  <Compass className="w-4 h-4" aria-hidden />
                  Săn Trend cho dịp {OCCASION_LABELS[selectedOccasion]}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOccasion('ALL')}
                  className="crh-btn-secondary px-4 py-2.5 text-xs"
                >
                  Bỏ lọc dịp
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="crh-btn-primary px-4 py-2.5 text-xs"
              >
                <Plus className="w-4 h-4" /> Thêm Sản phẩm Đầu tiên
              </button>
            )}
          </div>
        </div>
      ) : displayTotal === 0 && !serverPageState.loading ? (
        <div role="status" className="crh-card p-10 text-center space-y-3.5">
          {selectedOccasion !== 'ALL' && workspaceOccasionCount === 0 ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-coral-50 border border-coral-200/80 text-coral-600 flex items-center justify-center mx-auto">
                <Calendar className="w-6 h-6" aria-hidden />
              </div>
              <h3 className="text-sm font-bold text-slate-900">
                Chưa có sản phẩm nào cho dịp {OCCASION_LABELS[selectedOccasion]}
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                Catalog hiện tại của workspace chưa có sản phẩm nào khớp dịp {OCCASION_LABELS[selectedOccasion]}. Bạn có thể quét trực tiếp sản phẩm trend &amp; đối thủ quốc tế cho dịp này ngay tại đây.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {canEdit && onHuntOccasion && (
                  <button
                    type="button"
                    onClick={() => onHuntOccasion(selectedOccasion)}
                    className="crh-btn-primary px-4 py-2 text-xs"
                  >
                    <Compass className="w-3.5 h-3.5" aria-hidden />
                    Săn Trend cho dịp {OCCASION_LABELS[selectedOccasion]}
                  </button>
                )}
                <button type="button" onClick={resetFilters} className="crh-btn-secondary px-4 py-2 text-xs">
                  Xem toàn bộ kho
                </button>
              </div>
            </>
          ) : selectedOccasion !== 'ALL' && workspaceOccasionCount > 0 ? (
            <>
              <h3 className="text-sm font-bold text-slate-900">
                Không có sản phẩm dịp {OCCASION_LABELS[selectedOccasion]} khớp các bộ lọc phụ
              </h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Kho đang có <strong className="font-mono text-slate-900">{workspaceOccasionCount.toLocaleString('en-US')}</strong> sản phẩm dịp{' '}
                {OCCASION_LABELS[selectedOccasion]}, nhưng đang bị ẩn bởi bộ lọc khác (store, giá, từ khóa, trạng thái…).
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={resetOtherFiltersKeepOccasion}
                  className="crh-btn-secondary px-4 py-2 text-xs"
                >
                  Chỉ giữ lọc dịp {OCCASION_LABELS[selectedOccasion]}
                </button>
                <button type="button" onClick={resetFilters} className="crh-btn-secondary px-4 py-2 text-xs">
                  Đặt lại toàn bộ bộ lọc
                </button>
              </div>
            </>
          ) : (
            <>
              <h3 className="text-sm font-bold text-slate-900">
                Không có sản phẩm nào khớp bộ lọc hiện tại
              </h3>
              <button type="button" onClick={resetFilters} className="crh-btn-secondary px-4 py-2 text-xs">
                Đặt lại toàn bộ bộ lọc
              </button>
            </>
          )}
        </div>
      ) : viewMode === 'by_store' ? (
        /* Grouped by Store View: Each competitor gets its own collapsible section with KPIs */
        <div data-tour="products-grid" className="space-y-4">
          {groupedByStore.map(({ summary, items }) => {
            const isCollapsed = !!collapsedStores[summary.id];
            const limit = expandedStoreLimits[summary.id] ?? STORE_PREVIEW_COUNT;
            const visibleItems = items.slice(0, limit);
            const remaining = items.length - visibleItems.length;

            return (
              <section
                key={summary.id}
                aria-label={`Danh mục sản phẩm của ${summary.name}`}
                className={`crh-card overflow-hidden ${summary.isOwnStore ? 'border-coral-300' : ''}`}
              >
                <div className="px-4 py-3.5 bg-slate-50/90 border-b border-slate-200/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedStores((prev) => ({ ...prev, [summary.id]: !prev[summary.id] }))
                      }
                      aria-expanded={!isCollapsed}
                      aria-label={isCollapsed ? `Mở rộng ${summary.name}` : `Thu gọn ${summary.name}`}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 transition-colors"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-4 h-4" aria-hidden />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden />
                      )}
                    </button>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-extrabold text-slate-900 truncate">{summary.name}</h3>
                        {summary.isOwnStore && (
                          <span className="px-1.5 py-0.5 rounded bg-coral-500 text-white text-[10px] font-bold">
                            CÔNG TY
                          </span>
                        )}
                        {summary.niche && (
                          <span className="px-2 py-0.5 rounded-md bg-cerulean-50 text-cerulean-700 border border-cerulean-200/70 text-[10px] font-semibold">
                            {summary.niche}
                          </span>
                        )}
                        {summary.url && summary.domain && (
                          <a
                            href={summary.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-coral-600 hover:underline"
                          >
                            {summary.domain} <ExternalLink className="w-3 h-3" aria-hidden />
                          </a>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                        <span>
                          <strong className="text-slate-900">{items.length.toLocaleString('en-US')}</strong> sản phẩm khớp
                          {items.length !== summary.count && ` / ${summary.count.toLocaleString('en-US')} tổng`}
                        </span>
                        {summary.avgPrice != null && (
                          <span>
                            Giá TB:{' '}
                            <strong className="text-slate-800">
                              {formatPrice(summary.avgPrice, summary.currency)} {summary.currency}
                            </strong>
                            {summary.minPrice != null && summary.maxPrice != null && (
                              <span className="text-slate-400">
                                {' '}
                                ({formatPrice(summary.minPrice, summary.currency)}–
                                {formatPrice(summary.maxPrice, summary.currency)})
                              </span>
                            )}
                          </span>
                        )}
                        {summary.discountedCount > 0 && (
                          <span className="text-rose-700">{summary.discountedCount} giảm giá</span>
                        )}
                        {summary.rankedCount > 0 && (
                          <span className="text-emerald-700">{summary.rankedCount} có R/TR</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    {effectiveSelectedStore !== summary.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStore(summary.id);
                          setViewMode('grid');
                        }}
                        className="crh-btn-coral-soft px-3 py-1.5 text-xs"
                      >
                        Chỉ xem store này →
                      </button>
                    )}
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="p-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                      {visibleItems.map((item) => renderProductCard(item, { hideStoreBadge: true }))}
                    </div>

                    {remaining > 0 && (
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500">
                          Đang hiện{' '}
                          <strong className="font-mono text-slate-800">{visibleItems.length}</strong> /{' '}
                          <strong className="font-mono text-slate-800">{items.length.toLocaleString('en-US')}</strong>{' '}
                          sản phẩm của <strong>{summary.name}</strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStoreLimits((prev) => ({
                                ...prev,
                                [summary.id]: (prev[summary.id] ?? STORE_PREVIEW_COUNT) + 12,
                              }))
                            }
                            className="crh-btn-secondary px-3 py-1.5 text-xs"
                          >
                            Mở rộng thêm (+{Math.min(12, remaining)})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStore(summary.id);
                              setViewMode('grid');
                            }}
                            className="crh-btn-primary px-3 py-1.5 text-xs"
                          >
                            Xem toàn bộ {items.length.toLocaleString('en-US')} SP →
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : viewMode === 'grid' ? (
        /* Flagship Visual Gallery Grid */
        <div data-tour="products-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {pageItems.map((item) =>
            renderProductCard(item, { hideStoreBadge: effectiveSelectedStore !== 'ALL' })
          )}
        </div>
      ) : (
        /* Compact High-Density Data Table */
        <div data-tour="products-grid" className="crh-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/90 text-slate-500 border-b border-slate-200/90">
                <tr>
                  <th className="p-3 w-10 text-center">
                    <span className="sr-only">So sánh</span>
                  </th>
                  <th className="p-3 w-14">
                    <span className="sr-only">Ảnh</span>
                  </th>
                  {headerSort('Sản phẩm', 'title_asc', null, 'left')}
                  <th className="p-3 text-left font-bold uppercase tracking-wider text-[10px]">Store</th>
                  <th className="p-3 text-left font-bold uppercase tracking-wider text-[10px]">Nhóm</th>
                  <th className="p-3 text-center font-bold uppercase tracking-wider text-[10px]">
                    <span className="inline-flex items-center gap-2">
                      <button type="button" onClick={() => setSortBy('r_best')} className={`uppercase hover:text-slate-900 ${sortBy === 'r_best' ? 'text-slate-900 underline' : ''}`} aria-pressed={sortBy === 'r_best'}>R</button>
                      /
                      <button type="button" onClick={() => setSortBy('tr_best')} className={`uppercase hover:text-slate-900 ${sortBy === 'tr_best' ? 'text-slate-900 underline' : ''}`} aria-pressed={sortBy === 'tr_best'}>TR</button>
                    </span>
                  </th>
                  {headerSort('Giá bán', 'price_asc', 'price_desc', 'right')}
                  <th className="p-3 text-right font-bold uppercase tracking-wider text-[10px]">Giá gốc</th>
                  {headerSort('Biến thể', null, 'variants_desc', 'right')}
                  {headerSort('Cập nhật', null, 'newest', 'right')}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageItems.map(({ product, group, niche, rankMetrics, discount, store }) => {
                  const isSelected = detailProduct?.id === product.id;
                  const isChecked = compareIds.includes(product.id);
                  const updated = product.observations?.[0]?.observedAt || product.updatedAt;
                  return (
                    <tr
                      key={product.id}
                      onClick={() => openInspector(product)}
                      className={`cursor-pointer transition-colors align-middle ${
                        isSelected ? 'bg-coral-50/70' : 'hover:bg-slate-50/90'
                      }`}
                    >
                      <td className="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleCompare(product.id)}
                          aria-label={`Chọn ${product.title} để so sánh`}
                          className="accent-coral-500 rounded cursor-pointer"
                        />
                      </td>
                      <td className="p-2.5">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt=""
                            loading="lazy"
                            className="w-11 h-11 rounded-lg object-cover object-top bg-slate-100 border border-slate-200/70"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-slate-100 border border-slate-200/70 flex items-center justify-center text-slate-300">
                            <Package className="w-4 h-4" />
                          </div>
                        )}
                      </td>
                      <td className="p-3 max-w-sm">
                        <div className="flex items-center gap-1.5">
                          {renderShortlistStar(product)}
                          <div className="font-bold text-slate-900 hover:text-coral-600 line-clamp-1">
                            {product.title}
                          </div>
                        </div>
                        <a
                          href={product.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-[11px] text-slate-400 hover:text-coral-600 inline-flex items-center gap-1 mt-0.5"
                        >
                          mở trang gốc <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </td>
                      <td className="p-3 whitespace-nowrap font-semibold text-slate-700">{store}</td>
                      <td className="p-3 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-[11px]">
                          {group}
                        </span>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap font-mono text-[11px] tabular-nums">
                        {rankMetrics.rCurrent !== null || rankMetrics.trCurrent !== null ? (
                          <span className="inline-flex items-center gap-1">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-bold">
                              R{rankMetrics.rCurrent != null ? `#${rankMetrics.rCurrent}` : '—'}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                              TR{rankMetrics.trCurrent != null ? `#${rankMetrics.trCurrent}` : '—'}
                            </span>
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono font-bold tabular-nums whitespace-nowrap text-slate-900">
                        {product.salePrice != null
                          ? `${formatPrice(product.salePrice, product.currency)} ${product.currency}`
                          : '—'}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {discount > 0 && product.originalPrice != null ? (
                          <span className="text-slate-400 line-through">
                            {formatPrice(product.originalPrice, product.currency)}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono font-semibold tabular-nums text-slate-700">
                        {product.variants?.length || '—'}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap text-slate-500 font-mono text-[11px] tabular-nums">
                        {updated ? new Date(updated).toLocaleDateString('vi-VN') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bottom Pagination Bar */}
      {viewMode !== 'by_store' && totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => {
              setPage((p) => Math.max(1, p - 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="crh-btn-secondary px-3.5 py-2 text-xs"
          >
            <ChevronLeft className="w-3.5 h-3.5" /> Trang trước
          </button>
          <span className="font-mono text-xs font-bold text-slate-700 px-3 tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => {
              setPage((p) => Math.min(totalPages, p + 1));
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="crh-btn-secondary px-3.5 py-2 text-xs"
          >
            Trang sau <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Compare Action Bar when products are checked */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-900 text-white border border-coral-500/40 shadow-crh-pop">
          <span className="text-xs font-semibold">
            Đã chọn <strong className="font-mono text-coral-300">{compareIds.length}/4</strong> sản phẩm
          </span>
          {onCompareProducts && (
            <button
              type="button"
              disabled={compareIds.length < 2}
              onClick={() => onCompareProducts(compareIds)}
              className="crh-btn-primary px-3.5 py-1.5 text-xs"
            >
              <GitCompare className="w-3.5 h-3.5" /> So sánh ngay
            </button>
          )}
          <button
            type="button"
            onClick={() => setCompareIds([])}
            className="text-xs text-slate-400 hover:text-white px-2 py-1"
          >
            Bỏ chọn
          </button>
        </div>
      )}

      {/* Viewport-Anchored Right-Side Product Inspector Drawer (Portal) */}
      <SlideOverDrawer
        open={!!detailProduct}
        onClose={() => setDetailProduct(null)}
        title={detailProduct?.title || ''}
        subtitle={
          detailProduct && (
            <div className="flex items-center gap-2 flex-wrap text-[11px]">
              <span className="font-bold text-coral-700 bg-coral-50 px-2 py-0.5 rounded-md">
                {storeName(detailProduct)}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                {classifyProductGroup(detailProduct.title, detailProduct.category)}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/70 font-medium">
                {DATA_MODE_LABELS[detailProduct.dataMode] || detailProduct.dataMode}
              </span>
              <a
                href={detailProduct.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-coral-600 hover:underline font-medium"
              >
                Mở trang gốc <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )
        }
      >
        {detailProduct && (
          <div className="space-y-5">
            {/* Key Metric Strip + Quick Actions */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold text-slate-500">Giá bán quan sát</div>
                <div className="mt-0.5 flex items-baseline gap-2.5 flex-wrap">
                  <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900">
                    {detailProduct.salePrice != null
                      ? `${formatPrice(detailProduct.salePrice, detailProduct.currency)} ${detailProduct.currency}`
                      : '—'}
                  </span>
                  {discountOf(detailProduct) > 0 && detailProduct.originalPrice != null && (
                    <>
                      <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                        {formatPrice(detailProduct.originalPrice, detailProduct.currency)} {detailProduct.currency}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-mono text-[11px] font-bold">
                        -{Math.round(discountOf(detailProduct) * 100)}%
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const p = detailProduct;
                    setDetailProduct(null);
                    onSelectForProfitCalc(p);
                  }}
                  className="crh-btn-primary px-3 py-2 text-xs"
                >
                  <Calculator className="w-3.5 h-3.5" /> Tính Lợi nhuận
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = detailProduct;
                    setDetailProduct(null);
                    onSelectForScoring(p);
                  }}
                  className="crh-btn-secondary px-3 py-2 text-xs"
                >
                  <Award className="w-3.5 h-3.5 text-coral-500" /> Chấm điểm
                </button>
                {onLaunchExperiment && (
                  <button
                    type="button"
                    onClick={() => {
                      const p = detailProduct;
                      setDetailProduct(null);
                      onLaunchExperiment(p);
                    }}
                    className="crh-btn-coral-soft px-3 py-2 text-xs"
                  >
                    <FlaskConical className="w-3.5 h-3.5" /> Test Ads
                  </button>
                )}
              </div>
            </div>

            {detailMessage && (
              <div
                role="status"
                className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800"
              >
                {detailMessage}
              </div>
            )}

            {/* Inspector Sub-Tabs */}
            <div className="grid grid-cols-5 rounded-xl bg-slate-100 p-1 border border-slate-200/80 w-full gap-0.5">
              {(
                [
                  ['overview', 'Tổng quan'],
                  ['variants', `Biến thể (${detailProduct.variants?.length || 0})`],
                  ['history', `Giá & Rank (${detailProduct.observations?.length || 0})`],
                  ['ads', 'Ads & Test'],
                  ['edit', 'Sửa'],
                ] as const
              ).map(([tabId, tabLabel]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setInspectorTab(tabId)}
                  className={`whitespace-nowrap py-1.5 px-1.5 rounded-lg text-[11px] font-semibold transition-colors truncate ${
                    inspectorTab === tabId
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tabLabel}
                </button>
              ))}
            </div>

            {/* Tab 1: Overview & Multi-Image Gallery */}
            {inspectorTab === 'overview' && (
              <div className="space-y-4">
                {/* Dual-Rank (R & TR) Telemetry Card — surfaced immediately at top for fast analyst scanning */}
                {(() => {
                  const rm = extractDualRankMetrics(detailProduct);
                  const nicheLabel = classifyProductNiche(
                    detailProduct,
                    detailProduct.storeId ? storeById.get(detailProduct.storeId) : undefined
                  );
                  return (
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-coral-500" />
                          Xếp hạng R &amp; Trending Rank (TR) · <span className="text-cerulean-700">{nicheLabel}</span>
                        </div>
                        <SignalBadge signal={rm.signal} />
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug">{rm.signalReason}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-cerulean-700">
                            <span>Rank bán (R)</span>
                            <span className="font-mono text-sm text-slate-900">
                              {rm.rCurrent != null ? `#${rm.rCurrent}` : '—'}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 font-mono text-[10px] text-center">
                            {([['R14', rm.r14], ['R7', rm.r7], ['R3', rm.r3], ['R1', rm.r1]] as const).map(([k, v]) => (
                              <div key={k} className="rounded bg-slate-50 px-1 py-0.5">
                                <div className="text-slate-400 text-[9px]">{k}</div>
                                <div className="font-bold text-slate-800">{v != null ? `#${v}` : '—'}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-white border border-slate-200/80 space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-amber-800">
                            <span>Trending Rank (TR)</span>
                            <span className="font-mono text-sm text-slate-900">
                              {rm.trCurrent != null ? `#${rm.trCurrent}` : '—'}
                            </span>
                          </div>
                          <div className="grid grid-cols-4 gap-1 font-mono text-[10px] text-center">
                            {([['TR14', rm.tr14], ['TR7', rm.tr7], ['TR3', rm.tr3], ['TR1', rm.tr1]] as const).map(([k, v]) => (
                              <div key={k} className="rounded bg-slate-50 px-1 py-0.5">
                                <div className="text-slate-400 text-[9px]">{k}</div>
                                <div className="font-bold text-slate-800">{v != null ? `#${v}` : '—'}</div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {detailGallery.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="aspect-[16/10] rounded-2xl bg-slate-100 border border-slate-200/80 overflow-hidden flex items-center justify-center">
                      <img
                        src={activeImage || detailGallery[0]}
                        alt={detailProduct.title}
                        className="max-h-full max-w-full object-contain"
                      />
                    </div>
                    {detailGallery.length > 1 && (
                      <div className="flex gap-2 overflow-x-auto pb-1">
                        {detailGallery.map((imgUrl) => (
                          <button
                            key={imgUrl}
                            type="button"
                            onClick={() => setActiveImage(imgUrl)}
                            className={`w-16 h-16 shrink-0 rounded-xl overflow-hidden border-2 transition-colors ${
                              (activeImage || detailGallery[0]) === imgUrl
                                ? 'border-coral-500'
                                : 'border-slate-200 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Workflow Stage Selector + decision log */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-slate-700">Giai đoạn nghiên cứu</div>
                  <input
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    maxLength={500}
                    aria-label="Lý do chuyển giai đoạn"
                    placeholder="Lý do (tuỳ chọn) — lưu vào nhật ký khi bấm chuyển giai đoạn"
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:outline-none focus:border-coral-500"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(WORKFLOW_STATE_LABELS).map(([stateKey, stateLabel]) => {
                      const active = detailProduct.workflowState === stateKey;
                      return (
                        <button
                          key={stateKey}
                          type="button"
                          onClick={() =>
                            runDetailAction(
                              async () => {
                                await onUpdateWorkflowState(detailProduct.id, stateKey as ResearchWorkflowState, decisionReason.trim() || undefined);
                                setDecisionReason('');
                              },
                              `Đã chuyển sang giai đoạn "${stateLabel}".`
                            )
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-coral-500 text-white border-coral-500'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {stateLabel}
                        </button>
                      );
                    })}
                  </div>
                  {(detailProduct.decisionLog?.length || 0) > 0 && (
                    <ol className="space-y-1 border-l-2 border-slate-200 pl-3 text-[11px] text-slate-600" aria-label="Nhật ký quyết định">
                      {[...(detailProduct.decisionLog || [])].reverse().slice(0, 5).map((d, i) => (
                        <li key={`${d.at}-${i}`}>
                          <span className="font-mono text-slate-400">
                            {d.at.slice(8, 10)}/{d.at.slice(5, 7)}
                          </span>{' '}
                          <strong className="text-slate-800">{d.by}</strong>: {WORKFLOW_STATE_LABELS[d.from] || d.from} →{' '}
                          <strong className="text-slate-800">{WORKFLOW_STATE_LABELS[d.to] || d.to}</strong>
                          {d.reason && <span className="text-slate-500"> — {d.reason}</span>}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                {/* Metadata Facts */}
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <dt className="text-[11px] text-slate-500">Thương hiệu</dt>
                    <dd className="font-bold text-slate-900 mt-0.5">{detailProduct.brand || '—'}</dd>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <dt className="text-[11px] text-slate-500">Danh mục gốc</dt>
                    <dd className="font-bold text-slate-900 mt-0.5">{detailProduct.category || '—'}</dd>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                    <dt className="text-[11px] text-slate-500">Độ đầy đủ hồ sơ</dt>
                    <dd className="font-mono font-bold text-coral-600 mt-0.5">{detailProduct.completenessScore}%</dd>
                  </div>
                </dl>

                <TrendSeasonalityPanel
                  workspaceId={workspaceId}
                  title={detailProduct.title}
                  market={detailProduct.market || defaultMarket || 'US'}
                />

                {detailProduct.description && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-bold text-slate-700">Mô tả sản phẩm</h4>
                    <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line bg-slate-50/70 p-4 rounded-xl border border-slate-200/70">
                      {detailProduct.description}
                    </p>
                  </div>
                )}

                {detailProduct.reviewRating ? (
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200/80 px-3 py-1.5 rounded-xl">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {detailProduct.reviewRating} ({detailProduct.reviewCount?.toLocaleString()} reviews)
                  </div>
                ) : null}
              </div>
            )}

            {/* Tab 2: Variants Matrix */}
            {inspectorTab === 'variants' && (
              <div className="space-y-3">
                {!detailProduct.variants?.length ? (
                  <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500">
                    Chưa có danh sách biến thể cho sản phẩm này.
                  </div>
                ) : (
                  <div className="rounded-xl border border-slate-200/90 overflow-hidden">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="p-2.5 text-left font-bold">Biến thể</th>
                          <th className="p-2.5 text-left font-bold">SKU</th>
                          <th className="p-2.5 text-right font-bold">Giá</th>
                          <th className="p-2.5 text-right font-bold">Kho</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {detailProduct.variants.map((v, idx) => (
                          <tr key={v.sku || `${v.title}-${idx}`} className="hover:bg-slate-50/70">
                            <td className="p-2.5 font-semibold text-slate-900">{v.title}</td>
                            <td className="p-2.5 font-mono text-[11px] text-slate-500">{v.sku || '—'}</td>
                            <td className="p-2.5 text-right font-mono font-bold tabular-nums text-slate-900">
                              {v.salePrice != null ? formatPrice(v.salePrice, v.currency || detailProduct.currency) : '—'}
                              {v.originalPrice != null && v.salePrice != null && v.originalPrice > v.salePrice && (
                                <span className="ml-1.5 text-[10px] text-slate-400 line-through font-normal">
                                  {formatPrice(v.originalPrice, v.currency || detailProduct.currency)}
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-right">
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  v.isAvailable !== false
                                    ? 'bg-emerald-50 text-emerald-700'
                                    : 'bg-slate-100 text-slate-500'
                                }`}
                              >
                                {v.isAvailable !== false ? 'Còn hàng' : 'Hết hàng'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: Price History & Quick Refresh */}
            {inspectorTab === 'history' && (
              <div className="space-y-4">
                {onRefreshPrice && (
                  <button
                    type="button"
                    disabled={detailBusy}
                    onClick={() =>
                      runDetailAction(
                        () => onRefreshPrice(detailProduct),
                        'Đã xếp lịch crawl lại giá từ trang gốc.'
                      )
                    }
                    className="crh-btn-primary px-4 py-2 text-xs"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${detailBusy ? 'animate-spin' : ''}`} />
                    Crawl lại giá từ trang gốc
                  </button>
                )}

                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-coral-500" />
                    Các lần ghi nhận giá
                  </h4>
                  {(detailProduct.observations || []).length === 0 ? (
                    <p className="text-xs text-slate-500">Chưa có lịch sử giá.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                      {(detailProduct.observations || []).map((obs, idx) => (
                        <li
                          key={obs.id || idx}
                          className="p-3 bg-white flex items-center justify-between gap-3 text-xs"
                        >
                          <div>
                            <div className="font-mono font-bold text-slate-900 tabular-nums flex items-center gap-2 flex-wrap">
                              <span>
                                {obs.salePrice != null ? `${formatPrice(obs.salePrice, obs.currency)} ${obs.currency}` : '—'}
                                {obs.originalPrice != null && obs.salePrice != null && obs.originalPrice > obs.salePrice && (
                                  <span className="ml-2 text-slate-400 line-through font-normal">
                                    {formatPrice(obs.originalPrice, obs.currency)}
                                  </span>
                                )}
                              </span>
                              {obs.salesRank != null && (
                                <span className="px-1.5 py-0.5 rounded bg-cerulean-50 text-cerulean-700 text-[10px]">
                                  R#{obs.salesRank}
                                </span>
                              )}
                              {obs.trendingRank != null && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px]">
                                  TR#{obs.trendingRank}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {obs.notes || obs.sourceMethod} · {obs.recordedBy || 'Worker'}
                            </div>
                          </div>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                            {new Date(obs.observedAt).toLocaleString('vi-VN')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Manual Price Observation Form */}
                <form
                  onSubmit={handleRecordObservation}
                  className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3 text-xs"
                >
                  <div className="font-bold text-slate-800">Ghi nhận mức giá &amp; Rank (R / TR) mới thủ công</div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="font-semibold text-slate-700">
                      Giá bán ({detailProduct.currency})
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={obsForm.salePrice}
                        onChange={(e) => setObsForm({ ...obsForm, salePrice: Number(e.target.value) })}
                        className="crh-input mt-1 w-full bg-white font-mono"
                      />
                    </label>
                    <label className="font-semibold text-slate-700">
                      Giá gốc (tuỳ chọn)
                      <input
                        type="number"
                        step="0.01"
                        value={obsForm.originalPrice || ''}
                        onChange={(e) => setObsForm({ ...obsForm, originalPrice: Number(e.target.value) })}
                        className="crh-input mt-1 w-full bg-white font-mono"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="font-semibold text-slate-700">
                      Rank bán R (thấp = tốt)
                      <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="VD: 18"
                        value={obsForm.salesRank}
                        onChange={(e) => setObsForm({ ...obsForm, salesRank: e.target.value })}
                        className="crh-input mt-1 w-full bg-white font-mono"
                      />
                    </label>
                    <label className="font-semibold text-slate-700">
                      Trending Rank TR (thấp = hot)
                      <input
                        type="number"
                        min={1}
                        step={1}
                        placeholder="VD: 7"
                        value={obsForm.trendingRank}
                        onChange={(e) => setObsForm({ ...obsForm, trendingRank: e.target.value })}
                        className="crh-input mt-1 w-full bg-white font-mono"
                      />
                    </label>
                  </div>
                  <label className="block font-semibold text-slate-700">
                    Ghi chú
                    <input
                      type="text"
                      value={obsForm.notes}
                      onChange={(e) => setObsForm({ ...obsForm, notes: e.target.value })}
                      placeholder="Ví dụ: Flash sale cuối tuần..."
                      className="crh-input mt-1 w-full bg-white"
                    />
                  </label>
                  <button type="submit" disabled={submittingObs} className="crh-btn-secondary px-3.5 py-2 text-xs">
                    {submittingObs ? 'Đang lưu...' : 'Lưu bản ghi giá'}
                  </button>
                </form>
              </div>
            )}

            {/* Tab 4: Ads Research & Campaign Testing */}
            {inspectorTab === 'ads' && (() => {
              const linkedAds = ads.filter(
                (a) => a.productId === detailProduct.id || (detailProduct.storeId && a.storeId === detailProduct.storeId)
              );
              const linkedExps = experiments.filter((e) => e.productId === detailProduct.id);
              const searchTerm = detailProduct.brand || storeName(detailProduct) || detailProduct.title.split(' ').slice(0, 4).join(' ');
              const productKeyword = detailProduct.title.split(' ').slice(0, 5).join(' ');
              const mkt = detailProduct.market || defaultMarket || 'VN';
              let domainQuery = searchTerm;
              try {
                domainQuery = new URL(detailProduct.url).hostname.replace(/^www\./, '');
              } catch {
                // fallback
              }

              return (
                <div className="space-y-5 text-xs">
                  {/* Direct External Ad Library Links for THIS product */}
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
                    <div className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-coral-500" />
                      Tra cứu nhanh Quảng cáo &amp; Xu hướng cho sản phẩm này ({mkt})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={generateMetaAdLibraryUrl(searchTerm, mkt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-blue-800 font-semibold transition"
                      >
                        Meta Ad Library ({searchTerm}) <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={generateMetaAdLibraryUrl(productKeyword, mkt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold transition"
                      >
                        Meta theo tên SP <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={generateTikTokCreativeCenterUrl(mkt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-obsidian-900 hover:bg-slate-800 text-white font-semibold transition"
                      >
                        TikTok Top Ads <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={generateGoogleTransparencyUrl(domainQuery, mkt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200/80 text-amber-900 font-semibold transition"
                      >
                        Google Ads ({domainQuery}) <ExternalLink className="w-3 h-3" />
                      </a>
                      <a
                        href={generateGoogleTrendsUrl(productKeyword, mkt)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200/80 text-emerald-800 font-semibold transition"
                      >
                        <TrendingUp className="w-3 h-3" /> Google Trends <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  {/* Launch AI Campaign Test */}
                  {onLaunchExperiment && (
                    <div className="p-4 rounded-2xl bg-coral-50/70 border border-coral-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="font-bold text-coral-700 flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4" />
                          Lập kế hoạch chạy Ads cho sản phẩm này
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          Tự động sinh 3 Hook 3 giây đầu, ngân sách test, CPA mục tiêu và luật cắt lỗ/scale từ giá &amp; Unit Economics.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const p = detailProduct;
                          setDetailProduct(null);
                          onLaunchExperiment(p);
                        }}
                        className="crh-btn-primary px-3.5 py-2 text-xs shrink-0"
                      >
                        <FlaskConical className="w-3.5 h-3.5" /> Tạo Campaign Test
                      </button>
                    </div>
                  )}

                  {/* Linked Competitor Ads */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-bold text-slate-800">Mẫu quảng cáo đối thủ liên quan ({linkedAds.length})</h4>
                      {onOpenAds && (
                        <button
                          type="button"
                          onClick={() => {
                            setDetailProduct(null);
                            onOpenAds();
                          }}
                          className="text-coral-600 font-semibold hover:underline"
                        >
                          Mở trung tâm Ads →
                        </button>
                      )}
                    </div>
                    {linkedAds.length === 0 ? (
                      <p className="text-slate-500 p-3 rounded-xl border border-dashed border-slate-200">
                        Chưa có mẫu quảng cáo nào gắn với sản phẩm/store này. Vào mục Đối thủ &amp; Crawl → Quảng cáo để bấm Quét Ads tự động.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {linkedAds.slice(0, 5).map((ad) => (
                          <li key={ad.id} className="p-3 rounded-xl border border-slate-200 bg-white space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-900">{ad.advertiserName} · {ad.platform.toUpperCase()}</span>
                              <a href={ad.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-coral-600 font-semibold hover:underline">
                                Nguồn ↗
                              </a>
                            </div>
                            {ad.hookText && <p className="text-slate-700">&ldquo;{ad.hookText}&rdquo;</p>}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Linked Campaign Experiments */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-slate-800">Chiến dịch thử nghiệm của sản phẩm ({linkedExps.length})</h4>
                    {linkedExps.length === 0 ? (
                      <p className="text-slate-500 p-3 rounded-xl border border-dashed border-slate-200">
                        Chưa có chiến dịch thử nghiệm nào cho sản phẩm này.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {linkedExps.map((exp) => (
                          <li key={exp.id} className="p-3 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{exp.campaignName || exp.hypothesis}</div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                {exp.adPlatform.toUpperCase()} · Đã chi {formatPrice(exp.currentSpend, exp.currency)} {exp.currency} · {exp.currentOrders} đơn
                              </div>
                            </div>
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
                              {exp.status}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Tab 5: Edit / Delete */}
            {inspectorTab === 'edit' && (
              <div className="space-y-5">
                {onUpdateProduct && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runDetailAction(async () => {
                        await onUpdateProduct(detailProduct.id, {
                          title: editForm.title,
                          brand: editForm.brand || undefined,
                          niche: editForm.niche.trim() || undefined,
                          category: editForm.category || 'General',
                          storeId: editForm.storeId || undefined,
                        });
                      }, 'Đã cập nhật thông tin sản phẩm.');
                    }}
                    className="space-y-3.5 text-xs"
                  >
                    <label className="block font-semibold text-slate-700">
                      Tên sản phẩm
                      <input
                        required
                        value={editForm.title}
                        onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                        className="crh-input mt-1.5 w-full"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block font-semibold text-slate-700">
                        Thương hiệu
                        <input
                          value={editForm.brand}
                          onChange={(e) => setEditForm({ ...editForm, brand: e.target.value })}
                          className="crh-input mt-1.5 w-full"
                        />
                      </label>
                      <label className="block font-semibold text-slate-700">
                        Danh mục
                        <input
                          value={editForm.category}
                          onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
                          className="crh-input mt-1.5 w-full"
                        />
                      </label>
                    </div>
                    <label className="block font-semibold text-slate-700">
                      Ngách (Niche)
                      <input
                        list="prod-edit-niche-presets"
                        value={editForm.niche}
                        onChange={(e) => setEditForm({ ...editForm, niche: e.target.value })}
                        placeholder="VD: Mỹ phẩm & Làm đẹp"
                        className="crh-input mt-1.5 w-full"
                      />
                      <datalist id="prod-edit-niche-presets">
                        {NICHE_PRESETS.map((n) => (
                          <option key={n.id} value={n.label} />
                        ))}
                      </datalist>
                    </label>
                    <label className="block font-semibold text-slate-700">
                      Gắn với Store
                      <select
                        value={editForm.storeId}
                        onChange={(e) => setEditForm({ ...editForm, storeId: e.target.value })}
                        className="crh-select mt-1.5 w-full"
                      >
                        <option value="">Không gắn store</option>
                        {stores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" disabled={detailBusy} className="crh-btn-primary px-4 py-2 text-xs">
                      <Pencil className="w-3.5 h-3.5" /> Lưu thay đổi
                    </button>
                  </form>
                )}

                {onDeleteProduct && (
                  <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs font-bold text-rose-700">Xóa sản phẩm khỏi Workspace</div>
                      <p className="text-[11px] text-slate-500">Hành động này không thể hoàn tác.</p>
                    </div>
                    <button
                      type="button"
                      disabled={detailBusy}
                      onClick={() => {
                        if (!window.confirm(`Xóa "${detailProduct.title}"?`)) return;
                        void runDetailAction(async () => {
                          await onDeleteProduct(detailProduct.id);
                          setDetailProduct(null);
                        }, 'Đã xóa sản phẩm.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Xóa sản phẩm
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </SlideOverDrawer>

      {/* Add Product Modal (Portal) */}
      <ModalDialog
        open={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Thêm Sản phẩm Mới"
        description="Ghi nhận thủ công một sản phẩm đối thủ vào không gian nghiên cứu."
      >
        <form onSubmit={handleCreateProduct} className="space-y-4 text-xs">
          <div>
            <label htmlFor="prod-title-input" className="block font-semibold text-slate-700 mb-1">
              Tên sản phẩm *
            </label>
            <input
              id="prod-title-input"
              required
              value={newProdForm.title}
              onChange={(e) => setNewProdForm({ ...newProdForm, title: e.target.value })}
              placeholder="Ví dụ: Áo Polo Nam Cafe Bo Trơn"
              className="crh-input w-full"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-url-input" className="block font-semibold text-slate-700 mb-1">
                URL sản phẩm *
              </label>
              <input
                id="prod-url-input"
                type="url"
                required
                value={newProdForm.url}
                onChange={(e) => setNewProdForm({ ...newProdForm, url: e.target.value })}
                placeholder="https://store.com/product/..."
                className="crh-input w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="prod-store-select" className="block font-semibold text-slate-700 mb-1">
                Store
              </label>
              <select
                id="prod-store-select"
                value={newProdForm.storeId}
                onChange={(e) => setNewProdForm({ ...newProdForm, storeId: e.target.value })}
                className="crh-select w-full"
              >
                <option value="">Chưa gắn store</option>
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="prod-price-input" className="block font-semibold text-slate-700 mb-1">
                Giá bán *
              </label>
              <input
                id="prod-price-input"
                type="number"
                step="0.01"
                required
                value={newProdForm.salePrice}
                onChange={(e) => setNewProdForm({ ...newProdForm, salePrice: e.target.value })}
                className="crh-input w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="prod-orig-input" className="block font-semibold text-slate-700 mb-1">
                Giá gốc
              </label>
              <input
                id="prod-orig-input"
                type="number"
                step="0.01"
                value={newProdForm.originalPrice}
                onChange={(e) => setNewProdForm({ ...newProdForm, originalPrice: e.target.value })}
                className="crh-input w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="prod-market-input" className="block font-semibold text-slate-700 mb-1">
                Thị trường
              </label>
              <select
                id="prod-market-input"
                value={newProdForm.market}
                onChange={(e) => setNewProdForm({ ...newProdForm, market: e.target.value })}
                className="crh-select w-full"
              >
                {SUPPORTED_MARKETS.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.flag} {m.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-brand-input" className="block font-semibold text-slate-700 mb-1">
                Thương hiệu
              </label>
              <input
                id="prod-brand-input"
                value={newProdForm.brand}
                onChange={(e) => setNewProdForm({ ...newProdForm, brand: e.target.value })}
                className="crh-input w-full"
              />
            </div>
            <div>
              <label htmlFor="prod-cat-input" className="block font-semibold text-slate-700 mb-1">
                Danh mục
              </label>
              <input
                id="prod-cat-input"
                value={newProdForm.category}
                onChange={(e) => setNewProdForm({ ...newProdForm, category: e.target.value })}
                className="crh-input w-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="prod-niche-input" className="block font-semibold text-slate-700 mb-1">
                Ngách (Niche)
              </label>
              <input
                id="prod-niche-input"
                list="prod-add-niche-presets"
                value={newProdForm.niche}
                onChange={(e) => setNewProdForm({ ...newProdForm, niche: e.target.value })}
                placeholder="VD: Mỹ phẩm & Làm đẹp"
                className="crh-input w-full"
              />
              <datalist id="prod-add-niche-presets">
                {NICHE_PRESETS.map((n) => (
                  <option key={n.id} value={n.label} />
                ))}
              </datalist>
            </div>
            <div>
              <label htmlFor="prod-r-input" className="block font-semibold text-slate-700 mb-1">
                Rank bán (R)
              </label>
              <input
                id="prod-r-input"
                type="number"
                min={1}
                step={1}
                placeholder="VD: 24"
                value={newProdForm.salesRank}
                onChange={(e) => setNewProdForm({ ...newProdForm, salesRank: e.target.value })}
                className="crh-input w-full font-mono"
              />
            </div>
            <div>
              <label htmlFor="prod-tr-input" className="block font-semibold text-slate-700 mb-1">
                Trending Rank (TR)
              </label>
              <input
                id="prod-tr-input"
                type="number"
                min={1}
                step={1}
                placeholder="VD: 9"
                value={newProdForm.trendingRank}
                onChange={(e) => setNewProdForm({ ...newProdForm, trendingRank: e.target.value })}
                className="crh-input w-full font-mono"
              />
            </div>
          </div>

          {createError && (
            <p role="alert" className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-rose-700 font-medium">
              {createError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="crh-btn-secondary px-4 py-2 text-xs"
            >
              Hủy
            </button>
            <button type="submit" disabled={submittingNewProd} className="crh-btn-primary px-5 py-2 text-xs">
              {submittingNewProd ? 'Đang tạo...' : 'Tạo Sản phẩm'}
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
