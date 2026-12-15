import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  CommerceResearchRepository,
  withPostgresPersistence,
  loadPlanFor,
  plannedMethods,
  resolveRowFilter,
  createCallContext,
  diffCallState,
  sourceUrlHash,
  type PersistenceDriver,
  type RecordStore,
  type RowFilter,
  type PersistOps,
} from '@crh/db';

/**
 * In-memory stand-in for crh_records/crh_runtime. Filters mirror the SQL in postgres.ts (kind AND every list),
 * and every SELECT returns fresh copies, like rows decoded from Postgres.
 */
interface FakeRow { kind: string; id: string; workspace_id: string | null; payload: any; source_url_hash: string | null }
function createFakeDb() {
  const rows = new Map<string, FakeRow>();
  const runtime = new Map<string, unknown>();
  const selects: Array<{ kind: string; filter: Exclude<RowFilter, 'none'> }> = [];
  const applied: PersistOps[] = [];
  let writeGate: Promise<void> | null = null;
  const matches = (row: FakeRow, kind: string, filter: Exclude<RowFilter, 'none'>) => {
    if (row.kind !== kind) return false;
    if (filter === 'all') return true;
    return (!filter.ids || filter.ids.includes(row.id))
      && (!filter.workspaceIds || filter.workspaceIds.includes(row.workspace_id as string))
      && (!filter.productIds || filter.productIds.includes(row.payload.productId))
      && (!filter.sourceUrlHashes || filter.sourceUrlHashes.includes(row.source_url_hash as string))
      && (!filter.states || filter.states.includes(row.payload.state));
  };
  const store: RecordStore = {
    async selectRecords(kind, filter) {
      selects.push({ kind, filter });
      return [...rows.values()].filter((row) => matches(row, kind, filter)).map((row) => ({ kind: row.kind, id: row.id, payload: structuredClone(row.payload) }));
    },
    async selectRuntime(keys) {
      return keys.filter((key) => runtime.has(key)).map((key) => ({ key, value: structuredClone(runtime.get(key)) }));
    },
    async apply(ops) {
      applied.push(structuredClone(ops));
      for (const d of ops.deletes) rows.delete(`${d.kind}/${d.id}`);
      for (const u of ops.upserts) rows.set(`${u.kind}/${u.id}`, { kind: u.kind, id: u.id, workspace_id: u.workspaceId, payload: structuredClone(u.payload), source_url_hash: u.sourceUrlHash });
      for (const r of ops.runtime) runtime.set(r.key, structuredClone(r.value));
    },
  };
  const driver: PersistenceDriver = {
    read: (fn) => fn(store),
    write: async (_lock, fn) => {
      if (writeGate) await writeGate;
      return fn(store);
    },
  };
  const seed = (kind: string, payload: any) => {
    rows.set(`${kind}/${payload.id}`, {
      kind,
      id: payload.id,
      workspace_id: kind === 'workspaces' ? payload.id : payload.workspaceId ?? null,
      payload: structuredClone(payload),
      source_url_hash: kind === 'products' ? sourceUrlHash(payload.url) : null,
    });
  };
  return {
    rows, runtime, selects, applied, driver, seed,
    get: (kind: string, id: string) => rows.get(`${kind}/${id}`)?.payload,
    ofKind: (kind: string) => [...rows.values()].filter((row) => row.kind === kind),
    holdWrites() {
      let release!: () => void;
      writeGate = new Promise<void>((resolve) => { release = resolve; });
      return () => { writeGate = null; release(); };
    },
  };
}

const now = '2026-12-01T00:00:00.000Z';
const product = (id: string, workspaceId: string, url: string, extra: Record<string, unknown> = {}) => ({
  id, workspaceId, url, title: `Product ${id}`, market: 'US', currency: 'USD', category: 'General', salePrice: 10,
  observations: [], workflowState: 'discovered', createdAt: now, updatedAt: now, ...extra,
});
const job = (id: string, workspaceId: string, state: string, extra: Record<string, unknown> = {}) => ({
  id, workspaceId, state, kind: 'product_scrape', market: 'US', targetUrl: `https://shop-${id}.example.com/p`, domain: `shop-${id}.example.com`,
  attemptCount: 0, maxAttempts: 3, priority: 1, isDemo: false, createdAt: now, updatedAt: now, ...extra,
});

