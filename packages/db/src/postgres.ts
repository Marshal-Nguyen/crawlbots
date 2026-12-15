import postgres from 'postgres';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { JobState, canonicalProductUrlKey, extractNormalizedHost } from '@crh/shared';
import type { ProductsPageQuery, ProductsPageResult } from './repository';

const globalDb = globalThis as unknown as { crhSql?: ReturnType<typeof postgres> };
export function getSql() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL_REQUIRED');
  return globalDb.crhSql ??= postgres(process.env.DATABASE_URL, {
    max: 10, idle_timeout: 20, connect_timeout: 10,
    ssl: process.env.DATABASE_SSL === 'require' ? 'require' : undefined,
    onnotice: () => {},
  });
}
export async function migrateDatabase() {
  const sql = getSql();
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219001)`;
    await tx`CREATE TABLE IF NOT EXISTS crh_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
    for(const [version,filename] of [[1,'0001_runtime.sql'],[2,'0002_company_metrics.sql'],[3,'0003_source_index.sql'],[4,'0004_niches_kind.sql'],[5,'0005_product_ref_index.sql'],[6,'0006_trend_series_kind.sql'],[7,'0007_products_pagination_indexes.sql']] as const){
      const rows = await tx`SELECT version FROM crh_migrations WHERE version=${version}`;
      if(!rows.length){await tx.unsafe(await readFile(resolve(__dirname,'../migrations',filename),'utf8'));await tx`INSERT INTO crh_migrations(version) VALUES (${version})`;}
    }
  });
}

const collections = ['workspaces','niches','stores','products','ads','experiments','jobs','scorecards','costScenarios','trendSeries','auditEvents'] as const;
const metadata = ['domainLastAccess','workerHeartbeatAt','adVerificationHistory','collectionAllowedHosts'] as const;
type Collection = (typeof collections)[number];
type MetadataKey = (typeof metadata)[number];

/** An argument position, optionally with a (dotted) field path; an array argument contributes one value per element. */
type ArgRef = number | readonly [number, string];
type Refs = ArgRef | readonly ArgRef[];
/**
 * How one collection is loaded for a call:
 * - 'all': every row of the kind.
 * - 'append': nothing is loaded; rows the method adds are inserted. Nothing can be deleted.
 * - conditions (AND-ed): `id`/`productId`/`sourceUrl` look up exact keys (an absent key matches nothing);
 *   `workspace` scopes to workspaces (an absent workspace widens to all rows, like `getX(undefined)` does);
 *   `state` restricts jobs to the given states.
 */
export type KindScope =
  | 'all'
  | 'append'
  | { id?: Refs; workspace?: Refs; productId?: Refs; sourceUrl?: Refs; state?: readonly string[] };
export interface LoadPlan {
  /** Reads run concurrently on a call-local copy, outside the write queue and without the advisory lock. */
  read?: true;
  /** Writes take pg_advisory_xact_lock(73219002) unless this is false. */
  lock?: false;
  kinds: Partial<Record<Collection, KindScope>>;
  runtime: readonly MetadataKey[];
}
/** What to SELECT for one collection: 'none' skips the query, an object AND-s its lists. */
export type RowFilter =
  | 'all'
  | 'none'
  | { ids?: string[]; workspaceIds?: string[]; productIds?: string[]; sourceUrlHashes?: string[]; states?: string[] };

const ACTIVE_JOB_STATES = [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED];
const dataWs = [0, 'workspaceId'] as const;
const read = (kinds: LoadPlan['kinds'], runtime: readonly MetadataKey[] = []): LoadPlan => ({ read: true, kinds, runtime });
const write = (kinds: LoadPlan['kinds'], runtime: readonly MetadataKey[] = []): LoadPlan => ({ kinds, runtime });

/**
 * Per-method load plan. Each scope was derived from the method body in repository.ts: it covers every row the
 * method reads or changes. auditEvents is never loaded for writes (logAudit only prepends; see persistCall).
 * A method missing here falls back to FULL_LOAD_PLAN, so new repository methods stay correct, just slower.
 * Touching a collection or runtime key outside the plan throws LOAD_PLAN_VIOLATION instead of losing data.
 */
