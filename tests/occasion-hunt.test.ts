import { describe, it, expect } from 'vitest';
import { computeProductFacets, upcomingOccasions, buildWeeklySignals } from '@crh/analysis';
import { buildOccasionHuntPrefill } from '../apps/dashboard/src/lib/occasion-hunt';
import { buildWeeklyDigest } from '../apps/dashboard/src/lib/weekly-digest';
import type { NicheDefinition, Workspace } from '@crh/shared';

describe('Product.occasions attribution in computeProductFacets', () => {
  it('merges explicit hunted occasions with text-detected occasions and ignores invalid IDs', () => {
    const f = computeProductFacets({
      title: 'Minimalist Ceramic Coffee Mug',
      category: 'Drinkware',
      occasions: ['mothers_day', 'valentine', 'not_a_real_occasion'],
    });
    expect(f.occasions).toEqual(expect.arrayContaining(['mothers_day', 'valentine']));
    expect(f.occasions).not.toContain('not_a_real_occasion');
  });

  it('deduplicates explicit occasions that also match title/tags', () => {
    const f = computeProductFacets({
      title: 'Personalized Valentine Gift Mug',
      category: 'Gifts',
      occasions: ['valentine', 'valentine'],
    });
    expect(f.occasions.filter((o) => o === 'valentine')).toHaveLength(1);
  });

  it('does not scan raw product description (prevents Shopify footer spam)', () => {
    const f = computeProductFacets({
      title: 'Minimalist Titanium Wallet',
      category: 'Accessories',
      // @ts-expect-error verify runtime ignores description even if passed on full Product
      description: 'Great for Christmas, Valentine, Halloween, Birthday and Graduation!',
    });
    expect(f.occasions).toEqual([]);
  });
});

describe('International & EU occasion calendars', () => {
  const at = (d: string) => Date.parse(`${d}T12:00:00Z`);

  it('resolves EU country-specific Mother’s Day and Father’s Day dates accurately', () => {
    const es = upcomingOccasions('ES', at('2027-01-05'), 20);
    expect(es.find((o) => o.id === 'fathers_day')?.date).toBe('2027-03-19');
    expect(es.find((o) => o.id === 'mothers_day')?.date).toBe('2027-05-02');

    const itCal = upcomingOccasions('IT', at('2027-01-05'), 20);
    expect(itCal.find((o) => o.id === 'fathers_day')?.date).toBe('2027-03-19');
    expect(itCal.find((o) => o.id === 'mothers_day')?.date).toBe('2027-05-09');

    const pl = upcomingOccasions('PL', at('2027-01-05'), 20);
    expect(pl.find((o) => o.id === 'mothers_day')?.date).toBe('2027-05-26');
    expect(pl.find((o) => o.id === 'fathers_day')?.date).toBe('2027-06-23');

    const se = upcomingOccasions('SE', at('2027-01-05'), 20);
    expect(se.find((o) => o.id === 'mothers_day')?.date).toBe('2027-05-30');
    expect(se.find((o) => o.id === 'fathers_day')?.date).toBe('2027-11-14');

    const atCal = upcomingOccasions('AT', at('2027-01-05'), 20);
    expect(atCal.find((o) => o.id === 'fathers_day')?.date).toBe('2027-06-13');

    const be = upcomingOccasions('BE', at('2027-01-05'), 20);
    expect(be.find((o) => o.id === 'fathers_day')?.date).toBe('2027-06-13');

    const ie = upcomingOccasions('IE', at('2027-01-05'), 20);
    expect(ie.find((o) => o.id === 'st_patricks')?.date).toBe('2027-03-17');
    expect(ie.find((o) => o.id === 'mothers_day')?.date).toBe('2027-03-07');
  });

  it('supports EU generic market without falling back to US-only holidays like July 4th', () => {
    const eu = upcomingOccasions('EU', at('2027-01-05'), 20);
    expect(eu.find((o) => o.id === 'july_4th')).toBeUndefined();
    expect(eu.find((o) => o.id === 'thanksgiving')).toBeUndefined();
    expect(eu.find((o) => o.id === 'valentine')?.date).toBe('2027-02-14');
    expect(eu.find((o) => o.id === 'christmas')?.date).toBe('2027-12-25');
  });
});

