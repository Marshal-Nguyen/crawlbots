import { withLocalPersistence } from './local-store';
import { withPostgresPersistence } from './postgres';
import { v4 as uuidv4 } from 'uuid';
import {
  User,
  Workspace,
  NicheDefinition,
  Store,
  ShopifyDetectionStatus,
  Product,
  ProductObservation,
  Ad,
  Experiment,
  CollectionJob,
  DataMode,
  EvidenceStatus,
  ObservationStatus,
  ResearchWorkflowState,
  AdPlatform,
  CreativeFormat,
  ProfitCalculatorInput,
  ReviewStatus,
  RankScope,
  JobState,
  ProductSchema,
  AdSchema,
  resolveCurrentRank,
  classifyRankSourceKind,
  canonicalProductUrlKey,
  extractNormalizedHost,
  experimentStatusToWorkflowState,
} from '@crh/shared';
import {
  calculateOpportunityScore,
  calculateThreeScenarios,
  isAddOnListing,
  OpportunityScoreResult,
  ScoreCriteriaInput,
  ScoreWeightsInput,
  ProfitScenarioResult,
} from '@crh/analysis';


export interface ProductsPageQuery {
  page?: number;
  limit?: number;
  storeId?: string;
  excludeStoreIds?: string[];
  market?: string;
  workflowState?: string;
  search?: string;
  onlyDiscounted?: boolean;
  onlyWithVariants?: boolean;
  onlyRanked?: boolean;
  onlyShortlist?: boolean;
  priceMin?: number | null;
  priceMax?: number | null;
  sort?:
    | 'newest'
    | 'launch_newest'
    | 'tr_best'
    | 'r_best'
    | 'price_asc'
    | 'price_desc'
    | 'discount_desc'
    | 'variants_desc'
    | 'title_asc';
  includeDemo?: boolean;
  excludeAddOns?: boolean;
}

