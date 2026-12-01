import { createFixtureRepository } from './fixtures/repository';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CommerceResearchRepository, dbRepository } from '@crh/db';
import { withLocalPersistence } from '../packages/db/src/local-store';
import { ProductSchema, ProfitCalculatorInputSchema, DataMode, JobState, apiErrorMessage } from '@crh/shared';
import { calculateUnitEconomics, calculateThreeScenarios } from '@crh/analysis';
import { parseSimpleCsv, generateCsv } from '@crh/connectors';
import { isSafeExternalUrl } from '@crh/extraction';
import * as transport from '../apps/worker/src/safe-fetch';
import { processJob } from '../apps/worker/src/index';

const workspaceId = 'w1111111-1111-1111-1111-111111111111';
const productInput = (url = 'https://fixture.example/products/item?variant=one#details') => ProductSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({ workspaceId, title: '[TEST DEMO] Product', url, salePrice: 34.99, market: 'US', currency: 'USD', dataMode: DataMode.USER_ENTERED });
const jobInput = (url: string) => ({ workspaceId, targetUrl: url, domain: new URL(url).hostname, market: 'US', kind: 'product_scrape' as const, state: JobState.QUEUED, priority: 1, attemptCount: 0, maxAttempts: 3, isDemo: false });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('F01 durable local mutations', () => {
  it('accepts existing demo references, rejects invalid IDs and preserves variant/source URL', () => {
    expect(productInput().workspaceId).toBe(workspaceId);
    expect(() => ProductSchema.parse({ ...productInput(), workspaceId: 'garbage' })).toThrow();
    expect(productInput().url).toContain('?variant=one#details');
  });
  it('commits product + initial observation, dedupes retries and survives a fresh repository connection', async () => {
    const filename = join(mkdtempSync(join(tmpdir(), 'crh-audit-')), 'test.sqlite');
    const repo = withLocalPersistence(createFixtureRepository(), filename);
    const [one, two] = await Promise.all([repo.createProduct(productInput()), repo.createProduct(productInput())]);
    expect(one.id).toBe(two.id);
    expect(one.observations).toHaveLength(1);
    expect(one.observations[0].collectionMethod).toBe('manual');
    expect(one.observations[0].availability).toBe('unknown');
    const restarted = withLocalPersistence(createFixtureRepository(), filename);
    expect((await restarted.getProductById(one.id))?.url).toBe(one.url);
    expect(await restarted.getProductById(one.id, 'w2222222-2222-2222-2222-222222222222')).toBeNull();
    await expect(repo.createProduct({ ...productInput(), workspaceId: 'missing' })).rejects.toThrow();
    expect(await repo.getProducts('missing')).toEqual([]);
  });
  it('renders structured errors without object coercion', () => {
    expect(apiErrorMessage({ message: 'Invalid field', requestId: 'test-id' })).toContain('test-id');
    expect(apiErrorMessage({ title: { _errors: ['Required'] } })).toBe('title: Required');
    expect(apiErrorMessage({})).not.toContain('[object Object]');
  });
});

describe('F03 contribution vs target', () => {
  const ceramic = { market: 'US', currency: 'USD', sellingPrice: 395, productCostCOGS: 115, inboundFreightPerUnit: 18, warehouseFulfillmentFee: 12.5, outboundShippingCost: 24, packagingCost: 6.5, paymentGatewayFeePercent: 2.9, paymentGatewayFixedFee: .3, expectedRefundRatePercent: 4, expectedCPA: 85, targetContributionMarginPercent: 15 } as any;
  it('normalizes legacy fields before schema defaults so API save matches the UI', () => {
    expect(calculateUnitEconomics(ProfitCalculatorInputSchema.parse(ceramic)).preAdContribution).toBe(191.44);
  });
  it('uses entered CPA for post-ad profit and the matching margin numerator', () => {
    const { base } = calculateThreeScenarios(ceramic);
    expect(base.preAdContribution).toBe(191.44);
    expect(base.postAdAtEnteredCPA).toBe(106.44);
    expect(base.targetContributionProfit).toBe(56.88);
    expect(base.postAdMarginPercent).toBe(28.07);
    expect(base.estimatedProfitPerOrder).toBe(base.postAdAtEnteredCPA);
  });
  it.each(['USD','GBP','EUR','AUD','JPY','KWD'])('respects %s minor units', (currency) => {
    const result = calculateUnitEconomics({ ...ceramic, currency });
    const digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits!;
    expect(result.preAdContribution).toBe(Number(result.preAdContribution.toFixed(digits)));
    expect(result.postAdAtEnteredCPA).toBe(Number(result.postAdAtEnteredCPA!.toFixed(digits)));
  });
  it('extracts included tax once, after refunds, and multiplies per-unit costs only', () => {
    const result = calculateUnitEconomics({ grossProductRevenue: 120, cogsPerUnit: 10, orderQuantity: 2, shippingChargedToCustomer: 10, discounts: 10, expectedRefundRatePercent: 10, taxRatePercent: 20, taxIncludedInGross: true, paymentFeePercent: 0, paymentFeeFixed: 0, expectedCPA: 0 } as any);
    expect(result.netOrderRevenue).toBe(90);
    expect(result.totalCogs).toBe(20);
    expect(result.postAdAtEnteredCPA).toBe(70);
    expect(calculateUnitEconomics({ ...ceramic, expectedCPA: undefined }).postAdAtEnteredCPA).toBeNull();
  });
  it('rejects nonfinite inputs, negative CPA and missing COGS', () => {
    for (const input of [{ ...ceramic, expectedCPA: -1 }, { ...ceramic, sellingPrice: Infinity }, { ...ceramic, productCostCOGS: undefined }]) {
      const output = calculateUnitEconomics(input);
      expect(output.isFeasible).toBe(false);
      expect(Object.values(output).filter((value) => typeof value === 'number').every(Number.isFinite)).toBe(true);
    }
  });
});

