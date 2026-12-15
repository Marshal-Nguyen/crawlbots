import { AdPlatform, CreativeFormat, DataMode, ObservationStatus } from '@crh/shared';
import { generateGoogleTransparencyUrl, generateMetaAdLibraryUrl } from '@crh/connectors';
import { isSafeExternalUrl } from '@crh/extraction';

export interface DiscoveredAdCandidate {
  externalAdId?: string;
  platform: AdPlatform;
  advertiserName: string;
  format: CreativeFormat;
  headline: string;
  adCopy: string;
  hookText: string;
  cta: string;
  landingUrl?: string;
  sourceUrl: string;
  creativeMediaUrl?: string;
  country: string;
  status: ObservationStatus;
  sourceReportedStartAt?: string | null;
  activeDays?: number | null;
}

export interface AdDiscoveryResult {
  source:
    | 'meta_graph_api'
    | 'apify_meta_library'
    | 'playwright_meta_library'
    | 'playwright_google_transparency'
    | 'manual_fallback';
  blocked: boolean;
  fallbackUrl: string;
  message: string;
  candidates: DiscoveredAdCandidate[];
}

export function extractHookFromCopy(copy: string, fallbackHeadline = ''): string {
  const cleaned = (copy || '')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 6);
  const first = cleaned[0] || fallbackHeadline.trim();
  if (!first) return '';
  return first.length > 160 ? `${first.slice(0, 157)}...` : first;
}

export function computeActiveDays(startIso?: string | null, endIso?: string | null): number | null {
  if (!startIso) return null;
  const start = Date.parse(startIso);
  if (!Number.isFinite(start)) return null;
  const end = endIso ? Date.parse(endIso) : Date.now();
  if (!Number.isFinite(end) || end < start) return 0;
  return Math.max(0, Math.floor((end - start) / 86400000));
}

export function parseStartedRunningDate(text: string): string | null {
  if (!text) return null;
  // Matches: "Started running on Oct 12, 2026" | "Started running on 12 Oct 2026" | "Bắt đầu chạy từ 12 Thg 10, 2026" | "2026-10-12"
  const isoMatch = text.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    const ts = Date.parse(isoMatch[1]);
    return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
  }
  const enMatch = text.match(/Started running on\s+([A-Za-z]{3,9}\s+\d{1,2},?\s+20\d{2}|\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2})/i);
  if (enMatch) {
    const ts = Date.parse(`${enMatch[1]} UTC`);
    return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
  }
  const viMatch = text.match(/(?:Bắt đầu chạy từ|Chạy từ)\s+(\d{1,2})\s*(?:thg|tháng)\s*(\d{1,2}),?\s*(20\d{2})/i);
  if (viMatch) {
    const d = new Date(Date.UTC(Number(viMatch[3]), Number(viMatch[2]) - 1, Number(viMatch[1])));
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  }
  return null;
}

const META_CHROME_LINE_PATTERN =
  /^(Library ID|ID thư viện|Started running|Bắt đầu chạy|Platforms|Nền tảng|See ad details|See summary details|Xem chi tiết|Active|Inactive|Đang hoạt động|Sponsored|Được tài trợ|About this ad|Search by keyword|Filters|Sort by|Ad Library|Disclaimer|Total active time|Categories|All ads|\d+\s+ads?\s+use\s+this|\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2}\s*[-–]\s*\d{1,2}\s+[A-Za-z]{3,9}\s+20\d{2})$/i;

