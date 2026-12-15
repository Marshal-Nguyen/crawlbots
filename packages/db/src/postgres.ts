import postgres from 'postgres';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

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
    for(const [version,filename] of [[1,'0001_runtime.sql'],[2,'0002_company_metrics.sql'],[3,'0003_source_index.sql'],[4,'0004_niches_kind.sql']] as const){
      const rows = await tx`SELECT version FROM crh_migrations WHERE version=${version}`;
      if(!rows.length){await tx.unsafe(await readFile(resolve(__dirname,'../migrations',filename),'utf8'));await tx`INSERT INTO crh_migrations(version) VALUES (${version})`;}
    }
  });
}

const collections = ['workspaces','niches','stores','products','ads','experiments','jobs','scorecards','costScenarios','auditEvents'];
const metadata = ['domainLastAccess','workerHeartbeatAt','adVerificationHistory','collectionAllowedHosts'];
const readCollections:Record<string,string[]> = {
 getWorkspaces:['workspaces'],getWorkspaceById:['workspaces'],getNiches:['niches'],getNicheById:['niches'],getStores:['stores'],getStoreById:['stores'],
 getProducts:['products'],getProductById:['products'],findProductBySource:['products'],
 getAds:['ads'],getAdById:['ads'],findDuplicateAd:['ads'],getScorecards:['scorecards'],getScorecardForProduct:['scorecards'],
 getCostScenarios:['costScenarios'],getCostScenarioForProduct:['costScenarios'],getExperiments:['experiments'],getJobs:['jobs'],getAuditEvents:['auditEvents'],
 getWorkerHealth:[],getAdVerificationHistory:[],getUsers:[],getUserByEmail:[],getCollectionHosts:[],
};

/**
 * Exact collections touched by hot-path mutations so writes never load the entire DB
 * (e.g. heartbeatWorker loads 0 crh_records; recordRankSnapshotsBatch only loads products+auditEvents).
 * Any mutation not listed safely falls back to loading all collections.
 */