describe('Postgres persistence proxy', () => {
  let db: ReturnType<typeof createFakeDb>;
  let target: CommerceResearchRepository;
  let repo: CommerceResearchRepository;

  beforeEach(() => {
    db = createFakeDb();
    target = new CommerceResearchRepository();
    repo = withPostgresPersistence(target, db.driver);
    db.seed('workspaces', { id: 'A', name: 'A', createdAt: now, updatedAt: now });
    db.seed('workspaces', { id: 'B', name: 'B', createdAt: now, updatedAt: now });
  });
  afterEach(() => { delete process.env.CRH_MAX_ACTIVE_JOBS; });

  it('every planned method exists on the repository, so a rename cannot silently fall back to the wrong plan', () => {
    const missing = plannedMethods.filter((name) => typeof (CommerceResearchRepository.prototype as any)[name] !== 'function');
    expect(missing).toEqual([]);
  });

  it('reads do not wait for a pending write, so dashboard polling is not blocked by long crawl commits', async () => {
    db.seed('jobs', job('j1', 'A', 'running'));
    const release = db.holdWrites();
    const pendingWrite = repo.updateJob('j1', { resultSummary: 'done' });
    // Would time out if reads were still chained behind the write queue.
    const jobs = await repo.getJobs('A');
    expect(jobs.map((j) => j.id)).toEqual(['j1']);
    expect(db.get('jobs', 'j1').resultSummary).toBeUndefined();
    release();
    await pendingWrite;
    expect(db.get('jobs', 'j1').resultSummary).toBe('done');
  });

  it('concurrent calls never share state through the repository object', async () => {
    db.seed('products', product('pA', 'A', 'https://a.example.com/1'));
    db.seed('products', product('pB', 'B', 'https://b.example.com/1'));
    const [a, b] = await Promise.all([repo.getProducts('A'), repo.getProducts('B')]);
    expect(a.map((p) => p.id)).toEqual(['pA']);
    expect(b.map((p) => p.id)).toEqual(['pB']);
    await repo.updateProduct('pA', { title: 'Renamed' });
    expect((target as any).products).toEqual([]);
    expect((target as any).jobs).toEqual([]);
  });

  it('by-id reads load only the requested row instead of the whole table', async () => {
    db.seed('products', product('pA', 'A', 'https://a.example.com/1'));
    db.seed('products', product('pB', 'B', 'https://b.example.com/1'));
    expect((await repo.getProductById('pA', 'B'))).toBeNull();
    expect((await repo.getProductById('pA'))?.id).toBe('pA');
    expect(db.selects.every((s) => s.filter !== 'all')).toBe(true);
    expect((await repo.findProductBySource('A', 'https://a.example.com/1', 'US', 'USD'))?.id).toBe('pA');
    expect(await repo.findProductBySource('B', 'https://a.example.com/1', 'US', 'USD')).toBeNull();
  });

  it('a scoped mutation never deletes rows it did not load (other products, other workspaces)', async () => {
    db.seed('products', product('pA', 'A', 'https://a.example.com/1'));
    db.seed('products', product('pA2', 'A', 'https://a.example.com/2'));
    db.seed('products', product('pB', 'B', 'https://b.example.com/1'));
    db.seed('scorecards', { id: 's1', workspaceId: 'A', productId: 'pA', version: 1, history: [] });
    db.seed('scorecards', { id: 's2', workspaceId: 'B', productId: 'pB', version: 1, history: [] });
    db.seed('ads', { id: 'ad1', workspaceId: 'A', productId: 'pA', advertiserName: 'x', platform: 'meta' });
    db.seed('ads', { id: 'ad2', workspaceId: 'B', productId: 'pB', advertiserName: 'y', platform: 'meta' });

    expect(await repo.deleteProduct('pA', 'B', 'tester')).toBe(false);
    expect(await repo.deleteProduct('pA', 'A', 'tester')).toBe(true);

    const deletes = db.applied.flatMap((ops) => ops.deletes);
    expect(deletes).toEqual([{ kind: 'products', id: 'pA' }, { kind: 'scorecards', id: 's1' }]);
    expect(db.ofKind('products').map((r) => r.id).sort()).toEqual(['pA2', 'pB']);
    expect(db.get('ads', 'ad1').productId).toBeUndefined();
    expect(db.get('ads', 'ad2').productId).toBe('pB');
  });

  it('diff only deletes loaded rows: absent-from-context rows that were never loaded survive', () => {
    const plan = loadPlanFor('updateProduct');
    const rows = new Map([['products', [{ kind: 'products', id: 'p1', payload: { id: 'p1', workspaceId: 'A', url: 'u' } }]]]);
    const previous = new Map([['products/p1', JSON.stringify(rows.get('products')![0]!.payload)]]);
    // The context only ever held p1; p2..pN exist in the DB but were not loaded, so they must not be deleted.
    const ops = diffCallState(plan, rows, previous, new Map(), { products: [], auditEvents: [] });
    expect(ops.deletes).toEqual([{ kind: 'products', id: 'p1' }]);
    const unchanged = diffCallState(plan, rows, previous, new Map(), { products: [rows.get('products')![0]!.payload], auditEvents: [] });
    expect(unchanged).toEqual({ deletes: [], upserts: [], runtime: [] });
  });

  it('audit events are appended by writes, never loaded, rewritten or deleted', async () => {
    db.seed('products', product('pA', 'A', 'https://a.example.com/1'));
    for (const id of ['e1', 'e2', 'e3']) db.seed('auditEvents', { id, workspaceId: 'A', action: 'OLD', details: id, createdAt: now });

    await repo.updateProduct('pA', { workflowState: 'shortlisted' as any }, 'tester');

    expect(db.selects.some((s) => s.kind === 'auditEvents')).toBe(false);
    const auditOps = db.applied.flatMap((ops) => [...ops.upserts, ...ops.deletes].filter((op) => op.kind === 'auditEvents'));
    expect(auditOps).toHaveLength(1);
    expect((auditOps[0] as any).payload.action).toBe('UPDATE_PRODUCT_WORKFLOW');
    expect(db.ofKind('auditEvents')).toHaveLength(4);
    expect((await repo.getAuditEvents('A')).map((e) => e.id)).toEqual(expect.arrayContaining(['e1', 'e2', 'e3']));
  });

  it('createJob still enforces the global queue limit and de-duplication while loading only active jobs', async () => {
    db.seed('jobs', job('active-b', 'B', 'running'));
    db.seed('jobs', job('done-a', 'A', 'succeeded'));
    process.env.CRH_MAX_ACTIVE_JOBS = '1';
    const data = job('new', 'A', 'queued');
    const { id: _id, createdAt: _c, updatedAt: _u, ...input } = data;
    // The limit counts active jobs in every workspace, so B's running job must block A.
    await expect(repo.createJob(input as any)).rejects.toThrow('QUEUE_FULL');
    const jobSelects = db.selects.filter((s) => s.kind === 'jobs');
    expect(jobSelects.every((s) => s.filter !== 'all' && s.filter.states?.length === 3 && !s.filter.workspaceIds)).toBe(true);

    process.env.CRH_MAX_ACTIVE_JOBS = '10';
    const first = await repo.createJob(input as any);
    const again = await repo.createJob(input as any);
    expect(again.id).toBe(first.id);
    expect(db.ofKind('jobs').map((r) => r.id)).toContain('done-a');
  });

  it('trend batch upsert scoped to the items\' URLs still dedupes existing products and leaves others untouched', async () => {
    db.seed('products', product('pA', 'A', 'https://a.example.com/1'));
    db.seed('products', product('pOther', 'A', 'https://a.example.com/other'));
    const item = (url: string) => ({
      product: product('ignored', 'A', url) as any,
      trendingRank: 3, rankSource: 'test', notes: 'n',
    });
    const saved = await repo.upsertTrendProductsBatch('A', [item('https://a.example.com/1'), item('https://a.example.com/new')]);
    expect(saved).toHaveLength(2);
    expect(saved.map((p) => p.id)).toContain('pA');
    expect(db.ofKind('products').filter((r) => r.payload.url === 'https://a.example.com/1')).toHaveLength(1);
    expect(db.get('products', 'pOther')).toEqual(product('pOther', 'A', 'https://a.example.com/other'));
    const productSelect = db.selects.find((s) => s.kind === 'products')!;
    expect(productSelect.filter).toEqual({ workspaceIds: ['A'], sourceUrlHashes: [sourceUrlHash('https://a.example.com/1'), sourceUrlHash('https://a.example.com/new')] });
  });

  it('runtime keys are loaded and written only for methods that use them', async () => {
    db.runtime.set('domainLastAccess', { 'old.example.com': 1 });
    db.seed('jobs', job('j1', 'A', 'queued'));
    const claimed = await repo.claimJob('j1');
    expect(claimed?.state).toBe('running');
    expect((db.runtime.get('domainLastAccess') as any)['shop-j1.example.com']).toBeTypeOf('number');
    expect((db.runtime.get('domainLastAccess') as any)['old.example.com']).toBe(1);
    expect(db.applied.at(-1)!.runtime.map((r) => r.key)).toEqual(['domainLastAccess']);
  });

  it('a method touching data outside its plan fails loudly instead of silently dropping the write', () => {
    const ctx = createCallContext(new CommerceResearchRepository(), 'updateJob', loadPlanFor('updateJob'), new Map(), new Map()) as any;
    expect(() => ctx.products).toThrow('LOAD_PLAN_VIOLATION');
    expect(() => { ctx.adVerificationHistory = {}; }).toThrow('LOAD_PLAN_VIOLATION');
    expect(ctx.jobs).toEqual([]);
  });

  it('unplanned methods fall back to loading every collection except audit events', () => {
    const plan = loadPlanFor('someFutureMethod');
    expect(plan.read).toBeUndefined();
    expect(Object.keys(plan.kinds)).not.toContain('auditEvents');
    expect(Object.values(plan.kinds).every((scope) => scope === 'all')).toBe(true);
    expect(plan.runtime).toHaveLength(4);
  });
});

