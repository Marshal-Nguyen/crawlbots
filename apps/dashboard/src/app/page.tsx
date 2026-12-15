'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { apiErrorMessage } from '@crh/shared';
import { LoginView, CreateWorkspaceView } from '@/components/AccessView';
import { Header } from '@/components/Header';
import { StoresView } from '@/components/StoresView';
import { ProductsView } from '@/components/ProductsView';
import { AdsView } from '@/components/AdsView';
import { CompareView } from '@/components/CompareView';
import { OpportunityView } from '@/components/OpportunityView';
import { ProfitCalcView } from '@/components/ProfitCalcView';
import { ExperimentsView, type ExperimentPrefill } from '@/components/ExperimentsView';
import { JobsView } from '@/components/JobsView';
import { ReportsView } from '@/components/ReportsView';
import { SettingsView } from '@/components/SettingsView';
import {
  WorkspaceEditModal,
  WorkspaceDeleteModal,
  type WorkspaceDataSummary,
} from '@/components/WorkspaceManagePanel';
import { NicheRadarView, type NicheRadarLaunchIntent, type RankSnapshotPayload } from '@/components/NicheRadarView';
import { NicheHunterDrawer, type NicheIngestResult } from '@/components/NicheHunterDrawer';
import { RndGuideCenter, type RndProgressStats } from '@/components/RndGuideCenter';
import { buildOccasionHuntPrefill, type NicheHunterLaunchPrefill } from '@/lib/occasion-hunt';
import { buildDriverStepsForTab, type GuideTabId } from '@/lib/rnd-tour-guides';
import { SectionTabs } from '@/components/SectionTabs';
import { driver as createDriver, type Driver } from 'driver.js';
import 'driver.js/dist/driver.css';
import { CompetitorDashboard } from '@/components/dashboard/CompetitorDashboard';
import { ensureCrawlHostAllowed } from '@/lib/collection-hosts';
import { jobTotalsFromList, RECENT_FINISHED_JOBS, summarizeJobTotals, type JobTotals } from '@/lib/job-totals';
import {
  Workspace,
  WorkspaceUpdateInput,
  NicheDefinition,
  Store,
  Product,
  Ad,
  Experiment,
  CollectionJob,
  ResearchWorkflowState,
  ProfitCalculatorInput,
  getMarketInfo,
  resolveCurrentRank,
} from '@crh/shared';
import {
  RankedOpportunityCandidate,
  rankOpportunityCandidates,
  isAddOnListing,
  OCCASION_LABELS,
  type OccasionId,
  ScoreCriteriaInput,
  ScoreWeightsInput,
} from '@crh/analysis';
import { CostScenarioRecord, ScorecardRecord } from '@crh/db';
import {
  BarChart3,
  Store as StoreIcon,
  ShoppingBag,
  Megaphone,
  GitCompare,
  Award,
  Calculator,
  FlaskConical,
  Activity,
  FileSpreadsheet,
  Settings,
  ChevronRight,
  ChevronDown,
  Menu,
  X,
  Flame,
  Sun,
  Moon,
} from 'lucide-react';

/*
 * Navigation follows the analyst's daily workflow:
 * Overview -> Niche Trend Radar -> Catalog Explorer -> Competitors & Crawl -> Analysis -> Reports -> Settings.
 * Tab ids stay identical so existing deep links (?tab=jobs, ?tab=profit-calc...) keep working.
 */
const SECTIONS = [
  { id: 'overview', group: 'Quy trình nghiên cứu', label: 'Tổng quan', tabs: [{ id: 'overview', label: 'Tổng quan' }] },
  { id: 'niche-radar', group: 'Quy trình nghiên cứu', label: 'Radar Ngách', tabs: [{ id: 'niche-radar', label: 'Radar Ngách & Rank (R/TR)' }] },
  { id: 'catalog', group: 'Quy trình nghiên cứu', label: 'Kho Sản phẩm', tabs: [{ id: 'products', label: 'Sản phẩm Quan sát' }, { id: 'compare', label: 'So sánh đối đầu' }] },
  { id: 'competitors', group: 'Quy trình nghiên cứu', label: 'Đối thủ & Ads', tabs: [{ id: 'stores', label: 'Store đối thủ' }, { id: 'jobs', label: 'Tiến trình Crawl' }, { id: 'ads', label: 'Quảng cáo' }] },
  { id: 'analysis', group: 'Chốt kèo & Báo cáo', label: 'Phân tích & Lời', tabs: [{ id: 'profit-calc', label: 'Tính lợi nhuận' }, { id: 'opportunity', label: 'Chấm điểm kèo' }, { id: 'experiments', label: 'Thử nghiệm Ads' }] },
  { id: 'reports', group: 'Chốt kèo & Báo cáo', label: 'Báo cáo Excel', tabs: [{ id: 'reports', label: 'Báo cáo & Nhập/Xuất' }] },
  { id: 'settings', group: 'Hệ thống', label: 'Cài đặt', tabs: [{ id: 'settings', label: 'Cài đặt & Cắm Tool' }] },
] as const;
const sectionOfTab = (tab: string) => SECTIONS.find((sec) => sec.tabs.some((t) => t.id === tab)) ?? SECTIONS[0];

interface NavGroup {
  title: string;
  items: {
    section: string;
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    badge?: number | string;
    tabs: ReadonlyArray<{ id: string; label: string }>;
  }[];
}