const loadPlans: Record<string, LoadPlan> = {
  getWorkspaces: read({ workspaces: 'all' }),
  getWorkspaceById: read({ workspaces: { id: 0 } }),
  getNiches: read({ niches: { workspace: 0 } }),
  getNicheById: read({ niches: { id: 0 } }),
  getStores: read({ stores: { workspace: 0 } }),
  getStoreById: read({ stores: { id: 0 } }),
  getProducts: read({ products: { workspace: 0 } }),
  getProductsPage: read({ products: { workspace: 0 } }),
  getProductById: read({ products: { id: 0 } }),
  findProductBySource: read({ products: { workspace: 0, sourceUrl: 1 } }),
  getAds: read({ ads: { workspace: 0 } }),
  getAdById: read({ ads: { id: 0 } }),
  findDuplicateAd: read({ ads: { workspace: 0 } }),
  getScorecards: read({ scorecards: { workspace: 0 } }),
  getScorecardForProduct: read({ scorecards: { productId: 0 } }),
  getCostScenarios: read({ costScenarios: { workspace: 0 } }),
  getCostScenarioForProduct: read({ costScenarios: { productId: 0 } }),
  getTrendSeries: read({ trendSeries: { id: 0 } }),
  saveTrendSeries: write({ trendSeries: { id: [0, 'id'] } }),
  getExperiments: read({ experiments: { workspace: 0 } }),
  getJobs: read({ jobs: { workspace: 0 } }),
  getAuditEvents: read({ auditEvents: { workspace: 0 } }),
  getWorkerHealth: read({}, ['workerHeartbeatAt']),
  getAdVerificationHistory: read({}, ['adVerificationHistory']),
  getCollectionHosts: read({}, ['collectionAllowedHosts']),
  getUsers: read({}),
  getUserByEmail: read({}),

  heartbeatWorker: { kinds: {}, runtime: ['workerHeartbeatAt'], lock: false },
  setCollectionHosts: write({}, ['collectionAllowedHosts']),
  logAudit: write({}),
  createWorkspace: write({ workspaces: 'append' }),
  createNiche: write({ workspaces: { id: dataWs }, niches: { workspace: dataWs } }),
  updateNiche: write({ niches: { id: 0 } }),
  deleteNiche: write({ niches: { id: 0 } }),
  createStore: write({ workspaces: { id: dataWs }, stores: 'append' }),
  updateStore: write({ stores: { id: 0 } }),
  createProduct: write({ workspaces: { id: dataWs }, stores: { id: [0, 'storeId'] }, products: { workspace: dataWs, sourceUrl: [0, 'url'] } }),
  upsertTrendProductsBatch: write({ workspaces: { id: 0 }, stores: { workspace: 0 }, products: { workspace: 0, sourceUrl: [1, 'product.url'] } }),
  deleteProduct: write({ products: { id: 0 }, scorecards: { productId: 0 }, costScenarios: { productId: 0 }, ads: { productId: 0 } }),
  updateProduct: write({ products: { id: 0 } }),
  addProductObservation: write({ products: { id: 0 } }),
  recordRankSnapshots: write({ products: { id: 0 } }),
  recordRankSnapshotsBatch: write({ products: { workspace: 1, id: [0, 'productId'] } }),
  createAd: write({ workspaces: { id: dataWs }, stores: { workspace: dataWs }, products: { workspace: dataWs }, ads: 'append' }),
  updateAd: write({ ads: { id: 0 } }, ['adVerificationHistory']),
  deleteAd: write({ ads: { id: 0 } }, ['adVerificationHistory']),
  upsertObservedAd: write({ workspaces: { id: dataWs }, stores: { workspace: dataWs }, products: { workspace: dataWs }, ads: { workspace: dataWs } }, ['adVerificationHistory']),
  upsertObservedAdsBatch: write({ workspaces: { id: dataWs }, stores: { workspace: dataWs }, products: { workspace: dataWs }, ads: { workspace: dataWs } }, ['adVerificationHistory']),
  saveScorecard: write({ workspaces: { id: 0 }, scorecards: { productId: 1 } }),
  saveCostScenario: write({ workspaces: { id: 0 }, costScenarios: { productId: 1 } }),
  createExperiment: write({ workspaces: { id: dataWs }, products: { id: [0, 'productId'] }, experiments: 'append' }),
  updateExperiment: write({ experiments: { id: 0 }, products: { id: [[1, 'productId'], 2] } }),
  deleteExperiment: write({ experiments: { id: 0 } }),
  relinkAdsToProducts: write({ products: { workspace: 0 }, stores: { workspace: 0 }, ads: { workspace: 0 } }),
  createJob: write({ workspaces: { id: dataWs }, jobs: { state: ACTIVE_JOB_STATES } }),
  createJobsBatch: write({ workspaces: { id: dataWs }, jobs: { state: ACTIVE_JOB_STATES } }),
  requeueIncompleteJobs: write({ jobs: { workspace: 0, state: [JobState.PARTIAL, JobState.FAILED, JobState.BLOCKED] } }),
  claimJob: write({ jobs: { id: 0 } }, ['domainLastAccess']),
  recoverStalledJobs: write({ jobs: { state: [JobState.RUNNING] } }),
  updateJob: write({ jobs: { id: 0 } }),
  recordCollectionResult: write({ workspaces: { id: dataWs }, stores: { workspace: dataWs }, products: { workspace: dataWs }, jobs: { id: [0, 'id'] } }),
  // Products are matched by exact source URL, so only the crawled URLs are loaded (the unique source index fails loudly on a miss).
  recordStoreCrawl: write({ workspaces: { id: dataWs }, stores: { workspace: dataWs }, products: { workspace: dataWs, sourceUrl: [2, 'url'] }, jobs: { id: [0, 'id'] } }),
  syncCompanyProduct: write({ workspaces: { id: [1, 'workspaceId'] }, stores: { id: [1, 'storeId'] }, products: { workspace: [0, [1, 'workspaceId']] } }),
  importRecords: write({ workspaces: { id: 0 }, stores: { workspace: 0 }, products: { workspace: 0 }, ads: { workspace: 0 } }),
};
const FULL_LOAD_PLAN: LoadPlan = write(
  Object.fromEntries(collections.filter((kind) => kind !== 'auditEvents').map((kind) => [kind, 'all'])),
  metadata
);