describe('buildOccasionHuntPrefill', () => {
  const baseWs = (overrides: Partial<Workspace> = {}): Workspace => ({
    id: 'ws-1',
    name: 'Test Workspace',
    industry: 'General E-commerce',
    targetMarket: 'US',
    reportingCurrency: 'USD',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  });

  it('defaults saveAsNiche=false, normalizes UK to GB for SUPPORTED_MARKETS, and strips generic General E-commerce industry', () => {
    const prefill = buildOccasionHuntPrefill('valentine', baseWs({ targetMarket: 'UK' }), []);
    expect(prefill.occasionId).toBe('valentine');
    expect(prefill.market).toBe('GB');
    expect(prefill.saveAsNiche).toBe(false);
    expect(prefill.productNiche).toBeUndefined();
    expect(prefill.keywords[0]).toBe('valentine gift');
    expect(prefill.keywords[0]!.split(/\s+/).length).toBeLessThanOrEqual(4);
    expect(prefill.keywords.join(' ').toLowerCase()).not.toContain('general');
  });

  it('uses single custom niche to focus the primary query (<= 4 words) and stamps productNiche', () => {
    const niche: NicheDefinition = {
      id: 'n-1',
      workspaceId: 'ws-1',
      name: 'Gift for Husband',
      keywords: ['gift for husband', 'personalized husband mug'],
      targetMarkets: ['US'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const prefill = buildOccasionHuntPrefill('valentine', baseWs({ name: 'gift for husband' }), [niche]);
    expect(prefill.saveAsNiche).toBe(false);
    expect(prefill.productNiche).toBe('Gift for Husband');
    expect(prefill.keywords[0]!.split(/\s+/).length).toBeLessThanOrEqual(4);
    expect(prefill.keywords[0]!.toLowerCase()).toContain('valentine');
    expect(prefill.keywords[0]!.toLowerCase()).toContain('husband');
  });

  it('translates Vietnamese preset industries to concise English terms for international hunting', () => {
    const prefill = buildOccasionHuntPrefill(
      'mothers_day',
      baseWs({ industry: 'Mỹ phẩm & Làm đẹp', targetMarket: 'AU' }),
      []
    );
    expect(prefill.market).toBe('AU');
    expect(prefill.keywords[0]!.toLowerCase()).toContain('skincare');
    expect(prefill.keywords[0]!.split(/\s+/).length).toBeLessThanOrEqual(4);
  });

  it('does not stamp productNiche in multi-niche workspaces', () => {
    const niches: NicheDefinition[] = [
      { id: 'n-1', workspaceId: 'ws-1', name: 'Pet', keywords: ['dog mug'], targetMarkets: ['US'], createdAt: '', updatedAt: '' },
      { id: 'n-2', workspaceId: 'ws-1', name: 'Golf', keywords: ['golf gift'], targetMarkets: ['US'], createdAt: '', updatedAt: '' },
    ];
    const prefill = buildOccasionHuntPrefill('christmas', baseWs({ name: 'Multi-Niche' }), niches);
    expect(prefill.productNiche).toBeUndefined();
    expect(prefill.keywords[0]).toBe('christmas gift');
  });
});

describe('buildWeeklyDigest occasion countdown formatting', () => {
  it('renders "hôm nay" and "vừa qua" cleanly when daysLeft <= 0', () => {
    const text = buildWeeklyDigest({
      workspaceName: 'US POD',
      weekly: buildWeeklySignals([], [], { now: Date.parse('2026-12-25T12:00:00Z') }),
      priceChanges: [],
      occasions: [
        {
          id: 'christmas',
          label: 'Christmas',
          date: '2026-12-25',
          daysLeft: 0,
          phase: 'peak_window',
          milestones: { research: '2026-10-16', designLock: '2026-11-13', adsLive: '2026-11-27' },
          total: 5,
          ranked: 2,
          shortlisted: 1,
        },
        {
          id: 'hanukkah',
          label: 'Hanukkah',
          date: '2026-12-24',
          daysLeft: -1,
          phase: 'peak_window',
          milestones: { research: '2026-10-15', designLock: '2026-11-12', adsLive: '2026-11-26' },
          total: 1,
          ranked: 0,
          shortlisted: 0,
        },
      ],
    });
    expect(text).toContain('hôm nay');
    expect(text).toContain('vừa qua');
    expect(text).not.toContain('-1 ngày');
    expect(text).not.toContain('0 ngày');
  });
});