export interface ProductsPageResult {
  items: Product[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface WorkspaceDeletedCounts {
  niches: number;
  stores: number;
  products: number;
  ads: number;
  experiments: number;
  jobs: number;
  scorecards: number;
  costScenarios: number;
  auditEvents: number;
}

export interface WorkspaceDeleteResult {
  deleted: boolean;
  name?: string;
  deletedCounts: WorkspaceDeletedCounts;
}

export interface AuditEvent {
  id: string;
  workspaceId?: string;
  userId?: string;
  userName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  createdAt: string;
}

export interface ScorecardVersionEntry {
  version: number;
  input: ScoreCriteriaInput;
  weights?: ScoreWeightsInput;
  result: OpportunityScoreResult;
  assessedBy: string;
  evidenceNote?: string | null;
  evidenceUrl?: string | null;
  dataMode: string;
  createdAt: string;
}

export interface ScorecardRecord {
  id: string;
  workspaceId: string;
  productId: string;
  version: number;
  input: ScoreCriteriaInput;
  weights?: ScoreWeightsInput;
  result: OpportunityScoreResult;
  assessedBy: string;
  evidenceNote?: string | null;
  evidenceUrl?: string | null;
  dataMode: string;
  createdAt: string;
  updatedAt: string;
  history: ScorecardVersionEntry[];
}

/** Google Trends interest over time for one keyword + geo; shared by all workspaces (no workspaceId). */
export interface TrendSeriesRecord {
  id: string;
  keyword: string;
  geo: string;
  range: string;
  points: Array<{ date: string; value: number }>;
  fetchedAt: string;
  source: 'serpapi_google_trends';
}

export const trendSeriesId = (keyword: string, geo: string, range: string) =>
  `${geo.toUpperCase()}|${range}|${keyword.trim().toLowerCase().replace(/\s+/g, ' ')}`;

export interface CostScenarioRecord {
  id: string;
  workspaceId: string;
  productId: string;
  market: string;
  currency: string;
  sellingPrice: number;
  grossProductRevenue?: number;
  productCostCOGS: number;
  cogsPerUnit?: number;
  shippingChargedToCustomer: number;
  inboundFreightPerUnit: number;
  inboundShippingPerUnit?: number;
  warehouseFulfillmentFee: number;
  fulfillmentFeePerOrder?: number;
  outboundShippingCost: number;
  outboundShippingPerOrder?: number;
  packagingCost: number;
  packagingCostPerOrder?: number;
  paymentGatewayFeePercent: number;
  paymentFeePercent?: number;
  paymentGatewayFixedFee: number;
  paymentFeeFixed?: number;
  platformFeePercent: number;
  expectedRefundRatePercent: number;
  expectedCPA?: number;
  otherVariableCost: number;
  targetContributionMarginPercent: number;
  targetNetProfitMarginPercent?: number;
  isDemoOrTemplate: boolean;
  dataMode: string;
  sourceNote?: string;
  owner?: string;
  version: number;
  updatedAt: string;
  scenarios: {
    conservative: ProfitScenarioResult;
    base: ProfitScenarioResult;
    optimistic: ProfitScenarioResult;
  };
}

export interface AdVerificationHistoryEntry {
  status: string;
  verifiedBy: string;
  evidenceUrl?: string | null;
  note?: string | null;
  timestamp: string;
}

/**
 * A product's current R/TR under the shared rank standard (`resolveCurrentRank`): newest trusted rank,
 * or null once a successful pass shows the product left the list. Products without observations keep
 * their top-level values (manual entry before any snapshot).
 */
export function currentRanksOf(product: Pick<Product, 'observations' | 'salesRank' | 'trendingRank'>): { salesRank: number | null; trendingRank: number | null } {
  if (!product.observations?.length) return { salesRank: product.salesRank ?? null, trendingRank: product.trendingRank ?? null };
  return {
    salesRank: resolveCurrentRank(product.observations, 'salesRank').value,
    trendingRank: resolveCurrentRank(product.observations, 'trendingRank').value,
  };
}

const RANK_CHECK_FIELDS = ['trendingRankSource', 'salesRankChecked', 'trendingRankChecked'] as const;
/** Copies the rank-check fields that are set, so absent ones don't add `undefined` keys to stored JSON. */
function rankCheckFields(src: Partial<Record<(typeof RANK_CHECK_FIELDS)[number], unknown>>): Partial<ProductObservation> {
  const out: Record<string, unknown> = {};
  for (const key of RANK_CHECK_FIELDS) if (src[key] !== undefined && src[key] !== null) out[key] = src[key];
  return out as Partial<ProductObservation>;
}

function earliestIso(a?: string, b?: string): string | undefined {
  const ta = a ? Date.parse(a) : NaN;
  const tb = b ? Date.parse(b) : NaN;
  if (!Number.isFinite(ta)) return Number.isFinite(tb) ? b : undefined;
  if (!Number.isFinite(tb)) return a;
  return ta <= tb ? a : b;
}

export interface CrawledProductInput {
  url: string;
  title: string;
  salePrice: number | null;
  originalPrice?: number | null;
  brand?: string;
  category?: string;
  niche?: string;
  description?: string;
  imageUrl?: string;
  additionalImages?: string[];
  sourceId?: string;
  sourceUpdatedAt?: string;
  sourcePublishedAt?: string;
  sourceTags?: string[];
  isAvailable?: boolean;
  salesRank?: number | null;
  trendingRank?: number | null;
  rankScope?: 'shop' | 'niche' | 'category' | 'platform';
  rankSource?: string;
  trendingRankSource?: string;
  /** Set when the R list was read in full: a null salesRank then means the product is not in it. */
  salesRankChecked?: boolean;
  /** Set when the TR list was read in full: a null trendingRank then means the product is not in it. */
  trendingRankChecked?: boolean;
  variants?: Array<{ title: string; sku?: string; price: number | null; compareAtPrice?: number | null; isAvailable: boolean }>;
}

export interface RankSnapshotInput {
  observedAt: string;
  recordedAt?: string;
  backdated?: boolean;
  salesRank?: number | null;
  trendingRank?: number | null;
  rankScope?: 'shop' | 'niche' | 'category' | 'platform';
  rankSource?: string;
  trendingRankSource?: string;
  salesRankChecked?: boolean;
  trendingRankChecked?: boolean;
  notes?: string;
  dataMode?: ProductObservation['dataMode'];
}

const REPO_SCHEMA_REV = 'audit-fixes-2026-12-15-v6';
const BACKDATE_GRACE_MS = 24 * 60 * 60 * 1000;

function computeBackdatedMeta(observedAtIso: string, rankSource?: string | null, explicitBackdated?: boolean, explicitRecordedAt?: string) {
  const nowMs = Date.now();
  const recordedAt = explicitRecordedAt || new Date(nowMs).toISOString();
  const obsMs = Date.parse(observedAtIso);
  const clampedObservedAt = Number.isFinite(obsMs) && obsMs > nowMs + 5 * 60 * 1000 ? new Date(nowMs).toISOString() : observedAtIso;
  const effectiveObsMs = Date.parse(clampedObservedAt);
  const isManual = classifyRankSourceKind(rankSource || 'manual') === 'manual';
  const backdated =
    explicitBackdated === true ||
    (isManual && Number.isFinite(effectiveObsMs) && nowMs - effectiveObsMs > BACKDATE_GRACE_MS);
  return { observedAt: clampedObservedAt, recordedAt, backdated: backdated ? true : undefined };
}

export class CommerceResearchRepository {
  readonly __repoRev = REPO_SCHEMA_REV;
  private users: User[] = [];
  private workspaces: Workspace[] = [];
  private niches: NicheDefinition[] = [];
  private stores: Store[] = [];
  private products: Product[] = [];
  private ads: Ad[] = [];
  private experiments: Experiment[] = [];
  private jobs: CollectionJob[] = [];
  private domainLastAccess: Record<string, number> = {};
  private workerHeartbeatAt: string | null = null;
  private scorecards: ScorecardRecord[] = [];
  private costScenarios: CostScenarioRecord[] = [];
  private trendSeries: TrendSeriesRecord[] = [];
  private adVerificationHistory: Record<string, AdVerificationHistoryEntry[]> = {};
  private collectionAllowedHosts: string[] = [];
  private auditEvents: AuditEvent[] = [];

  // Workspaces
  async getWorkspaces(): Promise<Workspace[]> {
    return [...this.workspaces];
  }

  async getWorkspaceById(id: string): Promise<Workspace | null> {
    return this.workspaces.find((w) => w.id === id) || null;
  }

  async createWorkspace(data: Omit<Workspace, 'id' | 'createdAt' | 'updatedAt'>): Promise<Workspace> {
    const ws: Workspace = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.workspaces.unshift(ws);
    await this.logAudit({
      workspaceId: ws.id,
      action: 'CREATE_WORKSPACE',
      entityType: 'workspace',
      entityId: ws.id,
      details: `Tạo workspace mới: ${ws.name}`,
    });
    return ws;
  }

  async updateWorkspace(
    id: string,
    updates: Partial<Omit<Workspace, 'id' | 'createdAt' | 'updatedAt'>>,
    actor = 'Admin'
  ): Promise<Workspace | null> {
    const idx = this.workspaces.findIndex((w) => w.id === id);
    if (idx === -1) return null;
    const prev = this.workspaces[idx]!;
    const cleanUpdates = Object.fromEntries(
      Object.entries(updates).filter(([, value]) => value !== undefined)
    ) as Partial<Omit<Workspace, 'id' | 'createdAt' | 'updatedAt'>>;
    const next: Workspace = {
      ...prev,
      ...cleanUpdates,
      id: prev.id,
      createdAt: prev.createdAt,
      updatedAt: new Date().toISOString(),
    };
    this.workspaces[idx] = next;
    await this.logAudit({
      workspaceId: id,
      userName: actor,
      action: 'UPDATE_WORKSPACE',
      entityType: 'workspace',
      entityId: id,
      details: `Cập nhật workspace "${prev.name}" → "${next.name}" (${next.targetMarket} · ${next.reportingCurrency})`,
    });
    return next;
  }

  /** Permanently deletes a workspace and all research, crawl, ad, analysis, and audit data belonging to it. */
  async deleteWorkspace(id: string): Promise<WorkspaceDeleteResult> {
    const existing = this.workspaces.find((w) => w.id === id);
    const emptyCounts: WorkspaceDeletedCounts = {
      niches: 0,
      stores: 0,
      products: 0,
      ads: 0,
      experiments: 0,
      jobs: 0,
      scorecards: 0,
      costScenarios: 0,
      auditEvents: 0,
    };
    if (!existing) return { deleted: false, deletedCounts: emptyCounts };

    const removedAdIds = this.ads.filter((a) => a.workspaceId === id).map((a) => a.id);
    for (const adId of removedAdIds) {
      delete this.adVerificationHistory[adId];
    }

    const countAndFilter = <T extends { workspaceId?: string }>(list: T[]): [T[], number] => {
      const kept: T[] = [];
      let removed = 0;
      for (const item of list) {
        if (item.workspaceId === id) removed++;
        else kept.push(item);
      }
      return [kept, removed];
    };

    const [nextNiches, niches] = countAndFilter(this.niches || []);
    const [nextStores, stores] = countAndFilter(this.stores);
    const [nextProducts, products] = countAndFilter(this.products);
    const [nextAds, ads] = countAndFilter(this.ads);
    const [nextExperiments, experiments] = countAndFilter(this.experiments);
    const [nextJobs, jobs] = countAndFilter(this.jobs);
    const [nextScorecards, scorecards] = countAndFilter(this.scorecards);
    const [nextCostScenarios, costScenarios] = countAndFilter(this.costScenarios);
    const [nextAuditEvents, auditEvents] = countAndFilter(this.auditEvents);

    this.workspaces = this.workspaces.filter((w) => w.id !== id);
    this.niches = nextNiches;
    this.stores = nextStores;
    this.products = nextProducts;
    this.ads = nextAds;
    this.experiments = nextExperiments;
    this.jobs = nextJobs;
    this.scorecards = nextScorecards;
    this.costScenarios = nextCostScenarios;
    this.auditEvents = nextAuditEvents;

    return {
      deleted: true,
      name: existing.name,
      deletedCounts: {
        niches,
        stores,
        products,
        ads,
        experiments,
        jobs,
        scorecards,
        costScenarios,
        auditEvents,
      },
    };
  }

  // Dynamic Custom Niches (User-defined, industry-agnostic)
  async getNiches(workspaceId?: string): Promise<NicheDefinition[]> {
    const list = this.niches || [];
    if (!workspaceId) return [...list];
    return list.filter((n) => n.workspaceId === workspaceId);
  }

  async getNicheById(id: string, workspaceId?: string): Promise<NicheDefinition | null> {
    const found = (this.niches || []).find((n) => n.id === id) || null;
    if (found && workspaceId && found.workspaceId !== workspaceId) return null;
    return found;
  }

  async createNiche(data: Omit<NicheDefinition, 'id' | 'createdAt' | 'updatedAt'>): Promise<NicheDefinition> {
    if (!(await this.getWorkspaceById(data.workspaceId))) throw new Error('Workspace không tồn tại');
    if (!this.niches) this.niches = [];
    const normalizedName = data.name.trim();
    const existing = this.niches.find(
      (n) => n.workspaceId === data.workspaceId && n.name.toLowerCase() === normalizedName.toLowerCase()
    );
    if (existing) {
      const mergedKeywords = Array.from(
        new Set([...(existing.keywords || []), ...(data.keywords || [])].map((k) => k.trim()).filter(Boolean))
      );
      const updated = await this.updateNiche(existing.id, {
        description: data.description || existing.description,
        keywords: mergedKeywords,
        targetMarkets: data.targetMarkets?.length ? data.targetMarkets : existing.targetMarkets,
        trendIntel: data.trendIntel ?? existing.trendIntel,
      });
      return updated || existing;
    }
    const now = new Date().toISOString();
    const niche: NicheDefinition = {
      ...data,
      name: normalizedName,
      keywords: Array.from(new Set((data.keywords || []).map((k) => k.trim()).filter(Boolean))),
      targetMarkets: data.targetMarkets?.length ? data.targetMarkets : ['US'],
      id: uuidv4(),
      createdAt: now,
      updatedAt: now,
    };
    this.niches.unshift(niche);
    await this.logAudit({
      workspaceId: niche.workspaceId,
      action: 'CREATE_NICHE',
      entityType: 'niche',
      entityId: niche.id,
      details: `Tạo ngách nghiên cứu tự do: ${niche.name} (${niche.keywords.length} từ khóa)`,
    });
    return niche;
  }

  async updateNiche(id: string, updates: Partial<NicheDefinition>): Promise<NicheDefinition | null> {
    if (!this.niches) this.niches = [];
    const idx = this.niches.findIndex((n) => n.id === id);
    if (idx === -1) return null;
    this.niches[idx] = {
      ...this.niches[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return this.niches[idx];
  }

  async deleteNiche(id: string, workspaceId: string): Promise<boolean> {
    if (!this.niches) this.niches = [];
    const existing = this.niches.find((n) => n.id === id && n.workspaceId === workspaceId);
    if (!existing) return false;
    this.niches = this.niches.filter((n) => n.id !== id);
    await this.logAudit({
      workspaceId,
      action: 'DELETE_NICHE',
      entityType: 'niche',
      entityId: id,
      details: `Xóa ngách nghiên cứu: ${existing.name}`,
    });
    return true;
  }

  // Users
  async getUsers(): Promise<User[]> {
    return [...this.users];
  }

  async getUserByEmail(email: string): Promise<User | null> {
    return this.users.find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  // Stores
  async getStores(workspaceId?: string): Promise<Store[]> {
    if (!workspaceId) return [...this.stores];
    return this.stores.filter((s) => s.workspaceId === workspaceId);
  }

  async getStoreById(id: string, workspaceId?: string): Promise<Store | null> {
    const store = this.stores.find((s) => s.id === id) || null;
    if (store && workspaceId && store.workspaceId !== workspaceId) {
      return null;
    }
    return store;
  }

  async createStore(data: Omit<Store, 'id' | 'createdAt' | 'updatedAt'>): Promise<Store> {
    if (!(await this.getWorkspaceById(data.workspaceId))) throw new Error('Workspace không tồn tại');
    const store: Store = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.stores.unshift(store);
    await this.logAudit({
      workspaceId: store.workspaceId,
      action: 'CREATE_STORE',
      entityType: 'store',
      entityId: store.id,
      details: `Lưu store đối thủ: ${store.name} (${store.domain})`,
    });
    return store;
  }

  async updateStore(id: string, updates: Partial<Store>): Promise<Store | null> {
    const idx = this.stores.findIndex((s) => s.id === id);
    if (idx === -1) return null;
    this.stores[idx] = {
      ...this.stores[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return this.stores[idx];
  }

  async findProductBySource(workspaceId: string, url: string, market: string, currency: string): Promise<Product | null> {
    return this.products.find((p) => p.workspaceId === workspaceId && p.url === url && p.market === market && p.currency === currency) || null;
  }

  // Products
  async getProducts(
    workspaceId?: string,
    query?: { market?: string; category?: string; search?: string; includeDemo?: boolean }
  ): Promise<Product[]> {
    let list = this.products;
    if (workspaceId) {
      list = list.filter((p) => p.workspaceId === workspaceId);
    }
    if (query?.includeDemo === false) {
      list = list.filter((p) => !p.isDemo && p.dataMode !== DataMode.DEMO);
    }
    if (query?.market) {
      list = list.filter((p) => p.market.toLowerCase() === query.market!.toLowerCase());
    }
    if (query?.category) {
      list = list.filter((p) => p.category.toLowerCase().includes(query.category!.toLowerCase()));
    }
    if (query?.search) {
      const q = query.search.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.brand && p.brand.toLowerCase().includes(q)) ||
          p.category.toLowerCase().includes(q)
      );
    }
    return list;
  }

  async getProductsPage(
    workspaceId: string,
    query: ProductsPageQuery = {}
  ): Promise<ProductsPageResult> {
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const limit = Math.min(200, Math.max(1, Math.floor(Number(query.limit) || 48)));
    const excludeSet = query.excludeStoreIds?.length ? new Set(query.excludeStoreIds) : null;
    const q = (query.search || '').trim().toLowerCase();

    let list = this.products.filter((p) => p.workspaceId === workspaceId);
    if (query.includeDemo === false) {
      list = list.filter((p) => !p.isDemo && p.dataMode !== DataMode.DEMO);
    }
    if (query.excludeAddOns) {
      list = list.filter((p) => !isAddOnListing(p.title, p.category));
    }
    if (query.storeId) {
      if (query.storeId === 'NONE') list = list.filter((p) => !p.storeId);
      else list = list.filter((p) => p.storeId === query.storeId);
    }
    if (excludeSet) {
      list = list.filter((p) => !p.storeId || !excludeSet.has(p.storeId));
    }
    if (query.market) {
      const m = query.market.toLowerCase();
      list = list.filter((p) => p.market.toLowerCase() === m);
    }
    if (query.workflowState) {
      list = list.filter((p) => p.workflowState === query.workflowState);
    }
    if (query.onlyDiscounted) {
      list = list.filter((p) => p.originalPrice != null && p.salePrice != null && p.originalPrice > p.salePrice);
    }
    if (query.onlyWithVariants) {
      list = list.filter((p) => (p.variants?.length || 0) > 0);
    }
    if (query.onlyRanked) {
      list = list.filter((p) => {
        const ranks = currentRanksOf(p);
        return ranks.salesRank !== null || ranks.trendingRank !== null;
      });
    }
    if (query.onlyShortlist) {
      list = list.filter(
        (p) =>
          !!p.workflowState &&
          p.workflowState !== ResearchWorkflowState.DISCOVERED &&
          p.workflowState !== ResearchWorkflowState.REJECT
      );
    }
    if (query.priceMin != null && Number.isFinite(query.priceMin)) {
      list = list.filter((p) => p.salePrice != null && p.salePrice >= query.priceMin!);
    }
    if (query.priceMax != null && Number.isFinite(query.priceMax)) {
      list = list.filter((p) => p.salePrice != null && p.salePrice <= query.priceMax!);
    }
    if (q) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.storeName || '').toLowerCase().includes(q)
      );
    }

    const updatedTs = (p: Product) => Date.parse(p.observations?.[0]?.observedAt || p.updatedAt || '') || 0;
    const launchTs = (p: Product) => Date.parse(p.sourcePublishedAt || '') || -Infinity;
    const discountOf = (p: Product) =>
      p.originalPrice && p.salePrice != null && p.originalPrice > p.salePrice
        ? 1 - p.salePrice / p.originalPrice
        : 0;

    list = [...list].sort((a, b) => {
      switch (query.sort) {
        case 'launch_newest':
          return launchTs(b) - launchTs(a) || updatedTs(b) - updatedTs(a);
        case 'tr_best':
          return (currentRanksOf(a).trendingRank ?? Infinity) - (currentRanksOf(b).trendingRank ?? Infinity);
        case 'r_best':
          return (currentRanksOf(a).salesRank ?? Infinity) - (currentRanksOf(b).salesRank ?? Infinity);
        case 'price_asc':
          return (a.salePrice ?? Infinity) - (b.salePrice ?? Infinity);
        case 'price_desc':
          return (b.salePrice ?? -1) - (a.salePrice ?? -1);
        case 'discount_desc':
          return discountOf(b) - discountOf(a);
        case 'variants_desc':
          return (b.variants?.length || 0) - (a.variants?.length || 0);
        case 'title_asc':
          return a.title.localeCompare(b.title, 'vi');
        case 'newest':
        default:
          return updatedTs(b) - updatedTs(a);
      }
    });

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const items = list.slice((safePage - 1) * limit, safePage * limit);
    return { items, page: safePage, limit, total, totalPages };
  }

  async getProductById(id: string, workspaceId?: string): Promise<Product | null> {
    const product = this.products.find((p) => p.id === id) || null;
    if (product && workspaceId && product.workspaceId !== workspaceId) {
      return null;
    }
    return product;
  }

  async createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>, method: ProductObservation['collectionMethod'] = 'manual', recordedBy = 'Researcher'): Promise<Product> {
    if (!await this.getWorkspaceById(data.workspaceId)) throw new Error('Workspace không tồn tại');
    if (data.storeId && !await this.getStoreById(data.storeId, data.workspaceId)) throw new Error('Store không thuộc workspace');
    const existing = await this.findProductBySource(data.workspaceId, data.url, data.market, data.currency);
    if (existing) return existing;
    const now = new Date().toISOString();
    const initialObservation: ProductObservation = {
      id: uuidv4(),
      productId: '',
      workspaceId: data.workspaceId,
      observedAt: now,
      sourceUrl: data.url || '',
      collectionMethod: method,
      parserVersion: '1.0',
      confidence: 1,
      marketSelected: data.market || 'US',
      reviewStatus: ReviewStatus.UNREVIEWED,
      originalPrice: data.originalPrice ?? null,
      salePrice: data.salePrice,
      currency: data.currency || 'USD',
      availability: 'unknown',
      offerText: data.offerText ?? null,
      salesRank: data.salesRank ?? null,
      trendingRank: data.trendingRank ?? null,
      rankScope: (data.salesRank != null || data.trendingRank != null) ? 'shop' : undefined,
      rankSource: (data.salesRank != null || data.trendingRank != null) ? method : undefined,
      sourceMethod: method,
      dataMode: data.dataMode || (data.isDemo ? DataMode.DEMO : DataMode.USER_ENTERED),
      recordedBy,
      notes: 'Snapshot khởi tạo khi thêm sản phẩm mới.',
    };

    const productId = uuidv4();
    initialObservation.productId = productId;

    const product: Product = {
      ...data,
      id: productId,
      dataMode: data.dataMode || (data.isDemo ? DataMode.DEMO : DataMode.USER_ENTERED),
      observations: data.observations && data.observations.length > 0 ? data.observations : [initialObservation],
      createdAt: now,
      updatedAt: now,
    };
    this.products.unshift(product);
    await this.logAudit({
      workspaceId: product.workspaceId,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: product.id,
      details: 'Tạo sản phẩm và observation ban đầu.',
    });
    return product;
  }

  /**
   * Single-transaction batch upsert for Product-First Trend Hunter items.
   * Deduplicates by (workspaceId, url, market, currency), links Niche TR rank snapshots
   * with `rankScope: 'niche'` directly without N+1 DB lock amplification.
   */
  async upsertTrendProductsBatch(
    workspaceId: string,
    items: Array<{
      product: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>;
      /** Null for Trend Hunter items: a position in our own score sort is not a rank. */
      trendingRank: number | null;
      rankSource: string;
      notes: string;
    }>,
    recordedBy = 'Trend Hunter'
  ): Promise<Product[]> {
    if (!(await this.getWorkspaceById(workspaceId))) throw new Error('Workspace không tồn tại');
    if (items.length === 0) return [];

    const nowIso = new Date().toISOString();
    const savedIds: string[] = [];
    const snapEntries: Array<{ productId: string; snapshots: RankSnapshotInput[] }> = [];

    for (const item of items) {
      if (item.product.workspaceId !== workspaceId) continue;
      if (item.product.storeId && !(await this.getStoreById(item.product.storeId, workspaceId))) continue;

      let record = await this.findProductBySource(
        workspaceId,
        item.product.url,
        item.product.market,
        item.product.currency
      );

      if (!record) {
        const productId = uuidv4();
        const nicheObs: ProductObservation = {
          id: uuidv4(),
          productId,
          workspaceId,
          observedAt: nowIso,
          sourceUrl: item.product.url || '',
          collectionMethod: 'connector',
          parserVersion: '1.0',
          confidence: 1,
          marketSelected: item.product.market || 'US',
          reviewStatus: ReviewStatus.UNREVIEWED,
          originalPrice: item.product.originalPrice ?? null,
          salePrice: item.product.salePrice ?? null,
          currency: item.product.currency || 'USD',
          availability: 'unknown',
          offerText: item.product.offerText ?? null,
          salesRank: null,
          trendingRank: item.trendingRank,
          rankScope: RankScope.NICHE,
          rankSource: item.rankSource,
          sourceMethod: 'rank_snapshot',
          dataMode: DataMode.OBSERVED,
          recordedBy,
          notes: item.notes,
        };
        record = {
          ...item.product,
          id: productId,
          trendingRank: item.trendingRank,
          dataMode: DataMode.OBSERVED,
          observations: [nicheObs],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        this.products.unshift(record);
        savedIds.push(record.id);
      } else {
        const updates: Partial<Product> = {};
        if (!record.niche && item.product.niche) {
          updates.niche = item.product.niche;
        }
        if (!record.storeId && item.product.storeId) {
          updates.storeId = item.product.storeId;
          if (!record.storeName && item.product.storeName) updates.storeName = item.product.storeName;
        }
        if (record.salePrice == null && item.product.salePrice != null) {
          updates.salePrice = item.product.salePrice;
        }
        if (record.originalPrice == null && item.product.originalPrice != null) {
          updates.originalPrice = item.product.originalPrice;
        }
        if (!record.imageUrl && item.product.imageUrl) {
          updates.imageUrl = item.product.imageUrl;
        }
        if ((!record.reviewCount || record.reviewCount === 0) && (item.product.reviewCount || 0) > 0) {
          updates.reviewCount = item.product.reviewCount;
          if (item.product.reviewRating) updates.reviewRating = item.product.reviewRating;
        }
        if (item.product.occasions?.length) {
          const merged = Array.from(new Set([...(record.occasions || []), ...item.product.occasions]));
          if (merged.length !== (record.occasions?.length || 0)) {
            updates.occasions = merged;
          }
        }
        if (Object.keys(updates).length > 0) {
          record = (await this.updateProduct(record.id, updates, recordedBy)) || record;
        }
        savedIds.push(record.id);
        if (item.trendingRank != null) {
          snapEntries.push({
            productId: record.id,
            snapshots: [
              {
                observedAt: nowIso,
                trendingRank: item.trendingRank,
                rankScope: RankScope.NICHE,
                rankSource: item.rankSource,
                notes: item.notes,
                dataMode: DataMode.OBSERVED,
              },
            ],
          });
        }
      }
    }

    if (snapEntries.length > 0) {
      await this.recordRankSnapshotsBatch(snapEntries, workspaceId, recordedBy);
    }

    if (savedIds.length > 0) {
      await this.logAudit({
        workspaceId,
        action: 'BATCH_INGEST_TREND_PRODUCTS',
        entityType: 'product',
        entityId: savedIds[0]!,
        details: `Lưu lô ${savedIds.length} sản phẩm từ Trend Hunter.`,
      });
    }

    const idSet = new Set(savedIds);
    return this.products.filter((p) => p.workspaceId === workspaceId && idSet.has(p.id));
  }

  /** Removes a product and the analysis that only makes sense for it; ads keep their record but lose the link. */
  async deleteProduct(id: string, workspaceId: string, actor: string): Promise<boolean> {
    const product = this.products.find((p) => p.id === id && p.workspaceId === workspaceId);
    if (!product) return false;
    this.products = this.products.filter((p) => p.id !== id);
    this.scorecards = this.scorecards.filter((s) => s.productId !== id);
    this.costScenarios = this.costScenarios.filter((c) => c.productId !== id);
    this.ads = this.ads.map((ad) => (ad.productId === id ? { ...ad, productId: undefined, updatedAt: new Date().toISOString() } : ad));
    await this.logAudit({ workspaceId, userName: actor, action: 'DELETE_PRODUCT', entityType: 'product', entityId: id, details: `Xóa sản phẩm "${product.title}" (${product.url})` });
    return true;
  }

  async updateProduct(id: string, updates: Partial<Product>, actor: string = 'Researcher', decisionReason?: string): Promise<Product | null> {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const prev = this.products[idx];
    const now = new Date().toISOString();
    const stageChanged = !!updates.workflowState && updates.workflowState !== prev.workflowState;
    const reason = decisionReason?.trim().slice(0, 500) || undefined;
    this.products[idx] = {
      ...prev,
      ...updates,
      // The decision log is server-written: callers cannot replace it, only add a stage change to it.
      decisionLog: stageChanged
        ? [...(prev.decisionLog || []), { at: now, by: actor, from: prev.workflowState, to: updates.workflowState!, ...(reason ? { reason } : {}) }].slice(-50)
        : prev.decisionLog || [],
      updatedAt: now,
    };
    if (stageChanged) {
      await this.logAudit({
        workspaceId: prev.workspaceId,
        userName: actor,
        action: 'UPDATE_PRODUCT_WORKFLOW',
        entityType: 'product',
        entityId: prev.id,
        details: `Chuyển trạng thái sản phẩm "${prev.title}" từ [${prev.workflowState}] sang [${updates.workflowState}]${reason ? ` — lý do: ${reason}` : ''}`,
      });
    }
    return this.products[idx];
  }

  async addProductObservation(
    productId: string,
    obs: Partial<Omit<ProductObservation, 'id' | 'productId' | 'observedAt'>> & {
      salePrice: number;
      observedAt?: string;
    },
    workspaceId?: string
  ): Promise<Product | null> {
    const idx = this.products.findIndex((p) => p.id === productId);
    if (idx === -1) return null;
    if (workspaceId && this.products[idx].workspaceId !== workspaceId) {
      return null;
    }

    const rawObservedAt = obs.observedAt || new Date().toISOString();
    const hasRankInput = obs.salesRank != null || obs.trendingRank != null;
    const rankSrc = obs.rankSource ?? (hasRankInput && ((obs as any).collectionMethod || 'manual') === 'manual' ? 'manual' : undefined);
    const backdateMeta = hasRankInput
      ? computeBackdatedMeta(rawObservedAt, rankSrc, obs.backdated, obs.recordedAt)
      : { observedAt: rawObservedAt, recordedAt: obs.recordedAt, backdated: undefined };

    const newObs: ProductObservation = {
      id: uuidv4(),
      productId,
      workspaceId: this.products[idx].workspaceId,
      observedAt: backdateMeta.observedAt,
      ...(backdateMeta.recordedAt ? { recordedAt: backdateMeta.recordedAt } : {}),
      ...(backdateMeta.backdated ? { backdated: true } : {}),
      sourceUrl: (obs as any).sourceUrl || this.products[idx].url || '',
      collectionMethod: (obs as any).collectionMethod || 'manual',
      parserVersion: '1.0',
      confidence: 1,
      marketSelected: this.products[idx].market || 'US',
      reviewStatus: ReviewStatus.UNREVIEWED,
      // An explicit null means the store no longer shows a compare-at price; only an absent field keeps the old one.
      originalPrice: 'originalPrice' in obs ? obs.originalPrice ?? null : this.products[idx].originalPrice ?? null,
      salePrice: obs.salePrice,
      currency: obs.currency || this.products[idx].currency || 'USD',
      availability: obs.availability || 'in_stock',
      offerText: obs.offerText ?? null,
      salesRank: obs.salesRank ?? null,
      trendingRank: obs.trendingRank ?? null,
      rankScope: obs.rankScope,
      rankSource: rankSrc,
      ...rankCheckFields(obs),
      estimatedDailySales: obs.estimatedDailySales ?? null,
      estimatedMonthlyRevenue: obs.estimatedMonthlyRevenue ?? null,
      sourceMethod: obs.sourceMethod || 'manual',
      dataMode: obs.dataMode || DataMode.OBSERVED,
      recordedBy: obs.recordedBy || 'Researcher',
      notes: obs.notes || undefined,
    };

    const existingObs = this.products[idx].observations || [];
    const sortedObs = [newObs, ...existingObs].sort(
      (a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)
    );
    const { salesRank: latestR, trendingRank: latestTR } = currentRanksOf({ ...this.products[idx], observations: sortedObs });
    this.products[idx] = {
      ...this.products[idx],
      salePrice: sortedObs[0]?.salePrice ?? newObs.salePrice,
      originalPrice: sortedObs[0]?.originalPrice ?? newObs.originalPrice,
      offerText: newObs.offerText ?? this.products[idx].offerText,
      salesRank: latestR,
      trendingRank: latestTR,
      observations: sortedObs,
      updatedAt: new Date().toISOString(),
    };

    await this.logAudit({
      workspaceId: this.products[idx].workspaceId,
      userName: newObs.recordedBy,
      action: 'RECORD_PRODUCT_OBSERVATION',
      entityType: 'product',
      entityId: productId,
      details: 'Ghi nhận observation mới; giá/rank lưu trong bản ghi có cấu trúc.',
    });

    return this.products[idx];
  }

  async recordRankSnapshots(
    productId: string,
    snapshots: RankSnapshotInput[],
    workspaceId?: string,
    recordedBy = 'Researcher'
  ): Promise<Product | null> {
    const idx = this.products.findIndex((p) => p.id === productId);
    if (idx === -1) return null;
    const product = this.products[idx];
    if (workspaceId && product.workspaceId !== workspaceId) return null;

    const existingObs = [...(product.observations || [])];
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

    for (const snap of snapshots) {
      const targetTs = Date.parse(snap.observedAt);
      if (!Number.isFinite(targetTs)) continue;
      const rankSource = snap.rankSource || 'manual';
      const backdateMeta = computeBackdatedMeta(
        new Date(targetTs).toISOString(),
        rankSource,
        snap.backdated,
        snap.recordedAt
      );
      const effectiveTs = Date.parse(backdateMeta.observedAt);
      const matchIdx = existingObs.findIndex(
        (o) =>
          o.collectionMethod === 'manual' &&
          Math.abs(Date.parse(o.observedAt) - effectiveTs) <= SIX_HOURS_MS &&
          (o.rankSource || 'manual') === rankSource
      );
      if (matchIdx !== -1) {
        const prev = existingObs[matchIdx]!;
        existingObs[matchIdx] = {
          ...prev,
          salesRank: snap.salesRank != null ? snap.salesRank : prev.salesRank ?? null,
          trendingRank: snap.trendingRank != null ? snap.trendingRank : prev.trendingRank ?? null,
          rankScope: snap.rankScope || prev.rankScope || 'shop',
          rankSource: rankSource || prev.rankSource || 'manual',
          recordedAt: backdateMeta.recordedAt,
          ...(backdateMeta.backdated ? { backdated: true } : {}),
          ...rankCheckFields(snap),
          notes: snap.notes || prev.notes,
          recordedBy,
        };
      } else {
        existingObs.push({
          id: uuidv4(),
          productId,
          workspaceId: product.workspaceId,
          observedAt: backdateMeta.observedAt,
          recordedAt: backdateMeta.recordedAt,
          ...(backdateMeta.backdated ? { backdated: true } : {}),
          sourceUrl: product.url || '',
          collectionMethod: 'manual',
          parserVersion: '1.0',
          confidence: 1,
          marketSelected: product.market || 'US',
          reviewStatus: ReviewStatus.UNREVIEWED,
          salePrice: product.salePrice ?? null,
          originalPrice: product.originalPrice ?? null,
          currency: product.currency || 'USD',
          availability: product.observations?.[0]?.availability || 'unknown',
          offerText: product.offerText ?? null,
          salesRank: snap.salesRank ?? null,
          trendingRank: snap.trendingRank ?? null,
          rankScope: snap.rankScope || 'shop',
          rankSource,
          ...rankCheckFields(snap),
          sourceMethod: 'rank_snapshot',
          dataMode: snap.dataMode || DataMode.USER_ENTERED,
          recordedBy,
          notes: snap.notes || 'Ghi nhận lịch sử Rank (R) & Trending Rank (TR).',
        });
      }
    }

    existingObs.sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
    const { salesRank: latestR, trendingRank: latestTR } = currentRanksOf({ ...product, observations: existingObs });

    this.products[idx] = {
      ...product,
      salesRank: latestR,
      trendingRank: latestTR,
      observations: existingObs,
      updatedAt: new Date().toISOString(),
    };

    await this.logAudit({
      workspaceId: product.workspaceId,
      userName: recordedBy,
      action: 'RECORD_RANK_SNAPSHOTS',
      entityType: 'product',
      entityId: productId,
      details: `Cập nhật ${snapshots.length} mốc Rank/TR (R=${latestR ?? '—'}, TR=${latestTR ?? '—'}).`,
    });

    return this.products[idx];
  }

  /**
   * Atomically records rank snapshots for many products in a single DB transaction
   * (used by Lightweight Rank Pulse to avoid N+1 Postgres roundtrips).
   */
  async recordRankSnapshotsBatch(
    entries: Array<{ productId: string; snapshots: RankSnapshotInput[] }>,
    workspaceId: string,
    recordedBy = 'Rank Pulse'
  ): Promise<{ updatedCount: number }> {
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    const byId = new Map<string, number>();
    this.products.forEach((p, idx) => {
      if (p.workspaceId === workspaceId) byId.set(p.id, idx);
    });

    let updatedCount = 0;
    const nowIso = new Date().toISOString();
    for (const entry of entries) {
      const idx = byId.get(entry.productId);
      if (idx === undefined) continue;
      const product = this.products[idx]!;
      const existingObs = [...(product.observations || [])];
      let touched = false;

      for (const snap of entry.snapshots) {
        const targetTs = Date.parse(snap.observedAt);
        if (!Number.isFinite(targetTs)) continue;
        touched = true;
        const matchIdx = existingObs.findIndex(
          (o) =>
            o.sourceMethod === 'rank_snapshot' &&
            Math.abs(Date.parse(o.observedAt) - targetTs) <= SIX_HOURS_MS &&
            (o.rankSource || 'manual') === (snap.rankSource || 'manual')
        );
        if (matchIdx !== -1) {
          const prev = existingObs[matchIdx]!;
          existingObs[matchIdx] = {
            ...prev,
            salesRank: snap.salesRank !== undefined ? snap.salesRank : prev.salesRank ?? null,
            trendingRank: snap.trendingRank !== undefined ? snap.trendingRank : prev.trendingRank ?? null,
            rankScope: snap.rankScope || prev.rankScope || 'shop',
            rankSource: snap.rankSource || prev.rankSource || 'shopify_rank_pulse',
            ...rankCheckFields(snap),
            notes: snap.notes || prev.notes,
            recordedBy,
          };
        } else {
          existingObs.push({
            id: uuidv4(),
            productId: product.id,
            workspaceId: product.workspaceId,
            observedAt: new Date(targetTs).toISOString(),
            sourceUrl: product.url || '',
            collectionMethod: 'connector',
            parserVersion: '1.0',
            confidence: 1,
            marketSelected: product.market || 'US',
            reviewStatus: ReviewStatus.UNREVIEWED,
            salePrice: product.salePrice ?? null,
            originalPrice: product.originalPrice ?? null,
            currency: product.currency || 'USD',
            availability: product.observations?.[0]?.availability || 'unknown',
            offerText: product.offerText ?? null,
            salesRank: snap.salesRank ?? null,
            trendingRank: snap.trendingRank ?? null,
            rankScope: snap.rankScope || 'shop',
            rankSource: snap.rankSource || 'shopify_rank_pulse',
            ...rankCheckFields(snap),
            sourceMethod: 'rank_snapshot',
            dataMode: snap.dataMode || DataMode.OBSERVED,
            recordedBy,
            notes: snap.notes || 'Chụp nhanh mốc Rank (R) & Trending Rank (TR).',
          });
        }
      }

      if (!touched) continue;
      existingObs.sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));
      const { salesRank: latestR, trendingRank: latestTR } = currentRanksOf({ ...product, observations: existingObs });
      this.products[idx] = {
        ...product,
        salesRank: latestR,
        trendingRank: latestTR,
        observations: existingObs,
        updatedAt: nowIso,
      };
      updatedCount++;
    }

    if (updatedCount > 0) {
      await this.logAudit({
        workspaceId,
        userName: recordedBy,
        action: 'RANK_PULSE_BATCH',
        entityType: 'workspace',
        entityId: workspaceId,
        details: `Chụp nhanh R/TR cho ${updatedCount} sản phẩm.`,
      });
    }
    return { updatedCount };
  }