export function loadPlanFor(method: string): LoadPlan {
  return Object.hasOwn(loadPlans, method) ? loadPlans[method]! : FULL_LOAD_PLAN;
}
/** Exposed so tests can check every planned method still exists on the repository. */
export const plannedMethods = Object.keys(loadPlans);

function valuesAt(args: unknown[], refs: Refs): unknown[] {
  const list = (typeof refs === 'number' || typeof refs[1] === 'string' ? [refs] : refs) as readonly ArgRef[];
  return list.flatMap((ref) => {
    const [index, path] = typeof ref === 'number' ? [ref, ''] : ref;
    const pick = (value: unknown) => path.split('.').filter(Boolean).reduce<unknown>((acc, key) => (acc as any)?.[key], value);
    const arg = args[index];
    return path && Array.isArray(arg) ? arg.map(pick) : [pick(arg)];
  });
}
const strings = (values: unknown[]) => values.filter((value): value is string => typeof value === 'string');
export const sourceUrlHash = (url: string) => createHash('sha256').update(url).digest('hex');

/** Turns a scope plus the call's arguments into the rows to SELECT. Pure, so the load plan is unit-testable. */
export function resolveRowFilter(scope: KindScope, args: unknown[]): RowFilter {
  if (scope === 'all') return 'all';
  if (scope === 'append') return 'none';
  const filter: Exclude<RowFilter, 'all' | 'none'> = {};
  const exact = (refs: Refs | undefined) => (refs === undefined ? undefined : strings(valuesAt(args, refs)));
  filter.ids = exact(scope.id);
  filter.productIds = exact(scope.productId);
  filter.sourceUrlHashes = exact(scope.sourceUrl)?.map(sourceUrlHash);
  if (scope.workspace !== undefined) {
    const values = valuesAt(args, scope.workspace);
    if (values.every((value) => typeof value === 'string' && value.length > 0)) filter.workspaceIds = values as string[];
  }
  if (scope.state) filter.states = [...scope.state];
  for (const key of Object.keys(filter) as Array<keyof typeof filter>) {
    if (filter[key] === undefined) delete filter[key];
    else if (filter[key]!.length === 0) return 'none';
  }
  return Object.keys(filter).length ? filter : 'all';
}

/** Default value of a runtime key that has no row yet (matches the repository's field initialisers). */
function metadataDefault(name: MetadataKey) {
  return name === 'workerHeartbeatAt' ? null : name === 'collectionAllowedHosts' ? [] : {};
}

export interface LoadedRow { kind: string; id: string; payload: any }
export interface UpsertRow { kind: string; id: string; workspaceId: string | null; payload: any; sourceUrlHash: string | null }
export interface PersistOps { deletes: Array<{ kind: string; id: string }>; upserts: UpsertRow[]; runtime: Array<{ key: string; value: unknown }> }

/** The data a repository method sees for one call: loaded collections/keys plus guards on everything else. */
export function createCallContext<T extends object>(
  target: T,
  method: string,
  plan: LoadPlan,
  rows: ReadonlyMap<string, LoadedRow[]>,
  runtime: ReadonlyMap<string, unknown>
): T {
  // Methods run with `this` = ctx; prototype lookup still reaches every repository method.
  const ctx = Object.create(target) as Record<string, unknown>;
  const guard = (name: string) => {
    const fail = () => { throw new Error(`LOAD_PLAN_VIOLATION: ${method} touched ${name}, which its load plan does not load`); };
    Object.defineProperty(ctx, name, { get: fail, set: fail, enumerable: false });
  };
  for (const kind of collections) {
    if (kind in plan.kinds || (kind === 'auditEvents' && !plan.read)) ctx[kind] = (rows.get(kind) ?? []).map((row) => row.payload);
    else guard(kind);
  }
  for (const name of metadata) {
    if (plan.runtime.includes(name)) ctx[name] = runtime.has(name) ? runtime.get(name) : metadataDefault(name);
    else guard(name);
  }
  return ctx as T;
}

/**
 * Computes what to write after a mutation ran on `ctx`. Only rows that were loaded can be deleted, so a scoped or
 * append-only load never removes rows the call did not see. Unchanged rows (same JSON) are skipped.
 */
export function diffCallState(
  plan: LoadPlan,
  rows: ReadonlyMap<string, LoadedRow[]>,
  previous: ReadonlyMap<string, string>,
  previousRuntime: ReadonlyMap<string, string>,
  ctx: Record<string, any>
): PersistOps {
  const ops: PersistOps = { deletes: [], upserts: [], runtime: [] };
  const persisted = [...new Set([...Object.keys(plan.kinds), 'auditEvents'])] as Collection[];
  for (const kind of persisted) {
    const entries: any[] = ctx[kind];
    const kept = new Set(entries.map((entry) => entry.id));
    for (const row of rows.get(kind) ?? []) if (!kept.has(row.id)) ops.deletes.push({ kind, id: row.id });
    for (const rawEntry of entries) {
      const entry = sanitizeWellFormedJson(rawEntry);
      if (JSON.stringify(entry) === previous.get(`${kind}/${entry.id}`)) continue;
      if (entry.isDemo || entry.dataMode === 'demo') throw new Error('DEMO_DATA_NOT_ALLOWED');
      ops.upserts.push({
        kind,
        id: entry.id,
        workspaceId: kind === 'workspaces' ? entry.id : entry.workspaceId ?? null,
        payload: entry,
        sourceUrlHash: kind === 'products' ? sourceUrlHash(entry.url) : null,
      });
    }
  }
  for (const name of plan.runtime) {
    const value = ctx[name] ?? null;
    // Compared to JSON taken before the call: methods mutate these objects in place (claimJob, updateAd).
    if (JSON.stringify(value) !== (previousRuntime.get(name) ?? 'null')) ops.runtime.push({ key: name, value });
  }
  return ops;
}

