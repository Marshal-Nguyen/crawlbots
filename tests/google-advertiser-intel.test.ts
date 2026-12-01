import { describe, expect, it } from 'vitest';
import {
  buildAdvertiserFallbackInsights,
  formatApproxCount,
  normalizeAdvertiserQuery,
  parseAdvertiserInfoPayload,
  parseSearchCreativesPayload,
} from '../apps/dashboard/src/lib/google-advertiser-intel';

describe('Google Ads Transparency Advertiser Intel', () => {
  it('normalizes domain, full URL, transparency URL, and advertiser ID', () => {
    expect(normalizeAdvertiserQuery('https://www.pawsionate.com/products/dog-mug')).toEqual({
      kind: 'domain',
      value: 'pawsionate.com',
    });
    expect(normalizeAdvertiserQuery('https://adstransparency.google.com/?region=US&domain=wrappiness.co')).toEqual({
      kind: 'domain',
      value: 'wrappiness.co',
    });
    expect(
      normalizeAdvertiserQuery(
        'https://adstransparency.google.com/advertiser/AR02494327485789896705/creative/CR09287453816494489601'
      )
    ).toEqual({
      kind: 'advertiser_id',
      value: 'AR02494327485789896705',
    });
    expect(normalizeAdvertiserQuery('ar02494327485789896705')).toEqual({
      kind: 'advertiser_id',
      value: 'AR02494327485789896705',
    });
  });

  it('parses GetAdvertiserById RPC payload cleanly', () => {
    const parsed = parseAdvertiserInfoPayload({
      '1': {
        '1': 'AR02494327485789896705',
        '2': 'HB COMMERCE LLC',
        '3': 'US',
        '9': { '1': 'HB COMMERCE LLC', '4': 1 },
      },
    });
    expect(parsed).toEqual({
      id: 'AR02494327485789896705',
      name: 'HB COMMERCE LLC',
      legalName: 'HB COMMERCE LLC',
      country: 'US',
      verified: true,
    });
  });

  it('parses SearchCreatives RPC payload into creatives, counts, active days, and advertisers', () => {
    const payload = {
      '1': [
        {
          '1': 'AR02494327485789896705',
          '2': 'CR04180420251927707649',
          '3': { '3': { '2': '<img src="https://tpc.googlesyndication.com/archive/simgad/1993914602137933650">' } },
          '4': 2,
          '6': { '1': '1778559452' },
          '7': { '1': '1796026203' },
          '12': 'HB COMMERCE LLC',
          '14': 'pawsionate.com',
        },
        {
          '1': 'AR02494327485789896705',
          '2': 'CR02041631267002253313',
          '3': {},
          '4': 3,
          '6': { '1': '1795500000' },
          '7': { '1': '1796025512' },
          '12': 'HB COMMERCE LLC',
        },
      ],
      '4': '500',
      '5': '600',
    };

    const res = parseSearchCreativesPayload(payload, { region: 'US' });
    expect(res.minCount).toBe(500);
    expect(res.maxCount).toBe(600);
    expect(res.displayCount).toBe('~600');
    expect(res.discoveredAdvertisers).toEqual([
      { id: 'AR02494327485789896705', name: 'HB COMMERCE LLC', domain: 'pawsionate.com', sampleCount: 2 },
    ]);
    expect(res.creatives).toHaveLength(2);
    expect(res.creatives[0]).toMatchObject({
      creativeId: 'CR04180420251927707649',
      format: 'IMAGE',
      isEvergreen: true,
      previewImageUrl: 'https://tpc.googlesyndication.com/archive/simgad/1993914602137933650',
      domain: 'pawsionate.com',
    });
    expect(res.creatives[0]!.runningDays).toBeGreaterThan(150);
    expect(res.creatives[1]).toMatchObject({
      creativeId: 'CR02041631267002253313',
      format: 'VIDEO',
      isEvergreen: false,
    });
  });

  it('formats approximate ad counts cleanly and generates fallback insights without LLM', () => {
    expect(formatApproxCount(6000)).toBe('~6K');
    expect(formatApproxCount(1500)).toBe('~1.5K');
    expect(formatApproxCount(54, 54)).toBe('54');
    expect(formatApproxCount(0)).toBe('0');

    const fallback = buildAdvertiserFallbackInsights({
      query: 'pawsionate.com',
      primaryCountry: 'US',
      advertiserName: 'HB COMMERCE LLC',
      legalName: 'HB COMMERCE LLC',
      basedInCountry: 'US',
      totals: {
        globalAllTimeCount: 8000,
        globalAllTimeDisplay: '~8K',
        primaryRegionAllTimeCount: 6000,
        primaryRegionAllTimeDisplay: '~6K',
        primaryRegionLast7DaysCount: 600,
        primaryRegionLast7DaysDisplay: '~600',
        activeRatioPercent: 10,
      },
      formatBreakdownLast7Days: [
        { format: 'IMAGE', label: 'Hình ảnh / Shopping & PMax', count: 400, displayCount: '~400', sharePercent: 61 },
        { format: 'VIDEO', label: 'Video (YouTube / Demand Gen)', count: 200, displayCount: '~200', sharePercent: 31 },
        { format: 'TEXT', label: 'Văn bản (Google Search)', count: 54, displayCount: '54', sharePercent: 8 },
      ],
      regionalFootprint: [
        {
          regionCode: 'US',
          regionLabel: 'Hoa Kỳ (US)',
          allTimeCount: 6000,
          allTimeDisplay: '~6K',
          last7DaysCount: 600,
          last7DaysDisplay: '~600',
          shareOfGlobalPercent: 75,
        },
      ],
      hotCreativesLast7Days: [],
      evergreenHighlights: [],
    });

    expect(fallback.provider).toBe('heuristic');
    expect(fallback.summary).toContain('HB COMMERCE LLC');
    expect(fallback.detectedBrands[0]?.domain).toBe('pawsionate.com');
    expect(fallback.actionableTakeaways.length).toBeGreaterThanOrEqual(3);
  });
});