  // Ads
  async getAds(
    workspaceId?: string,
    productId?: string,
    options?: { includeDemo?: boolean }
  ): Promise<Ad[]> {
    let list = this.ads;
    if (workspaceId) {
      list = list.filter((a) => a.workspaceId === workspaceId);
    }
    if (productId) {
      list = list.filter((a) => a.productId === productId);
    }
    if (options?.includeDemo === false) {
      list = list.filter((a) => !a.isDemo && a.dataMode !== DataMode.DEMO);
    }
    return list;
  }

  async getAdById(id: string, workspaceId?: string): Promise<Ad | null> {
    const ad = this.ads.find((a) => a.id === id) || null;
    if (ad && workspaceId && ad.workspaceId !== workspaceId) {
      return null;
    }
    return ad;
  }

  async findDuplicateAd(
    workspaceId: string,
    externalAdId?: string | null,
    sourceUrl?: string | null
  ): Promise<Ad | null> {
    const wsAds = this.ads.filter((a) => a.workspaceId === workspaceId);
    if (externalAdId && externalAdId.trim().length > 0) {
      const byExtId = wsAds.find(
        (a) => a.externalAdId && a.externalAdId.trim().toLowerCase() === externalAdId.trim().toLowerCase()
      );
      if (byExtId) return byExtId;
    }
    if (sourceUrl && sourceUrl.trim().length > 0) {
      const normalizedTarget = sourceUrl.trim().toLowerCase().replace(/\/+$/, '');
      const byUrl = wsAds.find(
        (a) => a.sourceUrl && a.sourceUrl.trim().toLowerCase().replace(/\/+$/, '') === normalizedTarget
      );
      if (byUrl) return byUrl;
    }
    return null;
  }