/** Storage operations the persistence proxy needs; implemented by Postgres below and by an in-memory fake in tests. */
export interface RecordStore {
  selectRecords(kind: string, filter: Exclude<RowFilter, 'none'>): Promise<LoadedRow[]>;
  selectRuntime(keys: readonly string[]): Promise<Array<{ key: string; value: unknown }>>;
  apply(ops: PersistOps): Promise<void>;
}
export interface PersistenceDriver {
  /** Runs a read; must not wait on writes. */
  read<R>(fn: (store: RecordStore) => Promise<R>): Promise<R>;
  /** Runs a write in one transaction, holding the cross-process write lock when `lock` is true. */
  write<R>(lock: boolean, fn: (store: RecordStore) => Promise<R>): Promise<R>;
}

type Sql = ReturnType<typeof postgres>;
const WRITE_CHUNK = 500;
function chunked<T>(rows: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += WRITE_CHUNK) out.push(rows.slice(i, i + WRITE_CHUNK));
  return out;
}
/** ON CONFLICT cannot touch one row twice in a statement, so keep only the last upsert per (kind,id). */
function lastPerKey(rows: readonly UpsertRow[]): UpsertRow[] {
  const byKey = new Map<string, UpsertRow>();
  for (const row of rows) byKey.set(`${row.kind}\u0000${row.id}`, row);
  return [...byKey.values()];
}
function postgresStore(sql: Sql | postgres.TransactionSql): RecordStore {
  const q = sql as Sql;
  return {
    async selectRecords(kind, filter) {
      const conditions = [q`kind=${kind}`];
      if (filter !== 'all') {
        if (filter.ids) conditions.push(q`id IN ${q(filter.ids)}`);
        if (filter.workspaceIds) conditions.push(q`workspace_id IN ${q(filter.workspaceIds)}`);
        if (filter.productIds) conditions.push(q`payload->>'productId' IN ${q(filter.productIds)}`);
        if (filter.sourceUrlHashes) conditions.push(q`source_url_hash IN ${q(filter.sourceUrlHashes)}`);
        if (filter.states) conditions.push(q`payload->>'state' IN ${q(filter.states)}`);
      }
      const where = conditions.reduce((acc, condition) => q`${acc} AND ${condition}`);
      return (await q`SELECT kind,id,payload FROM crh_records WHERE ${where}`) as unknown as LoadedRow[];
    },
    async selectRuntime(keys) {
      if (!keys.length) return [];
      return (await q`SELECT key,value FROM crh_runtime WHERE key IN ${q(keys as string[])}`) as unknown as Array<{ key: string; value: unknown }>;
    },
    async apply(ops) {
      // One statement per chunk instead of one round trip per row (a store crawl writes thousands of rows).
      for (const chunk of chunked(ops.deletes)) {
        await q`DELETE FROM crh_records r USING unnest(${chunk.map((row) => row.kind)}::text[], ${chunk.map((row) => row.id)}::text[]) AS d(kind,id) WHERE r.kind=d.kind AND r.id=d.id`;
      }
      for (const chunk of chunked(lastPerKey(ops.upserts))) {
        await q`INSERT INTO crh_records(kind,id,workspace_id,payload,source_url_hash)
          SELECT kind,id,workspace_id,payload::jsonb,source_url_hash FROM unnest(
            ${chunk.map((row) => row.kind)}::text[],
            ${chunk.map((row) => row.id)}::text[],
            ${chunk.map((row) => row.workspaceId)}::text[],
            ${chunk.map((row) => JSON.stringify(row.payload))}::text[],
            ${chunk.map((row) => row.sourceUrlHash)}::text[]
          ) AS v(kind,id,workspace_id,payload,source_url_hash)
          ON CONFLICT(kind,id) DO UPDATE SET workspace_id=excluded.workspace_id,payload=excluded.payload,source_url_hash=excluded.source_url_hash,updated_at=now()`;
      }
      for (const { key, value } of ops.runtime) {
        await q`INSERT INTO crh_runtime(key,value) VALUES (${key},${q.json(value as any)}) ON CONFLICT(key) DO UPDATE SET value=excluded.value`;
      }
    },
  };
}
const postgresDriver: PersistenceDriver = {
  read: (fn) => fn(postgresStore(getSql())),
  write: (lock, fn) => getSql().begin(async (tx) => {
    // Serializes compound domain mutations across dashboard and workers, not just one process.
    if (lock) await tx`SELECT pg_advisory_xact_lock(73219002)`;
    return fn(postgresStore(tx));
  }) as Promise<any>,
};

/**
 * Updates one workspace row and appends one audit event directly in SQL
 * (avoids loading/diffing the global auditEvents collection across all workspaces).
 */
