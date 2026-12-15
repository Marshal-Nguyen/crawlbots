import { describe, it, expect, vi, afterEach } from 'vitest';
import { dbRepository } from '@crh/db';

vi.mock('../apps/dashboard/src/lib/auth', () => ({
  withApi: (handler: (req: Request) => Promise<Response>) => handler,
  preflight: () => new Response(null, { status: 204 }),
}));

const { GET } = await import('../apps/dashboard/src/app/api/jobs/route');

const job = (id: string, state: string, updatedAt: string) => ({
  id, state, updatedAt, createdAt: '2026-01-01T00:00:00.000Z', workspaceId: 'ws', kind: 'product_scrape', market: 'US', targetUrl: 'https://x.example.com', attemptCount: 0, maxAttempts: 3,
});
const jobs = [
  job('old-done', 'succeeded', '2026-01-01T00:00:00.000Z'),
  job('queued', 'queued', '2026-01-02T00:00:00.000Z'),
  job('new-done', 'succeeded', '2026-01-05T00:00:00.000Z'),
  job('failed', 'failed', '2026-01-04T00:00:00.000Z'),
  job('running', 'running', '2026-01-01T00:00:00.000Z'),
];

async function call(query: string) {
  vi.spyOn(dbRepository, 'getJobs').mockResolvedValue(jobs as any);
  vi.spyOn(dbRepository, 'getWorkerHealth').mockResolvedValue({ online: true, lastSeenAt: null });
  const res = await GET(new Request(`http://localhost/api/jobs?workspaceId=ws${query}`));
  return res.json();
}

describe('GET /api/jobs', () => {
  afterEach(() => vi.restoreAllMocks());

  // Exports and tools still read the whole list; the dashboard polls with recentFinished and reads counts from totals.
  it('keeps returning the full history by default', async () => {
    const body = await call('');
    expect(body.data.map((j: any) => j.id)).toEqual(jobs.map((j) => j.id));
    // retryable = what "retry failed jobs" would requeue: the one failed job.
    expect(body.totals).toEqual({ total: 5, byState: { succeeded: 2, queued: 1, failed: 1, running: 1 }, retryable: 1 });
    expect(body.worker).toEqual({ online: true, lastSeenAt: null });
  });

  it('with recentFinished=N never drops an active job, keeps the N newest finished ones, and totals still count everything', async () => {
    const body = await call('&recentFinished=1');
    expect(body.data.map((j: any) => j.id)).toEqual(['queued', 'running', 'new-done']);
    expect(body.totals.total).toBe(5);
    expect(body.totals.byState.succeeded).toBe(2);
  });

  it('ignores an invalid recentFinished instead of truncating', async () => {
    const body = await call('&recentFinished=abc');
    expect(body.data).toHaveLength(5);
  });
});
