import { createHash } from 'node:crypto';
import { CommerceResearchRepository } from '../../packages/db/src/repository';
import { withPostgresPersistence, type PersistenceDriver, type RecordStore, type RowFilter } from '../../packages/db/src/postgres';
import { createFixtureRepository } from './repository';

/**
 * The fixture repository behind the real persistence proxy (load plans, call-local contexts, diff/apply),
 * with crh_records simulated in memory. Running the behaviour suites through it (`pnpm test:proxy`) proves
 * every load plan covers what its method touches: a gap throws LOAD_PLAN_VIOLATION instead of passing silently.
 */
export function createProxiedFixtureRepository() {
  const seed = createFixtureRepository() as unknown as Record<string, any[]>;
  const rows = new Map<string, { kind: string; id: string; workspaceId: string | null; payload: any; hash: string | null }>();
  const runtime = new Map<string, unknown>();
  const kinds = ['workspaces', 'niches', 'stores', 'products', 'ads', 'experiments', 'jobs', 'scorecards', 'costScenarios', 'trendSeries', 'auditEvents'];
  for (const kind of kinds) {
    for (const payload of seed[kind] || []) {
      rows.set(`${kind}/${payload.id}`, {
        kind,
        id: payload.id,
        workspaceId: kind === 'workspaces' ? payload.id : payload.workspaceId ?? null,
        // Fixture seeds are marked demo; the proxy refuses to persist demo rows (a production guard), so strip the mark here.
        payload: { ...structuredClone(payload), isDemo: false, dataMode: payload.dataMode === 'demo' ? 'observed' : payload.dataMode },
        hash: kind === 'products' ? createHash('sha256').update(payload.url).digest('hex') : null,
      });
    }
  }
  const matches = (row: { kind: string; id: string; workspaceId: string | null; payload: any; hash: string | null }, kind: string, f: Exclude<RowFilter, 'none'>) =>
    row.kind === kind &&
    (f === 'all' ||
      ((!f.ids || f.ids.includes(row.id)) &&
        (!f.workspaceIds || f.workspaceIds.includes(row.workspaceId as string)) &&
        (!f.productIds || f.productIds.includes(row.payload.productId)) &&
        (!f.sourceUrlHashes || f.sourceUrlHashes.includes(row.hash as string)) &&
        (!f.states || f.states.includes(row.payload.state))));
  const store: RecordStore = {
    async selectRecords(kind, filter) {
      return [...rows.values()].filter((r) => matches(r, kind, filter)).map((r) => ({ kind: r.kind, id: r.id, payload: structuredClone(r.payload) }));
    },
    async selectRuntime(keys) {
      return keys.filter((k) => runtime.has(k)).map((key) => ({ key, value: structuredClone(runtime.get(key)) }));
    },
    async apply(ops) {
      for (const d of ops.deletes) rows.delete(`${d.kind}/${d.id}`);
      for (const u of ops.upserts) rows.set(`${u.kind}/${u.id}`, { kind: u.kind, id: u.id, workspaceId: u.workspaceId, payload: structuredClone(u.payload), hash: u.sourceUrlHash });
      for (const r of ops.runtime) runtime.set(r.key, structuredClone(r.value));
    },
  };
  const driver: PersistenceDriver = { read: (fn) => fn(store), write: (_lock, fn) => fn(store) };
  const target = new CommerceResearchRepository();
  // Users are not persisted in crh_records; they live on the repository itself.
  (target as any).users = (seed as any).users;
  return withPostgresPersistence(target, driver);
}