export async function updateWorkspaceInPostgres(
  workspaceId: string,
  updates: Record<string, unknown>,
  actor = 'Admin'
) {
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219002)`;
    const [wsRow] = await tx`SELECT id, payload FROM crh_records WHERE kind='workspaces' AND id=${workspaceId}`;
    if (!wsRow) return null;
    const prev = wsRow.payload as Record<string, any>;
    const cleanUpdates = Object.fromEntries(
      Object.entries(updates).filter(([, value]) => value !== undefined)
    );
    const now = new Date().toISOString();
    const next: Record<string, any> = {
      ...prev,
      ...cleanUpdates,
      id: prev.id,
      createdAt: prev.createdAt,
      updatedAt: now,
    };
    if (next.isDemo || next.dataMode === 'demo') throw new Error('DEMO_DATA_NOT_ALLOWED');
    await tx`UPDATE crh_records SET payload=${tx.json(next)}, updated_at=now() WHERE kind='workspaces' AND id=${workspaceId}`;
    const auditId = randomUUID();
    const auditEvent = {
      id: auditId,
      workspaceId,
      userName: actor,
      action: 'UPDATE_WORKSPACE',
      entityType: 'workspace',
      entityId: workspaceId,
      details: `Cập nhật workspace "${prev.name}" → "${next.name}" (${next.targetMarket} · ${next.reportingCurrency})`,
      createdAt: now,
    };
    await tx`INSERT INTO crh_records(kind,id,workspace_id,payload) VALUES ('auditEvents',${auditId},${workspaceId},${tx.json(auditEvent)})`;
    return structuredClone(next);
  });
}

/**
 * Permanently deletes a workspace and all associated Postgres records in one atomic transaction
 * using set-based indexed DELETEs (no N+1 loop, safe for workspaces with tens of thousands of rows).
 */
export async function deleteWorkspaceFromPostgres(workspaceId: string) {
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219002)`;
    await tx`SELECT pg_advisory_xact_lock(73219004)`;
    const [wsRow] = await tx`SELECT id, payload FROM crh_records WHERE kind='workspaces' AND id=${workspaceId}`;
    const emptyCounts = {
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
    if (!wsRow) return { deleted: false, deletedCounts: emptyCounts };

    const countRows = await tx`SELECT kind, count(*)::int AS count FROM crh_records WHERE workspace_id=${workspaceId} AND kind<>'workspaces' GROUP BY kind`;
    const deletedCounts = { ...emptyCounts };
    for (const row of countRows) {
      if (row.kind in deletedCounts) {
        (deletedCounts as Record<string, number>)[row.kind] = Number(row.count) || 0;
      }
    }

    const [historyRow] = await tx`SELECT value FROM crh_runtime WHERE key='adVerificationHistory'`;
    if (historyRow?.value && typeof historyRow.value === 'object' && Object.keys(historyRow.value as Record<string, unknown>).length > 0) {
      const adRows = await tx`SELECT id FROM crh_records WHERE kind='ads' AND workspace_id=${workspaceId}`;
      if (adRows.length > 0) {
        const nextHistory = { ...(historyRow.value as Record<string, any>) };
        let changed = false;
        for (const ad of adRows) {
          if (ad.id in nextHistory) {
            delete nextHistory[ad.id];
            changed = true;
          }
        }
        if (changed) {
          await tx`INSERT INTO crh_runtime(key,value) VALUES ('adVerificationHistory',${tx.json(nextHistory)}) ON CONFLICT(key) DO UPDATE SET value=excluded.value`;
        }
      }
    }

    await tx`DELETE FROM crh_records WHERE workspace_id=${workspaceId}`;
    await tx`DELETE FROM crh_records WHERE kind='workspaces' AND id=${workspaceId}`;
    await tx`DELETE FROM crh_members WHERE workspace_id=${workspaceId}`;
    await tx`DELETE FROM crh_connections WHERE workspace_id=${workspaceId}`;
    await tx`DELETE FROM crh_oauth_states WHERE workspace_id=${workspaceId}`;
    await tx`DELETE FROM crh_company_orders WHERE workspace_id=${workspaceId}`;
    await tx`DELETE FROM crh_runtime WHERE key=${`sync-lock/shopify/${workspaceId}`}`;

    const name = typeof wsRow.payload?.name === 'string' ? wsRow.payload.name : undefined;
    return { deleted: true, name, deletedCounts };
  });
}

/**
 * Lightweight SQL-projected ad-to-product relinker: reads only (id, url, storeId) for products
 * instead of loading full JSONB observation/variant blobs across 12,000+ product workspaces.
 */