  async relinkAdsToProducts(
    workspaceId: string,
    actor = 'Auto-Link'
  ): Promise<{ scannedAds: number; linkedProducts: number; linkedStores: number }> {
    const wsProducts = this.products.filter((p) => p.workspaceId === workspaceId);
    const wsStores = this.stores.filter((s) => s.workspaceId === workspaceId);
    const productsByUrlKey = new Map<string, Product[]>();
    for (const p of wsProducts) {
      const key = canonicalProductUrlKey(p.url);
      if (!key) continue;
      const list = productsByUrlKey.get(key) || [];
      list.push(p);
      productsByUrlKey.set(key, list);
    }
    const storeByHost = new Map<string, Store>();
    // Prefer active (non-archived) stores over archived duplicates on the same domain
    const orderedStores = [...wsStores].sort((a, b) => Number(Boolean(a.isArchived)) - Number(Boolean(b.isArchived)));
    for (const s of orderedStores) {
      const host = (s.domain || extractNormalizedHost(s.url) || '').toLowerCase().replace(/^www\./, '');
      if (host && !storeByHost.has(host)) storeByHost.set(host, s);
    }

    let scannedAds = 0;
    let linkedProducts = 0;
    let linkedStores = 0;
    const now = new Date().toISOString();

    for (let i = 0; i < this.ads.length; i++) {
      const ad = this.ads[i]!;
      if (ad.workspaceId !== workspaceId) continue;
      scannedAds++;
      let nextProductId = ad.productId;
      let nextStoreId = ad.storeId;

      if (!nextProductId && ad.landingUrl) {
        const key = canonicalProductUrlKey(ad.landingUrl);
        const candidates = key ? productsByUrlKey.get(key) : undefined;
        const adMarket = String(ad.country || '').toUpperCase();
        const match = candidates?.find((c) => adMarket && (c.market || '').toUpperCase() === adMarket) || candidates?.[0];
        if (match) {
          nextProductId = match.id;
          if (!nextStoreId && match.storeId) nextStoreId = match.storeId;
        }
      }
      if (!nextStoreId && ad.landingUrl) {
        const host = extractNormalizedHost(ad.landingUrl);
        const matchStore = host ? storeByHost.get(host) : undefined;
        if (matchStore) nextStoreId = matchStore.id;
      }

      if (nextProductId !== ad.productId || nextStoreId !== ad.storeId) {
        if (nextProductId && !ad.productId) linkedProducts++;
        if (nextStoreId && !ad.storeId) linkedStores++;
        this.ads[i] = {
          ...ad,
          productId: nextProductId,
          storeId: nextStoreId,
          updatedAt: now,
        };
      }
    }

    if (linkedProducts > 0 || linkedStores > 0) {
      await this.logAudit({
        workspaceId,
        userName: actor,
        action: 'RELINK_ADS_PRODUCTS',
        entityType: 'ad',
        details: `Tự động liên kết ${linkedProducts} quảng cáo với sản phẩm và ${linkedStores} với store (trên ${scannedAds} mẫu).`,
      });
    }
    return { scannedAds, linkedProducts, linkedStores };
  }