export function cleanAdTextLine(raw?: string | null): string {
  return (raw || '')
    .replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isMetaChromeOrNoise(line: string): boolean {
  const cleaned = cleanAdTextLine(line);
  if (!cleaned || cleaned.length < 2) return true;
  if (META_CHROME_LINE_PATTERN.test(cleaned)) return true;
  if (/^Search by keyword or advertiser/i.test(cleaned)) return true;
  return false;
}

/**
 * Pure parser for extracted Meta Ad Library card payloads (unit-testable without browser).
 */
export function normalizeMetaCardCandidates(
  rawCards: Array<{
    libraryId?: string;
    advertiserName?: string;
    text?: string;
    headline?: string;
    cta?: string;
    landingUrl?: string;
    imageUrl?: string;
    startedText?: string;
    isVideo?: boolean;
  }>,
  query: string,
  country: string
): DiscoveredAdCandidate[] {
  const seen = new Set<string>();
  const out: DiscoveredAdCandidate[] = [];
  for (const card of rawCards) {
    const libId = card.libraryId?.replace(/\D/g, '') || undefined;
    const rawAdv = cleanAdTextLine(card.advertiserName);
    const advertiserClean = !isMetaChromeOrNoise(rawAdv) ? rawAdv : '';
    const cleanedLines = (card.text || '')
      .split('\n')
      .map((l) => cleanAdTextLine(l))
      .filter((l) => l.length >= 4 && !isMetaChromeOrNoise(l));
    const adCopy = cleanedLines.join('\n').slice(0, 2000);
    const rawHeadline = cleanAdTextLine(card.headline);
    const headlineCandidate = !isMetaChromeOrNoise(rawHeadline) ? rawHeadline : '';
    const headline = (headlineCandidate || extractHookFromCopy(adCopy, advertiserClean || query)).trim().slice(0, 180);
    const landingUrl = card.landingUrl && /^https?:\/\//i.test(card.landingUrl) ? card.landingUrl : undefined;

    // Drop completely hollow cards (zero-width advertiser + no real copy + no landing URL)
    if (!advertiserClean && !adCopy && !landingUrl) continue;

    const key = libId || `${advertiserClean}::${adCopy.slice(0, 80)}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);

    const startIso = parseStartedRunningDate(card.startedText || card.text || '');
    const sourceUrl = libId
      ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(libId)}`
      : generateMetaAdLibraryUrl(query, country);

    const fallbackAdv = (() => {
      if (advertiserClean) return advertiserClean;
      if (landingUrl) {
        try {
          return new URL(landingUrl).hostname.replace(/^www\./, '');
        } catch {
          return query;
        }
      }
      return query;
    })();

    out.push({
      externalAdId: libId,
      platform: AdPlatform.META,
      advertiserName: fallbackAdv.slice(0, 120),
      format: card.isVideo ? CreativeFormat.VIDEO : CreativeFormat.IMAGE,
      headline: headline || `Ad từ ${fallbackAdv}`,
      adCopy,
      hookText: extractHookFromCopy(adCopy, headline),
      cta: (cleanAdTextLine(card.cta) || 'Shop Now').slice(0, 60),
      landingUrl,
      sourceUrl,
      creativeMediaUrl: card.imageUrl && /^https?:\/\//i.test(card.imageUrl) ? card.imageUrl : undefined,
      country: country.toUpperCase(),
      status: ObservationStatus.OBSERVED_ACTIVE,
      sourceReportedStartAt: startIso,
      activeDays: computeActiveDays(startIso),
    });
  }
  return out;
}

async function discoverViaMetaGraphApi(
  query: string,
  country: string,
  accessToken: string,
  limit: number
): Promise<AdDiscoveryResult> {
  const fallbackUrl = generateMetaAdLibraryUrl(query, country);
  const params = new URLSearchParams({
    access_token: accessToken,
    search_terms: query.trim(),
    ad_reached_countries: JSON.stringify([country.toUpperCase()]),
    ad_active_status: 'ACTIVE',
    ad_type: 'ALL',
    limit: String(Math.min(25, Math.max(1, limit))),
    fields: [
      'id',
      'page_name',
      'ad_creative_bodies',
      'ad_creative_link_titles',
      'ad_creative_link_captions',
      'ad_delivery_start_time',
      'ad_delivery_stop_time',
    ].join(','),
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/ads_archive?${params.toString()}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.error) {
      return {
        source: 'meta_graph_api',
        blocked: true,
        fallbackUrl,
        message: json.error?.message || `Meta Ad Library API trả về HTTP ${res.status}.`,
        candidates: [],
      };
    }

    const toIsoSafe = (raw: unknown): string | null => {
      if (typeof raw !== 'string' || !raw.trim()) return null;
      const ts = Date.parse(raw);
      return Number.isFinite(ts) ? new Date(ts).toISOString() : null;
    };

    const rows: any[] = Array.isArray(json.data) ? json.data : [];
    const candidates: DiscoveredAdCandidate[] = rows.map((row) => {
      const copy = Array.isArray(row.ad_creative_bodies) ? String(row.ad_creative_bodies[0] || '') : '';
      const title = Array.isArray(row.ad_creative_link_titles) ? String(row.ad_creative_link_titles[0] || '') : '';
      const startIso = toIsoSafe(row.ad_delivery_start_time);
      const stopIso = toIsoSafe(row.ad_delivery_stop_time);
      const libId = row.id ? String(row.id) : undefined;
      return {
        externalAdId: libId,
        platform: AdPlatform.META,
        advertiserName: String(row.page_name || query).trim(),
        format: CreativeFormat.VIDEO,
        headline: title || extractHookFromCopy(copy, row.page_name || query),
        adCopy: copy,
        hookText: extractHookFromCopy(copy, title),
        cta: 'Shop Now',
        // Never persist Meta ad_snapshot_url (contains access_token query param); always use public library URL
        sourceUrl: libId ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(libId)}` : fallbackUrl,
        country: country.toUpperCase(),
        status: stopIso ? ObservationStatus.OBSERVED_INACTIVE : ObservationStatus.OBSERVED_ACTIVE,
        sourceReportedStartAt: startIso,
        activeDays: computeActiveDays(startIso, stopIso),
      };
    });

    return {
      source: 'meta_graph_api',
      blocked: false,
      fallbackUrl,
      message: candidates.length
        ? `Thu thập thành công ${candidates.length} mẫu quảng cáo từ Meta Ad Library API.`
        : 'Không tìm thấy mẫu quảng cáo đang chạy khớp từ khóa trên Meta Ad Library API.',
      candidates,
    };
  } catch (err) {
    return {
      source: 'meta_graph_api',
      blocked: true,
      fallbackUrl,
      message: `Lỗi kết nối Meta Ad Library API: ${err instanceof Error ? err.message : 'timeout'}.`,
      candidates: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

async function loadPlaywright(): Promise<any | null> {
  const nodeMod = (process as any).getBuiltinModule?.('node:module');
  if (!nodeMod?.createRequire) return null;
  const candidates = [
    process.cwd() + '/package.json',
    process.cwd() + '/../../package.json',
    process.cwd() + '/../../node_modules/.pnpm/node_modules/playwright/package.json',
  ];
  for (const base of candidates) {
    try {
      const req = nodeMod.createRequire(base);
      try {
        return req('playwright');
      } catch {
        try {
          return req('playwright-core');
        } catch {
          return req('.');
        }
      }
    } catch {
      // Try next resolution root
    }
  }
  return null;
}

async function launchBrowser(pw: any) {
  for (const opts of [
    { channel: 'chrome', headless: true },
    { headless: true },
    { channel: 'msedge', headless: true },
  ]) {
    try {
      return await pw.chromium.launch(opts);
    } catch {
      // Try next installed browser channel
    }
  }
  return null;
}

async function discoverViaPlaywrightPublicLibrary(
  query: string,
  platform: 'meta' | 'google',
  country: string,
  limit: number,
  options: { exactPhrase?: boolean } = {}
): Promise<AdDiscoveryResult> {
  const fallbackUrl =
    platform === 'google'
      ? generateGoogleTransparencyUrl(query, country)
      : generateMetaAdLibraryUrl(query, country, { exactPhrase: options.exactPhrase });

  const pw = await loadPlaywright();
  if (!pw) {
    return {
      source: 'manual_fallback',
      blocked: true,
      fallbackUrl,
      message: 'Máy chủ chưa có Playwright hoặc Meta Graph API token. Hãy mở link Ad Library chính thức để xem & lưu nhanh.',
      candidates: [],
    };
  }

  const browser = await launchBrowser(pw);
  if (!browser) {
    return {
      source: 'manual_fallback',
      blocked: true,
      fallbackUrl,
      message: 'Không khởi chạy được trình duyệt headless. Mở trực tiếp link Ad Library bên dưới.',
      candidates: [],
    };
  }

  try {
    const context = await browser.newContext({
      viewport: { width: 1366, height: 900 },
      locale: country.toUpperCase() === 'VN' ? 'vi-VN' : 'en-US',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36',
    });
    const page = await context.newPage();

    // Only navigate to official public transparency libraries
    const navRes = await page.goto(fallbackUrl, { waitUntil: 'domcontentloaded', timeout: 20000 });
    if (navRes && navRes.status() >= 400) {
      return {
        source: platform === 'google' ? 'playwright_google_transparency' : 'playwright_meta_library',
        blocked: true,
        fallbackUrl,
        message: `Thư viện quảng cáo trả về HTTP ${navRes.status()} khi truy cập tự động. Hãy mở trực tiếp link bên dưới.`,
        candidates: [],
      };
    }
    await page.waitForTimeout(3500);

    const bodyText = await page.evaluate(() => document.body?.innerText || '');
    const lower = bodyText.toLowerCase();
    const isBlocked =
      /log in to facebook|captcha|verify you are human|unusual traffic|confirm your identity/.test(lower) &&
      !/library id|id thư viện|started running|bắt đầu chạy/i.test(bodyText);

    if (isBlocked) {
      return {
        source: platform === 'google' ? 'playwright_google_transparency' : 'playwright_meta_library',
        blocked: true,
        fallbackUrl,
        message:
          platform === 'meta'
            ? 'Meta Ad Library yêu cầu xác minh/đăng nhập khi truy cập tự động. Hãy cấu hình Meta Access Token trong Cài đặt kết nối hoặc bấm mở link trực tiếp.'
            : 'Google Ads Transparency yêu cầu xác minh trình duyệt. Hãy bấm mở link trực tiếp để xem.',
        candidates: [],
      };
    }

    if (platform === 'meta') {
      // Scroll once to load additional cards
      await page.evaluate(() => window.scrollBy(0, 900));
      await page.waitForTimeout(1500);

      const rawCards = await page.evaluate((maxItems: number) => {
        const unwrapFbLink = (href: string): string => {
          try {
            const u = new URL(href);
            if ((u.hostname === 'l.facebook.com' || u.hostname === 'lm.facebook.com' || u.hostname.endsWith('.facebook.com')) && u.pathname === '/l.php') {
              const target = u.searchParams.get('u');
              if (target && /^https?:\/\//i.test(target)) return target;
            }
            return href;
          } catch {
            return href;
          }
        };

        const isNonStoreHost = (href: string): boolean => {
          try {
            const host = new URL(href).hostname.toLowerCase().replace(/^www\./, '');
            return (
              host === 'facebook.com' ||
              host.endsWith('.facebook.com') ||
              host === 'fb.me' ||
              host === 'fb.com' ||
              host === 'instagram.com' ||
              host.endsWith('.instagram.com') ||
              host === 'metastatus.com' ||
              host === 'meta.com' ||
              host.endsWith('.meta.com') ||
              host === 'whatsapp.com' ||
              host === 'wa.me' ||
              host === 'messenger.com' ||
              host === 'play.google.com' ||
              host === 'apps.apple.com' ||
              host === 'itunes.apple.com'
            );
          } catch {
            return true;
          }
        };

        const results: Array<{
          libraryId?: string;
          advertiserName?: string;
          text?: string;
          headline?: string;
          cta?: string;
          landingUrl?: string;
          imageUrl?: string;
          startedText?: string;
          isVideo?: boolean;
        }> = [];

        // Locate leaf nodes holding "Library ID: <digits>" and climb up to the exact single-ad card container.
        const leaves = Array.from(document.querySelectorAll('span, div')).filter((el) => {
          if (el.children.length > 2) return false;
          return /(?:Library ID|ID thư viện):\s*\d{6,}/i.test(el.textContent || '');
        });

        const seenIds = new Set<string>();
        for (const leaf of leaves) {
          const leafMatch = (leaf.textContent || '').match(/(?:Library ID|ID thư viện):\s*(\d{6,})/i);
          if (!leafMatch) continue;
          const libraryId = leafMatch[1];
          if (seenIds.has(libraryId)) continue;
          seenIds.add(libraryId);

          // Climb to largest ancestor that holds ONLY this 1 Library ID and stays within single-card bounds
          let el: Element = leaf;
          let p = leaf.parentElement;
          while (p && p !== document.body) {
            if (p.querySelector('input, form, nav, header')) break;
            const pText = p.innerText || '';
            if (pText.length > 3200) break;
            const ids = pText.match(/(?:Library ID|ID thư viện):\s*\d{6,}/gi) || [];
            if (ids.length === 1) {
              el = p;
              p = p.parentElement;
            } else {
              break;
            }
          }

          const stripInv = (s: string) => s.replace(/[\u200B-\u200D\uFEFF\u00AD\u2060]/g, '').replace(/\s+/g, ' ').trim();
          const txt = (el as HTMLElement).innerText || '';
          const lines = txt
            .split('\n')
            .map((s) => stripInv(s))
            .filter(Boolean);
          const startedLine = lines.find((l) => /started running|bắt đầu chạy/i.test(l)) || '';
          const ctaLine =
            lines.find((l) => /^(Shop Now|Learn More|Mua ngay|Tìm hiểu thêm|Sign Up|Order Now|Đăng ký|Nhận ưu đãi|Get Offer|Buy Now)$/i.test(l)) ||
            'Shop Now';

          const advertiserLink = Array.from(el.querySelectorAll('a[href*="facebook.com/"]')).find((a) => {
            const h = (a as HTMLAnchorElement).href;
            return !h.includes('/ads/library') && !h.includes('/l.php') && stripInv(a.textContent || '').length > 1;
          }) as HTMLAnchorElement | undefined;
          const isUiNoise = (l: string) =>
            /^(active|inactive|library id|started running|sponsored|được tài trợ|đang hoạt động|id thư viện|see ad details|see summary details|xem chi tiết|search by keyword|filters|sort by|platforms|nền tảng|about this ad|\d{1,2}\s+[a-z]{3,9}\s+20\d{2}\s*[-–])/i.test(
              l
            );
          const advertiserName =
            (advertiserLink ? stripInv(advertiserLink.innerText || '') : '') ||
            lines.find((l) => !isUiNoise(l) && l.length > 1 && l.length < 60) ||
            '';

          const copyLines = lines.filter((l) => l.length > 18 && !isUiNoise(l));

          const img = Array.from(el.querySelectorAll('img')).find(
            (im) => im.naturalWidth >= 140 && !im.src.includes('emoji')
          );
          const isVideo = !!el.querySelector('video');

          // Unwrap l.facebook.com/l.php?u=... links and pick the first true store landing URL
          const unwrappedLinks = Array.from(el.querySelectorAll('a[href^="http"]'))
            .map((a) => unwrapFbLink((a as HTMLAnchorElement).href))
            .filter((href) => !isNonStoreHost(href));

          let landingUrl: string | undefined = unwrappedLinks[0];
          if (!landingUrl) {
            const domainMatches = txt.match(/\b[a-z0-9][a-z0-9-]{1,40}\.(?:com|co|net|org|io|shop|store|us|uk|gg)\b/gi) || [];
            for (const dm of domainMatches) {
              const candidate = `https://${dm.toLowerCase()}`;
              if (!isNonStoreHost(candidate)) {
                landingUrl = candidate;
                break;
              }
            }
          }

          results.push({
            libraryId,
            advertiserName,
            text: copyLines.slice(0, 6).join('\n'),
            headline: copyLines[0] || '',
            cta: ctaLine,
            landingUrl,
            imageUrl: img?.src || undefined,
            startedText: startedLine,
            isVideo,
          });
          if (results.length >= maxItems) break;
        }
        return results;
      }, limit);

      const candidates = normalizeMetaCardCandidates(rawCards, query, country);
      return {
        source: 'playwright_meta_library',
        blocked: false,
        fallbackUrl,
        message: candidates.length
          ? `Đã quét tự động ${candidates.length} mẫu quảng cáo công khai từ Meta Ad Library.`
          : 'Không trích xuất được thẻ quảng cáo công khai nào (có thể từ khóa chưa chạy ads hoặc Meta giới hạn hiển thị ẩn danh). Bạn có thể mở link Ad Library trực tiếp hoặc kết nối Meta Token.',
        candidates,
      };
    }

    // Google Ads Transparency Center extraction
    const googleRaw = await page.evaluate((maxItems: number) => {
      const items: Array<{ advertiserName: string; sourceUrl: string; imageUrl?: string; headline: string }> = [];
      const links = Array.from(document.querySelectorAll('a[href*="/advertiser/"][href*="/creative/"]'));
      const seen = new Set<string>();
      for (const a of links) {
        const href = (a as HTMLAnchorElement).href;
        if (!href || seen.has(href)) continue;
        seen.add(href);
        const img = a.querySelector('img') as HTMLImageElement | null;
        const txt = (a.textContent || '').trim().replace(/\s+/g, ' ');
        items.push({
          advertiserName: txt.slice(0, 80) || '',
          sourceUrl: href,
          imageUrl: img?.src || undefined,
          headline: txt.slice(0, 140) || 'Google Ad Creative',
        });
        if (items.length >= maxItems) break;
      }
      return items;
    }, limit);

    const candidates: DiscoveredAdCandidate[] = googleRaw.map(
      (g: { advertiserName: string; sourceUrl: string; imageUrl?: string; headline: string }) => {
      const idMatch = g.sourceUrl.match(/\/creative\/([A-Za-z0-9_-]+)/);
      return {
        externalAdId: idMatch?.[1],
        platform: AdPlatform.GOOGLE,
        advertiserName: g.advertiserName || query,
        format: g.imageUrl ? CreativeFormat.IMAGE : CreativeFormat.TEXT,
        headline: g.headline || `Google Ad - ${query}`,
        adCopy: g.headline || '',
        hookText: g.headline || `Google Ad - ${query}`,
        cta: 'Learn More',
        sourceUrl: g.sourceUrl,
        creativeMediaUrl: g.imageUrl,
        country: country.toUpperCase(),
        status: ObservationStatus.OBSERVED_ACTIVE,
        sourceReportedStartAt: null,
        activeDays: null,
      };
    });

    return {
      source: 'playwright_google_transparency',
      blocked: false,
      fallbackUrl,
      message: candidates.length
        ? `Đã quét tự động ${candidates.length} mẫu quảng cáo từ Google Ads Transparency Center.`
        : 'Không tìm thấy mẫu quảng cáo Google công khai cho tên miền/từ khóa này.',
      candidates,
    };
  } catch (err) {
    return {
      source: platform === 'google' ? 'playwright_google_transparency' : 'playwright_meta_library',
      blocked: true,
      fallbackUrl,
      message: `Không thể quét tự động lúc này (${err instanceof Error ? err.message : 'timeout'}). Hãy mở link Ad Library trực tiếp.`,
      candidates: [],
    };
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function discoverCompetitorAds(params: {
  query: string;
  platform: 'meta' | 'google';
  country?: string;
  limit?: number;
  metaAccessToken?: string | null;
  apifyApiToken?: string | null;
  exactPhrase?: boolean;
}): Promise<AdDiscoveryResult> {
  const country = (params.country || 'VN').toUpperCase();
  const limit = Math.min(25, Math.max(1, params.limit || 12));
  const token = params.metaAccessToken || process.env.META_AD_LIBRARY_ACCESS_TOKEN || '';
  const apifyToken = params.apifyApiToken || process.env.APIFY_API_TOKEN || '';

  if (params.platform === 'meta' && token) {
    const graphResult = await discoverViaMetaGraphApi(params.query, country, token, limit);
    if (!graphResult.blocked && graphResult.candidates.length > 0) {
      return graphResult;
    }
    if (!graphResult.blocked && !apifyToken) {
      return graphResult;
    }
  }

  if (params.platform === 'meta' && apifyToken) {
    const apifyResult = await discoverViaApifyMetaLibrary(params.query, country, apifyToken, limit, {
      exactPhrase: params.exactPhrase,
    });
    if (!apifyResult.blocked || apifyResult.candidates.length > 0) {
      return apifyResult;
    }
  }

  return discoverViaPlaywrightPublicLibrary(params.query, params.platform, country, limit, {
    exactPhrase: params.exactPhrase,
  });
}

function safeExternalHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return isSafeExternalUrl(trimmed).safe ? trimmed : undefined;
}

