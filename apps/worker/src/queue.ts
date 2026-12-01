import { Queue, Worker } from 'bullmq';
import { dbRepository, getSql } from '@crh/db';
import { JobState } from '@crh/shared';

export function redisConnection() {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL_REQUIRED');
  const url = new URL(process.env.REDIS_URL);
  if (!['redis:', 'rediss:'].includes(url.protocol)) throw new Error('INVALID_REDIS_URL');
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    username: url.username ? decodeURIComponent(url.username) : undefined,
    password: url.password ? decodeURIComponent(url.password) : undefined,
    db: Number(url.pathname.slice(1) || 0),
    tls: url.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

export async function startQueue(
  processJob: (id: string) => Promise<void>,
  scheduleRecrawls?: () => Promise<number>
) {
  const connection = redisConnection();
  const queue = new Queue('crh-collection', { connection });
  const worker = new Worker('crh-collection', async (job) => processJob(job.data.id), {
    connection,
    concurrency: Number(process.env.CRH_WORKER_CONCURRENCY ?? 5),
    lockDuration: 180000,
    maxStalledCount: 2,
  });
  worker.on('error', () => console.error('[QUEUE] Worker connection error.'));
  queue.on('error', () => console.error('[QUEUE] Queue connection error.'));
  let running = true;
  let lastScheduleAt = 0;
  let lastRecoverAt = 0;
  const shutdown = () => {
    running = false;
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  await worker.waitUntilReady();
  try {
    while (running) {
      try {
        const counts = await queue.getJobCounts('waiting', 'active', 'delayed');
        await dbRepository.heartbeatWorker();
        if (Date.now() - lastRecoverAt > 30 * 1000) {
          lastRecoverAt = Date.now();
          await dbRepository.recoverStalledJobs();
        }
        if (scheduleRecrawls && Date.now() - lastScheduleAt > 10 * 60 * 1000) {
          lastScheduleAt = Date.now();
          await scheduleRecrawls().catch(() =>
            console.error('[QUEUE] Scheduled re-crawl failed; will retry.')
          );
        }
        if (process.env.CRH_COLLECTION_ENABLED === 'true') {
          const inFlight = (counts.waiting || 0) + (counts.active || 0);
          // Dispatch in bounded batches so 5,000+ queued jobs never flood Redis on every tick
          if (inFlight < 60) {
            const jobs = await dbRepository.getJobs();
            const now = Date.now();
            const ready = jobs.filter(
              (job) =>
                !job.isDemo &&
                [JobState.QUEUED, JobState.RETRY_SCHEDULED].includes(job.state as any) &&
                (!job.runAfter || Date.parse(job.runAfter) <= now)
            );
            // Prioritize store_check jobs first so sitemap discovery completes immediately
            ready.sort((a, b) => (a.priority ?? 2) - (b.priority ?? 2));
            const batchSize = Math.max(10, 80 - inFlight);
            for (const job of ready.slice(0, batchSize)) {
              if (!running) break;
              await queue.add(
                'collect',
                { id: job.id },
                {
                  jobId: `${job.id}-${job.attemptCount}-${Math.floor(now / 1000)}`,
                  removeOnComplete: true,
                  removeOnFail: 100,
                }
              );
            }
          }
        }
      } catch {
        console.error('[QUEUE] Outbox relay unavailable; database jobs retained.');
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } finally {
    await worker.close();
    await queue.close();
    await getSql().end();
  }
}

export async function canRequestDomain(domain: string) {
  const [row] = await getSql()`SELECT value FROM crh_runtime WHERE key=${`breaker/${domain}`}`;
  return !row || Number(row.value.openUntil || 0) <= Date.now();
}

export async function recordDomainResult(domain: string, success: boolean) {
  await getSql().begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtext(${`breaker/${domain}`}))`;
    const [row] = await tx`SELECT value FROM crh_runtime WHERE key=${`breaker/${domain}`}`;
    const failures = success ? 0 : Number(row?.value.failures || 0) + 1;
    const value = {
      failures,
      openUntil: failures >= 2 ? Date.now() + 30 * 60 * 1000 : 0,
      lastAttemptAt: new Date().toISOString(),
    };
    await tx`INSERT INTO crh_runtime(key,value) VALUES (${`breaker/${domain}`},${tx.json(value)}) ON CONFLICT(key) DO UPDATE SET value=excluded.value`;
  });
}