  async createAd(data: Omit<Ad, 'id' | 'createdAt' | 'updatedAt'>): Promise<Ad> {
    const now = new Date().toISOString();
    if(!await this.getWorkspaceById(data.workspaceId))throw new Error('Workspace không tồn tại');
    if(data.storeId&&!await this.getStoreById(data.storeId,data.workspaceId))throw new Error('Store không thuộc workspace');
    if(data.productId&&!await this.getProductById(data.productId,data.workspaceId))throw new Error('Sản phẩm không thuộc workspace');
    let resolvedProductId = data.productId;
    let resolvedStoreId = data.storeId;
    if (!resolvedProductId && data.landingUrl) {
      const targetKey = canonicalProductUrlKey(data.landingUrl);
      if (targetKey) {
        const matched = this.products.find(
          (p) => p.workspaceId === data.workspaceId && canonicalProductUrlKey(p.url) === targetKey
        );
        if (matched) {
          resolvedProductId = matched.id;
          if (!resolvedStoreId && matched.storeId) resolvedStoreId = matched.storeId;
        }
      }
    }
    if (!resolvedStoreId && data.landingUrl) {
      const host = extractNormalizedHost(data.landingUrl);
      if (host) {
        const matchedStore = this.stores.find(
          (s) => s.workspaceId === data.workspaceId && (s.domain || '').toLowerCase().replace(/^www\./, '') === host
        );
        if (matchedStore) resolvedStoreId = matchedStore.id;
      }
    }
    const ad: Ad = {
      ...data,
      productId: resolvedProductId,
      storeId: resolvedStoreId,
      id: uuidv4(),
      status: data.status || ObservationStatus.UNKNOWN,
      evidenceStatus: data.evidenceStatus || EvidenceStatus.UNVERIFIED,
      dataMode: data.dataMode || (data.isDemo ? DataMode.DEMO : DataMode.USER_ENTERED),
      firstSeenAt: data.firstSeenAt || now,
      lastSeenAt: data.lastSeenAt || now,
      createdAt: now,
      updatedAt: now,
    };
    this.ads.unshift(ad);
    await this.logAudit({
      workspaceId: ad.workspaceId,
      userName: ad.recordedBy || 'Researcher',
      action: 'CREATE_AD',
      entityType: 'ad',
      entityId: ad.id,
      details: `Ghi nhận ad creative: ${ad.advertiserName} (${ad.platform}) - Trạng thái: ${ad.status}`,
    });
    return ad;
  }

  async updateAd(
    id: string,
    updates: Partial<Ad> & { verificationNote?: string },
    actor: string = 'Researcher'
  ): Promise<Ad | null> {
    const idx = this.ads.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    const prev = this.ads[idx];
    const now = new Date().toISOString();

    if (updates.evidenceStatus && updates.evidenceStatus !== prev.evidenceStatus) {
      const historyList = this.adVerificationHistory[id] || [];
      historyList.unshift({
        status: updates.evidenceStatus,
        verifiedBy: updates.verifiedBy || actor,
        evidenceUrl: updates.evidenceUrl ?? prev.evidenceUrl ?? null,
        note: updates.verificationNote ?? updates.researcherNotes ?? null,
        timestamp: now,
      });
      this.adVerificationHistory[id] = historyList;
    }

    this.ads[idx] = {
      ...prev,
      ...updates,
      verifiedBy:
        updates.evidenceStatus === EvidenceStatus.VERIFIED
          ? updates.verifiedBy || actor
          : updates.verifiedBy ?? prev.verifiedBy,
      verifiedAt:
        updates.evidenceStatus === EvidenceStatus.VERIFIED ? now : updates.verifiedAt ?? prev.verifiedAt,
      updatedAt: now,
    };

    await this.logAudit({
      workspaceId: prev.workspaceId,
      userName: actor,
      action: 'UPDATE_AD',
      entityType: 'ad',
      entityId: id,
      details: `Cập nhật ad "${prev.advertiserName}": Evidence=${this.ads[idx].evidenceStatus}, Status=${this.ads[idx].status}`,
    });

    return this.ads[idx];
  }

  async getAdVerificationHistory(adId: string): Promise<AdVerificationHistoryEntry[]> {
    return this.adVerificationHistory[adId] || [];
  }

  async deleteAd(id: string, workspaceId: string, actor = 'Researcher'): Promise<boolean> {
    const existing = this.ads.find((a) => a.id === id && a.workspaceId === workspaceId);
    if (!existing) return false;
    this.ads = this.ads.filter((a) => a.id !== id);
    delete this.adVerificationHistory[id];
    await this.logAudit({
      workspaceId,
      userName: actor,
      action: 'DELETE_AD',
      entityType: 'ad',
      entityId: id,
      details: `Xóa mẫu quảng cáo "${existing.advertiserName}" (${existing.platform})`,
    });
    return true;
  }

  async upsertObservedAd(
    data: Omit<Ad, 'id' | 'createdAt' | 'updatedAt'>,
    actor = 'Ad Discovery Collector'
  ): Promise<{ ad: Ad; created: boolean }> {
    const existing = await this.findDuplicateAd(data.workspaceId, data.externalAdId, data.sourceUrl);
    const now = new Date().toISOString();
    if (existing) {
      const updated = await this.updateAd(
        existing.id,
        {
          status: data.status || existing.status,
          lastSeenAt: now,
          sourceReportedStartAt: data.sourceReportedStartAt ?? existing.sourceReportedStartAt,
          adCopy: data.adCopy || existing.adCopy,
          headline: data.headline || existing.headline,
          hookText: existing.hookText || data.hookText,
          cta: data.cta || existing.cta,
          landingUrl: data.landingUrl || existing.landingUrl,
          creativeMediaUrl: data.creativeMediaUrl || existing.creativeMediaUrl,
          storeId: data.storeId || existing.storeId,
          productId: data.productId || existing.productId,
        },
        actor
      );
      return { ad: updated || existing, created: false };
    }
    const createdAd = await this.createAd({
      ...data,
      firstSeenAt: data.firstSeenAt || now,
      lastSeenAt: now,
      recordedBy: data.recordedBy || actor,
    });
    return { ad: createdAd, created: true };
  }

  async upsertObservedAdsBatch(
    items: Array<Omit<Ad, 'id' | 'createdAt' | 'updatedAt'>>,
    actor = 'Ad Discovery Collector'
  ): Promise<{ ads: Ad[]; created: number; updated: number }> {
    const ads: Ad[] = [];
    let created = 0;
    let updated = 0;
    for (const item of items) {
      const res = await this.upsertObservedAd(item, actor);
      ads.push(res.ad);
      if (res.created) created++;
      else updated++;
    }
    return { ads, created, updated };
  }

  // Scorecards (Opportunity Score)
  async getScorecards(workspaceId?: string): Promise<ScorecardRecord[]> {
    if (!workspaceId) return [...this.scorecards];
    return this.scorecards.filter((s) => s.workspaceId === workspaceId);
  }

  async getScorecardForProduct(productId: string, workspaceId?: string): Promise<ScorecardRecord | null> {
    const sc = this.scorecards.find((s) => s.productId === productId) || null;
    if (sc && workspaceId && sc.workspaceId !== workspaceId) {
      return null;
    }
    return sc;
  }

  async saveScorecard(
    workspaceId: string,
    productId: string,
    input: ScoreCriteriaInput,
    assessedBy: string = 'Researcher',
    options?: {
      weights?: ScoreWeightsInput;
      evidenceNote?: string | null;
      evidenceUrl?: string | null;
      dataMode?: string;
    }
  ): Promise<ScorecardRecord> {
    if (!(await this.getWorkspaceById(workspaceId))) throw new Error('Workspace không tồn tại');
    const result = calculateOpportunityScore(input, options?.weights);
    const existingIdx = this.scorecards.findIndex((s) => s.productId === productId);
    const now = new Date().toISOString();
    const prevRecord = existingIdx !== -1 ? this.scorecards[existingIdx] : null;
    const nextVersion = prevRecord ? prevRecord.version + 1 : 1;
    const dataMode = options?.dataMode || DataMode.USER_ENTERED;

    const versionEntry: ScorecardVersionEntry = {
      version: nextVersion,
      input,
      weights: options?.weights,
      result,
      assessedBy,
      evidenceNote: options?.evidenceNote ?? null,
      evidenceUrl: options?.evidenceUrl ?? null,
      dataMode,
      createdAt: now,
    };

    const record: ScorecardRecord = {
      id: prevRecord ? prevRecord.id : uuidv4(),
      workspaceId,
      productId,
      version: nextVersion,
      input,
      weights: options?.weights,
      result,
      assessedBy,
      evidenceNote: options?.evidenceNote ?? null,
      evidenceUrl: options?.evidenceUrl ?? null,
      dataMode,
      createdAt: prevRecord ? prevRecord.createdAt : now,
      updatedAt: now,
      history: prevRecord ? [versionEntry, ...prevRecord.history] : [versionEntry],
    };

    if (existingIdx !== -1) {
      this.scorecards[existingIdx] = record;
    } else {
      this.scorecards.unshift(record);
    }

    // Keep product.completenessScore (crawl/profile completeness) separate from scorecard.result.completenessPercent
    // (opportunity criteria coverage) so partial scoring never clobbers product profile completeness.

    await this.logAudit({
      workspaceId,
      userName: assessedBy,
      action: 'ASSESS_OPPORTUNITY_SCORE',
      entityType: 'scorecard',
      entityId: productId,
      details: `Đánh giá điểm cơ hội (v${nextVersion}): ${
        result.score !== null ? result.score + '/5.0' : `Chưa hoàn tất (${result.completenessPercent}%)`
      }`,
    });

    return record;
  }

  // Google Trends series cache (global, keyed by trendSeriesId)
  async getTrendSeries(id: string): Promise<TrendSeriesRecord | null> {
    return this.trendSeries.find((r) => r.id === id) ?? null;
  }

  async saveTrendSeries(record: TrendSeriesRecord): Promise<TrendSeriesRecord> {
    const idx = this.trendSeries.findIndex((r) => r.id === record.id);
    if (idx === -1) this.trendSeries.push(record);
    else this.trendSeries[idx] = record;
    return record;
  }

  // Cost Scenarios (Unit Economics)
  async getCostScenarios(workspaceId?: string): Promise<CostScenarioRecord[]> {
    if (!workspaceId) return [...this.costScenarios];
    return this.costScenarios.filter((c) => c.workspaceId === workspaceId);
  }

  async getCostScenarioForProduct(productId: string, workspaceId?: string): Promise<CostScenarioRecord | null> {
    const cs = this.costScenarios.find((c) => c.productId === productId) || null;
    if (cs && workspaceId && cs.workspaceId !== workspaceId) {
      return null;
    }
    return cs;
  }