export async function relinkWorkspaceAdsInPostgres(
  workspaceId: string,
  actor = 'Auto-Link'
): Promise<{ scannedAds: number; linkedProducts: number; linkedStores: number }> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73219002)`;
    const adRows = (await tx`SELECT id, payload FROM crh_records WHERE kind='ads' AND workspace_id=${workspaceId}`) as unknown as Array<{ id: string; payload: any }>;
    const scannedAds = adRows.length;
    if (!scannedAds) return { scannedAds: 0, linkedProducts: 0, linkedStores: 0 };

    const needsLink = adRows.some((r) => (!r.payload?.productId || !r.payload?.storeId) && r.payload?.landingUrl);
    if (!needsLink) return { scannedAds, linkedProducts: 0, linkedStores: 0 };

    const prodRows = (await tx`SELECT id, payload->>'url' AS url, payload->>'storeId' AS store_id, payload->>'market' AS market FROM crh_records WHERE kind='products' AND workspace_id=${workspaceId} ORDER BY updated_at DESC, id ASC`) as unknown as Array<{ id: string; url: string | null; store_id: string | null; market: string | null }>;
    const storeRows = (await tx`SELECT id, payload->>'domain' AS domain, payload->>'url' AS url, COALESCE((payload->>'isArchived')::boolean, false) AS is_archived FROM crh_records WHERE kind='stores' AND workspace_id=${workspaceId} ORDER BY COALESCE((payload->>'isArchived')::boolean, false) ASC, updated_at DESC, id ASC`) as unknown as Array<{ id: string; domain: string | null; url: string | null; is_archived: boolean }>;

    const productsByKey = new Map<string, Array<{ id: string; storeId: string | null; market: string }>>();
    for (const p of prodRows) {
      const key = canonicalProductUrlKey(p.url);
      if (!key) continue;
      const list = productsByKey.get(key) || [];
      list.push({ id: p.id, storeId: p.store_id, market: (p.market || '').toUpperCase() });
      productsByKey.set(key, list);
    }
    const storeByHost = new Map<string, string>();
    for (const s of storeRows) {
      const host = (s.domain || extractNormalizedHost(s.url) || '').toLowerCase().replace(/^www\./, '');
      if (host && !storeByHost.has(host)) storeByHost.set(host, s.id);
    }

    let linkedProducts = 0;
    let linkedStores = 0;
    const now = new Date().toISOString();
    const updatedAds: Array<{ id: string; payload: any }> = [];

    for (const row of adRows) {
      const ad = row.payload;
      if (!ad?.landingUrl) continue;
      let nextProductId = ad.productId;
      let nextStoreId = ad.storeId;

      if (!nextProductId) {
        const key = canonicalProductUrlKey(ad.landingUrl);
        const candidates = key ? productsByKey.get(key) : undefined;
        const adMarket = String(ad.country || '').toUpperCase();
        const match = candidates?.find((c) => adMarket && c.market === adMarket) || candidates?.[0];
        if (match) {
          nextProductId = match.id;
          if (!nextStoreId && match.storeId) nextStoreId = match.storeId;
        }
      }
      if (!nextStoreId) {
        const host = extractNormalizedHost(ad.landingUrl);
        const storeId = host ? storeByHost.get(host) : undefined;
        if (storeId) nextStoreId = storeId;
      }

      if (nextProductId !== ad.productId || nextStoreId !== ad.storeId) {
        if (nextProductId && !ad.productId) linkedProducts++;
        if (nextStoreId && !ad.storeId) linkedStores++;
        updatedAds.push({
          id: row.id,
          payload: sanitizeWellFormedJson({
            ...ad,
            productId: nextProductId,
            storeId: nextStoreId,
            updatedAt: now,
          }),
        });
      }
    }

    for (const chunk of chunked(updatedAds)) {
      await tx`UPDATE crh_records r SET payload=v.payload::jsonb, updated_at=now()
        FROM unnest(${chunk.map((u) => u.id)}::text[], ${chunk.map((u) => JSON.stringify(u.payload))}::text[]) AS v(id, payload)
        WHERE r.kind='ads' AND r.id=v.id`;
    }

    if (linkedProducts > 0 || linkedStores > 0) {
      const auditId = randomUUID();
      const auditEvent = {
        id: auditId,
        workspaceId,
        userName: actor,
        action: 'RELINK_ADS_PRODUCTS',
        entityType: 'ad',
        details: `Tự động liên kết ${linkedProducts} quảng cáo với sản phẩm và ${linkedStores} với store (trên ${scannedAds} mẫu).`,
        createdAt: now,
      };
      await tx`INSERT INTO crh_records(kind,id,workspace_id,payload) VALUES ('auditEvents',${auditId},${workspaceId},${tx.json(auditEvent)})`;
    }

    return { scannedAds, linkedProducts, linkedStores };
  });
}

/**
 * SQL-level server-side pagination, filtering, and sorting on crh_records (kind='products').
 * Transfers only the requested page (e.g. 48 rows) instead of loading 12,000+ JSONB records.
 */
export async function queryProductsPageInPostgres(
  workspaceId: string,
  query: ProductsPageQuery = {}
): Promise<ProductsPageResult> {
  const sql = getSql();
  const page = Math.max(1, Math.floor(Number(query.page) || 1));
  const limit = Math.min(200, Math.max(1, Math.floor(Number(query.limit) || 48)));
  const conditions = [sql`kind = 'products'`, sql`workspace_id = ${workspaceId}`];

  const numRe = '^-?[0-9]+(\\.[0-9]+)?$';
  const isoRe = '^[0-9]{4}-[0-9]{2}-[0-9]{2}($|(T|[[:space:]])[0-9]{2}:[0-9]{2})';

  if (query.includeDemo === false) {
    conditions.push(sql`COALESCE((payload->>'isDemo')::boolean, false) = false AND COALESCE(payload->>'dataMode', '') <> 'demo'`);
  }
  if (query.excludeAddOns) {
    // Mirrors packages/analysis/src/product-group.ts:isAddOnListing so SQL totals match Client & Overview exactly.
    conditions.push(sql`NOT (
      btrim(COALESCE(payload->>'title', '')) <> '' AND (
        btrim(COALESCE(payload->>'title', '')) ~* '^[[:alpha:][:digit:]&'' ]{0,30}\\yoptions?([[:space:]]*&[[:space:]]*[[:alpha:]]+)?$'
        OR btrim(COALESCE(payload->>'title', '')) ~* '^(sizes?|add[- ]?ons?|upgrade|tip|donation)$'
        OR btrim(COALESCE(payload->>'title', '')) ~* '^[[:alpha:] ]{0,20}(shipping|package|order|route)[[:space:]]+(protection|insurance)$'
        OR (
          btrim(COALESCE(payload->>'title', '')) ~* '\\y(priority|express|rush)[[:space:]]+(shipping|processing)\\y'
          AND btrim(COALESCE(payload->>'title', '')) ~* '\\y(arrives?|in time|extra care)\\y'
        )
        OR (
          btrim(COALESCE(payload->>'title', '')) ~* '\\ygift[[:space:]]?card$'
          AND array_length(regexp_split_to_array(btrim(COALESCE(payload->>'title', '')), '[[:space:]]+'), 1) <= 5
          AND btrim(COALESCE(payload->>'title', '')) !~* '(holder|money|cash)'
        )
        OR btrim(COALESCE(payload->>'category', '')) ~* '^gift[[:space:]]?cards?$'
      )
    )`);
  }
  if (query.storeId) {
    if (query.storeId === 'NONE') {
      conditions.push(sql`NULLIF(payload->>'storeId', '') IS NULL`);
    } else {
      conditions.push(sql`payload->>'storeId' = ${query.storeId}`);
    }
  }
  if (query.excludeStoreIds && query.excludeStoreIds.length > 0) {
    conditions.push(sql`(NULLIF(payload->>'storeId', '') IS NULL OR NOT (payload->>'storeId' = ANY(${query.excludeStoreIds}::text[])))`);
  }
  if (query.market) {
    conditions.push(sql`LOWER(COALESCE(payload->>'market', '')) = ${query.market.toLowerCase()}`);
  }
  if (query.workflowState) {
    conditions.push(sql`payload->>'workflowState' = ${query.workflowState}`);
  }
  if (query.onlyDiscounted) {
    conditions.push(
      sql`COALESCE(payload->>'originalPrice', '') ~ ${numRe} AND COALESCE(payload->>'salePrice', '') ~ ${numRe} AND (payload->>'originalPrice')::numeric > (payload->>'salePrice')::numeric`
    );
  }
  if (query.onlyWithVariants) {
    conditions.push(sql`jsonb_typeof(payload->'variants') = 'array' AND jsonb_array_length(payload->'variants') > 0`);
  }
  if (query.onlyRanked) {
    conditions.push(
      sql`(COALESCE(payload->>'salesRank', '') ~ ${numRe} OR COALESCE(payload->>'trendingRank', '') ~ ${numRe})`
    );
  }
  if (query.onlyShortlist) {
    conditions.push(
      sql`COALESCE(payload->>'workflowState', 'discovered') NOT IN ('discovered', 'reject')`
    );
  }
  if (query.priceMin != null && Number.isFinite(query.priceMin)) {
    conditions.push(sql`COALESCE(payload->>'salePrice', '') ~ ${numRe} AND (payload->>'salePrice')::numeric >= ${query.priceMin}`);
  }
  if (query.priceMax != null && Number.isFinite(query.priceMax)) {
    conditions.push(sql`COALESCE(payload->>'salePrice', '') ~ ${numRe} AND (payload->>'salePrice')::numeric <= ${query.priceMax}`);
  }
  if (query.search && query.search.trim().length > 0) {
    const pattern = `%${query.search.trim().replace(/[%_\\]/g, '\\$&')}%`;
    conditions.push(
      sql`(
        COALESCE(payload->>'title', '') ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(payload->>'brand', '') ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(payload->>'category', '') ILIKE ${pattern} ESCAPE '\\'
        OR COALESCE(payload->>'storeName', '') ILIKE ${pattern} ESCAPE '\\'
      )`
    );
  }

  const where = conditions.reduce((acc, c) => sql`${acc} AND ${c}`);

  let orderBy;
  switch (query.sort) {
    case 'launch_newest':
      orderBy = sql`CASE WHEN COALESCE(payload->>'sourcePublishedAt', '') ~ ${isoRe} THEN (payload->>'sourcePublishedAt')::timestamptz ELSE NULL END DESC NULLS LAST, updated_at DESC, id ASC`;
      break;
    case 'tr_best':
      orderBy = sql`CASE WHEN COALESCE(payload->>'trendingRank', '') ~ ${numRe} THEN (payload->>'trendingRank')::numeric ELSE NULL END ASC NULLS LAST, updated_at DESC, id ASC`;
      break;
    case 'r_best':
      orderBy = sql`CASE WHEN COALESCE(payload->>'salesRank', '') ~ ${numRe} THEN (payload->>'salesRank')::numeric ELSE NULL END ASC NULLS LAST, updated_at DESC, id ASC`;
      break;
    case 'price_asc':
      orderBy = sql`CASE WHEN COALESCE(payload->>'salePrice', '') ~ ${numRe} THEN (payload->>'salePrice')::numeric ELSE NULL END ASC NULLS LAST, id ASC`;
      break;
    case 'price_desc':
      orderBy = sql`CASE WHEN COALESCE(payload->>'salePrice', '') ~ ${numRe} THEN (payload->>'salePrice')::numeric ELSE NULL END DESC NULLS LAST, id ASC`;
      break;
    case 'discount_desc':
      orderBy = sql`CASE WHEN COALESCE(payload->>'originalPrice', '') ~ ${numRe} AND COALESCE(payload->>'salePrice', '') ~ ${numRe} AND (payload->>'originalPrice')::numeric > 0 AND (payload->>'originalPrice')::numeric > (payload->>'salePrice')::numeric THEN 1 - ((payload->>'salePrice')::numeric / (payload->>'originalPrice')::numeric) ELSE 0 END DESC, updated_at DESC, id ASC`;
      break;
    case 'variants_desc':
      orderBy = sql`CASE WHEN jsonb_typeof(payload->'variants') = 'array' THEN jsonb_array_length(payload->'variants') ELSE 0 END DESC, updated_at DESC, id ASC`;
      break;
    case 'title_asc':
      orderBy = sql`LOWER(COALESCE(payload->>'title', '')) ASC, id ASC`;
      break;
    case 'newest':
    default:
      orderBy = sql`updated_at DESC, id ASC`;
      break;
  }

  const [{ total: rawTotal }] = (await sql`SELECT count(*)::int AS total FROM crh_records WHERE ${where}`) as unknown as Array<{ total: number }>;
  const total = Number(rawTotal) || 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const rows =
    total === 0
      ? []
      : ((await sql`SELECT payload FROM crh_records WHERE ${where} ORDER BY ${orderBy} LIMIT ${limit} OFFSET ${offset}`) as unknown as Array<{ payload: any }>);

  return {
    items: rows.map((r) => r.payload),
    page: safePage,
    limit,
    total,
    totalPages,
  };
}

function sanitizeWellFormedJson<T>(val: T): T {
  if (typeof val === 'string') {
    return (val.isWellFormed() ? val : val.toWellFormed().replace(/�/g, '')) as unknown as T;
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeWellFormedJson) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = sanitizeWellFormedJson(v);
    }
    return out as T;
  }
  return val;
}

/** Loads the plan's rows, runs the method on a call-local context, and (for writes) persists only what changed. */
async function runCall(store: RecordStore, target: object, method: Function, name: string, plan: LoadPlan, args: unknown[]) {
  const rows = new Map<string, LoadedRow[]>();
  for (const [kind, scope] of Object.entries(plan.kinds) as Array<[Collection, KindScope]>) {
    const filter = resolveRowFilter(scope, args);
    rows.set(kind, filter === 'none' ? [] : await store.selectRecords(kind, filter));
  }
  const runtime = new Map((await store.selectRuntime(plan.runtime)).map((row) => [row.key, row.value] as const));
  const ctx = createCallContext(target, name, plan, rows, runtime);
  // Reads: rows were freshly decoded for this call only, so no diff and no defensive clone are needed.
  if (plan.read) return method.apply(ctx, args);
  const previous = new Map<string, string>();
  for (const [kind, list] of rows) for (const row of list) previous.set(`${kind}/${row.id}`, JSON.stringify(row.payload));
  const previousRuntime = new Map([...runtime].map(([key, value]) => [key, JSON.stringify(value ?? null)] as const));
  const result = await method.apply(ctx, args);
  await store.apply(diffCallState(plan, rows, previous, previousRuntime, ctx as Record<string, any>));
  return structuredClone(result);
}

/**
 * Reuses domain operations, but stores each entity separately and commits only changed rows.
 * Reads run concurrently; writes are queued per process and locked across processes.
 * Neither ever mutates `object` itself: every call works on its own context.
 */
export function withPostgresPersistence<T extends object>(object: T, driver: PersistenceDriver = postgresDriver): T {
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <R>(run: () => Promise<R>): Promise<R> => {
    const task = tail.then(run);
    tail = task.then(() => undefined, () => undefined);
    return task;
  };
  return new Proxy(object, {
    get(target, key) {
      const method = Reflect.get(target, key);
      if (typeof method !== 'function' || key === 'constructor') return method;
      return (...args: unknown[]) => {
        const name = String(key);
        if (name === 'updateWorkspace') {
          return enqueue(() =>
            updateWorkspaceInPostgres(
              String(args[0] ?? ''),
              (args[1] as Record<string, unknown>) || {},
              typeof args[2] === 'string' ? args[2] : 'Admin'
            )
          );
        }
        if (name === 'deleteWorkspace') return enqueue(() => deleteWorkspaceFromPostgres(String(args[0] ?? '')));
        if (name === 'relinkAdsToProducts' && driver === postgresDriver) {
          return enqueue(() =>
            relinkWorkspaceAdsInPostgres(
              String(args[0] ?? ''),
              typeof args[1] === 'string' ? args[1] : 'Auto-Link'
            )
          );
        }
        if (name === 'getProductsPage' && driver === postgresDriver) {
          return queryProductsPageInPostgres(
            String(args[0] ?? ''),
            (args[1] as ProductsPageQuery) || {}
          );
        }
        const plan = loadPlanFor(name);
        if (plan.read) return driver.read((store) => runCall(store, target, method, name, plan, args));
        return enqueue(() => driver.write(plan.lock !== false, (store) => runCall(store, target, method, name, plan, args)));
      };
    },
  });
}