/**
 * Pure normalizer for Apify Facebook Ads Library Scraper (`apify/facebook-ads-scraper`
 * and `curious_coder/facebook-ads-library-scraper`) dataset items.
 */
export function normalizeApifyMetaAdItems(
  rows: any[],
  query: string,
  country: string
): DiscoveredAdCandidate[] {
  const seen = new Set<string>();
  const out: DiscoveredAdCandidate[] = [];
  const fallbackSourceUrl = generateMetaAdLibraryUrl(query, country);

  for (const row of rows) {
    if (!row || typeof row !== 'object' || row.error) continue;
    const snap = row.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {};
    const firstCard = Array.isArray(snap.cards) && snap.cards[0] && typeof snap.cards[0] === 'object' ? snap.cards[0] : {};

    const rawId = row.adArchiveID ?? row.adArchiveId ?? row.ad_archive_id ?? row.id;
    const libId = rawId != null ? String(rawId).replace(/\D/g, '') || undefined : undefined;
    const advertiserName = cleanAdTextLine(
      row.pageName || row.page_name || snap.pageName || snap.page_name || query
    ).slice(0, 120);

    const bodyTextRaw =
      typeof snap?.body?.text === 'string'
        ? snap.body.text
        : typeof snap?.body === 'string'
          ? snap.body
          : typeof firstCard?.body === 'string'
            ? firstCard.body
            : '';
    const adCopy = bodyTextRaw
      .replace(/\r/g, '\n')
      .split('\n')
      .map((l: string) => cleanAdTextLine(l))
      .filter((l: string) => l.length >= 3 && !isMetaChromeOrNoise(l))
      .join('\n')
      .slice(0, 2000);

    const rawTitle = cleanAdTextLine(snap.title || firstCard.title || snap.linkDescription || snap.link_description || '');
    const headline = (rawTitle || extractHookFromCopy(adCopy, advertiserName || query)).slice(0, 180);

    let landingCandidate: string | undefined =
      safeExternalHttpUrl(snap.linkUrl || snap.link_url || firstCard.linkUrl || firstCard.link_url);
    if (!landingCandidate && typeof snap.caption === 'string' && /^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/i.test(snap.caption.trim())) {
      landingCandidate = safeExternalHttpUrl(`https://${snap.caption.trim()}`);
    }
    if (!landingCandidate && adCopy) {
      const urlInCopy = adCopy.match(/https?:\/\/[^\s)>\]"']+/i);
      if (urlInCopy) landingCandidate = safeExternalHttpUrl(urlInCopy[0]);
    }

    if (!advertiserName && !adCopy && !landingCandidate) continue;
    const dedupeKey = libId || `${advertiserName}::${headline}::${adCopy.slice(0, 60)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const displayFmt = String(snap.displayFormat || snap.display_format || '').toUpperCase();
    const hasVideos = Array.isArray(snap.videos) && snap.videos.length > 0;
    const format =
      displayFmt === 'CAROUSEL' || (Array.isArray(snap.cards) && snap.cards.length > 1)
        ? CreativeFormat.CAROUSEL
        : displayFmt === 'VIDEO' || hasVideos
          ? CreativeFormat.VIDEO
          : CreativeFormat.IMAGE;

    const firstVideo = hasVideos && snap.videos[0] ? snap.videos[0] : null;
    const firstImage = Array.isArray(snap.images) && snap.images[0] ? snap.images[0] : null;
    const creativeMediaUrl =
      safeExternalHttpUrl(firstVideo?.videoPreviewImageUrl || firstVideo?.video_preview_image_url) ||
      safeExternalHttpUrl(firstImage?.resizedImageUrl || firstImage?.resized_image_url || firstImage?.originalImageUrl || firstImage?.original_image_url) ||
      safeExternalHttpUrl(firstCard?.resizedImageUrl || firstCard?.resized_image_url || firstCard?.originalImageUrl);

    const isActive = row.isActive !== false && row.is_active !== false;
    const toIso = (formatted: unknown, epochSec: unknown): string | null => {
      if (typeof formatted === 'string' && formatted.trim()) {
        const ts = Date.parse(formatted.includes('T') ? formatted : `${formatted} UTC`);
        if (Number.isFinite(ts)) return new Date(ts).toISOString();
      }
      if (typeof epochSec === 'number' && Number.isFinite(epochSec) && epochSec > 946684800) {
        return new Date(epochSec * 1000).toISOString();
      }
      return null;
    };

    const startIso = toIso(row.startDateFormatted ?? row.start_date_formatted, row.startDate ?? row.start_date);
    const stopIso = isActive ? null : toIso(row.endDateFormatted ?? row.end_date_formatted, row.endDate ?? row.end_date);

    out.push({
      externalAdId: libId,
      platform: AdPlatform.META,
      advertiserName: advertiserName || query,
      format,
      headline: headline || `Ad từ ${advertiserName || query}`,
      adCopy,
      hookText: extractHookFromCopy(adCopy, headline),
      cta: (cleanAdTextLine(snap.ctaText || snap.cta_text || firstCard.ctaText || firstCard.cta_text) || 'Shop Now').slice(0, 60),
      landingUrl: landingCandidate,
      sourceUrl: libId ? `https://www.facebook.com/ads/library/?id=${encodeURIComponent(libId)}` : fallbackSourceUrl,
      creativeMediaUrl,
      country: country.toUpperCase(),
      status: isActive ? ObservationStatus.OBSERVED_ACTIVE : ObservationStatus.OBSERVED_INACTIVE,
      sourceReportedStartAt: startIso,
      activeDays: computeActiveDays(startIso, stopIso),
    });
  }

  return out;
}

