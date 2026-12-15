import { describe, it, expect } from 'vitest';
import { ResearchWorkflowState } from '@crh/shared';
import { trendSeriesId } from '@crh/db';
import { createFixtureRepository } from './fixtures/repository';

// The team needs to know later who moved a product between stages and why (a "reject" without a
// reason is lost knowledge). The log is server-written so it cannot be edited after the fact.
describe('product decision log', () => {
  it('records who changed the stage, from/to, and the reason', async () => {
    const repo = createFixtureRepository();
    const [p] = await repo.getProducts();
    const updated = await repo.updateProduct(p.id, { workflowState: ResearchWorkflowState.REJECT }, 'Mai Anh', '  Biên lợi nhuận dưới 20% sau ship  ');
    const last = updated!.decisionLog.at(-1)!;
    expect(last).toMatchObject({ by: 'Mai Anh', from: p.workflowState, to: 'reject', reason: 'Biên lợi nhuận dưới 20% sau ship' });
    const audit = await repo.getAuditEvents(p.workspaceId);
    expect(audit[0].details).toContain('lý do: Biên lợi nhuận dưới 20% sau ship');
  });

  it('does not log edits that keep the stage, and keeps earlier entries', async () => {
    const repo = createFixtureRepository();
    const [p] = await repo.getProducts();
    await repo.updateProduct(p.id, { workflowState: ResearchWorkflowState.TESTING }, 'A');
    const after = await repo.updateProduct(p.id, { niche: 'Gifts', workflowState: ResearchWorkflowState.TESTING }, 'B');
    expect(after!.decisionLog).toHaveLength((p.decisionLog?.length || 0) + 1);
    expect(after!.decisionLog.at(-1)!.by).toBe('A');
  });
});

describe('trend series cache', () => {
  it('is shared per keyword + market, ignoring case and spacing', async () => {
    const repo = createFixtureRepository();
    const id = trendSeriesId('Christmas  Ornament', 'us', 'today 5-y');
    expect(id).toBe(trendSeriesId('christmas ornament', 'US', 'today 5-y'));
    expect(id).not.toBe(trendSeriesId('christmas ornament', 'GB', 'today 5-y'));
    await repo.saveTrendSeries({ id, keyword: 'christmas ornament', geo: 'US', range: 'today 5-y', points: [{ date: '2025-12-01', value: 100 }], fetchedAt: '2026-12-01T00:00:00Z', source: 'serpapi_google_trends' });
    expect((await repo.getTrendSeries(id))?.points).toHaveLength(1);
  });
});
