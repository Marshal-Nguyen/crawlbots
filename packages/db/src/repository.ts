import { v4 as uuidv4 } from 'uuid';
import {
  User,
  Workspace,
  Store,
  Product,
  Ad,
  Experiment,
  CollectionJob,
  JobState,
  ReviewStatus,
} from '@crh/shared';
import {
  calculateOpportunityScore,
  calculateThreeScenarios,
  OpportunityScoreResult,
  ScoreCriteriaInput,
} from '@crh/analysis';
import {
  SEED_USERS,
  SEED_WORKSPACES,
  SEED_STORES,
  SEED_PRODUCTS,
  SEED_ADS,
  SEED_EXPERIMENTS,
  SEED_COLLECTION_JOBS,
} from './seed-data';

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

export interface ScorecardRecord {
  id: string;
  workspaceId: string;
  productId: string;
  input: ScoreCriteriaInput;
  result: OpportunityScoreResult;
  assessedBy: string;
  createdAt: string;
}

class CommerceResearchRepository {
  private users: User[] = [...(SEED_USERS as unknown as User[])];
  private workspaces: Workspace[] = [...(SEED_WORKSPACES as unknown as Workspace[])];
  private stores: Store[] = [...(SEED_STORES as unknown as Store[])];
  private products: Product[] = [...(SEED_PRODUCTS as unknown as Product[])];
  private ads: Ad[] = [...(SEED_ADS as unknown as Ad[])];
  private experiments: Experiment[] = [...(SEED_EXPERIMENTS as unknown as Experiment[])];
  private jobs: CollectionJob[] = [...(SEED_COLLECTION_JOBS as unknown as CollectionJob[])];
  private scorecards: ScorecardRecord[] = [];
  private auditEvents: AuditEvent[] = [
    {
      id: uuidv4(),
      workspaceId: 'w1111111-1111-1111-1111-111111111111',
      userName: 'Hệ thống Bootstrap',
      action: 'BOOTSTRAP_WORKSPACE',
      entityType: 'workspace',
      entityId: 'w1111111-1111-1111-1111-111111111111',
      details: 'Khởi tạo không gian làm việc nghiên cứu thị trường US Home & Living',
      createdAt: '2026-10-01T08:00:00Z',
    },
  ];

  constructor() {
    // Pre-calculate initial scorecards for seed products
    this.saveScorecard('w1111111-1111-1111-1111-111111111111', 'p1111111-1111-1111-1111-111111111111', {
      demand: 4.8,
      margin: 4.5,
      sourcing: 4.0,
      differentiation: 4.2,
      creative: 4.6,
      risk: 4.0,
    }, 'Trần Mai Anh');

    this.saveScorecard('w1111111-1111-1111-1111-111111111111', 'p2222222-2222-2222-2222-222222222222', {
      demand: 4.5,
      margin: 4.7,
      sourcing: 4.5,
      differentiation: 3.8,
      creative: 4.9,
      risk: 4.2,
    }, 'Nguyễn Hải Đăng');
  }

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

  async getStoreById(id: string): Promise<Store | null> {
    return this.stores.find((s) => s.id === id) || null;
  }