const mutationCollections: Record<string, string[]> = {
  heartbeatWorker: [],
  setCollectionHosts: ['auditEvents'],
  updateWorkspace: ['workspaces', 'auditEvents'],
  recordRankSnapshots: ['products', 'auditEvents'],
  recordRankSnapshotsBatch: ['products', 'auditEvents'],
  createProduct: ['workspaces', 'stores', 'products', 'auditEvents'],
  upsertTrendProductsBatch: ['workspaces', 'stores', 'products', 'auditEvents'],
  updateProduct: ['products', 'auditEvents'],
  addProductObservation: ['products', 'auditEvents'],
  createNiche: ['workspaces', 'niches', 'auditEvents'],
  updateNiche: ['niches'],
  deleteNiche: ['niches', 'auditEvents'],
  upsertObservedAd: ['workspaces', 'stores', 'products', 'ads', 'auditEvents'],
  upsertObservedAdsBatch: ['workspaces', 'stores', 'products', 'ads', 'auditEvents'],
  deleteAd: ['ads', 'auditEvents'],
  createJob: ['workspaces', 'jobs', 'auditEvents'],
  createJobsBatch: ['workspaces', 'jobs', 'auditEvents'],
  updateJob: ['jobs', 'auditEvents'],
  claimJob: ['jobs'],
  recoverStalledJobs: ['jobs', 'auditEvents'],
  requeueIncompleteJobs: ['jobs', 'auditEvents'],
  recordStoreCrawl: ['workspaces', 'stores', 'products', 'jobs', 'auditEvents'],
  recordCollectionResult: ['workspaces', 'stores', 'products', 'jobs', 'auditEvents'],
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

/** Reuses domain operations, but stores each entity separately and commits only changed rows. */
function sanitizeWellFormedJson<T>(val: T): T {
  if (typeof val === 'string') {
    return (val.isWellFormed() ? val : val.toWellFormed().replace(/\uFFFD/g, '')) as unknown as T;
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

export function withPostgresPersistence<T extends object>(object: T): T {
  let tail = Promise.resolve();
  return new Proxy(object, {
    get(target, key) {
      const method = Reflect.get(target, key);
      if (typeof method !== 'function' || key === 'constructor') return method;
      return (...args: unknown[]) => {
        const keyName = String(key);
        if (keyName === 'updateWorkspace') {
          const task = tail.then(() =>
            updateWorkspaceInPostgres(
              String(args[0] ?? ''),
              (args[1] as Record<string, unknown>) || {},
              typeof args[2] === 'string' ? args[2] : 'Admin'
            )
          );
          tail = task.then(() => undefined, () => undefined);
          return task;
        }
        if (keyName === 'deleteWorkspace') {
          const task = tail.then(() => deleteWorkspaceFromPostgres(String(args[0] ?? '')));
          tail = task.then(() => undefined, () => undefined);
          return task;
        }
        const task = tail.then(() => getSql().begin(async (tx) => {
          // Serializes compound domain mutations across dashboard and workers, not just one process.
          const readKinds = readCollections[keyName];
          const mutKinds = !readKinds && keyName in mutationCollections ? mutationCollections[keyName] : null;
          if (!readKinds && keyName !== 'heartbeatWorker') await tx`SELECT pg_advisory_xact_lock(73219002)`;
          const scopedMethods=['getNiches','getStores','getProducts','getAds','getScorecards','getCostScenarios','getExperiments','getJobs','getAuditEvents','findProductBySource','findDuplicateAd'];
          const workspace = readKinds && scopedMethods.includes(keyName) && typeof args[0] === 'string' ? args[0] : null;
          const loadedKinds = readKinds ?? mutKinds ?? collections;
          const records = loadedKinds.length === 0
            ? []
            : workspace
              ? await tx`SELECT kind,id,payload FROM crh_records WHERE kind IN ${tx(loadedKinds)} AND workspace_id=${workspace}`
              : await tx`SELECT kind,id,payload FROM crh_records WHERE kind IN ${tx(loadedKinds)}`;
          const needsRuntime = !readKinds || readKinds.length === 0;
          const runtime = needsRuntime ? await tx`SELECT key,value FROM crh_runtime` : [];
          const state = target as Record<string, any>;
          if (loadedKinds.length === 1) {
            const onlyKind = loadedKinds[0];
            for (const kind of collections) {
              state[kind] = kind === onlyKind ? records.map((row) => row.payload) : [];
            }
          } else {
            for (const kind of collections) {
              state[kind] = loadedKinds.includes(kind) ? records.filter((row) => row.kind === kind).map((row) => row.payload) : [];
            }
          }
          if (needsRuntime) {
            for (const name of metadata) state[name] = runtime.find((row) => row.key === name)?.value ?? (name === 'workerHeartbeatAt' ? null : name === 'collectionAllowedHosts' ? [] : {});
          }
          if (readKinds) {
            // Read-only path: rows were freshly decoded from Postgres inside this transaction,
            // so skip expensive diff-map JSON.stringify and redundant deep structuredClone.
            return await method.apply(target, args);
          }
          const previous = new Map(records.map((row) => [`${row.kind}/${row.id}`, JSON.stringify(row.payload)]));
          const result = await method.apply(target, args);
          // Only diff/delete across loadedKinds so untouched collections are never affected.
          const kept = new Set(loadedKinds.flatMap((kind) => state[kind].map((entry: any) => `${kind}/${entry.id}`)));
          for (const row of records) {
            if (!kept.has(`${row.kind}/${row.id}`)) await tx`DELETE FROM crh_records WHERE kind=${row.kind} AND id=${row.id}`;
          }
          for (const kind of loadedKinds) {
            for (const rawEntry of state[kind]) {
              const entry = sanitizeWellFormedJson(rawEntry);
              const encoded = JSON.stringify(entry);
              if (encoded === previous.get(`${kind}/${entry.id}`)) continue;
              if (entry.isDemo || entry.dataMode === 'demo') throw new Error('DEMO_DATA_NOT_ALLOWED');
              const wsId = kind === 'workspaces' ? entry.id : entry.workspaceId ?? null;
              const sourceHash = kind === 'products' ? createHash('sha256').update(entry.url).digest('hex') : null;
              await tx`INSERT INTO crh_records(kind,id,workspace_id,payload,source_url_hash) VALUES (${kind},${entry.id},${wsId},${tx.json(entry)},${sourceHash}) ON CONFLICT(kind,id) DO UPDATE SET workspace_id=excluded.workspace_id,payload=excluded.payload,source_url_hash=excluded.source_url_hash,updated_at=now()`;
            }
          }
          for (const name of metadata) {
            const value = state[name] ?? null;
            if (JSON.stringify(value) !== JSON.stringify(runtime.find((row) => row.key === name)?.value ?? null)) {
              await tx`INSERT INTO crh_runtime(key,value) VALUES (${name},${tx.json(value)}) ON CONFLICT(key) DO UPDATE SET value=excluded.value`;
            }
          }
          return structuredClone(result);
        }));
        tail = task.then(() => undefined, () => undefined);
        return task;
      };
    },
  });
}