describe('resolveRowFilter', () => {
  const filterFor = (method: string, kind: string, args: unknown[]) => resolveRowFilter((loadPlanFor(method).kinds as any)[kind], args);

  it('an absent workspace widens to all rows, matching getX(undefined) returning every workspace', () => {
    expect(filterFor('getNiches', 'niches', [undefined])).toBe('all');
    expect(filterFor('getNiches', 'niches', [''])).toBe('all');
    expect(filterFor('getNiches', 'niches', ['A'])).toEqual({ workspaceIds: ['A'] });
  });

  it('an absent lookup key loads nothing, because the lookup can only match that key', () => {
    expect(filterFor('createProduct', 'stores', [{ workspaceId: 'A' }])).toBe('none');
    expect(filterFor('createProduct', 'stores', [{ workspaceId: 'A', storeId: 's1' }])).toEqual({ ids: ['s1'] });
    expect(filterFor('getScorecardForProduct', 'scorecards', ['p1', 'A'])).toEqual({ productIds: ['p1'] });
  });

  it('batch arguments contribute one value per item; one item without a workspace widens the load', () => {
    expect(filterFor('upsertObservedAdsBatch', 'ads', [[{ workspaceId: 'A' }, { workspaceId: 'B' }]])).toEqual({ workspaceIds: ['A', 'B'] });
    expect(filterFor('upsertObservedAdsBatch', 'ads', [[{ workspaceId: 'A' }, {}]])).toBe('all');
    expect(filterFor('upsertObservedAdsBatch', 'ads', [[]])).toBe('none');
    expect(filterFor('recordRankSnapshotsBatch', 'products', [[{ productId: 'p1' }, { productId: 'p2' }], 'A'])).toEqual({ ids: ['p1', 'p2'], workspaceIds: ['A'] });
  });

  it('syncCompanyProduct covers both the target workspace and the product data workspace', () => {
    expect(filterFor('syncCompanyProduct', 'products', ['A', { workspaceId: 'A' }])).toEqual({ workspaceIds: ['A', 'A'] });
    expect(filterFor('syncCompanyProduct', 'products', ['A', { workspaceId: 'B' }])).toEqual({ workspaceIds: ['A', 'B'] });
  });

  it('append-only collections are never loaded', () => {
    expect(filterFor('createAd', 'ads', [{ workspaceId: 'A' }])).toBe('none');
  });
});