  async createStore(data: Omit<Store, 'id' | 'createdAt' | 'updatedAt'>): Promise<Store> {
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

  // Products
  async getProducts(workspaceId?: string, query?: { market?: string; category?: string; search?: string }): Promise<Product[]> {
    let list = this.products;
    if (workspaceId) {
      list = list.filter((p) => p.workspaceId === workspaceId);
    }
    if (query?.market) {
      list = list.filter((p) => p.market.toLowerCase() === query.market!.toLowerCase());
    }
    if (query?.category) {
      list = list.filter((p) => p.category.toLowerCase().includes(query.category!.toLowerCase()));
    }
    if (query?.search) {
      const q = query.search.toLowerCase();
      list = list.filter((p) => p.title.toLowerCase().includes(q) || (p.brand && p.brand.toLowerCase().includes(q)));
    }
    return list;
  }

  async getProductById(id: string): Promise<Product | null> {
    return this.products.find((p) => p.id === id) || null;
  }

  async createProduct(data: Omit<Product, 'id' | 'createdAt' | 'updatedAt'>): Promise<Product> {
    const product: Product = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.products.unshift(product);
    await this.logAudit({
      workspaceId: product.workspaceId,
      action: 'CREATE_PRODUCT',
      entityType: 'product',
      entityId: product.id,
      details: `Tạo/lưu sản phẩm quan sát: ${product.title}`,
    });
    return product;
  }

  async updateProduct(id: string, updates: Partial<Product>): Promise<Product | null> {
    const idx = this.products.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    this.products[idx] = {
      ...this.products[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return this.products[idx];
  }

  // Ads
  async getAds(workspaceId?: string, productId?: string): Promise<Ad[]> {
    let list = this.ads;
    if (workspaceId) {
      list = list.filter((a) => a.workspaceId === workspaceId);
    }
    if (productId) {
      list = list.filter((a) => a.productId === productId);
    }
    return list;
  }

  async getAdById(id: string): Promise<Ad | null> {
    return this.ads.find((a) => a.id === id) || null;
  }

  async createAd(data: Omit<Ad, 'id' | 'createdAt' | 'updatedAt'>): Promise<Ad> {
    const ad: Ad = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.ads.unshift(ad);
    await this.logAudit({
      workspaceId: ad.workspaceId,
      action: 'CREATE_AD',
      entityType: 'ad',
      entityId: ad.id,
      details: `Ghi nhận ad creative: ${ad.advertiserName} (${ad.platform})`,
    });
    return ad;
  }

  // Scorecards
  async getScorecardForProduct(productId: string): Promise<ScorecardRecord | null> {
    return this.scorecards.find((s) => s.productId === productId) || null;
  }

  async saveScorecard(
    workspaceId: string,
    productId: string,
    input: ScoreCriteriaInput,
    assessedBy: string = 'Researcher'
  ): Promise<ScorecardRecord> {
    const result = calculateOpportunityScore(input);
    const existingIdx = this.scorecards.findIndex((s) => s.productId === productId);
    const record: ScorecardRecord = {
      id: existingIdx !== -1 ? this.scorecards[existingIdx].id : uuidv4(),
      workspaceId,
      productId,
      input,
      result,
      assessedBy,
      createdAt: new Date().toISOString(),
    };

    if (existingIdx !== -1) {
      this.scorecards[existingIdx] = record;
    } else {
      this.scorecards.unshift(record);
    }

    await this.logAudit({
      workspaceId,
      action: 'ASSESS_OPPORTUNITY_SCORE',
      entityType: 'scorecard',
      entityId: productId,
      details: `Đánh giá điểm cơ hội: ${result.score !== null ? result.score + '/5' : 'Chưa hoàn tất (Incomplete)'}`,
    });

    return record;
  }

  // Experiments
  async getExperiments(workspaceId?: string): Promise<Experiment[]> {
    if (!workspaceId) return [...this.experiments];
    return this.experiments.filter((e) => e.workspaceId === workspaceId);
  }

  async createExperiment(data: Omit<Experiment, 'id' | 'createdAt' | 'updatedAt'>): Promise<Experiment> {
    const exp: Experiment = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.experiments.unshift(exp);
    await this.logAudit({
      workspaceId: exp.workspaceId,
      action: 'CREATE_EXPERIMENT',
      entityType: 'experiment',
      entityId: exp.id,
      details: `Tạo thử nghiệm giả thuyết: ${exp.hypothesis.slice(0, 60)}...`,
    });
    return exp;
  }

  async updateExperiment(id: string, updates: Partial<Experiment>): Promise<Experiment | null> {
    const idx = this.experiments.findIndex((e) => e.id === id);
    if (idx === -1) return null;
    this.experiments[idx] = {
      ...this.experiments[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    return this.experiments[idx];
  }

  // Jobs
  async getJobs(workspaceId?: string): Promise<CollectionJob[]> {
    if (!workspaceId) return [...this.jobs];
    return this.jobs.filter((j) => j.workspaceId === workspaceId);
  }

  async createJob(data: Omit<CollectionJob, 'id' | 'createdAt' | 'updatedAt'>): Promise<CollectionJob> {
    const job: CollectionJob = {
      ...data,
      id: uuidv4(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    this.jobs.unshift(job);
    return job;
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

// Global Singleton Repository instance
export const dbRepository = new CommerceResearchRepository();
