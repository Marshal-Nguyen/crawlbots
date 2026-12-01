import { describe, it, expect } from 'vitest';
import { AdPlatform } from '@crh/shared';
import {
  computeActiveDays,
  extractHookFromCopy,
  normalizeMetaCardCandidates,
  parseStartedRunningDate,
} from '../apps/dashboard/src/lib/ad-library-collector';
import {
  decryptAdToken,
  encryptAdToken,
  parseAdsManagerCsv,
} from '../apps/dashboard/src/lib/ad-platforms';

describe('Ad Intelligence & Campaign Sync Utilities', () => {
  it('parses English, Vietnamese, and ISO ad start dates accurately', () => {
    expect(parseStartedRunningDate('Started running on Oct 12, 2026')?.slice(0, 10)).toBe('2026-10-12');
    expect(parseStartedRunningDate('Bắt đầu chạy từ 5 Thg 11, 2026')?.slice(0, 10)).toBe('2026-11-05');
    expect(parseStartedRunningDate('2026-09-01')?.slice(0, 10)).toBe('2026-09-01');
    expect(parseStartedRunningDate('no date here')).toBeNull();
  });

  it('computes active running days cleanly for winning-ad detection', () => {
    const start = '2026-11-01T00:00:00.000Z';
    const end = '2026-11-21T00:00:00.000Z';
    expect(computeActiveDays(start, end)).toBe(20);
    expect(computeActiveDays(null)).toBeNull();
  });

  it('normalizes and deduplicates Meta Ad Library cards with Library IDs and hooks', () => {
    const cards = normalizeMetaCardCandidates(
      [
        {
          libraryId: 'ID: 9876543210123',
          advertiserName: 'YODY',
          text: 'Mặc áo polo cả ngày nắng nóng vẫn mát lạnh!\nChất liệu Airycool độc quyền giảm 30% hôm nay.',
          cta: 'Mua ngay',
          landingUrl: 'https://yody.vn/product/ao-polo-nam',
          startedText: 'Started running on 2026-10-15',
          isVideo: true,
        },
        // Duplicate Library ID should be ignored
        {
          libraryId: '9876543210123',
          advertiserName: 'YODY',
          text: 'Duplicate',
        },
      ],
      'YODY',
      'VN'
    );

    expect(cards).toHaveLength(1);
    expect(cards[0].externalAdId).toBe('9876543210123');
    expect(cards[0].sourceUrl).toBe('https://www.facebook.com/ads/library/?id=9876543210123');
    expect(cards[0].hookText).toBe('Mặc áo polo cả ngày nắng nóng vẫn mát lạnh!');
    expect(cards[0].format).toBe('video');
    expect(extractHookFromCopy('   \nShort\nĐây là hook 3 giây đầu cực mạnh!')).toBe('Đây là hook 3 giây đầu cực mạnh!');
  });

  it('parses Meta & TikTok Ads Manager CSV exports with CTR and CPC computation', () => {
    const csv = [
      'Campaign Name,Campaign ID,Amount Spent,Impressions,Clicks,Purchases,Purchase Conversion Value',
      '"[TEST] Polo Airycool, VN",12021999999,1500000,50000,1000,25,6250000',
      'Total,,1500000,50000,1000,25,6250000',
    ].join('\n');

    const rows = parseAdsManagerCsv(csv, AdPlatform.META);
    expect(rows).toHaveLength(1);
    expect(rows[0].campaignName).toBe('[TEST] Polo Airycool, VN');
    expect(rows[0].externalCampaignId).toBe('12021999999');
    expect(rows[0].spend).toBe(1500000);
    expect(rows[0].orders).toBe(25);
    expect(rows[0].revenue).toBe(6250000);
    expect(rows[0].ctr).toBe(2);
    expect(rows[0].cpc).toBe(1500);
  });

  it('encrypts and decrypts ad API tokens with AES-256-GCM cleanly', () => {
    const token = 'EAABsbCS1iHgBAtestToken1234567890';
    const encrypted = encryptAdToken(token);
    expect(encrypted).not.toContain(token);
    expect(encrypted.split('.')).toHaveLength(3);
    expect(decryptAdToken(encrypted)).toBe(token);
  });
});
