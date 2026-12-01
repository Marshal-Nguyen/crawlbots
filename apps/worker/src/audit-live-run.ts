// One authorized sandbox request; never runs as part of the worker loop.
import { dbRepository } from '@crh/db';
import { JobState } from '@crh/shared';
import { processJob } from './index';
import { writeFileSync } from 'node:fs';

async function main() {
  const source = 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html';
  const workspaceId = 'w2222222-2222-2222-2222-222222222222';
  const existing = (await dbRepository.getJobs(workspaceId)).find((j) => j.targetUrl === source && !j.isDemo);
  const job = existing || await dbRepository.createJob({ workspaceId, targetUrl: source, domain: 'books.toscrape.com', kind: 'product_scrape', market: 'GB', state: JobState.QUEUED, priority: 1, attemptCount: 0, maxAttempts: 1, isDemo: false });
  if (!existing) await processJob(job.id);
  const result = (await dbRepository.getJobs(workspaceId)).find((j) => j.id === job.id);
  writeFileSync(process.env.CRH_LIVE_EVIDENCE_PATH || '/tmp/crh-live-result.json', JSON.stringify({ source, testedAt: new Date().toISOString(), marketSelected: 'GB', evidence: 'Public sandbox explicitly welcomes scraping; prices are fictional.', job: result }, null, 2));
  console.log(JSON.stringify({ id: job.id, state: result?.state, errorCode: result?.errorCode }));
}
main().catch(() => { console.error('Live sandbox test failed'); process.exitCode = 1; });