async function discoverViaApifyMetaLibrary(
  query: string,
  country: string,
  apifyToken: string,
  limit: number,
  options: { exactPhrase?: boolean } = {}
): Promise<AdDiscoveryResult> {
  const targetUrl = generateMetaAdLibraryUrl(query, country, { exactPhrase: options.exactPhrase });
  try {
    const res = await fetch(
      'https://api.apify.com/v2/acts/apify~facebook-ads-scraper/run-sync-get-dataset-items?timeout=32',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apifyToken}`,
        },
        signal: AbortSignal.timeout(36000),
        body: JSON.stringify({
          startUrls: [{ url: targetUrl }],
          resultsLimit: Math.min(25, Math.max(1, limit)),
          activeStatus: 'active',
        }),
      }
    );
    if (!res.ok) {
      return {
        source: 'apify_meta_library',
        blocked: true,
        fallbackUrl: targetUrl,
        message: `Apify Meta Ads trả về HTTP ${res.status}.`,
        candidates: [],
      };
    }
    const items = await res.json().catch(() => []);
    const candidates = Array.isArray(items) ? normalizeApifyMetaAdItems(items, query, country) : [];
    return {
      source: 'apify_meta_library',
      blocked: false,
      fallbackUrl: targetUrl,
      message: candidates.length
        ? `Đã quét thành công ${candidates.length} mẫu quảng cáo Meta thương mại (${country}) qua Apify Cloud.`
        : `Không tìm thấy quảng cáo Meta đang chạy khớp "${query}" tại ${country}.`,
      candidates,
    };
  } catch (err) {
    return {
      source: 'apify_meta_library',
      blocked: true,
      fallbackUrl: targetUrl,
      message: `Lỗi kết nối Apify Meta Ads: ${err instanceof Error ? err.message : 'timeout'}.`,
      candidates: [],
    };
  }
}

export function candidateToAdInput(
  candidate: DiscoveredAdCandidate,
  context: { workspaceId: string; storeId?: string; productId?: string }
) {
  const now = new Date().toISOString();
  return {
    workspaceId: context.workspaceId,
    storeId: context.storeId,
    productId: context.productId,
    platform: candidate.platform,
    advertiserName: candidate.advertiserName,
    externalAdId: candidate.externalAdId,
    format: candidate.format,
    headline: candidate.headline,
    adCopy: candidate.adCopy,
    hookText: candidate.hookText,
    cta: candidate.cta,
    landingUrl: candidate.landingUrl || '',
    sourceUrl: candidate.sourceUrl,
    creativeMediaUrl: candidate.creativeMediaUrl,
    country: candidate.country,
    status: candidate.status,
    sourceReportedStartAt: candidate.sourceReportedStartAt ?? null,
    activeDays: candidate.activeDays ?? null,
    firstSeenAt: now,
    lastSeenAt: now,
    evidenceStatus: 'unverified' as const,
    dataMode: DataMode.OBSERVED,
    isDemo: false,
    recordedBy: 'Ad Discovery Collector',
  };
}
