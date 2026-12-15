import { JobState, type CollectionJob } from '@crh/shared';

/** Job counts over the whole history, computed by /api/jobs; the job list itself is bounded to recent jobs. */
export interface JobTotals {
  total: number;
  byState: Record<string, number>;
  /** Jobs the "retry failed jobs" action would requeue (partial except page-limit, failed, blocked). */
  retryable: number;
}

export const ACTIVE_JOB_STATES: string[] = [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED];
/** Finished jobs the dashboard keeps in memory; every count comes from JobTotals instead. */
export const RECENT_FINISHED_JOBS = 200;

export function summarizeJobTotals(t: JobTotals) {
  const n = (state: string) => t.byState[state] ?? 0;
  const active = ACTIVE_JOB_STATES.reduce((sum, s) => sum + n(s), 0);
  const succeeded = n(JobState.SUCCEEDED);
  const partial = n(JobState.PARTIAL);
  return {
    total: t.total,
    active,
    succeeded,
    partial,
    issues: t.total - active - succeeded - partial,
    blockedOrFailed: n(JobState.BLOCKED) + n(JobState.FAILED),
    retryable: t.retryable,
  };
}

/** Totals for a full in-memory list (before the first poll answers, or in tests). */
export function jobTotalsFromList(jobs: CollectionJob[]): JobTotals {
  const byState: Record<string, number> = {};
  let retryable = 0;
  for (const j of jobs) {
    byState[j.state] = (byState[j.state] ?? 0) + 1;
    const r =
      j.kind !== 'ad_check' && !j.isDemo &&
      (j.state === JobState.PARTIAL ? j.errorCode !== 'PAGE_LIMIT' : j.state === JobState.FAILED || j.state === JobState.BLOCKED);
    if (r) retryable++;
  }
  return { total: jobs.length, byState, retryable };
}