describe('F04/F09 CSV integrity', () => {
  it('round trips BOM, Unicode, quoted commas/newlines and escaped quotes', () => {
    const rows = [{ title: 'Gốm, "mẫu"\nDòng hai', url: 'https://fixture.example/?variant=1' }];
    const csv = generateCsv(rows, [{ key: 'title', label: 'title' }, { key: 'url', label: 'url' }]);
    expect(parseSimpleCsv(csv)).toEqual(rows);
  });
  it.each(['title,url\na,b,c', 'title,title\na,b', 'title,url\n"unclosed,x'])('rejects malformed CSV before mutation: %s', (csv) => expect(() => parseSimpleCsv(csv)).toThrow());
  it('caps row counts and neutralizes formulas including leading whitespace', () => {
    expect(() => parseSimpleCsv('title\n' + 'x\n'.repeat(1001))).toThrow();
    const csv = generateCsv([{ title: '  =HYPERLINK("x")' }], [{ key: 'title', label: 'title' }]);
    expect(parseSimpleCsv(csv)[0].title.startsWith("'  =")).toBe(true);
  });
});

describe('F02 collector state and snapshot protection (mock transport)', () => {
  let counter = 0;
  async function run(response: { status: number; html: string; retryAfter?: string }) {
    vi.stubEnv('CRH_COLLECTION_ENABLED', 'true');
    vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', `fixture${counter + 1}.example`);
    vi.stubEnv('CRH_DOMAIN_GAP_MS', '0');
    vi.spyOn(transport, 'safeFetch').mockResolvedValue({ ...response, url: 'https://fixture.example/item' });
    const job = await dbRepository.createJob(jobInput(`https://fixture${++counter}.example/product`));
    await processJob(job.id);
    return (await dbRepository.getJobs()).find((j) => j.id === job.id)!;
  }
  it('saves parsed output once; rerunning a terminal job cannot duplicate snapshots', async () => {
    const job = await run({ status: 200, html: '<script type="application/ld+json">{"@type":"Product","name":"Fixture Product","offers":{"price":"19.50","priceCurrency":"USD"}}</script>' });
    expect(job.state).toBe(JobState.SUCCEEDED);
    const before = await dbRepository.findProductBySource(workspaceId, job.targetUrl, 'US', 'USD');
    await processJob(job.id);
    expect((await dbRepository.getProductById(before!.id))?.observations).toHaveLength(1);
    expect(before?.observations[0].collectionMethod).toBe('connector');
  });
  it.each([{ status: 403, html: '' }, { status: 200, html: '<title>Just a moment...</title><div class="cf-chl-widget"></div>' }])('stops blocked/challenge pages without changing existing products', async (response) => {
    const before = await dbRepository.getProducts(workspaceId);
    const job = await run(response);
    expect(job.state).toBe(JobState.BLOCKED);
    expect(await dbRepository.getProducts(workspaceId)).toEqual(before);
  });
  it('honors Retry-After without immediately reclaiming the job', async () => {
    const job = await run({ status: 429, html: '', retryAfter: '120' });
    expect(job.state).toBe(JobState.RETRY_SCHEDULED);
    expect(Date.parse(job.runAfter!) - Date.now()).toBeGreaterThan(119000);
    expect(await dbRepository.claimJob(job.id)).toBeNull();
  });
  it('keeps incomplete extraction partial instead of inventing currency/price', async () => {
    expect((await run({ status: 200, html: '<title>Product without price</title>' })).state).toBe(JobState.PARTIAL);
  });
  it('atomically claims an enqueued job once and dedupes active jobs', async () => {
    const repo = createFixtureRepository();
    const [one,two] = await Promise.all([repo.createJob(jobInput('https://fixture.example/a')), repo.createJob(jobInput('https://fixture.example/a'))]);
    expect(one.id).toBe(two.id);
    const [a,b] = await Promise.all([repo.claimJob(one.id), repo.claimJob(one.id)]);
    expect([a,b].filter(Boolean)).toHaveLength(1);
  });
  it.each(['http://[::ffff:6440:1]', 'http://[ff02::1]', 'http://224.0.0.1', 'http://198.18.0.1'])('blocks reserved or mapped private address %s', (url) => expect(isSafeExternalUrl(url).safe).toBe(false));
});