  async saveCostScenario(
    workspaceId: string,
    productId: string,
    input: ProfitCalculatorInput
  ): Promise<CostScenarioRecord> {
    if (!(await this.getWorkspaceById(workspaceId))) throw new Error('Workspace không tồn tại');
    const scenarios = calculateThreeScenarios(input);
    const existingIdx = this.costScenarios.findIndex((c) => c.productId === productId);
    const prev = existingIdx !== -1 ? this.costScenarios[existingIdx] : null;
    const now = new Date().toISOString();
    const nextVersion = prev ? prev.version + 1 : 1;

    const record: CostScenarioRecord = {
      ...input,
      sellingPrice: (input as any).sellingPrice ?? input.grossProductRevenue ?? 0,
      productCostCOGS: (input as any).productCostCOGS ?? input.cogsPerUnit,
      inboundFreightPerUnit: (input as any).inboundFreightPerUnit ?? input.inboundShippingPerUnit ?? 0,
      warehouseFulfillmentFee: (input as any).warehouseFulfillmentFee ?? input.fulfillmentFeePerOrder ?? 0,
      outboundShippingCost: (input as any).outboundShippingCost ?? input.outboundShippingPerOrder ?? 0,
      packagingCost: (input as any).packagingCost ?? input.packagingCostPerOrder ?? 0,
      paymentGatewayFeePercent: (input as any).paymentGatewayFeePercent ?? input.paymentFeePercent ?? 2.9,
      paymentGatewayFixedFee: (input as any).paymentGatewayFixedFee ?? input.paymentFeeFixed ?? 0.3,
      id: prev ? prev.id : uuidv4(),
      workspaceId,
      productId,
      version: nextVersion,
      updatedAt: now,
      scenarios,
    };

    if (existingIdx !== -1) {
      this.costScenarios[existingIdx] = record;
    } else {
      this.costScenarios.unshift(record);
    }

    await this.logAudit({
      workspaceId,
      userName: input.owner || 'Researcher',
      action: 'SAVE_COST_SCENARIO',
      entityType: 'cost_scenario',
      entityId: productId,
      details: `Lưu kịch bản Unit Economics phiên bản ${nextVersion}.`,
    });

    return record;
  }

  // Experiments
  async getExperiments(workspaceId?: string, options?: { includeDemo?: boolean }): Promise<Experiment[]> {
    let list = this.experiments;
    if (workspaceId) {
      list = list.filter((e) => e.workspaceId === workspaceId);
    }
    if (options?.includeDemo === false) {
      list = list.filter((e) => !e.isDemo && e.dataMode !== DataMode.DEMO);
    }
    return list;
  }

  private syncProductWorkflowFromExperiment(exp: Experiment, actor: string) {
    if (!exp.productId) return;
    const prodIdx = this.products.findIndex((p) => p.id === exp.productId && p.workspaceId === exp.workspaceId);
    if (prodIdx === -1) return;
    const prevProduct = this.products[prodIdx]!;
    const targetState = experimentStatusToWorkflowState(exp.status, prevProduct.workflowState);
    if (!targetState || targetState === prevProduct.workflowState) return;
    const now = new Date().toISOString();
    const label = exp.campaignName || exp.productTitle || exp.id.slice(0, 8);
    const reason = `Đồng bộ từ thử nghiệm "${label}" (${exp.status})`;
    const decisionLog = [
      ...(prevProduct.decisionLog || []),
      { at: now, by: actor, from: prevProduct.workflowState, to: targetState, reason },
    ].slice(-50);
    this.products[prodIdx] = {
      ...prevProduct,
      workflowState: targetState,
      decisionLog,
      updatedAt: now,
    };
  }

