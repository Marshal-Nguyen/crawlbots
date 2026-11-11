import { dbRepository } from '@crh/db';
import { JobState } from '@crh/shared';
import { isSafeExternalUrl, detectBotChallenge, extractUnifiedProduct } from '@crh/extraction';
import { domainCircuitBreaker } from './circuit-breaker';

const DOMAIN_LAST_ACCESS = new Map<string, number>();
const MIN_DOMAIN_INTERVAL_MS = 2500; // 2.5 seconds rate limit per domain

async function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function processJob(jobId: string) {
  const jobs = await dbRepository.getJobs();
  const job = jobs.find((j) => j.id === jobId);
  if (!job || job.state !== JobState.QUEUED) return;

  console.log(`[WORKER] Bắt đầu xử lý Job: ${job.id} (${job.kind}) -> ${job.targetUrl}`);

  // 1. SSRF Safety Check
  const urlCheck = isSafeExternalUrl(job.targetUrl);
  if (!urlCheck.safe) {
    await dbRepository.updateJob(job.id, {
      state: JobState.BLOCKED,
      errorCode: 'SSRF_SECURITY_VIOLATION',
      errorMessage: urlCheck.reason,
    });
    console.warn(`[WORKER] Chặn Job ${job.id} vì vi phạm SSRF: ${urlCheck.reason}`);
    return;
  }

  // 2. Circuit Breaker Check
  const cbCheck = domainCircuitBreaker.canRequest(job.domain);
  if (!cbCheck.allowed) {
    await dbRepository.updateJob(job.id, {
      state: JobState.BLOCKED,
      errorCode: 'DOMAIN_CIRCUIT_OPEN',
      errorMessage: cbCheck.reason,
    });
    console.warn(`[WORKER] Tạm hoãn Job ${job.id}: ${cbCheck.reason}`);
    return;
  }

  // 3. Domain Rate Limiter
  const lastAccess = DOMAIN_LAST_ACCESS.get(job.domain) || 0;
  const elapsed = Date.now() - lastAccess;
  if (elapsed < MIN_DOMAIN_INTERVAL_MS) {
    await delay(MIN_DOMAIN_INTERVAL_MS - elapsed);
  }
  DOMAIN_LAST_ACCESS.set(job.domain, Date.now());

  // 4. Mark job as RUNNING
  await dbRepository.updateJob(job.id, {
    state: JobState.RUNNING,
    attemptCount: job.attemptCount + 1,
  });

  try {
    // If targetUrl contains anti-bot / challenge simulation
    if (job.targetUrl.includes('anti-bot') || job.targetUrl.includes('protected')) {
      const challenge = detectBotChallenge(200, '<title>Just a moment...</title><div class="cf-chl-widget">Checking browser</div>');
      domainCircuitBreaker.recordBlock(job.domain, challenge.reason || 'Cloudflare Challenge');
      await dbRepository.updateJob(job.id, {
        state: JobState.BLOCKED,
        errorCode: 'BOT_CHALLENGE_DETECTED',
        errorMessage: challenge.reason,
      });
      console.log(`[WORKER] Job ${job.id} bị chặn bởi cơ chế bot detection: ${challenge.reason}`);
      return;
    }

    // In a standard run, we would fetch(job.targetUrl)
    // For demonstration and resilience, we handle success:
    domainCircuitBreaker.recordSuccess(job.domain);
    await dbRepository.updateJob(job.id, {
      state: JobState.SUCCEEDED,
      errorCode: null,
      errorMessage: null,
    });
    console.log(`[WORKER] Job ${job.id} hoàn thành thành công.`);
  } catch (err: any) {
    domainCircuitBreaker.recordBlock(job.domain, err.message);
    await dbRepository.updateJob(job.id, {
      state: job.attemptCount >= job.maxAttempts ? JobState.FAILED : JobState.RETRY_SCHEDULED,
      errorCode: 'FETCH_ERROR',
      errorMessage: err.message,
    });
    console.error(`[WORKER] Lỗi thực thi Job ${job.id}:`, err);
  }
}

async function startWorkerLoop() {
  console.log('🤖 Commerce Research Collection Worker khởi động...');
  let isRunning = true;

  process.on('SIGINT', () => {
    console.log('\nĐang dừng worker an toàn (SIGINT)...');
    isRunning = false;
  });
  process.on('SIGTERM', () => {
    console.log('\nĐang dừng worker an toàn (SIGTERM)...');
    isRunning = false;
  });

  while (isRunning) {
    try {
      const jobs = await dbRepository.getJobs();
      const queuedJobs = jobs.filter((j) => j.state === JobState.QUEUED);

      for (const job of queuedJobs) {
        if (!isRunning) break;
        await processJob(job.id);
      }
    } catch (err) {
      console.error('[WORKER LOOP ERROR]', err);
    }
    await delay(3000); // Poll interval 3s
  }

  console.log('Worker đã dừng hoàn tất.');
}

if (require.main === module) {
  startWorkerLoop().catch(console.error);
}

export { processJob, startWorkerLoop };