export default function DashboardPage() {
  const [user,setUser] = useState<{id:string;name:string;role:string;memberships?:Array<{workspaceId:string;role:string}>}|null>(null);
  const [needsLogin,setNeedsLogin] = useState(false);
  const [loadError,setLoadError] = useState('');
  const [mutationError,setMutationError] = useState('');
  // Sections whose data failed to load; the rest of the workspace still works and this stays visible until reload.
  const [degradedSections,setDegradedSections] = useState<string[]>([]);
  const [mutationNotice,setMutationNotice] = useState('');
  const [creatingWorkspace,setCreatingWorkspace] = useState(false);
  const [editingWorkspace,setEditingWorkspace] = useState(false);
  const [deletingWorkspace,setDeletingWorkspace] = useState(false);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>('');
  const activeWorkspaceIdRef = useRef<string>('');
  activeWorkspaceIdRef.current = activeWorkspaceId;
  const lastSyncedDoneCountRef = useRef<Record<string, number>>({});
  const currentProductsCountRef = useRef<number>(0);
  const [activeTab, setActiveTab] = useState<string>('overview');
  // A stale error from another screen must not look like a failure of the current one.
  useEffect(()=>{setMutationError('');setMutationNotice('');},[activeTab]);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [focusedProductId, setFocusedProductId] = useState<string | null>(null);
  const [productsOccasionIntent, setProductsOccasionIntent] = useState<OccasionId | null>(null);
  const consumeOccasionIntent = useCallback(() => setProductsOccasionIntent(null), []);
  const [productsSearchIntent, setProductsSearchIntent] = useState<string | null>(null);
  const consumeSearchIntent = useCallback(() => setProductsSearchIntent(null), []);
  const [selectedStoreFilter, setSelectedStoreFilter] = useState<string>('ALL');
  const [compareProductIds, setCompareProductIds] = useState<string[]>([]);
  const [experimentPrefill, setExperimentPrefill] = useState<ExperimentPrefill | null>(null);
  const [radarLaunchIntent, setRadarLaunchIntent] = useState<NicheRadarLaunchIntent | null>(null);
  const [hunterOpen, setHunterOpen] = useState(false);
  const [hunterInitialNiche, setHunterInitialNiche] = useState<NicheDefinition | null>(null);
  const [hunterPrefill, setHunterPrefill] = useState<NicheHunterLaunchPrefill | null>(null);
  const [productsRefreshNonce, setProductsRefreshNonce] = useState(0);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tourBannerDismissed, setTourBannerDismissed] = useState(true);
  const driverRef = useRef<Driver | null>(null);
  const tourTimerRef = useRef<number | null>(null);
  const activeTabRef = useRef<string>(activeTab);
  activeTabRef.current = activeTab;
  const [advertiserIntelIntent, setAdvertiserIntelIntent] = useState<{
    query: string;
    country?: string;
    nonce: number;
  } | null>(null);
  const [invalidRequestedProductId, setInvalidRequestedProductId] = useState<string | null>(null);

  const [stores, setStores] = useState<Store[]>([]);
  const [customNiches, setCustomNiches] = useState<NicheDefinition[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [ads, setAds] = useState<Ad[]>([]);
  const [experiments, setExperiments] = useState<Experiment[]>([]);
  const [jobs, setJobs] = useState<CollectionJob[]>([]);
  // Counts over the whole job history (the list holds active + recent finished jobs only).
  const [jobTotals, setJobTotals] = useState<JobTotals | null>(null);
  const [workerHealth, setWorkerHealth] = useState<{ online: boolean; lastSeenAt: string | null } | null>(null);
  const [costScenarios, setCostScenarios] = useState<CostScenarioRecord[]>([]);
  const [scorecards, setScorecards] = useState<ScorecardRecord[]>([]);
  const [rankedCandidates, setRankedCandidates] = useState<RankedOpportunityCandidate[]>([]);

  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    competitors: true,
    catalog: false,
    analysis: false,
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const saved = window.localStorage.getItem('crh-theme');
    const initial: 'light' | 'dark' =
      saved === 'dark' || document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    setTheme(initial);
    document.documentElement.dataset.theme = initial;
  }, []);

  const toggleTheme = (next: 'light' | 'dark') => {
    setTheme(next);
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
      try {
        window.localStorage.setItem('crh-theme', next);
      } catch {
        // ignore private mode
      }
    }
  };

  // Sync state with URL query params (?workspace=...&tab=...&productId=...&store=...)
  const updateUrlParams = useCallback(
    (wsId: string, tab: string, prodId: string | null, storeId?: string) => {
      if (typeof window === 'undefined') return;
      const params = new URLSearchParams(window.location.search);
      if (wsId) params.set('workspace', wsId);
      if (tab) params.set('tab', tab);
      if (prodId) {
        params.set('productId', prodId);
      } else {
        params.delete('productId');
      }
      if (storeId !== undefined) {
        if (storeId && storeId !== 'ALL') {
          params.set('store', storeId);
        } else {
          params.delete('store');
        }
      }
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, '', newUrl);
    },
    []
  );

  useEffect(() => {
    let cancelled=false;
    async function init(){
      try{
        const session=await fetch('/api/auth/session');
        if(session.status===401){setNeedsLogin(true);setLoading(false);return;}
        const principal=await session.json();
        if(!session.ok)throw new Error(apiErrorMessage(principal.error));
        if(cancelled)return;
        setUser(principal.data);
        const response=await fetch('/api/workspaces');const result=await response.json();
        if(!response.ok)throw new Error(apiErrorMessage(result.error));
        if(cancelled)return;
        setWorkspaces(result.data);
        const query=new URLSearchParams(window.location.search);
        setActiveTab(query.get('tab')||'overview');
        const requestedStore = query.get('store');
        if (requestedStore) setSelectedStoreFilter(requestedStore);
        const requested=query.get('workspace');
        const workspace=result.data.find((w:Workspace)=>w.id===requested)||result.data[0];
        if(workspace)setActiveWorkspaceId(workspace.id);else setLoading(false);
      }catch(e){if(!cancelled){setLoadError(e instanceof Error?e.message:'Không thể tải ứng dụng.');setLoading(false);}}
    }
    void init();return()=>{cancelled=true;};
  },[]);

  useEffect(()=>{
    if(!activeWorkspaceId)return;
    const targetWsId = activeWorkspaceId;
    const controller=new AbortController();setLoading(true);setLoadError('');
    async function load(){
      try{
        // Stores and products are required (every screen reads them); the rest load independently so one
        // failing endpoint degrades its own section instead of blocking the whole workspace.
        const routes=[
          {route:'stores',label:'Store',required:true,empty:[]},
          {route:'products',label:'Sản phẩm',required:true,empty:[]},
          {route:'ads',label:'Quảng cáo',required:false,empty:[]},
          {route:'experiments',label:'Thử nghiệm',required:false,empty:[]},
          {route:'jobs',label:'Tiến trình crawl',required:false,empty:[]},
          {route:'profit-calc',label:'Tính lợi nhuận',required:false,empty:[]},
          {route:'scores',label:'Chấm điểm',required:false,empty:{scorecards:[]}},
          {route:'niches',label:'Ngách',required:false,empty:[]},
        ] as const;
        let loadedJobTotals:JobTotals|null=null;
        const settled=await Promise.allSettled(routes.map(async({route})=>{
          const extra=route==='jobs'?`&recentFinished=${RECENT_FINISHED_JOBS}`:'';
          const response=await fetch(`/api/${route}?workspaceId=${encodeURIComponent(targetWsId)}${extra}`,{signal:controller.signal});
          const result=await response.json();
          if(!response.ok){if(response.status===401)setNeedsLogin(true);throw new Error(apiErrorMessage(result.error));}
          if(route==='jobs')loadedJobTotals=result.totals??null;
          return result.data;
        }));
        if(controller.signal.aborted || activeWorkspaceIdRef.current !== targetWsId)return;
        const requiredFailure=settled.find((r,i)=>r.status==='rejected'&&routes[i]!.required);
        if(requiredFailure&&requiredFailure.status==='rejected')throw requiredFailure.reason;
        const data:any[]=settled.map((r,i)=>r.status==='fulfilled'?r.value:routes[i]!.empty);
        setDegradedSections(routes.filter((_,i)=>settled[i]!.status==='rejected').map((r)=>r.label));
        setStores(data[0]);setProducts(data[1]);setAds(data[2]);setExperiments(data[3]);setJobs(data[4]);setJobTotals(loadedJobTotals);setCostScenarios(data[5]);setScorecards(data[6].scorecards||[]);setCustomNiches(data[7]||[]);
        const requested=new URLSearchParams(window.location.search).get('productId');
        const product=data[1].find((p:Product)=>p.id===requested);
        // Only an explicit choice goes into the URL; views fall back to the first product on their own (selectedProduct).
        setSelectedProductId(product?.id||null);
        setInvalidRequestedProductId(requested&&!product?requested:null);
        setRankedCandidates(rankOpportunityCandidates(data[1],data[6].scorecards||[]).allCandidates);
      }catch(e){if(!controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId)setLoadError(e instanceof Error?e.message:'Không thể tải workspace.');}
      finally{if(!controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId)setLoading(false);}
    }
    void load();return()=>controller.abort();
  },[activeWorkspaceId]);

  // Update URL and reset scroll position whenever active tab/state changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  }, [activeTab]);

  useEffect(() => {
    if (!loading && activeWorkspaceId) {
      updateUrlParams(activeWorkspaceId, activeTab, selectedProductId, selectedStoreFilter);
    }
  }, [activeWorkspaceId, activeTab, selectedProductId, selectedStoreFilter, loading, updateUrlParams]);

  // Handle Workspace Switch (Fixes A2: Reset or validate selectedProductId & workspace-scoped intents)
  const handleSelectWorkspace = (newWsId: string) => {
    setActiveWorkspaceId(newWsId);
    setSelectedStoreFilter('ALL');
    setInvalidRequestedProductId(null);
    setCompareProductIds([]);
    setExperimentPrefill(null);
    setRadarLaunchIntent(null);
    setAdvertiserIntelIntent(null);
    setProductsOccasionIntent(null);
    setProductsSearchIntent(null);
    setFocusedProductId(null);
    setMutationError('');
    setMutationNotice('');
    setDegradedSections([]);

    const wsProducts = products.filter((p) => p.workspaceId === newWsId);
    const stillValid = wsProducts.some((p) => p.id === selectedProductId);
    const nextProdId = stillValid ? selectedProductId : null;
    setSelectedProductId(nextProdId);

    // Recompute ranking for the newly selected workspace
    const wsScorecards = scorecards.filter((s) => s.workspaceId === newWsId);
    const ranked = rankOpportunityCandidates(wsProducts, wsScorecards);
    setRankedCandidates(ranked.allCandidates);

    updateUrlParams(newWsId, activeTab, nextProdId, 'ALL');
  };

  // Filter scoped data strictly by active workspace (A2) — memoized so child charts/radars
  // (2,700+ products) never recompute on unrelated UI renders or background health ticks.
  const currentWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) || null,
    [workspaces, activeWorkspaceId]
  );
  const currentStores = useMemo(
    () => stores.filter((s) => s.workspaceId === activeWorkspaceId),
    [stores, activeWorkspaceId]
  );
  const currentNiches = useMemo(
    () => customNiches.filter((n) => n.workspaceId === activeWorkspaceId),
    [customNiches, activeWorkspaceId]
  );
  // Checkout add-ons ("Engraving Option", "Shipping Protection", store gift cards) are not research
  // candidates; every view works from the same list without them, and the catalog says how many were hidden.
  const { currentProducts, hiddenAddOnCount } = useMemo(() => {
    const inWorkspace = products.filter((p) => p.workspaceId === activeWorkspaceId);
    const research = inWorkspace.filter((p) => !isAddOnListing(p.title, p.category));
    return { currentProducts: research, hiddenAddOnCount: inWorkspace.length - research.length };
  }, [products, activeWorkspaceId]);
  const currentAds = useMemo(
    () => ads.filter((a) => a.workspaceId === activeWorkspaceId),
    [ads, activeWorkspaceId]
  );
  const currentExperiments = useMemo(
    () => experiments.filter((e) => e.workspaceId === activeWorkspaceId),
    [experiments, activeWorkspaceId]
  );
  const currentJobs = useMemo(
    () => jobs.filter((j) => j.workspaceId === activeWorkspaceId),
    [jobs, activeWorkspaceId]
  );
  const isWorkspaceAdmin =
    user?.role !== 'viewer' &&
    (user?.memberships?.some((m) => m.workspaceId === activeWorkspaceId && m.role === 'admin') ?? false);
  const currentCostScenarios = useMemo(
    () => costScenarios.filter((c) => c.workspaceId === activeWorkspaceId),
    [costScenarios, activeWorkspaceId]
  );
  const currentScorecards = useMemo(
    () => scorecards.filter((sc) => sc.workspaceId === activeWorkspaceId),
    [scorecards, activeWorkspaceId]
  );

  const selectedProduct = useMemo(
    () => currentProducts.find((p) => p.id === selectedProductId) || currentProducts[0] || null,
    [currentProducts, selectedProductId]
  );

  const currentScorecard = useMemo(
    () =>
      selectedProduct
        ? scorecards.find((s) => s.productId === selectedProduct.id && s.workspaceId === activeWorkspaceId) || null
        : null,
    [selectedProduct, scorecards, activeWorkspaceId]
  );

  const currentJobTotals = useMemo(() => jobTotals ?? jobTotalsFromList(currentJobs), [jobTotals, currentJobs]);
  const jobSummary = useMemo(() => summarizeJobTotals(currentJobTotals), [currentJobTotals]);
  const runningJobsCount = useMemo(
    () => currentJobs.filter((j) => ['queued', 'running', 'retry_scheduled'].includes(j.state)).length,
    [currentJobs]
  );
  const succeededJobsCount = jobSummary.succeeded + jobSummary.partial;
  const hasActiveJobs = runningJobsCount > 0;
  currentProductsCountRef.current = currentProducts.length;
  const canManageCollection = user?.role === 'admin' || isWorkspaceAdmin;
  const workspaceRole = user?.memberships?.find((m) => m.workspaceId === activeWorkspaceId)?.role;
  const canEdit = Boolean(user && user.role !== 'viewer' && workspaceRole !== 'viewer');
  const workspaceScorecardsCount = useMemo(
    () => scorecards.filter((s) => s.workspaceId === activeWorkspaceId).length,
    [scorecards, activeWorkspaceId]
  );
  const workspaceSummary: WorkspaceDataSummary = useMemo(
    () => ({
      products: currentProducts.length,
      stores: currentStores.length,
      niches: currentNiches.length,
      ads: currentAds.length,
      experiments: currentExperiments.length,
      jobs: currentJobTotals.total,
      runningJobs: runningJobsCount,
      scorecards: workspaceScorecardsCount,
      costScenarios: currentCostScenarios.length,
    }),
    [
      currentProducts.length,
      currentStores.length,
      currentNiches.length,
      currentAds.length,
      currentExperiments.length,
      currentJobTotals.total,
      runningJobsCount,
      workspaceScorecardsCount,
      currentCostScenarios.length,
    ]
  );

  useEffect(() => {
    const shouldPoll = ['overview', 'niche-radar', 'jobs', 'stores', 'products'].includes(activeTab) || hasActiveJobs;
    if (!shouldPoll || !activeWorkspaceId) return;
    const controller = new AbortController();
    let lastCatalogRefresh = 0;
    const targetWsId = activeWorkspaceId;
    const jobSig = (list: CollectionJob[]) =>
      list
        .map((j) => `${j.id}:${j.state}:${j.updatedAt || ''}:${j.resultSummary || ''}:${j.errorMessage || ''}`)
        .join('|');
    const poll = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && !hasActiveJobs) {
        return;
      }
      try {
        const response = await fetch(
          `/api/jobs?workspaceId=${encodeURIComponent(targetWsId)}&recentFinished=${RECENT_FINISHED_JOBS}`,
          { signal: controller.signal }
        );
        if (response.status === 401) {
          if (!controller.signal.aborted) setNeedsLogin(true);
          return;
        }
        const text = await response.text();
        const result = text ? JSON.parse(text) : null;
        if (result?.success && !controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId) {
          const nextJobs: CollectionJob[] = result.data || [];
          const nextTotals: JobTotals | null = result.totals ?? null;
          setJobTotals((prev) => (prev && nextTotals && JSON.stringify(prev) === JSON.stringify(nextTotals) ? prev : nextTotals));
          const nextSig = jobSig(nextJobs);
          setJobs((prev) => {
            const prevWsJobs = prev.filter((job) => job.workspaceId === targetWsId);
            if (prevWsJobs.length === nextJobs.length && jobSig(prevWsJobs) === nextSig) {
              return prev;
            }
            return [...prev.filter((job) => job.workspaceId !== targetWsId), ...nextJobs];
          });
          const nextWorker = result.worker || null;
          setWorkerHealth((prev) => {
            if (!prev && !nextWorker) return prev;
            if (prev && nextWorker && prev.online === nextWorker.online) {
              if (activeTab !== 'jobs' || prev.lastSeenAt === nextWorker.lastSeenAt) {
                return prev;
              }
            }
            return nextWorker;
          });
          // From totals: the bounded list stops growing, the finished count over the whole history does not.
          const doneCount = nextTotals
            ? (nextTotals.byState.succeeded ?? 0) + (nextTotals.byState.partial ?? 0)
            : nextJobs.filter((j) => j.state === 'succeeded' || j.state === 'partial').length;
          const activeCount = nextJobs.filter((j) => ['queued', 'running', 'retry_scheduled'].includes(j.state)).length;
          const now = Date.now();
          const prevSyncedDone = lastSyncedDoneCountRef.current[targetWsId];
          const hasCompletedCatalogJob = nextJobs.some(
            (j) =>
              (j.state === 'succeeded' || j.state === 'partial') &&
              (j.kind === 'store_check' || j.kind === 'product_scrape')
          );
          // Refresh catalog when: (1) a new job finished since last synced count, OR (2) workspace has 0 loaded products despite a finished crawl job.
          const progressed =
            (prevSyncedDone !== undefined && doneCount > prevSyncedDone) ||
            (hasCompletedCatalogJob && currentProductsCountRef.current === 0 && prevSyncedDone !== doneCount);
          if (progressed && (activeCount === 0 || now - lastCatalogRefresh >= 8000)) {
            lastCatalogRefresh = now;
            const [prodsSettled, storesSettled, scoresSettled] = await Promise.allSettled([
              fetch(`/api/products?workspaceId=${encodeURIComponent(targetWsId)}`, { signal: controller.signal }).then((r) => r.json()),
              fetch(`/api/stores?workspaceId=${encodeURIComponent(targetWsId)}`, { signal: controller.signal }).then((r) => r.json()),
              fetch(`/api/scores?workspaceId=${encodeURIComponent(targetWsId)}`, { signal: controller.signal }).then((r) => r.json()),
            ]);
            const prodsOk = prodsSettled.status === 'fulfilled' && prodsSettled.value?.success;
            const storesOk = storesSettled.status === 'fulfilled' && storesSettled.value?.success;
            const scoresOk = scoresSettled.status === 'fulfilled' && scoresSettled.value?.success;
            if (prodsOk && !controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId) {
              setProducts((prev) => [...prev.filter((p) => p.workspaceId !== targetWsId), ...prodsSettled.value.data]);
              currentProductsCountRef.current = prodsSettled.value.data.length;
              // Rankings in Reports/Opportunity come from products + scorecards; rebuild them with the fresh catalog.
              const freshScorecards = scoresOk ? scoresSettled.value.data?.scorecards || [] : null;
              setRankedCandidates((prev) =>
                freshScorecards ? rankOpportunityCandidates(prodsSettled.value.data, freshScorecards).allCandidates : prev
              );
            }
            if (storesOk && !controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId) {
              setStores((prev) => [...prev.filter((st) => st.workspaceId !== targetWsId), ...storesSettled.value.data]);
            }
            if (scoresOk && !controller.signal.aborted && activeWorkspaceIdRef.current === targetWsId) {
              setScorecards((prev) => [
                ...prev.filter((sc) => sc.workspaceId !== targetWsId),
                ...(scoresSettled.value.data?.scorecards || []),
              ]);
            }
            if (prodsOk && storesOk) {
              lastSyncedDoneCountRef.current[targetWsId] = doneCount;
            }
            return;
          }
          if (prevSyncedDone === undefined && (!hasCompletedCatalogJob || currentProductsCountRef.current > 0)) {
            lastSyncedDoneCountRef.current[targetWsId] = doneCount;
          }
        }
      } catch {
        // A network blip or a bad response says nothing about the worker: keep the last known status.
        // Staleness is visible through lastSeenAt; the next successful poll corrects it.
      }
    };
    void poll();
    const intervalMs = hasActiveJobs ? 3000 : activeTab === 'jobs' ? 6000 : 20000;
    const timer = window.setInterval(poll, intervalMs);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [activeTab, activeWorkspaceId, hasActiveJobs]);

  // Actions
  const handleAddStore = async (storeData: any) => {
    const res = await fetch('/api/stores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...storeData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setStores((prev) => [res.data, ...prev]);
    }
  };

  const handleAddProduct = async (prodData: any) => {
    const res = await fetch('/api/products', {
      signal: AbortSignal.timeout(20000),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...prodData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setProducts((prev) => [res.data, ...prev.filter((p) => p.id !== res.data.id)]);
      setSelectedProductId(res.data.id);
      return res.data;
    }
    throw new Error(apiErrorMessage(res.error));
  };

  const handleUpdateWorkflowState = async (productId: string, newState: ResearchWorkflowState, decisionReason?: string) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workflowState: newState, workspaceId: activeWorkspaceId, ...(decisionReason ? { decisionReason } : {}) }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setProducts((prev) =>
        // The server returns the product with its decision log entry, so keep its copy.
        prev.map((p) => (p.id === productId ? { ...p, ...res.data } : p))
      );
    }
  };

  const handleAddObservation = async (productId: string, obs: any) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'add_observation',
        workspaceId: activeWorkspaceId,
        ...obs,
      }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setProducts((prev) => prev.map((p) => (p.id === productId ? res.data : p)));
      return res.data;
    }
    throw new Error(apiErrorMessage(res.error));
  };

  const handleRecordRankSnapshots = async (productId: string, snapshots: RankSnapshotPayload[]) => {
    const res = await fetch(`/api/products/${productId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'record_rank_snapshots',
        workspaceId: activeWorkspaceId,
        snapshots,
        recordedBy: user?.name || 'Researcher',
      }),
    }).then((r) => r.json());
    if (!res.success) {
      const message = apiErrorMessage(res.error);
      setMutationError(message);
      if (res.error?.code === 'UNAUTHENTICATED') setNeedsLogin(true);
      throw new Error(message);
    }
    setProducts((prev) => prev.map((p) => (p.id === productId ? res.data : p)));
    return res.data;
  };

  const handleSaveCostScenario = async (productId: string, input: ProfitCalculatorInput) => {
    const res = await fetch('/api/profit-calc', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...input,
        productId,
        workspaceId: activeWorkspaceId,
        save: true,
      }),
    }).then((r) => r.json());
    if (!res.success) throw new Error(apiErrorMessage(res.error));
    if (res.success && res.data.savedRecord) {
      setCostScenarios((prev) => {
        const idx = prev.findIndex((c) => c.productId === productId);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = res.data.savedRecord;
          return next;
        }
        return [res.data.savedRecord, ...prev];
      });
    }
  };

  const handleSaveScorecard = async (
    productId: string,
    scoresInput: ScoreCriteriaInput,
    options?: {
      weights?: ScoreWeightsInput;
      evidenceNote?: string | null;
      evidenceUrl?: string | null;
      dataMode?: string;
    }
  ) => {
    const res = await fetch('/api/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        productId,
        demandScore: scoresInput.demand,
        marginScore: scoresInput.margin,
        sourcingScore: scoresInput.sourcing,
        differentiationScore: scoresInput.differentiation,
        creativeScore: scoresInput.creative,
        riskScore: scoresInput.risk,
        customWeights: options?.weights,
        evidenceNote: options?.evidenceNote,
        evidenceUrl: options?.evidenceUrl,
        dataMode: options?.dataMode,
      }),
    }).then((r) => r.json());

    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setScorecards((prev) => {
        const idx = prev.findIndex((s) => s.productId === productId);
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = res.data;
          return next;
        }
        return [res.data, ...prev];
      });

      // Update ranking
      const updatedScorecards = [
        res.data,
        ...scorecards.filter((s) => s.productId !== productId),
      ];
      const ranked = rankOpportunityCandidates(currentProducts, updatedScorecards);
      setRankedCandidates(ranked.allCandidates);
    }
  };

  const handleAddAd = async (adData: any) => {
    const res = await fetch('/api/ads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...adData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setAds((prev) => [res.data, ...prev]);
      return res.data;
    } else {
      throw new Error(apiErrorMessage(res.error));
    }
  };

  const handleUpdateAd = async (adId: string, updates: any) => {
    const res = await fetch(`/api/ads/${adId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setAds((prev) => prev.map((a) => (a.id === adId ? res.data : a)));
    }
  };

  const handleAddExperiment = async (expData: any) => {
    const res = await fetch('/api/experiments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...expData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if(!res.success){const message=apiErrorMessage(res.error);setMutationError(message);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setExperiments((prev) => [res.data, ...prev]);
      if (res.syncedProduct) {
        setProducts((prev) => prev.map((p) => (p.id === res.syncedProduct.id ? res.syncedProduct : p)));
      }
      return res.data;
    }
  };

  const handleEnqueueJob = async (jobData: any) => {
    const res = await fetch('/api/jobs', {
      signal: AbortSignal.timeout(20000),
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...jobData, workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    // Callers (job form, store card, product detail) show this error next to the button that triggered it.
    if(!res.success){const message=apiErrorMessage(res.error);if(res.error?.code==='UNAUTHENTICATED')setNeedsLogin(true);throw new Error(message);}
    if (res.success) {
      setJobs((prev) => [res.data, ...prev.filter((j) => j.id !== res.data.id)]);
    } else {
      throw new Error(apiErrorMessage(res.error));
    }
  };

  const handleReloadAfterImport = async () => {
    const targetWsId = activeWorkspaceId;
    const [prodsResp, adsResp] = await Promise.all([
      fetch(`/api/products?workspaceId=${encodeURIComponent(targetWsId)}`),
      fetch(`/api/ads?workspaceId=${encodeURIComponent(targetWsId)}`),
    ]);
    const [prodsRes, adsRes] = await Promise.all([
      prodsResp.json().catch(() => null),
      adsResp.json().catch(() => null),
    ]);
    if (activeWorkspaceIdRef.current !== targetWsId) return;
    if (prodsResp.ok && prodsRes?.success) setProducts(prodsRes.data);
    if (adsResp.ok && adsRes?.success) setAds(adsRes.data);
  };

  // Deep Link helper (A1)
  const openProductInView = (product: Product, targetTab: 'profit-calc' | 'opportunity' | 'products') => {
    setSelectedProductId(product.id);
    if (targetTab === 'products') {
      setFocusedProductId(product.id);
      if (selectedStoreFilter !== 'ALL' && product.storeId !== selectedStoreFilter) {
        setSelectedStoreFilter('ALL');
      }
    }
    setActiveTab(targetTab);
    updateUrlParams(activeWorkspaceId, targetTab, product.id);
  };

  const handleCompareProducts = (ids: string[]) => {
    setCompareProductIds(ids);
    setActiveTab('compare');
    updateUrlParams(activeWorkspaceId, 'compare', selectedProductId);
  };

  const handleLaunchExperiment = (prefill: { productId?: string; ad?: Ad }) => {
    setExperimentPrefill({ ...prefill, nonce: Date.now() });
    setActiveTab('experiments');
    updateUrlParams(activeWorkspaceId, 'experiments', prefill.productId || selectedProductId);
  };

  const handleDeleteAd = async (adId: string) => {
    const res = await fetch(`/api/ads/${adId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (!res.success) {
      setMutationError(apiErrorMessage(res.error));
      return;
    }
    setAds((prev) => prev.filter((a) => a.id !== adId));
  };

  const handleDeleteExperiment = async (experimentId: string) => {
    const res = await fetch(`/api/experiments/${experimentId}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceId: activeWorkspaceId }),
    }).then((r) => r.json());
    if (!res.success) {
      setMutationError(apiErrorMessage(res.error));
      return;
    }
    setExperiments((prev) => prev.filter((e) => e.id !== experimentId));
  };

  const readWorkspaceApiResponse = async (response: Response) => {
    const raw = await response.text();
    let parsed: any = null;
    if (raw) {
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = null;
      }
    }
    if (response.status === 401 || parsed?.error?.code === 'UNAUTHENTICATED') {
      setNeedsLogin(true);
    }
    if (!response.ok || !parsed || typeof parsed !== 'object' || !parsed.success) {
      const code = typeof parsed?.error?.code === 'string' ? parsed.error.code : undefined;
      const fallback =
        response.status === 504
          ? 'Yêu cầu xử lý quá lâu (504). Vui lòng tải lại hoặc thử lại.'
          : response.status >= 500
            ? `Máy chủ tạm thời không phản hồi (HTTP ${response.status}). Vui lòng thử lại.`
            : `Yêu cầu thất bại (HTTP ${response.status}).`;
      const message = parsed?.error ? apiErrorMessage(parsed.error) : fallback;
      const err = new Error(message) as Error & { status?: number; code?: string };
      err.status = response.status;
      err.code = code;
      throw err;
    }
    return parsed;
  };

  const evictWorkspaceFromClient = (workspaceId: string, notice: string) => {
    let nextId = '';
    setWorkspaces((prev) => {
      const remaining = prev.filter((w) => w.id !== workspaceId);
      nextId = remaining[0]?.id || '';
      return remaining;
    });
    setUser((prev) =>
      prev
        ? { ...prev, memberships: prev.memberships?.filter((m) => m.workspaceId !== workspaceId) }
        : prev
    );
    setStores((prev) => prev.filter((s) => s.workspaceId !== workspaceId));
    setCustomNiches((prev) => prev.filter((n) => n.workspaceId !== workspaceId));
    setProducts((prev) => prev.filter((p) => p.workspaceId !== workspaceId));
    setAds((prev) => prev.filter((a) => a.workspaceId !== workspaceId));
    setExperiments((prev) => prev.filter((e) => e.workspaceId !== workspaceId));
    setJobs((prev) => prev.filter((j) => j.workspaceId !== workspaceId));
    setCostScenarios((prev) => prev.filter((c) => c.workspaceId !== workspaceId));
    setScorecards((prev) => prev.filter((sc) => sc.workspaceId !== workspaceId));
    setRankedCandidates([]);
    setSelectedProductId(null);
    setFocusedProductId(null);
    setSelectedStoreFilter('ALL');
    setCompareProductIds([]);
    setExperimentPrefill(null);
    setRadarLaunchIntent(null);
    setInvalidRequestedProductId(null);
    setEditingWorkspace(false);
    setDeletingWorkspace(false);
    setMutationError('');

    const fallbackNextId = nextId || workspaces.find((w) => w.id !== workspaceId)?.id || '';
    activeWorkspaceIdRef.current = fallbackNextId;
    if (fallbackNextId) {
      setActiveWorkspaceId(fallbackNextId);
      updateUrlParams(fallbackNextId, activeTab, null, 'ALL');
      setMutationNotice(notice);
    } else {
      setActiveWorkspaceId('');
      setLoading(false);
      if (typeof window !== 'undefined') {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }
  };

  const handleUpdateWorkspace = async (
    workspaceId: string,
    updates: WorkspaceUpdateInput
  ): Promise<Workspace> => {
    setMutationError('');
    let response: Response;
    try {
      response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
        signal: AbortSignal.timeout(30000),
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'Yêu cầu cập nhật vượt quá thời gian chờ. Vui lòng thử lại.'
          : 'Không thể kết nối máy chủ khi cập nhật workspace.';
      setMutationError(msg);
      throw new Error(msg);
    }
    try {
      const res = await readWorkspaceApiResponse(response);
      setWorkspaces((prev) => prev.map((w) => (w.id === workspaceId ? res.data : w)));
      setMutationNotice(`Đã cập nhật workspace "${res.data.name}".`);
      return res.data;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Không thể cập nhật workspace.';
      setMutationError(msg);
      throw err;
    }
  };

  const handleDeleteWorkspace = async (workspaceId: string, confirmName: string): Promise<void> => {
    setMutationError('');
    let response: Response;
    try {
      response = await fetch(`/api/workspaces/${encodeURIComponent(workspaceId)}`, {
        signal: AbortSignal.timeout(30000),
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmName }),
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'TimeoutError'
          ? 'Yêu cầu xóa vượt quá thời gian chờ. Hãy thử lại hoặc tải lại trang để kiểm tra kết quả.'
          : 'Không thể kết nối máy chủ khi xóa workspace.';
      throw new Error(msg);
    }
    try {
      const res = await readWorkspaceApiResponse(response);
      const counts = res.data?.deletedCounts || {};
      const totalDeleted = Object.values(counts).reduce<number>((sum, n) => sum + (Number(n) || 0), 0);
      const deletedName = res.data?.name || confirmName;
      evictWorkspaceFromClient(
        workspaceId,
        `Đã xóa workspace "${deletedName}"${totalDeleted > 0 ? ` cùng ${totalDeleted.toLocaleString('en-US')} bản ghi dữ liệu` : ''}.`
      );
    } catch (err) {
      const typed = err as Error & { status?: number; code?: string };
      if (typed.status === 404 || typed.code === 'WORKSPACE_NOT_FOUND') {
        evictWorkspaceFromClient(
          workspaceId,
          `Workspace "${confirmName}" đã được xóa trước đó và đã được gỡ khỏi danh sách.`
        );
        return;
      }
      throw err;
    }
  };

  // Navigation Groups for Left Sidebar (E1)
  const SECTION_ICONS: Record<string, NavGroup['items'][number]['icon']> = {
    overview: BarChart3,
    'niche-radar': Flame,
    catalog: ShoppingBag,
    competitors: StoreIcon,
    analysis: Award,
    reports: FileSpreadsheet,
    settings: Settings,
  };
  const rankedProductsCount = useMemo(
    () =>
      currentProducts.filter(
        (p) =>
          p.salesRank != null ||
          p.trendingRank != null ||
          (p.observations || []).some((o) => o.salesRank != null || o.trendingRank != null)
      ).length,
    [currentProducts]
  );
  const navGroups: NavGroup[] = useMemo(() => {
    const badges: Record<string, number | string | undefined> = {
      'niche-radar': rankedProductsCount > 0 ? rankedProductsCount : undefined,
      catalog: currentProducts.length > 0 ? currentProducts.length.toLocaleString('en-US') : undefined,
      competitors: currentStores.length > 0 ? currentStores.length : undefined,
    };
    const GROUP_ORDER = ['Quy trình nghiên cứu', 'Chốt kèo & Báo cáo', 'Hệ thống'] as const;
    return GROUP_ORDER.map((groupTitle) => ({
      title: groupTitle,
      items: SECTIONS.filter((sec) => sec.group === groupTitle).map((sec) => ({
        section: sec.id,
        id: sec.tabs[0].id,
        label: sec.label,
        icon: SECTION_ICONS[sec.id],
        badge: badges[sec.id],
        tabs: sec.tabs,
      })),
    }));
  }, [rankedProductsCount, currentProducts.length, currentStores.length]);
  const activeSection = sectionOfTab(activeTab);

  useEffect(() => {
    if (activeSection.tabs.length > 1) {
      setExpandedSections((prev) =>
        prev[activeSection.id] ? prev : { ...prev, [activeSection.id]: true }
      );
    }
  }, [activeSection.id, activeSection.tabs.length]);
  const goToTab = (tab: string) => {
    setActiveTab(tab);
    updateUrlParams(activeWorkspaceId, tab, selectedProductId);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0 });
    }
  };
  const openRadarWithIntent = (intent: Omit<NicheRadarLaunchIntent, 'nonce'>) => {
    setRadarLaunchIntent({ ...intent, nonce: Date.now() });
    setActiveTab('niche-radar');
    updateUrlParams(activeWorkspaceId, 'niche-radar', selectedProductId);
  };
  const openNicheHunter = useCallback(
    (opts?: { initialNiche?: NicheDefinition | null; prefill?: NicheHunterLaunchPrefill | null }) => {
      if (!canEdit) return;
      setHunterInitialNiche(opts?.initialNiche ?? null);
      setHunterPrefill(opts?.prefill ?? null);
      setHunterOpen(true);
    },
    [canEdit]
  );
  const handleHuntOccasion = useCallback(
    (occasionId: OccasionId) => {
      if (!canEdit) return;
      const prefill = buildOccasionHuntPrefill(occasionId, currentWorkspace, currentNiches);
      setHunterInitialNiche(null);
      setHunterPrefill(prefill);
      setHunterOpen(true);
    },
    [canEdit, currentWorkspace, currentNiches]
  );
  const handleNicheIngested = useCallback(
    async (res: NicheIngestResult) => {
      if (res.niche) {
        const ingestedNiche = res.niche;
        setCustomNiches((prev) => [ingestedNiche, ...prev.filter((n) => n.id !== ingestedNiche.id)]);
      }
      const changedStores = [...(res.createdStores || []), ...((res as any).updatedStores || [])];
      if (changedStores.length) {
        setStores((prev) => {
          const ids = new Set(changedStores.map((s: any) => s.id));
          return [...changedStores, ...prev.filter((s) => !ids.has(s.id))];
        });
      }
      if (res.enqueuedJobs?.length) {
        setJobs((prev) => {
          const ids = new Set(res.enqueuedJobs.map((j: any) => j.id));
          return [...res.enqueuedJobs, ...prev.filter((j) => !ids.has(j.id))];
        });
      }
      if (Array.isArray(res.savedProducts) && res.savedProducts.length > 0) {
        const incoming = res.savedProducts;
        const ids = new Set(incoming.map((p) => p.id));
        setProducts((prev) => [...incoming, ...prev.filter((p) => !ids.has(p.id))]);
        const nextWsProducts = [
          ...incoming.filter((p) => p.workspaceId === activeWorkspaceId),
          ...currentProducts.filter((p) => !ids.has(p.id)),
        ];
        const wsScorecards = scorecards.filter((s) => s.workspaceId === activeWorkspaceId);
        setRankedCandidates(rankOpportunityCandidates(nextWsProducts, wsScorecards).allCandidates);
        setProductsRefreshNonce((n) => n + 1);
      }
      if (res.savedAdsCount > 0) {
        const targetWsId = activeWorkspaceId;
        try {
          const adsResp = await fetch(`/api/ads?workspaceId=${encodeURIComponent(targetWsId)}`);
          const adsRes = await adsResp.json().catch(() => null);
          if (activeWorkspaceIdRef.current === targetWsId && adsResp.ok && adsRes?.success) {
            setAds(adsRes.data);
          }
        } catch {
          // Ads were persisted; keep notice visible and let next refresh pick them up.
        }
      }
      if (activeTab === 'niche-radar' && res.niche) {
        setRadarLaunchIntent({ niche: res.niche.name, nonce: Date.now() });
      }
      const parts: string[] = [];
      if ((res.savedProductsCount || 0) > 0) parts.push(`${res.savedProductsCount} SP Trend`);
      if (changedStores.length > 0) parts.push(`${changedStores.length} Store`);
      if (res.savedAdsCount > 0) parts.push(`${res.savedAdsCount} Ads`);
      if (res.enqueuedJobs?.length) parts.push(`${res.enqueuedJobs.length} tiến trình crawl`);
      const occasionName =
        res.occasionId && res.occasionId in OCCASION_LABELS
          ? OCCASION_LABELS[res.occasionId as OccasionId]
          : null;
      const warningsText = Array.isArray(res.warnings) && res.warnings.length > 0 ? ` Lưu ý: ${res.warnings.join(' ')}` : '';
      if (parts.length > 0 || res.niche || warningsText) {
        setMutationNotice(
          `Đã lưu ${parts.join(', ') || (res.niche ? `ngách "${res.niche.name}"` : 'dữ liệu')}${
            occasionName ? ` cho dịp ${occasionName}` : ''
          }.${warningsText}`
        );
      }
    },
    [activeTab, activeWorkspaceId, currentProducts, scorecards]
  );
  useEffect(() => {
    setHunterOpen(false);
    setHunterInitialNiche(null);
    setHunterPrefill(null);
  }, [activeWorkspaceId]);

  // First-visit non-intrusive RnD guide prompt (remembered per user in localStorage)
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return;
    try {
      const seen = window.localStorage.getItem(`crh-rnd-tour-seen:${user.id}`);
      setTourBannerDismissed(seen === '1');
    } catch {
      setTourBannerDismissed(true);
    }
  }, [user?.id]);

  const markTourSeen = useCallback(() => {
    setTourBannerDismissed(true);
    if (typeof window !== 'undefined' && user?.id) {
      try {
        window.localStorage.setItem(`crh-rnd-tour-seen:${user.id}`, '1');
      } catch {
        // Ignore restricted storage / private mode quota errors
      }
    }
  }, [user?.id]);

  const stopActiveTour = useCallback(() => {
    if (tourTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(tourTimerRef.current);
      tourTimerRef.current = null;
    }
    if (driverRef.current) {
      try {
        driverRef.current.destroy();
      } catch {
        // ignore if already destroyed
      }
      driverRef.current = null;
    }
  }, []);

  useEffect(() => stopActiveTour, [stopActiveTour]);

  // Destroy any running spotlight overlay or pending timer if workspace/loading/auth state changes.
  useEffect(() => {
    stopActiveTour();
  }, [activeWorkspaceId, loading, needsLogin, stopActiveTour]);

  const startTourForTab = useCallback(
    (tabId: GuideTabId) => {
      stopActiveTour();
      markTourSeen();
      const targetWsId = activeWorkspaceId;
      const needsSwitch = activeTab !== tabId;
      if (tabId === 'niche-radar') {
        // Ensure Radar shows the Catalog R/TR view where radar-kpis, radar-filters, and R/TR table exist.
        setRadarLaunchIntent({ radarMode: 'store_catalog', nonce: Date.now() });
      }
      if (needsSwitch) {
        setActiveTab(tabId);
        updateUrlParams(targetWsId, tabId, selectedProductId);
        if (typeof window !== 'undefined') window.scrollTo({ top: 0 });
      }
      if (typeof window === 'undefined') return;
      tourTimerRef.current = window.setTimeout(() => {
        tourTimerRef.current = null;
        if (activeWorkspaceIdRef.current !== targetWsId || activeTabRef.current !== tabId) return;
        const steps = buildDriverStepsForTab(tabId);
        const d = createDriver({
          showProgress: true,
          animate: true,
          smoothScroll: true,
          allowClose: true,
          stagePadding: 6,
          stageRadius: 14,
          popoverClass: 'crh-driver-popover',
          nextBtnText: 'Tiếp theo →',
          prevBtnText: '← Quay lại',
          doneBtnText: 'Đã hiểu ✓',
          progressText: 'Bước {{current}} / {{total}}',
          steps,
          onDestroyed: () => {
            if (driverRef.current === d) driverRef.current = null;
          },
        });
        driverRef.current = d;
        d.drive();
      }, needsSwitch || tabId === 'niche-radar' ? 280 : 120);
    },
    [activeTab, activeWorkspaceId, markTourSeen, selectedProductId, stopActiveTour, updateUrlParams]
  );

  const rndProgress: RndProgressStats = useMemo(() => {
    const hasTracked = currentProducts.some(
      (p) =>
        resolveCurrentRank(p.observations, 'salesRank').value != null ||
        resolveCurrentRank(p.observations, 'trendingRank').value != null
    );
    const hasShortlist = currentProducts.some(
      (p) => !!p.workflowState && p.workflowState !== ResearchWorkflowState.DISCOVERED && p.workflowState !== ResearchWorkflowState.REJECT
    );
    return {
      hasStoresOrProducts: currentStores.length > 0 || currentProducts.length > 0,
      hasTrackedRanks: hasTracked,
      hasShortlist,
      hasEvaluated: currentScorecards.length > 0 || currentCostScenarios.length > 0,
      hasExperiments: currentExperiments.length > 0,
    };
  }, [currentStores.length, currentProducts, currentScorecards.length, currentCostScenarios.length, currentExperiments.length]);

  if(needsLogin)return <LoginView/>;
  if(loadError)return (
    <main className="min-h-screen flex items-center justify-center p-8 bg-[#f3f5f9]">
      <div className="crh-card max-w-md w-full p-7 text-center space-y-4">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 font-bold text-lg">!</div>
        <p role="alert" className="text-sm font-semibold text-slate-800">{loadError}</p>
        <button onClick={()=>window.location.reload()} className="crh-btn-primary px-5 py-2.5 text-xs">Thử lại</button>
        {/* Reload keeps ?workspace=<failing id>; offer the other workspaces so a broken one never locks the user out. */}
        {workspaces.filter((w)=>w.id!==activeWorkspaceId).length>0&&(
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <p className="text-[11px] text-slate-500">Mở workspace khác</p>
            <div className="flex flex-wrap justify-center gap-2">
              {workspaces.filter((w)=>w.id!==activeWorkspaceId).map((w)=>(
                <button key={w.id} onClick={()=>{const q=new URLSearchParams(window.location.search);q.set('workspace',w.id);q.delete('productId');window.location.search=q.toString();}} className="crh-btn-secondary px-3 py-1.5 text-xs">{w.name}</button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
  if (user && !loading && workspaces.length === 0 && user.role === 'viewer') {
    return (
      <main className="min-h-screen flex items-center justify-center p-8 bg-[#f3f5f9]">
        <div className="crh-card max-w-md w-full p-7 text-center space-y-4">
          <h1 className="text-base font-extrabold text-slate-900">Chưa có workspace nào được cấp quyền</h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Tài khoản của bạn ở chế độ chỉ xem và hiện chưa thuộc workspace nào. Hãy liên hệ quản trị viên để được thêm vào dự án.
          </p>
          <button
            type="button"
            onClick={async () => {
              await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
              window.location.reload();
            }}
            className="crh-btn-secondary px-5 py-2.5 text-xs"
          >
            Đăng xuất
          </button>
        </div>
      </main>
    );
  }
  if(user&&!loading&&(workspaces.length===0||creatingWorkspace))return <CreateWorkspaceView onCancel={workspaces.length?()=>setCreatingWorkspace(false):undefined}/>;
  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--crh-canvas)] flex flex-col items-center justify-center text-[var(--crh-ink)] space-y-5 relative overflow-hidden">
        <div className="relative">
          <div className="w-14 h-14 rounded-2xl bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-crh-card flex items-center justify-center">
            <svg viewBox="0 0 32 32" className="w-8 h-8 text-[var(--crh-ink)]" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <circle cx="16" cy="16" r="12" />
              <ellipse cx="16" cy="16" rx="6" ry="12" />
              <path d="M4 16h24M6 10.5h20M6 21.5h20" />
              <circle cx="22" cy="10" r="2.2" fill="#e24d2e" stroke="none" />
            </svg>
          </div>
          <span className="absolute -inset-1 rounded-2xl border border-coral-400/50 crh-pulse-ring" aria-hidden />
        </div>
        <div className="text-center space-y-1">
          <p className="font-mono text-xs font-bold tracking-[0.18em] text-coral-600 uppercase">
            COMMERCE RESEARCH HUB
          </p>
          <p className="text-xs text-[var(--crh-ink-muted)]">
            Đang tải dữ liệu workspace...
          </p>
        </div>
      </div>
    );
  }

  const activeTabMeta = activeSection.tabs.find((t) => t.id === activeTab);

  const renderNavList = (isMobile = false) => (
    <div className="space-y-3">
      {navGroups.map((group, gIdx) => (
        <div key={group.title} className={`space-y-0.5 ${gIdx > 0 ? 'pt-3 border-t border-[var(--crh-border)]' : ''}`}>
          {group.items.map((item) => {
            const Icon = item.icon;
            const isSectionActive = activeSection.id === item.section;
            const hasSubTabs = item.tabs.length > 1;
            const isExpanded = !!expandedSections[item.section];
            return (
              <div key={item.id} className="space-y-0.5">
                <div className="flex items-center gap-0.5">
                  <button
                    aria-current={isSectionActive && !hasSubTabs ? 'page' : undefined}
                    type="button"
                    onClick={() => {
                      if (hasSubTabs) {
                        if (isSectionActive) {
                          setExpandedSections((prev) => ({ ...prev, [item.section]: !prev[item.section] }));
                        } else {
                          setExpandedSections((prev) => ({ ...prev, [item.section]: true }));
                          setActiveTab(item.id);
                          updateUrlParams(activeWorkspaceId, item.id, selectedProductId);
                          if (isMobile) setMobileMenuOpen(false);
                        }
                      } else {
                        setActiveTab(item.id);
                        updateUrlParams(activeWorkspaceId, item.id, selectedProductId);
                        if (isMobile) setMobileMenuOpen(false);
                      }
                    }}
                    className={`group relative flex-1 flex items-center justify-between px-3 py-2 rounded-xl text-[13px] transition-[background-color,color,box-shadow] duration-150 ${
                      isSectionActive && (!hasSubTabs || !isExpanded)
                        ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] font-semibold shadow-crh-pill'
                        : isSectionActive
                          ? 'text-[var(--crh-ink)] font-semibold'
                          : 'text-[var(--crh-ink-secondary)] font-medium hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface)]/55'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        strokeWidth={isSectionActive ? 2 : 1.6}
                        className={`w-4 h-4 shrink-0 transition-colors ${
                          isSectionActive ? 'text-coral-500' : 'text-[var(--crh-ink-muted)] group-hover:text-[var(--crh-ink)]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.badge !== undefined && !hasSubTabs && (
                        <span
                          className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums ${
                            isSectionActive
                              ? 'bg-coral-100 text-coral-700'
                              : 'text-[var(--crh-ink-muted)]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                      {hasSubTabs && (
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-[var(--crh-ink-muted)] transition-transform duration-150 ${
                            isExpanded ? 'rotate-180' : ''
                          }`}
                          aria-hidden
                        />
                      )}
                    </div>
                  </button>
                </div>

                {/* Tree-connector sub-navigation (Dribbble Data Sources motif) */}
                {hasSubTabs && isExpanded && (
                  <div className="ml-5 pl-3 border-l border-slate-300/75 dark:border-slate-700/80 space-y-0.5 py-0.5">
                    {item.tabs.map((sub) => {
                      const isSubActive = activeTab === sub.id;
                      return (
                        <button
                          key={sub.id}
                          type="button"
                          aria-current={isSubActive ? 'page' : undefined}
                          onClick={() => {
                            setActiveTab(sub.id);
                            updateUrlParams(activeWorkspaceId, sub.id, selectedProductId);
                            if (isMobile) setMobileMenuOpen(false);
                          }}
                          className={`relative w-full text-left px-3 py-1.5 rounded-xl text-xs transition-[background-color,color,box-shadow] duration-150 ${
                            isSubActive
                              ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] font-semibold shadow-crh-pill'
                              : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface)]/50 font-medium'
                          }`}
                        >
                          <span
                            aria-hidden
                            className={`absolute -left-3 top-1/2 w-2.5 h-px ${
                              isSubActive ? 'bg-coral-400' : 'bg-slate-300/75 dark:bg-slate-700/80'
                            }`}
                          />
                          <span className="truncate block">{sub.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );

  const renderSidebarFooter = () => (
    <div className="px-4 py-4 space-y-3">
      <button
        type="button"
        onClick={() => {
          goToTab('jobs');
          setMobileMenuOpen(false);
        }}
        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl hover:bg-[var(--crh-surface)]/70 transition-colors text-[11px]"
      >
        <span className="inline-flex items-center gap-2 font-medium text-[var(--crh-ink-secondary)]">
          <span className="relative flex h-2 w-2" aria-hidden>
            {workerHealth?.online && (
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 crh-pulse-ring" />
            )}
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                workerHealth?.online ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
          </span>
          <span>{workerHealth?.online ? 'Crawler Online' : 'Crawler Sẵn sàng'}</span>
        </span>
        <span className="font-mono text-[10px] text-[var(--crh-ink-muted)] tabular-nums">
          {runningJobsCount > 0 ? `${runningJobsCount} chạy` : `${currentJobTotals.total} job`}
        </span>
      </button>

      {/* Dribbble-style Light / Dark Theme Switcher Pill (inset slightly right so dev badges never overlap) */}
      <div className="flex items-center justify-between px-1">
        <span className="font-mono text-[10px] text-[var(--crh-ink-muted)] tracking-wide">by CRH</span>
        <div
          role="group"
          aria-label="Chế độ giao diện Sáng / Tối"
          className="inline-flex items-center gap-0.5 p-1 rounded-full bg-[var(--crh-surface-subtle)]"
        >
          <button
            type="button"
            aria-label="Giao diện sáng"
            aria-pressed={theme === 'light'}
            onClick={() => toggleTheme('light')}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-[background-color,color,box-shadow] duration-150 ${
              theme === 'light'
                ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] shadow-crh-pill'
                : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]'
            }`}
          >
            <Sun className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            aria-label="Giao diện tối"
            aria-pressed={theme === 'dark'}
            onClick={() => toggleTheme('dark')}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-[background-color,color,box-shadow] duration-150 ${
              theme === 'dark'
                ? 'bg-[var(--crh-surface)] text-[var(--crh-ink)] shadow-crh-pill'
                : 'text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)]'
            }`}
          >
            <Moon className="w-3.5 h-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[var(--crh-canvas)] text-[var(--crh-ink)]">
      {/* Desktop Light Studio Seamless Sidebar */}
      <aside
        aria-label="Thanh điều hướng chính"
        className="hidden lg:flex flex-col justify-between w-[224px] shrink-0 bg-[var(--crh-shell)] sticky top-0 h-screen overflow-y-auto"
      >
        <div>
          {/* Geometric Wireframe Globe Brand Mark (Dribbble Marketing Intelligence motif) */}
          <div className="h-16 px-5 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--crh-surface)] shadow-crh-pill flex items-center justify-center shrink-0">
              <svg viewBox="0 0 32 32" className="w-5 h-5 text-[var(--crh-ink)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="16" cy="16" r="11.5" />
                <ellipse cx="16" cy="16" rx="5.5" ry="11.5" />
                <path d="M4.5 16h23M6.5 10.5h19M6.5 21.5h19" />
                <circle cx="22" cy="10.5" r="2.2" fill="#e55033" stroke="none" />
              </svg>
            </div>
            {/* Two-line lockup: the full name does not fit the sidebar on one line without truncating. */}
            <span className="font-bold text-[14px] leading-[1.15] text-[var(--crh-ink)] tracking-tight">
              <span className="block">Commerce</span>
              <span className="block">Research Hub</span>
            </span>
          </div>

          <nav className="py-2 px-3">{renderNavList(false)}</nav>
        </div>

        {renderSidebarFooter()}
      </aside>

      {/* Mobile Navigation Drawer Overlay */}
      {mobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu điều hướng di động"
          className="fixed inset-0 z-50 lg:hidden flex bg-slate-950/40 backdrop-blur-xs"
        >
          <div className="w-72 bg-[var(--crh-shell)] text-[var(--crh-ink)] h-full flex flex-col justify-between shadow-2xl border-r border-[var(--crh-border)] overflow-y-auto">
            <div>
              <div className="flex items-center justify-between px-4 h-16 border-b border-[var(--crh-border)]">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[var(--crh-surface)] border border-[var(--crh-border)] shadow-xs flex items-center justify-center">
                    <svg viewBox="0 0 32 32" className="w-5 h-5 text-[var(--crh-ink)]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                      <circle cx="16" cy="16" r="11.5" />
                      <ellipse cx="16" cy="16" rx="5.5" ry="11.5" />
                      <path d="M4.5 16h23" />
                      <circle cx="22" cy="10.5" r="2.2" fill="#e24d2e" stroke="none" />
                    </svg>
                  </div>
                  <span className="font-bold text-sm text-[var(--crh-ink)]">Commerce Research Hub</span>
                </div>
                <button
                  type="button"
                  aria-label="Đóng menu"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-1.5 rounded-full text-[var(--crh-ink-muted)] hover:text-[var(--crh-ink)] hover:bg-[var(--crh-surface)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="p-3">{renderNavList(true)}</nav>
            </div>

            {renderSidebarFooter()}
          </div>
          <div className="flex-1" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Right Column: Sticky Header + Main Canvas + Footer */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          userName={user?.name || ""}
          userRole={user?.role || ""}
          onCreateWorkspace={()=>setCreatingWorkspace(true)}
          onEditWorkspace={()=>setEditingWorkspace(true)}
          isWorkspaceAdmin={isWorkspaceAdmin}
          onLogout={async()=>{await fetch("/api/auth/logout",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"});window.location.reload();}}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onSelectWorkspace={handleSelectWorkspace}
          mobileMenuOpen={mobileMenuOpen}
          onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
          sectionLabel={activeSection.label}
          tabLabel={activeTabMeta?.label}
          crawlProgress={{ active: runningJobsCount, total: currentJobTotals.total, succeeded: succeededJobsCount }}
          onOpenJobs={() => goToTab('jobs')}
          products={currentProducts}
          stores={currentStores}
          niches={currentNiches}
          ads={currentAds}
          jobs={currentJobs}
          issueJobsCount={jobSummary.blockedOrFailed}
          workerOnline={!!workerHealth?.online}
          onOpenProduct={(product) => openProductInView(product, 'products')}
          onOpenStore={(store) => {
            setSelectedStoreFilter(store.id);
            setActiveTab('products');
            updateUrlParams(activeWorkspaceId, 'products', selectedProductId, store.id);
          }}
          onOpenNiche={(nicheName) => openRadarWithIntent({ niche: nicheName })}
          onSearchAllProducts={(query) => {
            setProductsSearchIntent(query);
            setSelectedStoreFilter('ALL');
            goToTab('products');
          }}
          onNavigateTab={goToTab}
          onOpenGuide={() => setGuideOpen(true)}
        />

        {!tourBannerDismissed && activeTab === 'overview' && (
          <div
            role="region"
            aria-label="Gợi ý hướng dẫn nhanh cho RnD"
            className="mx-4 sm:mx-6 lg:mx-7 mt-3 rounded-2xl border border-coral-200/80 bg-coral-50/75 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs shadow-xs"
          >
            <div className="min-w-0 text-slate-800">
              <strong className="text-coral-700">Mới dùng hệ thống?</strong>{' '}
              Xem chỉ dẫn trực quan 6 khu vực &amp; quy tắc ra quyết định RnD (60 giây), hoặc mở lại bất cứ lúc nào từ nút <strong>?</strong> trên thanh trên cùng.
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => startTourForTab('overview')}
                className="crh-btn-coral-soft px-3 py-1.5 text-[11px]"
              >
                ▶ Bắt đầu Tour 60s
              </button>
              <button
                type="button"
                onClick={() => {
                  markTourSeen();
                  setGuideOpen(true);
                }}
                className="crh-btn-secondary px-3 py-1.5 text-[11px]"
              >
                Mở Sổ tay RnD
              </button>
              <button
                type="button"
                onClick={markTourSeen}
                aria-label="Ẩn gợi ý hướng dẫn"
                className="px-2 py-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-white/80 transition-colors"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {mutationNotice && (
          <div
            role="status"
            className="mx-4 sm:mx-6 lg:mx-7 mt-3 flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 shadow-xs"
          >
            <span>{mutationNotice}</span>
            <button
              type="button"
              onClick={() => setMutationNotice('')}
              aria-label="Đóng thông báo"
              className="ml-4 px-2 py-0.5 rounded-lg hover:bg-emerald-100 text-emerald-700"
            >
              ×
            </button>
          </div>
        )}
        {degradedSections.length>0&&<div role="alert" className="mx-4 sm:mx-6 lg:mx-7 mt-3 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 shadow-xs"><span>Chưa tải được: {degradedSections.join(', ')}. Các số liệu liên quan đang trống, không phải bằng 0.</span><button onClick={()=>window.location.reload()} className="ml-4 px-2.5 py-1 rounded-lg bg-white border border-amber-200 hover:bg-amber-100 text-amber-900">Tải lại</button></div>}
        {mutationError&&<div role="alert" className="mx-4 sm:mx-6 lg:mx-7 mt-3 flex items-center justify-between rounded-2xl border border-coral-200 bg-coral-50 px-4 py-2.5 text-xs font-semibold text-coral-800 shadow-xs"><span>{mutationError}</span><button onClick={()=>setMutationError('')} aria-label="Đóng thông báo" className="ml-4 px-2 py-0.5 rounded-lg hover:bg-coral-100 text-coral-700">×</button></div>}

        {/* Main Content Area */}
        <main className="flex-1 w-full max-w-[1560px] mx-auto min-w-0 px-4 sm:px-6 lg:px-7 pb-8 pt-2">
          {activeSection.tabs.length > 1 && (
            <SectionTabs label={activeSection.label} tabs={[...activeSection.tabs]} active={activeTab} onSelect={goToTab} />
          )}
          <div key={activeTab} className="crh-view-enter">
          {activeTab === 'overview' && (
            <CompetitorDashboard
              workspace={currentWorkspace}
              products={currentProducts}
              stores={currentStores}
              ads={currentAds}
              experiments={currentExperiments}
              customNiches={currentNiches}
              jobs={currentJobs}
              jobTotals={currentJobTotals}
              scorecards={currentScorecards}
              costScenarios={currentCostScenarios}
              isAdmin={user?.role === 'admin'}
              canEdit={canEdit}
              onNavigate={goToTab}
              onOpenNicheHunter={() => openNicheHunter()}
              onHuntOccasion={handleHuntOccasion}
              onOpenRadarFiltered={(opts) => openRadarWithIntent(opts)}
              onOpenProduct={(product) => openProductInView(product, 'products')}
              onOpenOccasion={(occasion) => {
                setSelectedStoreFilter('ALL');
                setProductsOccasionIntent(occasion);
                goToTab('products');
              }}
              onSelectForProfitCalc={(product) => openProductInView(product, 'profit-calc')}
              onLaunchExperiment={(product) => handleLaunchExperiment({ productId: product.id })}
              onStoreCreated={(st) => setStores((prev) => [st, ...prev.filter((x) => x.id !== st.id)])}
              onJobEnqueued={(j) => setJobs((prev) => [j, ...prev.filter((x) => x.id !== j.id)])}
            />
          )}
          {activeTab === 'niche-radar' && (
            <NicheRadarView
              workspaceId={activeWorkspaceId}
              workspaceName={currentWorkspace?.name}
              defaultMarket={currentWorkspace?.targetMarket || 'US'}
              products={currentProducts}
              stores={currentStores}
              ads={currentAds}
              experiments={currentExperiments}
              customNiches={currentNiches}
              launchIntent={radarLaunchIntent}
              onLaunchIntentConsumed={() => setRadarLaunchIntent(null)}
              onOpenHunter={(niche) => openNicheHunter({ initialNiche: niche ?? null })}
              onNicheIngested={handleNicheIngested}
              onDeleteNiche={async (nicheId) => {
                const res = await fetch(`/api/niches/${nicheId}`, {
                  method: 'DELETE',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ workspaceId: activeWorkspaceId }),
                }).then((r) => r.json());
                if (!res.success) {
                  setMutationError(apiErrorMessage(res.error));
                  return;
                }
                setCustomNiches((prev) => prev.filter((n) => n.id !== nicheId));
              }}
              onUpdateNiche={async (nicheId, updates) => {
                const res = await fetch(`/api/niches/${nicheId}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId }),
                }).then((r) => r.json());
                if (!res.success) {
                  setMutationError(apiErrorMessage(res.error));
                  return null;
                }
                setCustomNiches((prev) => prev.map((n) => (n.id === nicheId ? res.data : n)));
                return res.data;
              }}
              onRanksRefreshed={async () => {
                const targetWsId = activeWorkspaceId;
                const response = await fetch(`/api/products?workspaceId=${encodeURIComponent(targetWsId)}`);
                const prodRes = await response.json().catch(() => null);
                if (!response.ok || !prodRes?.success) {
                  throw new Error(apiErrorMessage(prodRes?.error) || 'Không thể tải lại danh sách sản phẩm sau khi chụp R/TR.');
                }
                if (activeWorkspaceIdRef.current !== targetWsId) return;
                setProducts(prodRes.data);
              }}
              onRecordRankSnapshots={handleRecordRankSnapshots}
              onUpdateProductNiche={async (productId, niche) => {
                const res = await fetch(`/api/products/${productId}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ niche, workspaceId: activeWorkspaceId }),
                }).then((r) => r.json());
                if (!res.success) {
                  const message = apiErrorMessage(res.error);
                  setMutationError(message);
                  throw new Error(message);
                }
                setProducts((prev) => prev.map((p) => (p.id === productId ? res.data : p)));
                return res.data;
              }}
              onOpenProduct={(p) => openProductInView(p, 'products')}
              onSelectForProfitCalc={(p) => openProductInView(p, 'profit-calc')}
              onSelectForScoring={(p) => openProductInView(p, 'opportunity')}
              onLaunchExperiment={(p) => handleLaunchExperiment({ productId: p.id })}
              onNavigateTab={goToTab}
            />
          )}

          {activeTab === 'stores' && (
            <StoresView
              stores={currentStores}
              workspaceId={activeWorkspaceId}
              isAdmin={user?.role === 'admin'}
              defaultMarket={currentWorkspace?.targetMarket || 'US'}
              defaultCurrency={currentWorkspace?.reportingCurrency || 'USD'}
              onAddStore={handleAddStore}
              onStoreCreated={(st) => setStores((prev) => [st, ...prev.filter((x) => x.id !== st.id)])}
              onJobEnqueued={(j) => setJobs((prev) => [j, ...prev.filter((x) => x.id !== j.id)])}
              onOpenJobs={() => goToTab('jobs')}
              onViewStoreProducts={(store) => {
                setSelectedStoreFilter(store.id);
                setActiveTab('products');
                updateUrlParams(activeWorkspaceId, 'products', selectedProductId, store.id);
              }}
              onInspectGoogleAdvertiser={(store) => {
                setAdvertiserIntelIntent({
                  query: store.domain,
                  country: store.targetMarkets?.[0] || currentWorkspace?.targetMarket || 'US',
                  nonce: Date.now(),
                });
                goToTab('ads');
              }}
              jobs={currentJobs}
              productCountByStore={currentProducts.reduce<Record<string, number>>((acc, p) => { if (p.storeId) acc[p.storeId] = (acc[p.storeId] || 0) + 1; return acc; }, {})}
              onToggleOwnStore={async (store) => {
                const res = await fetch(`/api/stores/${store.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: activeWorkspaceId, isOwnStore: !store.isOwnStore }) }).then((r) => r.json());
                if (!res.success) { setMutationError(apiErrorMessage(res.error)); return; }
                setStores((prev) => prev.map((st) => (st.id === store.id ? res.data : st)));
              }}
              onToggleArchived={async (store) => {
                const res = await fetch(`/api/stores/${store.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: activeWorkspaceId, isArchived: !store.isArchived }) }).then((r) => r.json());
                if (!res.success) { setMutationError(apiErrorMessage(res.error)); return; }
                setStores((prev) => prev.map((st) => (st.id === store.id ? res.data : st)));
              }}
              onCrawlStore={(store) => handleEnqueueJob({ targetUrl: store.url, kind: 'store_check', market: store.targetMarkets?.[0] || currentWorkspace?.targetMarket || 'US', storeId: store.id })}
            />
          )}

          {activeTab === 'products' && (
            <ProductsView
              workspaceId={activeWorkspaceId}
              customNiches={currentNiches}
              products={currentProducts}
              stores={currentStores}
              ads={currentAds}
              experiments={currentExperiments}
              defaultMarket={currentWorkspace?.targetMarket || 'US'}
              defaultCurrency={currentWorkspace?.reportingCurrency || 'USD'}
              onAddProduct={handleAddProduct}
              onUpdateWorkflowState={handleUpdateWorkflowState}
              onAddObservation={handleAddObservation}
              onSelectForProfitCalc={(p) => openProductInView(p, 'profit-calc')}
              onSelectForScoring={(p) => openProductInView(p, 'opportunity')}
              onRefreshPrice={(p) => handleEnqueueJob({ targetUrl: p.url, kind: 'price_refresh', market: p.market, productId: p.id })}
              onCompareProducts={handleCompareProducts}
              onLaunchExperiment={(p) => handleLaunchExperiment({ productId: p.id })}
              onOpenAds={() => goToTab('ads')}
              focusedProductId={focusedProductId}
              onFocusedProductConsumed={() => setFocusedProductId(null)}
              hiddenAddOnCount={hiddenAddOnCount}
              occasionIntent={productsOccasionIntent}
              onOccasionIntentConsumed={consumeOccasionIntent}
              searchIntent={productsSearchIntent}
              onSearchIntentConsumed={consumeSearchIntent}
              selectedStoreId={selectedStoreFilter}
              onSelectStoreId={setSelectedStoreFilter}
              canEdit={canEdit}
              onHuntOccasion={handleHuntOccasion}
              productsRefreshNonce={productsRefreshNonce}
              onUpdateProduct={async (productId, updates) => {
                const res = await fetch(`/api/products/${productId}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...updates, workspaceId: activeWorkspaceId }) }).then((r) => r.json());
                if (!res.success) { const message = apiErrorMessage(res.error); setMutationError(message); throw new Error(message); }
                setProducts((prev) => prev.map((p) => (p.id === productId ? res.data : p)));
                return res.data;
              }}
              onDeleteProduct={async (productId) => {
                const res = await fetch(`/api/products/${productId}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ workspaceId: activeWorkspaceId }) }).then((r) => r.json());
                if (!res.success) { const message = apiErrorMessage(res.error); setMutationError(message); throw new Error(message); }
                setProducts((prev) => prev.filter((p) => p.id !== productId));
                setScorecards((prev) => prev.filter((sc) => sc.productId !== productId));
                setCostScenarios((prev) => prev.filter((c) => c.productId !== productId));
                if (selectedProductId === productId) setSelectedProductId(null);
              }}
            />
          )}

          {activeTab === 'ads' && (
            <AdsView
              workspaceId={activeWorkspaceId}
              ads={currentAds}
              products={currentProducts}
              stores={currentStores}
              defaultMarket={currentWorkspace?.targetMarket || 'US'}
              onAddAd={handleAddAd}
              onUpdateAd={handleUpdateAd}
              onDeleteAd={handleDeleteAd}
              onAdsRefreshed={(nextAds) =>
                setAds((prev) => [...prev.filter((a) => a.workspaceId !== activeWorkspaceId), ...nextAds])
              }
              onLaunchExperimentFromAd={(ad) => handleLaunchExperiment({ ad, productId: ad.productId })}
              initialAdvertiserIntel={advertiserIntelIntent}
              onQuickAddSisterStore={async (domain, country) => {
                const cleanDom = domain.trim().toLowerCase().replace(/^www\./, '');
                const name = cleanDom.split('.')[0]?.replace(/^\w/, (c) => c.toUpperCase()) || cleanDom;
                const url = `https://${cleanDom}`;
                const created = await fetch('/api/stores', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    workspaceId: activeWorkspaceId,
                    name,
                    domain: cleanDom,
                    url,
                    targetMarkets: [country || currentWorkspace?.targetMarket || 'US'],
                  }),
                }).then((r) => r.json());
                if (created?.success && created.data) {
                  setStores((prev) => [created.data, ...prev.filter((x) => x.id !== created.data.id)]);
                  // The store is saved either way; the crawl only starts once its domain is allowlisted.
                  const allow = await ensureCrawlHostAllowed(activeWorkspaceId, cleanDom, user?.role === 'admin');
                  if (!allow.ok) {
                    setMutationError(`Đã thêm store ${name}. ${allow.reason}`);
                    return;
                  }
                  await handleEnqueueJob({
                    targetUrl: url,
                    kind: 'store_check',
                    market: country || currentWorkspace?.targetMarket || 'US',
                    storeId: created.data.id,
                  });
                } else {
                  setMutationError(`Không thêm được store ${cleanDom}: ${apiErrorMessage(created?.error)}`);
                }
              }}
            />
          )}

          {activeTab === 'compare' && (
            <CompareView products={currentProducts} ads={currentAds} initialSelectedIds={compareProductIds} />
          )}

          {activeTab === 'opportunity' && (
            <OpportunityView
              products={currentProducts}
              ads={currentAds}
              costScenarios={currentCostScenarios}
              selectedProduct={selectedProduct}
              scorecard={currentScorecard}
              onSelectProduct={(p) => {
                setSelectedProductId(p.id);
                updateUrlParams(activeWorkspaceId, 'opportunity', p.id);
              }}
              onSaveScorecard={handleSaveScorecard}
              onNavigateTab={goToTab}
            />
          )}

          {activeTab === 'profit-calc' && (
            <ProfitCalcView
              products={currentProducts}
              selectedProduct={selectedProduct}
              invalidProductId={invalidRequestedProductId}
              costScenarios={currentCostScenarios}
              onSelectProduct={(p) => {
                setSelectedProductId(p.id);
                updateUrlParams(activeWorkspaceId, 'profit-calc', p.id);
              }}
              onSaveCostScenario={handleSaveCostScenario}
              onNavigateTab={goToTab}
            />
          )}

          {activeTab === 'experiments' && (
            <ExperimentsView
              workspaceId={activeWorkspaceId}
              isAdmin={canManageCollection}
              experiments={currentExperiments}
              products={currentProducts}
              ads={currentAds}
              costScenarios={currentCostScenarios as any}
              defaultMarket={currentWorkspace?.targetMarket || 'US'}
              defaultCurrency={currentWorkspace?.reportingCurrency || 'USD'}
              prefill={experimentPrefill}
              onPrefillConsumed={() => setExperimentPrefill(null)}
              onAddExperiment={handleAddExperiment}
              onUpdateExperiment={async(id,updates)=>{
                const response=await fetch(`/api/experiments/${id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...updates,workspaceId:activeWorkspaceId})});
                const result=await response.json();if(!response.ok){setMutationError(apiErrorMessage(result.error));throw new Error(apiErrorMessage(result.error));}
                setExperiments(previous=>previous.map(record=>record.id===id?result.data:record));
                if(result.syncedProduct){setProducts(prev=>prev.map(p=>p.id===result.syncedProduct.id?result.syncedProduct:p));}
              }}
              onDeleteExperiment={handleDeleteExperiment}
              onExperimentsSynced={(nextExps) =>
                setExperiments((prev) => [...prev.filter((e) => e.workspaceId !== activeWorkspaceId), ...nextExps])
              }
            />
          )}

          {activeTab === 'jobs' && (
            <JobsView workerHealth={workerHealth} jobs={currentJobs} jobTotals={currentJobTotals} workspaceId={activeWorkspaceId} defaultMarket={currentWorkspace?.targetMarket || 'US'} isAdmin={user?.role === 'admin'} onEnqueueJob={handleEnqueueJob} />
          )}

          {activeTab === 'reports' && (
            <ReportsView
              workspaceId={activeWorkspaceId}
              products={currentProducts}
              ads={currentAds}
              stores={currentStores}
              customNiches={currentNiches}
              rankedCandidates={rankedCandidates}
              onImportSuccess={handleReloadAfterImport}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              workspaceId={activeWorkspaceId}
              workspace={currentWorkspace}
              workspaceSummary={workspaceSummary}
              userRole={user?.role || ''}
              isAdmin={isWorkspaceAdmin}
              onNavigateTab={goToTab}
              onUpdateWorkspace={handleUpdateWorkspace}
              onRequestDeleteWorkspace={() => setDeletingWorkspace(true)}
            />
          )}
          </div>
        </main>

        <WorkspaceEditModal
          open={editingWorkspace}
          onClose={() => setEditingWorkspace(false)}
          workspace={currentWorkspace}
          isAdmin={isWorkspaceAdmin}
          onSave={handleUpdateWorkspace}
          onSwitchToDelete={() => {
            setEditingWorkspace(false);
            setDeletingWorkspace(true);
          }}
        />

        <WorkspaceDeleteModal
          open={deletingWorkspace}
          onClose={() => setDeletingWorkspace(false)}
          workspace={currentWorkspace}
          summary={workspaceSummary}
          onConfirmDelete={handleDeleteWorkspace}
          onNavigateToExport={() => goToTab('reports')}
        />

        <NicheHunterDrawer
          open={hunterOpen}
          onClose={() => setHunterOpen(false)}
          workspaceId={activeWorkspaceId}
          defaultMarket={currentWorkspace?.targetMarket || 'US'}
          initialNiche={hunterInitialNiche}
          prefill={hunterPrefill}
          onIngested={handleNicheIngested}
        />

        <RndGuideCenter
          open={guideOpen}
          onClose={() => setGuideOpen(false)}
          activeTab={activeTab}
          progress={rndProgress}
          onStartTourForTab={startTourForTab}
          onNavigateTab={goToTab}
        />

        {/* Clean Global Footer */}
        <footer className="bg-white/75 backdrop-blur-sm border-t border-slate-200/80 py-3.5 text-[11px] text-slate-500 mt-auto">
          <div className="max-w-[1480px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span className="font-medium text-slate-600">Commerce Research Hub v1.0 · Bản quyền nội bộ doanh nghiệp</span>
            <span className="font-mono text-[10px] text-slate-400">Dữ liệu được quản lý theo quyền truy cập workspace</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