  async createExperiment(data: Omit<Experiment, 'id' | 'createdAt' | 'updatedAt'>): Promise<Experiment> {
    if (!(await this.getWorkspaceById(data.workspaceId))) throw new Error('Workspace không tồn tại');
    const exp: Experiment = {
      ...data,
      id: uuidv4(),
      dataMode: data.dataMode || (data.isDemo ? DataMode.DEMO : DataMode.USER_ENTERED),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.experiments.unshift(exp);
    this.syncProductWorkflowFromExperiment(exp, exp.owner || 'Researcher');
    await this.logAudit({
      workspaceId: exp.workspaceId,
      userName: exp.owner,
      action: 'CREATE_EXPERIMENT',
      entityType: 'experiment',
      entityId: exp.id,
      details: `Tạo thử nghiệm giả thuyết: ${exp.hypothesis.slice(0, 60)}...`,
    });
    return exp;
  }

  async updateExperiment(
    id: string,
    updates: Partial<Experiment>,
    _syncProductId?: string
  ): Promise<Experiment | null> {
    const idx = this.experiments.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    const prev = this.experiments[idx]!;
    const updated: Experiment = {
      ...prev,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.experiments[idx] = updated;
    if (updates.status !== undefined || updates.productId !== undefined) {
      this.syncProductWorkflowFromExperiment(updated, updated.owner || 'Researcher');
    }
    return updated;
  }

  async deleteExperiment(id: string, workspaceId: string, actor = 'Researcher'): Promise<boolean> {
    const existing = this.experiments.find((e) => e.id === id && e.workspaceId === workspaceId);
    if (!existing) return false;
    this.experiments = this.experiments.filter((e) => e.id !== id);
    await this.logAudit({
      workspaceId,
      userName: actor,
      action: 'DELETE_EXPERIMENT',
      entityType: 'experiment',
      entityId: id,
      details: `Xóa thử nghiệm ads "${existing.campaignName || existing.productTitle || existing.id}"`,
    });
    return true;
  }

  // Jobs
  async getJobs(workspaceId?: string): Promise<CollectionJob[]> {
    if (!workspaceId) return [...this.jobs];
    return this.jobs.filter((j) => j.workspaceId === workspaceId);
  }

  async createJob(data: Omit<CollectionJob, 'id' | 'createdAt' | 'updatedAt'>): Promise<CollectionJob> {
    if (!await this.getWorkspaceById(data.workspaceId)) throw new Error('Workspace không tồn tại');
    const duplicate = this.jobs.find((j) => j.workspaceId === data.workspaceId && j.targetUrl === data.targetUrl && j.kind === data.kind && j.market === data.market && [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any));
    if (duplicate) return duplicate;
    if (this.jobs.filter((j) => !j.isDemo && [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any)).length >= Number(process.env.CRH_MAX_ACTIVE_JOBS ?? 25000)) throw new Error('QUEUE_FULL');
    const job: CollectionJob = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.jobs.unshift(job);
    return job;
  }

  /** Batch-enqueue multiple jobs inside one persistence transaction (avoids O(N^2) DB reloads on full-store crawls). */
  async createJobsBatch(
    items: Array<Omit<CollectionJob, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<{ queued: number; alreadyPending: number; skippedLimit: number }> {
    if (!items.length) return { queued: 0, alreadyPending: 0, skippedLimit: 0 };
    const wsIds = new Set(items.map((i) => i.workspaceId));
    for (const wsId of wsIds) {
      if (!await this.getWorkspaceById(wsId)) throw new Error('Workspace không tồn tại');
    }
    const maxActive = Number(process.env.CRH_MAX_ACTIVE_JOBS ?? 25000);
    let activeCount = this.jobs.filter(
      (j) => !j.isDemo && [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any)
    ).length;
    const pendingKeys = new Set(
      this.jobs
        .filter((j) => [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any))
        .map((j) => `${j.workspaceId}|${j.kind}|${j.market}|${j.targetUrl}`)
    );
    const now = new Date().toISOString();
    let queued = 0;
    let alreadyPending = 0;
    let skippedLimit = 0;
    const inserted: CollectionJob[] = [];
    for (const data of items) {
      const key = `${data.workspaceId}|${data.kind}|${data.market}|${data.targetUrl}`;
      if (pendingKeys.has(key)) {
        alreadyPending++;
        continue;
      }
      if (activeCount >= maxActive) {
        skippedLimit++;
        continue;
      }
      const job: CollectionJob = {
        ...data,
        id: uuidv4(),
        createdAt: now,
        updatedAt: now,
      };
      inserted.push(job);
      pendingKeys.add(key);
      activeCount++;
      queued++;
    }
    if (inserted.length) {
      this.jobs.unshift(...inserted);
    }
    return { queued, alreadyPending, skippedLimit };
  }

  /** Re-queue all partial or failed product_scrape jobs in a workspace in one atomic transaction. */
  async requeueIncompleteJobs(workspaceId: string): Promise<{ requeued: number }> {
    const now = new Date().toISOString();
    let requeued = 0;
    for (let i = 0; i < this.jobs.length; i++) {
      const j = this.jobs[i]!;
      if (
        j.workspaceId === workspaceId &&
        !j.isDemo &&
        j.kind !== 'ad_check' &&
        [JobState.PARTIAL, JobState.FAILED, JobState.BLOCKED].includes(j.state as any) &&
        !(j.state === JobState.PARTIAL && j.errorCode === 'PAGE_LIMIT')
      ) {
        this.jobs[i] = {
          ...j,
          state: JobState.QUEUED,
          attemptCount: 0,
          runAfter: undefined,
          errorCode: null,
          errorCategory: null,
          errorMessage: null,
          updatedAt: now,
        };
        requeued++;
      }
    }
    return { requeued };
  }

  /** The job may only commit if it is still the attempt this worker claimed (prevents duplicate snapshots on retries). */
  private isCurrentAttempt(job: CollectionJob) {
    const current = this.jobs.find((j) => j.id === job.id);
    return !!current && current.state === JobState.RUNNING && current.attemptCount === job.attemptCount;
  }

  private storeForDomain(workspaceId: string, domain: string): Store | undefined {
    const bare = (host: string) => host.toLowerCase().replace(/^www\./, '');
    return this.stores.find((s) => s.workspaceId === workspaceId && !s.isArchived && bare(s.domain) === bare(domain));
  }

  /**
   * Saves one crawled product. Existing records get a new price snapshot; descriptive fields are only
   * filled where empty so a researcher's edits are never overwritten by the crawler.
   */
  private async upsertCrawledProduct(job: CollectionJob, item: CrawledProductInput, currency: string, store: Store | undefined, alwaysSnapshot: boolean): Promise<{ product: Product; outcome: 'created' | 'changed' | 'unchanged' }> {
    const byId = job.productId ? await this.getProductById(job.productId, job.workspaceId) : null;
    const existing = byId && byId.currency === currency ? byId : await this.findProductBySource(job.workspaceId, item.url, job.market, currency);
    const availability = item.isAvailable === false ? 'out_of_stock' : 'in_stock';
    // Field names must match ProductVariantSchema, otherwise schema parsing silently drops the prices.
    const variants = (item.variants || []).slice(0, 100).map((v) => ({ title: v.title, sku: v.sku, salePrice: v.price ?? null, originalPrice: v.compareAtPrice ?? null, currency, isAvailable: v.isAvailable }));
    if (existing) {
      const latest = existing.observations?.[0];
      // A rank pass that read the list in full also proves absence (null); otherwise only a found rank is news.
      const currentRank = currentRanksOf(existing);
      const nextR = item.salesRankChecked ? item.salesRank ?? null : item.salesRank ?? undefined;
      const nextTR = item.trendingRankChecked ? item.trendingRank ?? null : item.trendingRank ?? undefined;
      const rankChanged =
        (nextR !== undefined && nextR !== currentRank.salesRank) ||
        (nextTR !== undefined && nextTR !== currentRank.trendingRank);
      const changed =
        !latest ||
        latest.salePrice !== item.salePrice ||
        (latest.originalPrice ?? null) !== (item.originalPrice ?? null) ||
        latest.availability !== availability ||
        rankChanged;
      if (changed || alwaysSnapshot) {
        await this.addProductObservation(
          existing.id,
          {
            salePrice: item.salePrice as number,
            originalPrice: item.originalPrice ?? null,
            currency,
            availability,
            salesRank: item.salesRank ?? null,
            trendingRank: item.trendingRank ?? null,
            rankScope: item.rankScope,
            rankSource: item.rankSource,
            ...rankCheckFields(item),
            sourceUrl: item.url,
            collectionMethod: 'connector',
            sourceMethod: 'connector',
            dataMode: DataMode.OBSERVED,
            recordedBy: 'Collection Worker',
            notes: changed ? 'Crawl tự động: giá/tình trạng/rank thay đổi.' : 'Crawl tự động: giá không đổi.',
          } as any,
          job.workspaceId
        );
      }
      const idx = this.products.findIndex((p) => p.id === existing.id);
      const current = this.products[idx];
      const nextBrand = current.brand || item.brand;
      const nextNiche = current.niche || item.niche;
      const nextCategory = current.category && current.category !== 'General' ? current.category : item.category || current.category;
      const nextDescription = current.description || item.description;
      const nextImageUrl = current.imageUrl || item.imageUrl;
      const nextAdditionalImages = current.additionalImages?.length ? current.additionalImages : item.additionalImages || [];
      const nextVariants = variants.length ? variants : current.variants;
      const nextRanks = currentRanksOf(current);
      const nextSourceId = current.sourceId || item.sourceId;
      const nextSourceUpdatedAt = item.sourceUpdatedAt || current.sourceUpdatedAt;
      const nextSourcePublishedAt = earliestIso(current.sourcePublishedAt, item.sourcePublishedAt);
      const nextSourceTags = item.sourceTags?.length ? item.sourceTags : current.sourceTags || [];
      const nextStoreId = current.storeId || store?.id;
      const nextStoreName = current.storeName || store?.name;

      const metaChanged =
        nextBrand !== current.brand ||
        nextNiche !== current.niche ||
        nextCategory !== current.category ||
        nextDescription !== current.description ||
        nextImageUrl !== current.imageUrl ||
        nextSourceId !== current.sourceId ||
        nextSourceUpdatedAt !== current.sourceUpdatedAt ||
        nextSourcePublishedAt !== current.sourcePublishedAt ||
        nextStoreId !== current.storeId ||
        nextStoreName !== current.storeName ||
        nextRanks.salesRank !== current.salesRank ||
        nextRanks.trendingRank !== current.trendingRank ||
        (variants.length > 0 && JSON.stringify(nextVariants) !== JSON.stringify(current.variants)) ||
        (item.sourceTags?.length ? JSON.stringify(nextSourceTags) !== JSON.stringify(current.sourceTags || []) : false);

      if (changed || alwaysSnapshot || metaChanged) {
        this.products[idx] = {
          ...current,
          brand: nextBrand,
          niche: nextNiche,
          category: nextCategory,
          description: nextDescription,
          imageUrl: nextImageUrl,
          additionalImages: nextAdditionalImages,
          variants: nextVariants,
          ...nextRanks,
          sourceId: nextSourceId,
          sourceUpdatedAt: nextSourceUpdatedAt,
          // Keep the earliest launch date seen: a republish must not make an old product look new.
          sourcePublishedAt: nextSourcePublishedAt,
          sourceTags: nextSourceTags,
          storeId: nextStoreId,
          storeName: nextStoreName,
          updatedAt: changed || alwaysSnapshot ? new Date().toISOString() : current.updatedAt,
        };
      }
      return { product: this.products[idx], outcome: changed ? 'changed' : 'unchanged' };
    }
    const product = await this.createProduct(ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
      workspaceId: job.workspaceId,
      storeId: store?.id,
      storeName: store?.name,
      title: item.title,
      brand: item.brand,
      niche: item.niche,
      category: item.category || 'General',
      description: item.description,
      url: item.url,
      canonicalUrl: item.url,
      sourceId: item.sourceId,
      sourceUpdatedAt: item.sourceUpdatedAt,
      sourcePublishedAt: item.sourcePublishedAt,
      sourceTags: item.sourceTags || [],
      imageUrl: item.imageUrl,
      additionalImages: item.additionalImages || [],
      market: job.market,
      currency,
      salePrice: item.salePrice,
      originalPrice: item.originalPrice ?? null,
      salesRank: item.salesRank ?? null,
      trendingRank: item.trendingRank ?? null,
      variants,
      completenessScore: [item.title, item.salePrice != null, item.imageUrl, item.description, item.brand, variants.length].filter(Boolean).length * 16,
      dataMode: DataMode.OBSERVED,
    }), 'connector', 'Collection Worker');
    const obs = product.observations[0];
    Object.assign(obs, {
      sourceMethod: 'connector',
      availability,
      salesRank: item.salesRank ?? null,
      trendingRank: item.trendingRank ?? null,
      rankScope: item.rankScope,
      rankSource: item.rankSource,
      ...rankCheckFields(item),
      notes: 'Crawl tự động: lần thu thập đầu tiên.',
    });
    return { product, outcome: 'created' };
  }

  async recordCollectionResult(job: CollectionJob, extracted: CrawledProductInput & { currency: string }): Promise<void> {
    if (!this.isCurrentAttempt(job)) return;
    if (extracted.salePrice == null) throw new Error('Missing price');
    const store = this.storeForDomain(job.workspaceId, job.domain || new URL(job.targetUrl).hostname);
    const { product, outcome } = await this.upsertCrawledProduct(job, { ...extracted, url: extracted.url || job.targetUrl }, extracted.currency, store, true);
    if (store) {
      // Product pages crawled one by one (e.g. from a sitemap) still count as a crawl of their store.
      const idx = this.stores.findIndex((s) => s.id === store.id);
      this.stores[idx] = { ...this.stores[idx], lastCollectedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    }
    const summary = outcome === 'created' ? `Đã tạo sản phẩm mới: ${product.salePrice} ${product.currency}` : outcome === 'changed' ? `Giá/tình trạng thay đổi: ${product.salePrice} ${product.currency}` : `Giá không đổi: ${product.salePrice} ${product.currency}`;
    await this.updateJob(job.id, { state: JobState.SUCCEEDED, productId: product.id, resultSummary: summary, lastSuccessfulAt: new Date().toISOString(), errorCode: null, errorCategory: null, errorMessage: null });
  }

  /** Whole-store crawl in one repository call, so the entire catalog commits in a single transaction. */
  async recordStoreCrawl(job: CollectionJob, currency: string, items: CrawledProductInput[], partial?: { code: string; message: string }): Promise<{ created: number; changed: number; unchanged: number }> {
    const counts = { created: 0, changed: 0, unchanged: 0 };
    if (!this.isCurrentAttempt(job)) return counts;
    const store = this.storeForDomain(job.workspaceId, job.domain || new URL(job.targetUrl).hostname);
    for (const item of items) {
      if (item.salePrice == null) continue;
      counts[(await this.upsertCrawledProduct({ ...job, productId: undefined }, item, currency, store, false)).outcome]++;
    }
    const now = new Date().toISOString();
    if (store) {
      const idx = this.stores.findIndex((s) => s.id === store.id);
      this.stores[idx] = { ...this.stores[idx], shopifyStatus: ShopifyDetectionStatus.CONFIRMED, shopifyConfidence: 1, shopifyEvidence: Array.from(new Set([...(this.stores[idx].shopifyEvidence || []), 'Storefront /products.json trả về catalog Shopify'])), currency, lastCollectedAt: now, updatedAt: now };
    }
    const summary = `Đã quét ${items.length} sản phẩm: ${counts.created} mới, ${counts.changed} đổi giá/tình trạng, ${counts.unchanged} không đổi.`;
    await this.updateJob(job.id, partial
      ? { state: JobState.PARTIAL, storeId: store?.id, resultSummary: summary, lastSuccessfulAt: now, errorCode: partial.code, errorCategory: partial.code.toLowerCase(), errorMessage: partial.message }
      : { state: JobState.SUCCEEDED, storeId: store?.id, resultSummary: summary, lastSuccessfulAt: now, errorCode: null, errorCategory: null, errorMessage: null });
    return counts;
  }

  // Company-wide crawl permission list, managed by admins in the UI in addition to CRH_ALLOWED_COLLECTION_HOSTS.
  async getCollectionHosts(): Promise<string[]> { return [...this.collectionAllowedHosts]; }
  async setCollectionHosts(hosts: string[]): Promise<string[]> {
    this.collectionAllowedHosts = Array.from(new Set(hosts.map((h) => h.trim().toLowerCase()).filter(Boolean))).sort();
    return [...this.collectionAllowedHosts];
  }

  async syncCompanyProduct(workspaceId:string,data:Omit<Product,'id'|'createdAt'|'updatedAt'>):Promise<Product>{
    const previous=
      this.products.find(product=>product.workspaceId===workspaceId&&product.sourceId===data.sourceId&&product.dataMode===DataMode.COMPANY_ACCOUNT)
      || (await this.findProductBySource(workspaceId, data.url, data.market, data.currency));
    if(previous){
      if(previous.dataMode===DataMode.COMPANY_ACCOUNT && previous.sourceId===data.sourceId && previous.sourceUpdatedAt===data.sourceUpdatedAt)return previous;
      // Only update catalog fields from Shopify (and promote existing observed/manual record to company_account);
      // preserve historical observations, workflowState, decisionLog & completenessScore.
      const catalogUpdates: Partial<Product> = {
        title: data.title,
        brand: data.brand || previous.brand,
        category: data.category || previous.category,
        description: data.description || previous.description,
        url: data.url,
        canonicalUrl: data.canonicalUrl || data.url,
        sourceId: data.sourceId || previous.sourceId,
        sourceUpdatedAt: data.sourceUpdatedAt,
        dataMode: DataMode.COMPANY_ACCOUNT,
        storeId: data.storeId || previous.storeId,
        storeName: data.storeName || previous.storeName,
        imageUrl: data.imageUrl || previous.imageUrl,
        market: data.market,
        currency: data.currency,
        salePrice: data.salePrice,
        originalPrice: data.originalPrice,
        variants: data.variants?.length ? data.variants : previous.variants,
      };
      const updated=await this.updateProduct(previous.id,catalogUpdates,'Shopify Sync');
      if(data.salePrice!=null){
        const withObs=await this.addProductObservation(previous.id,{salePrice:data.salePrice,originalPrice:data.originalPrice??null,currency:data.currency,collectionMethod:'connector',sourceMethod:'shopify_admin_api',dataMode:DataMode.COMPANY_ACCOUNT,recordedBy:'Shopify Sync'},workspaceId);
        if(withObs)return withObs;
      }
      return updated!;
    }
    return this.createProduct(data,'connector','Shopify Sync');
  }

  async heartbeatWorker(): Promise<void> { this.workerHeartbeatAt = new Date().toISOString(); }

  async getWorkerHealth(): Promise<{ online: boolean; lastSeenAt: string | null }> {
    return { online: !!this.workerHeartbeatAt && Date.parse(this.workerHeartbeatAt) > Date.now() - 15000, lastSeenAt: this.workerHeartbeatAt };
  }

  async claimJob(id: string): Promise<CollectionJob | null> {
    const job = this.jobs.find((j) => j.id === id && !j.isDemo);
    if (!job || ![JobState.QUEUED, JobState.RETRY_SCHEDULED].includes(job.state as any) || (job.runAfter && Date.parse(job.runAfter) > Date.now())) return null;
    const domain = new URL(job.targetUrl).hostname;
    // Cross-process guard (several workers share this state); the worker also paces each request itself.
    if (Date.now() - (this.domainLastAccess[domain] || 0) < Number(process.env.CRH_DOMAIN_GAP_MS ?? 1000)) return null;
    this.domainLastAccess[domain] = Date.now();
    return this.updateJob(id, { state: JobState.RUNNING, attemptCount: job.attemptCount + 1, lastAttemptedAt: new Date().toISOString() });
  }

  async recoverStalledJobs(): Promise<void> {
    for (const job of this.jobs) {
      // A paced crawl can run for minutes (30 s per request after rate limits), so only a much older
      // RUNNING job means the worker died; recovering a live crawl would discard its results.
      if (!job.isDemo && job.state === JobState.RUNNING && Date.parse(job.lastAttemptedAt || job.updatedAt || '') < Date.now() - Number(process.env.CRH_STALLED_JOB_MS ?? 15 * 60000)) {
        await this.updateJob(job.id, { state: job.attemptCount >= job.maxAttempts ? JobState.FAILED : JobState.RETRY_SCHEDULED, runAfter: new Date().toISOString(), errorCode: 'WORKER_INTERRUPTED', errorMessage: 'Worker bị gián đoạn; giữ nguyên dữ liệu cũ.' });
      }
    }
  }

  async updateJob(id: string, updates: Partial<CollectionJob>): Promise<CollectionJob | null> {
    const idx = this.jobs.findIndex((j) => j.id === id);
    if (idx === -1) return null;
    this.jobs[idx] = {
      ...this.jobs[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return this.jobs[idx];
  }

  // CSV / JSON Bulk Import (C1)
  async importRecords(
    workspaceId: string,
    entityType: 'products' | 'ads',
    rows: Array<Record<string, unknown>>,
    actor: string = 'CSV Importer'
  ): Promise<{ importedCount: number; skippedCount: number; errors: string[] }> {
    let importedCount = 0;
    let skippedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      try {
        if (entityType === 'products') {
          const title = String(row.title || row.Title || '').trim();
          const url = String(row.url || row.URL || '').trim();
          const salePrice = Number(row.salePrice ?? row.price ?? row.Price ?? 0);
          if (!title || !/^https?:\/\//.test(url) || !Number.isFinite(salePrice) || salePrice < 0) {
            skippedCount++;
            errors.push(`Dòng ${i + 1}: Thiếu tên sản phẩm (title) hoặc giá bán (salePrice) không hợp lệ.`);
            continue;
          }
          if (await this.findProductBySource(workspaceId, url, String(row.market || 'US').toUpperCase(), String(row.currency || 'USD').toUpperCase())) {
            skippedCount++; errors.push(`Dòng ${i + 1}: Sản phẩm đã tồn tại (URL, market, currency).`); continue;
          }
          const parseRank = (v: unknown): number | null => {
            if (v === null || v === undefined || v === '') return null;
            const n = Math.round(Number(v));
            return Number.isFinite(n) && n >= 1 ? n : null;
          };
          const rCurrent = parseRank(row.salesRank ?? row.r0 ?? row.R0 ?? row.rank ?? row.R ?? row.r);
          const trCurrent = parseRank(row.trendingRank ?? row.tr0 ?? row.TR0 ?? row.TR ?? row.tr);
          const r1 = parseRank(row.r1 ?? row.R1);
          const r3 = parseRank(row.r3 ?? row.R3);
          const r7 = parseRank(row.r7 ?? row.R7);
          const r14 = parseRank(row.r14 ?? row.R14);
          const tr1 = parseRank(row.tr1 ?? row.TR1);
          const tr3 = parseRank(row.tr3 ?? row.TR3);
          const tr7 = parseRank(row.tr7 ?? row.TR7);
          const tr14 = parseRank(row.tr14 ?? row.TR14);
          const resolvedR = rCurrent ?? r1 ?? r3 ?? r7 ?? r14 ?? null;
          const resolvedTR = trCurrent ?? tr1 ?? tr3 ?? tr7 ?? tr14 ?? null;

          const importedProduct = await this.createProduct(ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
            workspaceId,
            storeId: row.storeId ? String(row.storeId) : undefined,
            storeName: String(row.storeName || row.brand || 'Imported Store'),
            title,
            description: String(row.description || ''),
            niche: row.niche || row.Niche ? String(row.niche || row.Niche).trim() : undefined,
            category: String(row.category || 'General'),
            brand: String(row.brand || 'Unknown'),
            url,
            canonicalUrl: url,
            imageUrl: row.imageUrl ? String(row.imageUrl) : undefined,
            additionalImages: [],
            market: String(row.market || 'US').toUpperCase(),
            currency: String(row.currency || 'USD').toUpperCase(),
            originalPrice: row.originalPrice ? Number(row.originalPrice) : salePrice,
            salePrice,
            offerText: row.offerText ? String(row.offerText) : undefined,
            shippingInfo: undefined,
            returnPolicy: undefined,
            reviewCount: row.reviewCount ? Number(row.reviewCount) : 0,
            reviewRating: row.reviewRating ? Number(row.reviewRating) : 0,
            reviewSummary: undefined,
            salesRank: resolvedR,
            trendingRank: resolvedTR,
            estimatedMonthlySales: row.estimatedMonthlySales != null && row.estimatedMonthlySales !== '' ? Number(row.estimatedMonthlySales) : null,
            estimatedMonthlyRevenue: row.estimatedMonthlyRevenue != null && row.estimatedMonthlyRevenue !== '' ? Number(row.estimatedMonthlyRevenue) : null,
            completenessScore: 60,
            workflowState: ResearchWorkflowState.DISCOVERED,
            dataMode: DataMode.USER_ENTERED,
            isDemo: false,
            variants: [],
            observations: [],
          }));
          importedProduct.observations[0].collectionMethod = 'csv_import';
          importedProduct.observations[0].sourceMethod = 'csv_import';
          if (rCurrent != null || trCurrent != null) {
            importedProduct.observations[0].salesRank = rCurrent;
            importedProduct.observations[0].trendingRank = trCurrent;
            importedProduct.observations[0].rankScope = 'shop';
            importedProduct.observations[0].rankSource = 'csv_import';
          }
          // Attach historical R14/R7/R3/R1 and TR14/TR7/TR3/TR1 checkpoints if supplied in the CSV/JSON row
          const nowMs = Date.now();
          const DAY_MS = 24 * 60 * 60 * 1000;
          const historicalCheckpoints: Array<{ daysAgo: number; r: number | null; tr: number | null; label: string }> = [
            { daysAgo: 1, r: r1, tr: tr1, label: 'R1/TR1 (Hôm qua)' },
            { daysAgo: 3, r: r3, tr: tr3, label: 'R3/TR3 (3 ngày trước)' },
            { daysAgo: 7, r: r7, tr: tr7, label: 'R7/TR7 (7 ngày trước)' },
            { daysAgo: 14, r: r14, tr: tr14, label: 'R14/TR14 (14 ngày trước)' },
          ];
          const extraSnaps: RankSnapshotInput[] = historicalCheckpoints
            .filter((cp) => cp.r !== null || cp.tr !== null)
            .map((cp) => ({
              observedAt: new Date(nowMs - cp.daysAgo * DAY_MS).toISOString(),
              salesRank: cp.r,
              trendingRank: cp.tr,
              rankScope: 'shop',
              rankSource: 'csv_import',
              notes: `Nhập lịch sử ${cp.label} từ CSV/JSON.`,
              dataMode: DataMode.USER_ENTERED,
            }));
          if (extraSnaps.length > 0) {
            await this.recordRankSnapshots(importedProduct.id, extraSnaps, workspaceId, actor);
          }
          importedCount++;
        } else if (entityType === 'ads') {
          const advertiserName = String(row.advertiserName || row.advertiser || '').trim();
          const headline = String(row.headline || '').trim();
          if (!advertiserName) {
            skippedCount++;
            errors.push(`Dòng ${i + 1}: Thiếu tên nhà quảng cáo (advertiserName).`);
            continue;
          }
          const sourceUrl=String(row.sourceUrl||'').trim();
          if(!/^https?:\/\//.test(sourceUrl))throw new Error('Thiếu URL nguồn HTTP/HTTPS hợp lệ.');
          if(await this.findDuplicateAd(workspaceId,row.externalAdId?String(row.externalAdId):null,sourceUrl)){skippedCount++;errors.push(`Dòng ${i+1}: Quảng cáo đã tồn tại.`);continue;}
          await this.createAd(AdSchema.omit({id:true,createdAt:true,updatedAt:true}).parse({
            workspaceId,
            storeId: row.storeId ? String(row.storeId) : undefined,
            productId: row.productId ? String(row.productId) : undefined,
            platform: (String(row.platform || 'meta').toLowerCase() as AdPlatform) || AdPlatform.META,
            advertiserName,
            externalAdId: row.externalAdId ? String(row.externalAdId) : undefined,
            format: (String(row.format || 'video').toLowerCase() as CreativeFormat) || CreativeFormat.VIDEO,
            headline: headline || `Ad từ ${advertiserName}`,
            adCopy: String(row.adCopy || row.copy || ''),
            cta: String(row.cta || 'Shop Now'),
            landingUrl: row.landingUrl ? String(row.landingUrl) : undefined,
            sourceUrl,
            creativeMediaUrl: undefined,
            country: String(row.country || 'US').toUpperCase(),
            status: ObservationStatus.UNKNOWN,
            sourceReportedStartAt: undefined,
            firstSeenAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
            lastNotSeenAt: undefined,
            hookText: row.hookText ? String(row.hookText) : undefined,
            problemStated: row.problemStated ? String(row.problemStated) : undefined,
            benefitClaimed: row.benefitClaimed ? String(row.benefitClaimed) : undefined,
            proofMechanism: row.proofMechanism ? String(row.proofMechanism) : undefined,
            offerPresented: row.offerPresented ? String(row.offerPresented) : undefined,
            assumedAudience: row.assumedAudience ? String(row.assumedAudience) : undefined,
            researcherNotes: row.researcherNotes ? String(row.researcherNotes) : 'Nhập từ file CSV/JSON',
            evidenceStatus: EvidenceStatus.UNVERIFIED,
            evidenceUrl: undefined,
            verifiedBy: undefined,
            verifiedAt: undefined,
            recordedBy: actor,
            dataMode: DataMode.USER_ENTERED,
            isDemo: false,
          }));
          importedCount++;
        }
      } catch (err) {
        skippedCount++;
        errors.push(`Dòng ${i + 1}: ${(err as Error).message}`);
      }
    }

    await this.logAudit({
      workspaceId,
      userName: actor,
      action: 'BULK_IMPORT',
      entityType,
      details: `Nhập dữ liệu hàng loạt (${entityType}): Thành công ${importedCount}, Bỏ qua ${skippedCount}`,
    });

    return { importedCount, skippedCount, errors };
  }

  // Audit Logs
  async getAuditEvents(workspaceId?: string): Promise<AuditEvent[]> {
    if (!workspaceId) return [...this.auditEvents];
    return this.auditEvents.filter((a) => !a.workspaceId || a.workspaceId === workspaceId);
  }

  async logAudit(event: Omit<AuditEvent, 'id' | 'createdAt'>): Promise<AuditEvent> {
    const item: AuditEvent = {
      ...event,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
    };
    this.auditEvents.unshift(item);
    return item;
  }
}

// Runtime never seeds research data. Fixtures must be requested explicitly by tests.
const REPO_API_METHODS = ['updateWorkspace', 'deleteWorkspace', 'requeueIncompleteJobs', 'createJobsBatch', 'upsertTrendProductsBatch', 'upsertObservedAd', 'upsertObservedAdsBatch', 'deleteAd', 'deleteExperiment', 'recordRankSnapshots', 'recordRankSnapshotsBatch', 'getNiches', 'createNiche', 'updateNiche', 'deleteNiche', 'getTrendSeries', 'saveTrendSeries'] as const;
const globalForDb = globalThis as unknown as { crhProductionRepository?: CommerceResearchRepository };
const cachedRepo = globalForDb.crhProductionRepository;
const isCachedRepoFresh =
  !!cachedRepo &&
  (cachedRepo as any).__repoRev === REPO_SCHEMA_REV &&
  REPO_API_METHODS.every((m) => typeof (cachedRepo as any)[m] === 'function');
export const dbRepository = (globalForDb.crhProductionRepository = isCachedRepoFresh
  ? cachedRepo
  : process.env.DATABASE_URL
    ? withPostgresPersistence(new CommerceResearchRepository())
    : process.env.NODE_ENV !== 'production' && process.env.CRH_ALLOW_LOCAL_STORAGE === 'true'
      ? withLocalPersistence(new CommerceResearchRepository())
      : withPostgresPersistence(new CommerceResearchRepository()));
