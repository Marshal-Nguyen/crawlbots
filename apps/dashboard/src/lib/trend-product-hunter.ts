import { lookup } from 'node:dns/promises';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP } from 'node:net';
import { isPrivateOrInternalIp, isSafeExternalUrl } from '@crh/extraction';
import { classifyProductGroup, type AdVelocityCluster } from '@crh/analysis';
import { getMarketInfo } from '@crh/shared';
import type { DiscoveredAdCandidate } from './ad-library-collector';

export type TrendSourcePlatform = 'etsy' | 'shopify_d2c' | 'amazon' | 'tiktok' | 'google_shopping';
export type TrendMomentumTier = 'hot_winning' | 'early_rising' | 'proven_bestseller';

export interface DiscoveredTrendProduct {
  id: string;
  title: string;
  url: string;
  domain: string;
  storeName: string;
  sourcePlatform: TrendSourcePlatform;
  salePrice: number | null;
  originalPrice: number | null;
  currency: string;
  imageUrl?: string;
  category?: string;
  brand?: string;
  rating: number | null;
  reviewCount: number | null;
  badges: string[];
  trendScore: number;
  trendTier: TrendMomentumTier;
  reasonVi: string;
}

export interface BreakoutKeywordSignal {
  query: string;
  growthLabel: string;
  intentTag: string;
  source: 'google_trends_api' | 'google_autocomplete';
  score: number;
}

export interface NicheTrendBrief {
  topProductFormats: string[];
  winningAngles: string[];
  priceSweetSpot: {
    min: number | null;
    median: number | null;
    max: number | null;
    currency: string;
    sampleSize: number;
  };
  recommendedActionVi: string;
  provider: string;
}

export interface TrendDiscoveryTelemetry {
  trendProducts: {
    status: 'ok' | 'partial' | 'not_configured';
    count: number;
    byPlatform: Record<TrendSourcePlatform, number>;
    message: string;
  };
  breakoutTrends: {
    status: 'ok' | 'fallback';
    provider: string;
    count: number;
    message: string;
  };
  missingOptionalKeys: Array<{
    keyName: string;
    label: string;
    benefit: string;
  }>;
}

const AMAZON_HOST_BY_COUNTRY: Record<string, string> = {
  US: 'amazon.com',
  GB: 'amazon.co.uk',
  DE: 'amazon.de',
  FR: 'amazon.fr',
  IT: 'amazon.it',
  ES: 'amazon.es',
  AU: 'amazon.com.au',
  CA: 'amazon.ca',
  NL: 'amazon.nl',
  SE: 'amazon.se',
  PL: 'amazon.pl',
  BE: 'amazon.com.be',
  AT: 'amazon.de',
  IE: 'amazon.co.uk',
  JP: 'amazon.co.jp',
  SG: 'amazon.sg',
};

/**
 * Keep 1–2 word phrases quoted for precision, but leave 3+ word queries unquoted so real
 * product titles that split recipient & occasion are not dropped by exact-phrase matching.
 */
function formatQueryClause(keyword: string): string {
  const clean = keyword.trim().replace(/"/g, '');
  const words = clean.split(/\s+/).filter(Boolean);
  return words.length <= 2 ? `"${clean}"` : clean;
}

const NON_STORE_CONTENT_HOSTS = new Set([
  'reddit.com',
  'pinterest.com',
  'youtube.com',
  'youtu.be',
  'facebook.com',
  'instagram.com',
  'tiktok.com',
  'etsy.com',
  'amazon.com',
  'amazon.co.uk',
  'amazon.de',
  'amazon.ca',
  'amazon.com.au',
  'walmart.com',
  'ebay.com',
  'target.com',
  'nytimes.com',
  'theknot.com',
  'goodhousekeeping.com',
  'cosmopolitan.com',
  'gq.com',
  'esquire.com',
  'buzzfeed.com',
  'forbes.com',
  'medium.com',
  'quora.com',
  'wikipedia.org',
]);

function sanitizePublicHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  if (!isSafeExternalUrl(trimmed).safe) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.port && u.port !== '80' && u.port !== '443') return undefined;
    return u.toString();
  } catch {
    return undefined;
  }
}

/**
 * Resolves DNS once, rejects any private/internal IP across all A/AAAA records,
 * and pins the validated IP directly on the outbound TCP/TLS socket (eliminates DNS-rebinding TOCTOU).
 */
async function fetchPinnedPublicJson(urlStr: string, maxBytes = 512_000, timeoutMs = 2800): Promise<any | null> {
  const safeUrl = sanitizePublicHttpUrl(urlStr);
  if (!safeUrl) return null;
  let target: URL;
  try {
    target = new URL(safeUrl);
  } catch {
    return null;
  }
  const cleanHost = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleanHost || isPrivateOrInternalIp(cleanHost)) return null;

  let pinned: { address: string; family: number };
  try {
    const records = isIP(cleanHost)
      ? [{ address: cleanHost, family: isIP(cleanHost) }]
      : await lookup(cleanHost, { all: true });
    if (!records.length || records.some((r) => !isIP(r.address) || isPrivateOrInternalIp(r.address))) {
      return null;
    }
    pinned = records[0]!;
  } catch {
    return null;
  }

  return new Promise<any | null>((resolve) => {
    const requester = target.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = requester(
      target,
      {
        method: 'GET',
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'identity',
          'User-Agent': 'CommerceResearchHub/1.0',
        },
        lookup: ((_host: string, opts: any, cb: any) =>
          opts?.all ? cb(null, [pinned]) : cb(null, pinned.address, pinned.family)) as any,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status < 200 || status >= 300) {
          res.resume();
          resolve(null);
          return;
        }
        const cl = Number(res.headers['content-length'] || 0);
        if (Number.isFinite(cl) && cl > maxBytes) {
          res.destroy();
          resolve(null);
          return;
        }
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            res.destroy();
            resolve(null);
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          } catch {
            resolve(null);
          }
        });
        res.on('error', () => resolve(null));
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
    req.end();
  });
}

export function parsePriceFromSnippet(
  rawText: string | number | null | undefined,
  defaultCurrency = 'USD'
): { amount: number | null; currency: string } {
  if (typeof rawText === 'number') {
    return Number.isFinite(rawText) && rawText > 0 ? { amount: Math.round(rawText * 100) / 100, currency: defaultCurrency } : { amount: null, currency: defaultCurrency };
  }
  const text = String(rawText || '').trim();
  if (!text) return { amount: null, currency: defaultCurrency };

  const symbolPatterns: Array<{ re: RegExp; currency: string }> = [
    { re: /(?:US\$|\$)\s*(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)/i, currency: defaultCurrency === 'AUD' || defaultCurrency === 'CAD' ? defaultCurrency : 'USD' },
    { re: /£\s*(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)/i, currency: 'GBP' },
    { re: /€\s*(\d{1,5}(?:\.\d{3})*(?:,\d{1,2})?|\d{1,5}(?:\.\d{1,2})?)/i, currency: 'EUR' },
    { re: /\b(USD|GBP|EUR|AUD|CAD)\s*(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)/i, currency: 'ISO' },
  ];

  for (const pat of symbolPatterns) {
    const m = text.match(pat.re);
    if (!m) continue;
    const cur = pat.currency === 'ISO' ? m[1]!.toUpperCase() : pat.currency;
    let numStr = (pat.currency === 'ISO' ? m[2] : m[1]) || '';
    if (cur === 'EUR' && /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(numStr)) {
      numStr = numStr.replace(/\./g, '').replace(',', '.');
    } else if (cur === 'EUR' && /^\d+,\d{1,2}$/.test(numStr)) {
      numStr = numStr.replace(',', '.');
    } else {
      numStr = numStr.replace(/,/g, '');
    }
    const val = Number(numStr);
    if (Number.isFinite(val) && val > 0 && val < 50_000) {
      return { amount: Math.round(val * 100) / 100, currency: cur };
    }
  }
  return { amount: null, currency: defaultCurrency };
}

export function cleanProductTitle(raw: string): string {
  const sliced = raw
    .replace(/\s*[-|–—:]\s*(Etsy|Amazon\.com|Amazon\.co\.uk|Amazon|TikTok|Shopify).*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return sliced.isWellFormed() ? sliced : sliced.toWellFormed().replace(/\uFFFD/g, '').trim();
}

function makeProductId(platform: TrendSourcePlatform, canonicalUrl: string): string {
  let hash = 2166136261;
  for (let i = 0; i < canonicalUrl.length; i++) {
    hash ^= canonicalUrl.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `tp-${platform}-${(hash >>> 0).toString(36)}`;
}

export function isShoppingItemRelevantToKeyword(title: string, keyword: string): boolean {
  const t = title.toLowerCase();
  const kw = keyword.toLowerCase();
  const maleTargeted = /\b(husband|boyfriend|dad|father|grandpa|grandfather|brother|men|him|groom)\b/.test(kw);
  const femaleTargeted = /\b(wife|girlfriend|mom|mother|grandma|grandmother|sister|women|her|bride)\b/.test(kw);

  if (maleTargeted && !femaleTargeted) {
    const hasExplicitFemaleOnly = /\b(women'?s|ladies|girls'?|for her|for wife|for mom)\b/.test(t);
    const hasCoupleOrMale = /\b(husband|men'?s|for him|couple|matching|dad|boyfriend)\b/.test(t);
    if (hasExplicitFemaleOnly && !hasCoupleOrMale) return false;
  }
  if (femaleTargeted && !maleTargeted) {
    const hasExplicitMaleOnly = /\b(men'?s|boys'?|for him|for husband|for dad)\b/.test(t);
    const hasCoupleOrFemale = /\b(wife|women'?s|for her|couple|matching|mom|girlfriend)\b/.test(t);
    if (hasExplicitMaleOnly && !hasCoupleOrFemale) return false;
  }
  return true;
}

export function classifyBreakoutIntent(query: string): string {
  const lower = query.toLowerCase();
  if (/personaliz|custom|engrav|monogram|photo|name/i.test(lower)) return 'Cá nhân hóa / POD';
  if (/christmas|xmas|anniversary|birthday|valentine|father|wedding|retirement|holiday/i.test(lower)) return 'Dịp lễ / Mùa vụ';
  if (/funny|gag|hilarious|joke|meme|humor/i.test(lower)) return 'Góc hài hước (Viral)';
  if (/luxury|leather|whiskey|watch|golf|fishing|camping|tech|wallet|knife/i.test(lower)) return 'Ngách sản phẩm cụ thể';
  if (/everything|unique|thoughtful|sentimental|romantic|first/i.test(lower)) return 'Góc cảm xúc / Chọn quà';
  return 'Từ khóa mở rộng';
}

export function scoreTrendProduct(params: {
  sourcePlatform: TrendSourcePlatform;
  isRecent30d?: boolean;
  rating: number | null;
  reviewCount: number | null;
  hasBestsellerBadge?: boolean;
  hasVelocityBadge?: boolean;
  matchedActiveAds?: number;
  position?: number;
}): { trendScore: number; trendTier: TrendMomentumTier } {
  let score = 42;
  const pos = params.position ?? 5;
  score += Math.max(0, 14 - (pos - 1) * 2);

  if (params.isRecent30d) score += 16;
  if (params.hasBestsellerBadge) score += 12;
  if (params.hasVelocityBadge) score += 14;
  if ((params.matchedActiveAds || 0) > 0) score += Math.min(20, (params.matchedActiveAds || 0) * 8);

  if (params.reviewCount !== null && params.reviewCount > 0) {
    // Log-scaled review volume reward
    score += Math.min(16, Math.round(Math.log10(params.reviewCount + 1) * 5));
  }
  if (params.rating !== null && params.rating >= 4.6) {
    score += 5;
  }

  const trendScore = Math.min(99, Math.max(25, Math.round(score)));

  let trendTier: TrendMomentumTier = 'early_rising';
  if (
    ((params.matchedActiveAds || 0) >= 1 && trendScore >= 68) ||
    (params.hasVelocityBadge && trendScore >= 72) ||
    (params.isRecent30d && (params.reviewCount || 0) >= 15)
  ) {
    trendTier = 'hot_winning';
  } else if ((params.reviewCount || 0) >= 250 || params.hasBestsellerBadge) {
    trendTier = 'proven_bestseller';
  }

  return { trendScore, trendTier };
}

async function serperSearch(
  serperKey: string,
  payload: Record<string, unknown>,
  endpoint: 'search' | 'shopping' | 'autocomplete' | 'images' = 'search'
): Promise<any | null> {
  try {
    const res = await fetch(`https://google.serper.dev/${endpoint}`, {
      method: 'POST',
      headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

async function lookupSerperProductThumbnail(
  serperKey: string,
  query: string,
  country: string,
  preferredHostSubstring?: string
): Promise<string | undefined> {
  const data = await serperSearch(
    serperKey,
    { q: query, gl: country.toLowerCase(), num: 5 },
    'images'
  );
  const images: any[] = Array.isArray(data?.images) ? data.images : [];
  if (images.length === 0) return undefined;
  if (preferredHostSubstring) {
    const matched = images.find((im) =>
      String(im?.imageUrl || im?.link || '').toLowerCase().includes(preferredHostSubstring.toLowerCase())
    );
    if (matched) {
      const candidate = sanitizePublicHttpUrl(matched.imageUrl) || sanitizePublicHttpUrl(matched.thumbnailUrl);
      if (candidate) return candidate;
    }
  }
  return sanitizePublicHttpUrl(images[0]?.imageUrl) || sanitizePublicHttpUrl(images[0]?.thumbnailUrl);
}

async function tavilySearch(tavilyKey: string, query: string, maxResults = 8): Promise<Array<{ title?: string; url?: string; content?: string }>> {
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: tavilyKey, query, max_results: maxResults }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

/**
 * 1. Breakout Sub-Niches & Seasonal Angles:
 * Uses SerpApi Google Trends (when SERPAPI_API_KEY is attached), falling back cleanly
 * to Serper Autocomplete + Google Public Suggest so researchers always get live sub-angles.
 */
async function collectBreakoutKeywords(params: {
  keyword: string;
  country: string;
  serpApiKey?: string | null;
  serperApiKey?: string | null;
}): Promise<{ items: BreakoutKeywordSignal[]; provider: string }> {
  const kw = params.keyword.trim();
  const kwLower = kw.toLowerCase();
  const seen = new Set<string>([kwLower]);
  const out: BreakoutKeywordSignal[] = [];

  // A. Primary: SerpApi Google Trends RELATED_QUERIES (exact Rising / Breakout %)
  if (params.serpApiKey) {
    try {
      const u = new URL('https://serpapi.com/search.json');
      u.searchParams.set('engine', 'google_trends');
      u.searchParams.set('q', kw);
      u.searchParams.set('geo', params.country);
      u.searchParams.set('data_type', 'RELATED_QUERIES');
      u.searchParams.set('api_key', params.serpApiKey);
      const res = await fetch(u.toString(), { signal: AbortSignal.timeout(13000) });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const rising: any[] = Array.isArray(data?.related_queries?.rising) ? data.related_queries.rising : [];
        const top: any[] = Array.isArray(data?.related_queries?.top) ? data.related_queries.top : [];
        for (const row of rising.slice(0, 8)) {
          const q = String(row?.query || '').trim();
          if (!q || seen.has(q.toLowerCase())) continue;
          seen.add(q.toLowerCase());
          const growth = String(row?.value || 'Breakout').trim();
          out.push({
            query: q,
            growthLabel: /breakout/i.test(growth) ? 'Breakout 🔥' : growth,
            intentTag: classifyBreakoutIntent(q),
            source: 'google_trends_api',
            score: /breakout/i.test(growth) ? 98 : 88,
          });
        }
        for (const row of top.slice(0, 5)) {
          const q = String(row?.query || '').trim();
          if (!q || seen.has(q.toLowerCase())) continue;
          seen.add(q.toLowerCase());
          out.push({
            query: q,
            growthLabel: `Top ${row?.value ?? ''}`.trim(),
            intentTag: classifyBreakoutIntent(q),
            source: 'google_trends_api',
            score: 75,
          });
        }
        if (out.length > 0) {
          return { items: out.slice(0, 12), provider: 'serpapi_google_trends' };
        }
      }
    } catch {
      // Fall back to autocomplete seamlessly
    }
  }

  // B. Immediate Live Engine: Serper Autocomplete across buyer-intent modifiers
  const seeds = [kw, `personalized ${kw}`, `best ${kw} for`];
  if (params.serperApiKey) {
    const responses = await Promise.all(
      seeds.map((q) => serperSearch(params.serperApiKey!, { q, gl: params.country.toLowerCase() }, 'autocomplete'))
    );
    responses.forEach((data, seedIdx) => {
      const list: Array<{ value?: string }> = Array.isArray(data?.suggestions) ? data.suggestions : [];
      list.forEach((s, idx) => {
        const q = String(s?.value || '').trim();
        if (!q || q.length < 3 || seen.has(q.toLowerCase())) return;
        seen.add(q.toLowerCase());
        out.push({
          query: q,
          // Autocomplete carries no volume or growth data: label it as a suggestion and keep it below real Trends rows (75+).
          growthLabel: 'Gợi ý tìm kiếm',
          intentTag: classifyBreakoutIntent(q),
          source: 'google_autocomplete',
          score: Math.max(40, 70 - seedIdx * 6 - idx * 3),
        });
      });
    });
    if (out.length > 0) {
      return { items: out.slice(0, 12), provider: 'serper_autocomplete' };
    }
  }

  // C. Zero-key Public Google Suggest Fallback
  try {
    const suggestUrl = `https://suggestqueries.google.com/complete/search?client=firefox&hl=en&gl=${encodeURIComponent(
      params.country.toLowerCase()
    )}&q=${encodeURIComponent(kw)}`;
    const res = await fetch(suggestUrl, { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const arr = await res.json().catch(() => null);
      const suggestions: unknown[] = Array.isArray(arr?.[1]) ? arr[1] : [];
      suggestions.forEach((raw, idx) => {
        const q = String(raw || '').trim();
        if (!q || seen.has(q.toLowerCase())) return;
        seen.add(q.toLowerCase());
        out.push({
          query: q,
          growthLabel: 'Gợi ý tìm kiếm',
          intentTag: classifyBreakoutIntent(q),
          source: 'google_autocomplete',
          score: Math.max(40, 68 - idx * 3),
        });
      });
    }
  } catch {
    // Ignore network restriction
  }

  return { items: out.slice(0, 12), provider: 'google_public_suggest' };
}

/**
 * 2A. Etsy Trending & Bestseller Listings (ETSY_API_KEY primary -> Serper/Tavily fallback)
 */
async function collectEtsyTrendingProducts(params: {
  keyword: string;
  country: string;
  defaultCurrency: string;
  etsyApiKey?: string | null;
  serperApiKey?: string | null;
  tavilyApiKey?: string | null;
}): Promise<DiscoveredTrendProduct[]> {
  const out: DiscoveredTrendProduct[] = [];
  const seenListingIds = new Set<string>();

  if (params.etsyApiKey) {
    try {
      const u = new URL('https://openapi.etsy.com/v3/application/listings/active');
      u.searchParams.set('keywords', params.keyword);
      u.searchParams.set('limit', '12');
      u.searchParams.set('sort_on', 'score');
      u.searchParams.set('includes', 'Images');
      const res = await fetch(u.toString(), {
        headers: { 'x-api-key': params.etsyApiKey },
        signal: AbortSignal.timeout(7500),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const results: any[] = Array.isArray(data?.results) ? data.results : [];
        results.forEach((item, idx) => {
          const lid = String(item?.listing_id || '').trim();
          if (!lid || seenListingIds.has(lid)) return;
          seenListingIds.add(lid);
          const url = typeof item?.url === 'string' && /^https?:\/\//i.test(item.url)
            ? item.url.split('?')[0]!
            : `https://www.etsy.com/listing/${lid}`;
          const priceAmt =
            item?.price && typeof item.price.amount === 'number' && typeof item.price.divisor === 'number' && item.price.divisor > 0
              ? Math.round((item.price.amount / item.price.divisor) * 100) / 100
              : null;
          const cur = String(item?.price?.currency_code || params.defaultCurrency).toUpperCase();
          const favs = typeof item?.num_favorers === 'number' ? item.num_favorers : null;
          const views = typeof item?.views === 'number' ? item.views : null;
          const createdTs = typeof item?.original_creation_timestamp === 'number' ? item.original_creation_timestamp * 1000 : null;
          const isRecent30d = createdTs !== null && Date.now() - createdTs <= 45 * 86400_000;
          const badges: string[] = ['Etsy Official API'];
          if (favs !== null && favs > 0) badges.push(`${favs.toLocaleString('en-US')} lượt thích`);
          if (isRecent30d) badges.push('Mới lên kệ ≤45d');

          const { trendScore, trendTier } = scoreTrendProduct({
            sourcePlatform: 'etsy',
            isRecent30d,
            rating: null,
            reviewCount: favs,
            hasBestsellerBadge: (favs || 0) >= 300,
            hasVelocityBadge: isRecent30d && (favs || 0) >= 20,
            position: idx + 1,
          });

          out.push({
            id: makeProductId('etsy', url),
            title: cleanProductTitle(String(item?.title || `Etsy Listing #${lid}`)),
            url,
            domain: 'etsy.com',
            storeName: 'Etsy Marketplace',
            sourcePlatform: 'etsy',
            salePrice: priceAmt,
            originalPrice: null,
            currency: cur,
            imageUrl:
              sanitizePublicHttpUrl(item?.images?.[0]?.url_570xN) ||
              sanitizePublicHttpUrl(item?.images?.[0]?.url_fullxfull),
            category: classifyProductGroup(String(item?.title || ''), ''),
            rating: null,
            reviewCount: favs,
            badges,
            trendScore,
            trendTier,
            reasonVi: `Etsy API #${idx + 1}${favs ? ` · ${favs.toLocaleString('en-US')} lượt yêu thích` : ''}${views ? ` · ${views.toLocaleString('en-US')} views` : ''}.`,
          });
        });
        if (out.length > 0) return out;
      }
    } catch {
      // Fallback to search index
    }
  }

  // Live Serper fallback: query BOTH top proven listings, recent 30-day breakout listings, AND image index
  if (params.serperApiKey) {
    const kwClause = formatQueryClause(params.keyword);
    const [topData, freshData, imgData] = await Promise.all([
      serperSearch(params.serperApiKey, {
        q: `site:etsy.com/listing ${kwClause}`,
        gl: params.country.toLowerCase(),
        num: 8,
      }),
      serperSearch(params.serperApiKey, {
        q: `site:etsy.com/listing ${kwClause}`,
        gl: params.country.toLowerCase(),
        tbs: 'qdr:m',
        num: 6,
      }),
      serperSearch(
        params.serperApiKey,
        {
          q: `site:etsy.com/listing ${kwClause}`,
          gl: params.country.toLowerCase(),
          num: 20,
        },
        'images'
      ),
    ]);

    const etsyImageById = new Map<string, string>();
    for (const im of Array.isArray(imgData?.images) ? imgData.images : []) {
      const m = String(im?.link || '').match(/\/listing\/(\d+)/i);
      const url = sanitizePublicHttpUrl(im?.imageUrl) || sanitizePublicHttpUrl(im?.thumbnailUrl);
      if (m?.[1] && url && !etsyImageById.has(m[1])) {
        etsyImageById.set(m[1], url);
      }
    }

    const ingestOrganic = (items: any[], isRecentBatch: boolean) => {
      items.forEach((item, idx) => {
        const rawUrl = String(item?.link || '').trim();
        const m = rawUrl.match(/^https:\/\/(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?listing\/(\d+)(?:\/[^?#]*)?/i);
        if (!m) return;
        const lid = m[1]!;
        if (seenListingIds.has(lid)) return;
        seenListingIds.add(lid);

        const cleanUrl = m[0]!;
        const snippet = String(item?.snippet || '');
        const parsedPrice = parsePriceFromSnippet(item?.price || item?.priceRange || snippet, params.defaultCurrency);
        const rating = typeof item?.rating === 'number' && item.rating >= 0 && item.rating <= 5 ? item.rating : null;
        const reviewCount = typeof item?.ratingCount === 'number' && item.ratingCount >= 0 ? Math.round(item.ratingCount) : null;
        const isStarSeller = /star seller/i.test(snippet);
        const isBestseller = /bestseller|best seller|popular now/i.test(snippet) || (reviewCount !== null && reviewCount >= 500);
        // Etsy listing IDs >= 1800000000 / 4000000000 or found via qdr:m indicate newer era listings
        const isRecent = isRecentBatch || Number(lid) >= 4_000_000_000;

        const badges: string[] = [];
        if (isRecent) badges.push('Listing mới nổi');
        if (isBestseller) badges.push('Etsy Bestseller');
        if (isStarSeller) badges.push('Star Seller');

        const { trendScore, trendTier } = scoreTrendProduct({
          sourcePlatform: 'etsy',
          isRecent30d: isRecent,
          rating,
          reviewCount,
          hasBestsellerBadge: isBestseller,
          hasVelocityBadge: isRecent && (reviewCount || 0) >= 10,
          position: idx + 1,
        });

        const reasonParts = [
          isRecent ? 'Mẫu Etsy mới lên xu hướng' : `Top Etsy #${idx + 1}`,
          rating !== null ? `${rating}★` : null,
          reviewCount !== null ? `${reviewCount.toLocaleString('en-US')} đánh giá` : null,
          isStarSeller ? 'Star Seller' : null,
        ].filter(Boolean);

        out.push({
          id: makeProductId('etsy', cleanUrl),
          title: cleanProductTitle(String(item?.title || `Etsy Listing #${lid}`)),
          url: cleanUrl,
          domain: 'etsy.com',
          storeName: 'Etsy',
          sourcePlatform: 'etsy',
          salePrice: parsedPrice.amount,
          originalPrice: null,
          currency: parsedPrice.currency,
          imageUrl:
            sanitizePublicHttpUrl(item?.imageUrl) ||
            sanitizePublicHttpUrl(item?.thumbnailUrl) ||
            etsyImageById.get(lid),
          category: classifyProductGroup(String(item?.title || ''), ''),
          rating,
          reviewCount,
          badges,
          trendScore,
          trendTier,
          reasonVi: reasonParts.join(' · '),
        });
      });
    };

    ingestOrganic(Array.isArray(freshData?.organic) ? freshData.organic : [], true);
    ingestOrganic(Array.isArray(topData?.organic) ? topData.organic : [], false);
    const picked = out.slice(0, 10);
    const serperKey = params.serperApiKey;
    const missingEtsyItems = picked.filter((it) => !it.imageUrl).slice(0, 4);
    await Promise.all(
      missingEtsyItems.map(async (item) => {
        const m = item.url.match(/\/listing\/(\d+)/i);
        const query = m?.[1]
          ? `site:etsy.com "${m[1]}"`
          : `site:etsy.com/listing "${item.title.slice(0, 60)}"`;
        item.imageUrl = await lookupSerperProductThumbnail(serperKey, query, params.country, 'etsystatic.com');
      })
    );
    return picked;
  }

  if (params.tavilyApiKey) {
    const rows = await tavilySearch(params.tavilyApiKey, `site:etsy.com/listing "${params.keyword}"`, 8);
    rows.forEach((r, idx) => {
      const rawUrl = String(r.url || '').trim();
      const m = rawUrl.match(/^https:\/\/(?:www\.)?etsy\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?listing\/(\d+)(?:\/[^?#]*)?/i);
      if (!m || seenListingIds.has(m[1]!)) return;
      seenListingIds.add(m[1]!);
      const parsedPrice = parsePriceFromSnippet(r.content, params.defaultCurrency);
      const { trendScore, trendTier } = scoreTrendProduct({
        sourcePlatform: 'etsy',
        rating: null,
        reviewCount: null,
        position: idx + 1,
      });
      out.push({
        id: makeProductId('etsy', m[0]!),
        title: cleanProductTitle(String(r.title || `Etsy Listing #${m[1]}`)),
        url: m[0]!,
        domain: 'etsy.com',
        storeName: 'Etsy',
        sourcePlatform: 'etsy',
        salePrice: parsedPrice.amount,
        originalPrice: null,
        currency: parsedPrice.currency,
        category: classifyProductGroup(String(r.title || ''), ''),
        rating: null,
        reviewCount: null,
        badges: ['Etsy Listing'],
        trendScore,
        trendTier,
        reasonVi: `Phát hiện trên Etsy cho từ khóa "${params.keyword}".`,
      });
    });
  }

  return out;
}

/**
 * 2B. Direct D2C / Shopify Winning Products (Product-first discovery + safe `.json` enrichment)
 */
async function probeShopifyProductJson(productUrl: string): Promise<{
  title?: string;
  salePrice?: number | null;
  originalPrice?: number | null;
  imageUrl?: string;
  vendor?: string;
  productType?: string;
  variantsCount?: number;
} | null> {
  try {
    const safeProductUrl = sanitizePublicHttpUrl(productUrl);
    if (!safeProductUrl) return null;
    const u = new URL(safeProductUrl);
    const m = u.pathname.match(/\/products\/([^/?#]+)/i);
    if (!m) return null;
    const jsonUrl = `${u.origin}/products/${encodeURIComponent(decodeURIComponent(m[1]!))}.json`;
    const body = await fetchPinnedPublicJson(jsonUrl, 512_000, 2800);
    const prod = body?.product;
    if (!prod || typeof prod !== 'object') return null;

    const firstVariant = Array.isArray(prod.variants) && prod.variants[0] ? prod.variants[0] : null;
    const rawPrice = firstVariant?.price != null ? Number(firstVariant.price) : NaN;
    const salePrice = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice * 100) / 100 : null;
    const rawCompare = firstVariant?.compare_at_price != null ? Number(firstVariant.compare_at_price) : NaN;
    const compareAt = Number.isFinite(rawCompare) && rawCompare > 0 ? Math.round(rawCompare * 100) / 100 : null;
    const imageUrl =
      sanitizePublicHttpUrl(prod?.image?.src) ||
      (Array.isArray(prod?.images) ? sanitizePublicHttpUrl(prod.images[0]?.src) : undefined);

    return {
      title: typeof prod.title === 'string' ? prod.title.trim() : undefined,
      salePrice,
      originalPrice: compareAt && salePrice && compareAt > salePrice ? compareAt : null,
      imageUrl,
      vendor: typeof prod.vendor === 'string' ? prod.vendor.trim() : undefined,
      productType: typeof prod.product_type === 'string' ? prod.product_type.trim() : undefined,
      variantsCount: Array.isArray(prod.variants) ? prod.variants.length : undefined,
    };
  } catch {
    return null;
  }
}

async function collectDirectShopifyProducts(params: {
  keyword: string;
  country: string;
  defaultCurrency: string;
  ads: DiscoveredAdCandidate[];
  serperApiKey?: string | null;
  tavilyApiKey?: string | null;
}): Promise<DiscoveredTrendProduct[]> {
  interface RawCandidate {
    url: string;
    domain: string;
    fallbackTitle: string;
    snippet: string;
    rating: number | null;
    reviewCount: number | null;
    adCount: number;
    position: number;
  }

  const byCanonical = new Map<string, RawCandidate>();

  const registerCandidate = (rawUrl: string, info: Omit<RawCandidate, 'url' | 'domain'>) => {
    try {
      const u = new URL(rawUrl.trim());
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return;
      if (u.port && u.port !== '80' && u.port !== '443') return;
      if (!isSafeExternalUrl(u.toString()).safe) return;
      const host = u.hostname.toLowerCase().replace(/^www\./, '');
      if (!host || NON_STORE_CONTENT_HOSTS.has(host)) return;
      for (const blocked of NON_STORE_CONTENT_HOSTS) {
        if (host.endsWith(`.${blocked}`)) return;
      }
      const m = u.pathname.match(/(\/products\/[^/?#]+)/i);
      if (!m) return;
      const cleanUrl = `${u.origin}${m[1]}`;
      const key = `${host}${m[1]!.toLowerCase()}`;
      const existing = byCanonical.get(key);
      if (existing) {
        existing.adCount += info.adCount;
        if (!existing.fallbackTitle && info.fallbackTitle) existing.fallbackTitle = info.fallbackTitle;
        return;
      }
      byCanonical.set(key, {
        url: cleanUrl,
        domain: host,
        ...info,
      });
    } catch {
      // Ignore malformed URL
    }
  };

  // 1. Direct /products/<slug> landing pages actively receiving paid Meta Ads traffic!
  params.ads.forEach((ad, idx) => {
    if (!ad.landingUrl) return;
    registerCandidate(ad.landingUrl, {
      fallbackTitle: ad.headline || ad.hookText || ad.advertiserName,
      snippet: ad.adCopy || '',
      rating: null,
      reviewCount: null,
      adCount: 1,
      position: idx + 1,
    });
  });

  // 2. Direct D2C product pages indexed for this keyword
  const d2cKw = formatQueryClause(params.keyword);
  if (params.serperApiKey) {
    const data = await serperSearch(params.serperApiKey, {
      q: `${d2cKw} "Add to cart" inurl:products -site:etsy.com -site:amazon.com -site:reddit.com -site:pinterest.com`,
      gl: params.country.toLowerCase(),
      num: 10,
    });
    const organic: any[] = Array.isArray(data?.organic) ? data.organic : [];
    organic.forEach((item, idx) => {
      registerCandidate(String(item?.link || ''), {
        fallbackTitle: String(item?.title || ''),
        snippet: String(item?.snippet || ''),
        rating: typeof item?.rating === 'number' ? item.rating : null,
        reviewCount: typeof item?.ratingCount === 'number' ? Math.round(item.ratingCount) : null,
        adCount: 0,
        position: idx + 1,
      });
    });
  } else if (params.tavilyApiKey) {
    const rows = await tavilySearch(params.tavilyApiKey, `${d2cKw} inurl:products "Add to cart"`, 8);
    rows.forEach((item, idx) => {
      registerCandidate(String(item.url || ''), {
        fallbackTitle: String(item.title || ''),
        snippet: String(item.content || ''),
        rating: null,
        reviewCount: null,
        adCount: 0,
        position: idx + 1,
      });
    });
  }

  const candidates = [...byCanonical.values()].slice(0, 8);
  const enriched = await Promise.all(
    candidates.map(async (cand, idx) => {
      const jsonMeta = idx < 6 ? await probeShopifyProductJson(cand.url) : null;
      const snippetPrice = parsePriceFromSnippet(cand.snippet, params.defaultCurrency);
      const salePrice = jsonMeta?.salePrice ?? snippetPrice.amount;
      const resolvedCurrency = jsonMeta?.salePrice != null ? params.defaultCurrency : snippetPrice.currency;
      const originalPrice = jsonMeta?.originalPrice ?? null;
      const title = cleanProductTitle(jsonMeta?.title || cand.fallbackTitle || cand.domain);

      const badges: string[] = [jsonMeta ? 'Shopify Verified' : 'D2C Store'];
      if (cand.adCount > 0) badges.push(`Đang chạy ${cand.adCount} Meta Ads`);
      if (jsonMeta?.variantsCount && jsonMeta.variantsCount > 1) badges.push(`${jsonMeta.variantsCount} biến thể`);

      const { trendScore, trendTier } = scoreTrendProduct({
        sourcePlatform: 'shopify_d2c',
        rating: cand.rating,
        reviewCount: cand.reviewCount,
        matchedActiveAds: cand.adCount,
        hasVelocityBadge: cand.adCount >= 2,
        position: cand.position,
      });

      const storeBase = cand.domain.split('.')[0] || cand.domain;
      const storeName = jsonMeta?.vendor || storeBase.charAt(0).toUpperCase() + storeBase.slice(1);

      const reasonParts = [
        cand.adCount > 0 ? `Landing page từ ${cand.adCount} quảng cáo Meta đang active` : `Top sản phẩm D2C khớp "${params.keyword}"`,
        cand.rating ? `${cand.rating}★` : null,
        cand.reviewCount ? `${cand.reviewCount.toLocaleString('en-US')} đánh giá` : null,
      ].filter(Boolean);

      const item: DiscoveredTrendProduct = {
        id: makeProductId('shopify_d2c', cand.url),
        title,
        url: cand.url,
        domain: cand.domain,
        storeName,
        sourcePlatform: 'shopify_d2c',
        salePrice,
        originalPrice,
        currency: resolvedCurrency,
        imageUrl: jsonMeta?.imageUrl,
        category: jsonMeta?.productType || classifyProductGroup(title, ''),
        brand: jsonMeta?.vendor,
        rating: cand.rating,
        reviewCount: cand.reviewCount,
        badges,
        trendScore,
        trendTier,
        reasonVi: reasonParts.join(' · '),
      };
      return item;
    })
  );

  return enriched;
}

/**
 * 2C. Amazon Best Sellers / Movers & Google Shopping Market Signals
 */
async function collectAmazonAndShoppingProducts(params: {
  keyword: string;
  country: string;
  defaultCurrency: string;
  serperApiKey?: string | null;
  serpApiKey?: string | null;
}): Promise<DiscoveredTrendProduct[]> {
  const out: DiscoveredTrendProduct[] = [];
  const amazonHost = AMAZON_HOST_BY_COUNTRY[params.country] || 'amazon.com';
  const seenAsins = new Set<string>();

  // Run Amazon (preferring SerpApi engine=amazon for rich thumbnails + exact prices + bought_last_month,
  // falling back to Serper organic + /images) IN PARALLEL with Google Shopping (Serper shopping).
  const fetchAmazonViaSerpApi = async (): Promise<DiscoveredTrendProduct[]> => {
    if (!params.serpApiKey) return [];
    try {
      const u = new URL('https://serpapi.com/search.json');
      u.searchParams.set('engine', 'amazon');
      u.searchParams.set('amazon_domain', amazonHost);
      u.searchParams.set('k', params.keyword);
      u.searchParams.set('api_key', params.serpApiKey);
      const res = await fetch(u.toString(), { signal: AbortSignal.timeout(13000) });
      if (!res.ok) return [];
      const data = await res.json().catch(() => null);
      const rows: any[] = Array.isArray(data?.organic_results) ? data.organic_results : [];
      const amzOut: DiscoveredTrendProduct[] = [];
      rows.slice(0, 6).forEach((r, idx) => {
        const asin = String(r?.asin || '').trim().toUpperCase();
        if (asin) {
          if (seenAsins.has(asin)) return;
          seenAsins.add(asin);
        }
        const link = sanitizePublicHttpUrl(asin ? `https://www.${amazonHost}/dp/${asin}` : r?.link_clean || r?.link);
        if (!link) return;
        const price = parsePriceFromSnippet(r?.extracted_price ?? r?.price, params.defaultCurrency);
        const rating = typeof r?.rating === 'number' ? r.rating : null;
        const reviewCount = typeof r?.reviews === 'number' ? r.reviews : null;
        const bought = typeof r?.bought_last_month === 'string' ? r.bought_last_month : null;
        const badges = [bought, r?.bestseller ? 'Amazon Best Seller' : null].filter((b): b is string => !!b);
        const { trendScore, trendTier } = scoreTrendProduct({
          sourcePlatform: 'amazon',
          rating,
          reviewCount,
          hasBestsellerBadge: !!r?.bestseller,
          hasVelocityBadge: !!bought,
          position: idx + 1,
        });
        amzOut.push({
          id: makeProductId('amazon', link),
          title: cleanProductTitle(String(r?.title || `Amazon ${asin}`)),
          url: link,
          domain: amazonHost,
          storeName: 'Amazon',
          sourcePlatform: 'amazon',
          salePrice: price.amount,
          originalPrice: null,
          currency: price.currency,
          imageUrl: sanitizePublicHttpUrl(r?.thumbnail),
          category: classifyProductGroup(String(r?.title || ''), ''),
          rating,
          reviewCount,
          badges,
          trendScore,
          trendTier,
          reasonVi:
            [
              bought ? `Doanh số: ${bought}` : null,
              rating ? `${rating}★` : null,
              reviewCount ? `${reviewCount.toLocaleString('en-US')} đánh giá` : null,
            ]
              .filter(Boolean)
              .join(' · ') || `Amazon Top #${idx + 1}`,
        });
      });
      return amzOut;
    } catch {
      return [];
    }
  };

  const fetchAmazonViaSerperFallback = async (): Promise<DiscoveredTrendProduct[]> => {
    if (!params.serperApiKey) return [];
    const amzKw = formatQueryClause(params.keyword);
    const [amzData, amzImgData] = await Promise.all([
      serperSearch(params.serperApiKey, {
        q: `site:${amazonHost} ${amzKw} ("/dp/" OR "bought in past month" OR "Best Seller")`,
        gl: params.country.toLowerCase(),
        num: 8,
      }),
      serperSearch(
        params.serperApiKey,
        {
          q: `site:${amazonHost} ${amzKw}`,
          gl: params.country.toLowerCase(),
          num: 15,
        },
        'images'
      ),
    ]);

    const amzImgByAsin = new Map<string, string>();
    for (const im of Array.isArray(amzImgData?.images) ? amzImgData.images : []) {
      const m = String(im?.link || '').match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      const url = sanitizePublicHttpUrl(im?.imageUrl) || sanitizePublicHttpUrl(im?.thumbnailUrl);
      if (m?.[1] && url && !amzImgByAsin.has(m[1].toUpperCase())) {
        amzImgByAsin.set(m[1].toUpperCase(), url);
      }
    }

    const amzOrganic: any[] = Array.isArray(amzData?.organic) ? amzData.organic : [];
    const amzOut: DiscoveredTrendProduct[] = [];
    amzOrganic.forEach((item, idx) => {
      const rawUrl = String(item?.link || '').trim();
      const asinMatch = rawUrl.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i);
      if (!asinMatch) return;
      const asin = asinMatch[1]!.toUpperCase();
      if (seenAsins.has(asin)) return;
      seenAsins.add(asin);

      const cleanUrl = `https://www.${amazonHost}/dp/${asin}`;
      const snippet = String(item?.snippet || '');
      const parsedPrice = parsePriceFromSnippet(item?.price || snippet, params.defaultCurrency);
      const rating = typeof item?.rating === 'number' ? item.rating : null;
      const reviewCount = typeof item?.ratingCount === 'number' ? Math.round(item.ratingCount) : null;
      const boughtMatch = snippet.match(/(\d+[KkMm]?\+?\s+bought in past month)/i);
      const isBestSeller = /best\s*seller|amazon'?s\s*choice/i.test(`${item?.title || ''} ${snippet}`);

      const badges: string[] = [];
      if (boughtMatch) badges.push(boughtMatch[1]!);
      if (isBestSeller) badges.push('Amazon Best Seller');

      const { trendScore, trendTier } = scoreTrendProduct({
        sourcePlatform: 'amazon',
        rating,
        reviewCount,
        hasBestsellerBadge: isBestSeller,
        hasVelocityBadge: !!boughtMatch,
        position: idx + 1,
      });

      const reasonParts = [
        boughtMatch ? `Doanh số: ${boughtMatch[1]}` : `Amazon Top #${idx + 1}`,
        rating !== null ? `${rating}★` : null,
        reviewCount !== null ? `${reviewCount.toLocaleString('en-US')} đánh giá` : null,
      ].filter(Boolean);

      amzOut.push({
        id: makeProductId('amazon', cleanUrl),
        title: cleanProductTitle(String(item?.title || `Amazon ${asin}`)),
        url: cleanUrl,
        domain: amazonHost,
        storeName: 'Amazon',
        sourcePlatform: 'amazon',
        salePrice: parsedPrice.amount,
        originalPrice: null,
        currency: parsedPrice.currency,
        imageUrl:
          sanitizePublicHttpUrl(item?.imageUrl) ||
          sanitizePublicHttpUrl(item?.thumbnailUrl) ||
          amzImgByAsin.get(asin),
        category: classifyProductGroup(String(item?.title || ''), ''),
        rating,
        reviewCount,
        badges,
        trendScore,
        trendTier,
        reasonVi: reasonParts.join(' · '),
      });
    });

    const serperKey = params.serperApiKey;
    const trimmed = amzOut.slice(0, 6);
    const missingAmz = trimmed.filter((it) => !it.imageUrl).slice(0, 3);
    await Promise.all(
      missingAmz.map(async (item) => {
        const asinMatch = item.url.match(/\/dp\/([A-Z0-9]{10})/i);
        const query = asinMatch?.[1]
          ? `site:${amazonHost} "${asinMatch[1]}"`
          : `site:${amazonHost} "${item.title.slice(0, 56)}"`;
        item.imageUrl = await lookupSerperProductThumbnail(serperKey, query, params.country, 'media-amazon.com');
      })
    );
    return trimmed;
  };

  const fetchGoogleShopping = async (): Promise<DiscoveredTrendProduct[]> => {
    if (!params.serperApiKey) return [];
    const shopData = await serperSearch(
      params.serperApiKey,
      {
        q: params.keyword,
        gl: params.country.toLowerCase(),
        num: 8,
      },
      'shopping'
    );
    const shoppingRows: any[] = Array.isArray(shopData?.shopping) ? shopData.shopping : [];
    const seenShopTitles = new Set<string>();
    const shopOut: DiscoveredTrendProduct[] = [];
    shoppingRows.slice(0, 6).forEach((item, idx) => {
      const title = cleanProductTitle(String(item?.title || ''));
      const link = sanitizePublicHttpUrl(item?.link);
      if (!title || !link) return;
      if (!isShoppingItemRelevantToKeyword(title, params.keyword)) return;
      const normTitle = title.toLowerCase().slice(0, 50);
      if (seenShopTitles.has(normTitle)) return;
      seenShopTitles.add(normTitle);

      const sale = parsePriceFromSnippet(item?.price, params.defaultCurrency);
      const orig = parsePriceFromSnippet(item?.originalPrice, sale.currency);
      const rating = typeof item?.rating === 'number' ? item.rating : null;
      const reviewCount = typeof item?.ratingCount === 'number' ? Math.round(item.ratingCount) : null;
      const sourceMerchant = String(item?.source || 'Google Shopping').trim();
      const badges: string[] = [sourceMerchant];
      if (item?.discount) badges.push(String(item.discount));

      const { trendScore, trendTier } = scoreTrendProduct({
        sourcePlatform: 'google_shopping',
        rating,
        reviewCount,
        hasBestsellerBadge: (reviewCount || 0) >= 300,
        position: idx + 1,
      });

      shopOut.push({
        id: makeProductId('google_shopping', `${sourceMerchant}:${title}`),
        title,
        url: link,
        domain: (() => {
          try {
            const h = new URL(link).hostname.toLowerCase().replace(/^www\./, '');
            return h.includes('google.') ? 'shopping.google.com' : h;
          } catch {
            return 'shopping.google.com';
          }
        })(),
        storeName: sourceMerchant,
        sourcePlatform: 'google_shopping',
        salePrice: sale.amount,
        originalPrice: orig.amount && sale.amount && orig.amount > sale.amount ? orig.amount : null,
        currency: sale.currency,
        imageUrl: sanitizePublicHttpUrl(item?.imageUrl),
        category: classifyProductGroup(title, ''),
        rating,
        reviewCount,
        badges,
        trendScore,
        trendTier,
        reasonVi: `Google Shopping #${idx + 1} (${sourceMerchant})${rating ? ` · ${rating}★` : ''}${reviewCount ? ` (${reviewCount.toLocaleString('en-US')} đánh giá)` : ''}`,
      });
    });
    return shopOut;
  };

  const fetchAmazon = async (): Promise<DiscoveredTrendProduct[]> => {
    const primary = await fetchAmazonViaSerpApi();
    return primary.length > 0 ? primary : fetchAmazonViaSerperFallback();
  };

  const [amzItems, shoppingItems] = await Promise.all([fetchAmazon(), fetchGoogleShopping()]);
  out.push(...amzItems, ...shoppingItems);

  return out;
}

/**
 * 2D. TikTok Viral Videos & TikTok Shop Product Signals
 */
async function collectTikTokTrendingSignals(params: {
  keyword: string;
  country: string;
  defaultCurrency: string;
  apifyApiToken?: string | null;
  serperApiKey?: string | null;
  tavilyApiKey?: string | null;
}): Promise<DiscoveredTrendProduct[]> {
  const out: DiscoveredTrendProduct[] = [];
  const seenUrls = new Set<string>();

  if (params.apifyApiToken) {
    try {
      const apifyUrl = 'https://api.apify.com/v2/acts/clockworks~free-tiktok-scraper/run-sync-get-dataset-items?timeout=25';
      const res = await fetch(apifyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${params.apifyApiToken}`,
        },
        signal: AbortSignal.timeout(28000),
        body: JSON.stringify({
          searchQueries: [params.keyword],
          resultsPerPage: 6,
          shouldDownloadVideos: false,
          shouldDownloadCovers: false,
        }),
      });
      if (res.ok) {
        const items: any[] = await res.json().catch(() => []);
        if (Array.isArray(items) && items.length > 0) {
          items.slice(0, 6).forEach((it, idx) => {
            const rawUrl = String(it?.webVideoUrl || '').trim();
            if (!/^https:\/\/(?:www\.|vm\.)?tiktok\.com\//i.test(rawUrl) || seenUrls.has(rawUrl)) return;
            seenUrls.add(rawUrl);
            const diggCount = typeof it?.diggCount === 'number' ? it.diggCount : null;
            const playCount = typeof it?.playCount === 'number' ? it.playCount : null;
            const isShop = Boolean(it?.hasTikTokShopProduct);
            const isSponsored = Boolean(it?.isAd || it?.isSponsored);
            const author = String(it?.authorMeta?.name || 'TikTok').trim();
            const text = cleanProductTitle(String(it?.text || `TikTok Viral · ${params.keyword}`));
            const badges = [isShop ? 'TikTok Shop ✓' : 'TikTok Apify Live'];
            if (isSponsored) badges.push('TikTok Ads ✓');
            if (playCount) badges.push(`${playCount.toLocaleString('en-US')} views`);
            if (diggCount) badges.push(`${diggCount.toLocaleString('en-US')} tim`);
            const { trendScore, trendTier } = scoreTrendProduct({
              sourcePlatform: 'tiktok',
              isRecent30d: true,
              rating: null,
              reviewCount: diggCount,
              hasBestsellerBadge: isShop && isSponsored,
              hasVelocityBadge: isShop || (playCount || 0) >= 20_000 || (diggCount || 0) >= 1_000,
              position: idx + 1,
            });
            out.push({
              id: makeProductId('tiktok', rawUrl),
              title: text,
              url: rawUrl,
              domain: 'tiktok.com',
              storeName: `@${author}`,
              sourcePlatform: 'tiktok',
              salePrice: null,
              originalPrice: null,
              currency: params.defaultCurrency,
              imageUrl: sanitizePublicHttpUrl(it?.videoMeta?.coverUrl),
              category: classifyProductGroup(text, ''),
              rating: null,
              reviewCount: diggCount,
              badges,
              trendScore,
              trendTier,
              reasonVi: [
                `TikTok Viral (@${author})`,
                playCount ? `${playCount.toLocaleString('en-US')} lượt xem` : null,
                diggCount ? `${diggCount.toLocaleString('en-US')} lượt tim` : null,
              ]
                .filter(Boolean)
                .join(' · '),
            });
          });
          if (out.length > 0) return out;
        }
      }
    } catch {
      // Fall back cleanly to Serper/Tavily index
    }
  }

  const parseTikTokResults = (items: Array<{ title?: string; link?: string; snippet?: string }>) => {
    items.forEach((item, idx) => {
      const rawUrl = String(item.link || '').trim().split('?')[0] || '';
      if (!/^https:\/\/(?:www\.|vm\.)?tiktok\.com\//i.test(rawUrl)) return;
      // Keep direct video, shop product, or discover trend pages
      if (!/\/(?:video|product|view\/product|discover|t)\//i.test(rawUrl)) return;
      if (seenUrls.has(rawUrl)) return;
      seenUrls.add(rawUrl);

      const snippet = String(item.snippet || '');
      const titleRaw = cleanProductTitle(String(item.title || snippet.slice(0, 100) || `TikTok Viral · ${params.keyword}`));
      const price = parsePriceFromSnippet(snippet, params.defaultCurrency);
      const likesMatch = snippet.match(/(\d+(?:\.\d+)?[KkMm]\s*(?:Likes|likes|lượt thích|Views|views))/i);
      const isShop = /tiktok shop|\/product\//i.test(`${rawUrl} ${snippet} ${titleRaw}`);
      const handleMatch = rawUrl.match(/tiktok\.com\/@([^/?#]+)/i);

      const badges: string[] = [isShop ? 'TikTok Shop' : 'TikTok Viral 30d'];
      if (likesMatch) badges.push(likesMatch[1]!);

      const { trendScore, trendTier } = scoreTrendProduct({
        sourcePlatform: 'tiktok',
        isRecent30d: true,
        rating: null,
        reviewCount: null,
        hasVelocityBadge: !!likesMatch || isShop,
        position: idx + 1,
      });

      out.push({
        id: makeProductId('tiktok', rawUrl),
        title: titleRaw,
        url: rawUrl,
        domain: 'tiktok.com',
        storeName: handleMatch ? `@${handleMatch[1]}` : 'TikTok',
        sourcePlatform: 'tiktok',
        salePrice: price.amount,
        originalPrice: null,
        currency: price.currency,
        category: classifyProductGroup(titleRaw, ''),
        rating: null,
        reviewCount: null,
        badges,
        trendScore,
        trendTier,
        reasonVi: [
          isShop ? 'Sản phẩm TikTok Shop đang viral' : 'Video review/unbox lên xu hướng 30 ngày qua',
          likesMatch ? likesMatch[1] : null,
          handleMatch ? `@${handleMatch[1]}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
      });
    });
  };

  const ttKw = formatQueryClause(params.keyword);
  if (params.serperApiKey) {
    const data = await serperSearch(params.serperApiKey, {
      q: `site:tiktok.com ${ttKw} ("TikTok Shop" OR "viral" OR "best gift" OR "link in bio")`,
      gl: params.country.toLowerCase(),
      tbs: 'qdr:m',
      num: 6,
    });
    parseTikTokResults(Array.isArray(data?.organic) ? data.organic : []);
  } else if (params.tavilyApiKey) {
    const rows = await tavilySearch(params.tavilyApiKey, `site:tiktok.com ${ttKw} viral gift`, 6);
    parseTikTokResults(rows.map((r) => ({ title: r.title, link: r.url, snippet: r.content })));
  }

  return out.slice(0, 6);
}

/**
 * 3. Deterministic + Optional Gemini Trend Brief Synthesizer
 */
export function buildHeuristicTrendBrief(params: {
  keyword: string;
  country: string;
  defaultCurrency: string;
  products: DiscoveredTrendProduct[];
  breakoutKeywords: BreakoutKeywordSignal[];
  adClusters: AdVelocityCluster[];
}): NicheTrendBrief {
  const validPrices = params.products
    .map((p) => p.salePrice)
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0 && v < 2000)
    .sort((a, b) => a - b);

  const min = validPrices.length ? validPrices[0]! : null;
  const max = validPrices.length ? validPrices[validPrices.length - 1]! : null;
  const median = validPrices.length
    ? validPrices.length % 2 === 1
      ? validPrices[Math.floor(validPrices.length / 2)]!
      : Math.round(((validPrices[validPrices.length / 2 - 1]! + validPrices[validPrices.length / 2]!) / 2) * 100) / 100
    : null;

  // Count top product formats/categories observed across discovered items
  const formatCounts = new Map<string, number>();
  const FORMAT_DETECTORS: Array<{ label: string; re: RegExp }> = [
    { label: 'Ví da / Phụ kiện EDC khắc tên (Wallet / Keychain / Knife)', re: /wallet|leather|keychain|knife|edc|watch|bracelet/i },
    { label: 'Ly Whiskey / Tumbler / Cốc in thông điệp (Drinkware)', re: /whiskey|glass|decanter|mug|tumbler|cup|flask/i },
    { label: 'Bảng Acrylic / Khung ảnh / Suncatcher / Kẹp che nắng ô tô', re: /acrylic|plaque|frame|map|canvas|suncatcher|visor clip|ornament/i },
    { label: 'Áo thun / Hoodie / Trang phục in quote hài hước', re: /shirt|hoodie|sweater|socks|boxer|apparel/i },
    { label: 'Hộp quà Set / Gadget công nghệ & Sở thích (Golf/BBQ/Outdoor)', re: /box|set|kit|golf|bbq|grill|massage|gadget|tool/i },
  ];

  for (const p of params.products) {
    let matched = false;
    for (const det of FORMAT_DETECTORS) {
      if (det.re.test(p.title)) {
        formatCounts.set(det.label, (formatCounts.get(det.label) || 0) + 1);
        matched = true;
      }
    }
    if (!matched && p.category && p.category !== 'General' && p.category !== 'Khác') {
      formatCounts.set(p.category, (formatCounts.get(p.category) || 0) + 1);
    }
  }

  const topProductFormats = [...formatCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([label, cnt]) => `${label} (${cnt} mẫu nổi bật)`);

  if (topProductFormats.length === 0) {
    topProductFormats.push(
      `Sản phẩm chủ lực khớp trực tiếp "${params.keyword}" trên D2C & Marketplace`,
      'Phiên bản cá nhân hóa tên / ngày kỷ niệm / thông điệp riêng tăng AOV',
      'Combo hộp quà đóng gói sẵn (Gift-ready Box) tối ưu tỷ lệ chuyển đổi'
    );
  }

  const hotCluster = params.adClusters[0];
  const topBreakouts = params.breakoutKeywords.slice(0, 3).map((b) => b.query);
  const winningAngles: string[] = [
    `Góc Cá nhân hóa & Cảm xúc (Sentimental / Custom): đánh vào thông điệp tặng riêng kèm khắc tên/ảnh cho "${params.keyword}".`,
    topBreakouts.length > 0
      ? `Góc Ngách con đang lên tìm kiếm: xoay creative theo cụm "${topBreakouts.join('", "')}".`
      : `Góc Giải quyết bài toán "Khó chọn quà" (For someone who has everything): nhấn mạnh tính độc đáo & hữu dụng hằng ngày.`,
    hotCluster
      ? `Góc Creative từ cụm Ads đang chạy (${hotCluster.velocityLabel}): tham khảo cấu trúc hook "${hotCluster.conceptTitle}".`
      : 'Góc Unboxing & Phản ứng người nhận (3s Reaction Hook): quay khoảnh khắc mở hộp thật cho video TikTok/Reels.',
  ];

  const recommendedActionVi =
    params.products.length > 0
      ? `Tick chọn 3–5 sản phẩm có Trend Score ≥ 70 bên dưới để lưu thẳng vào Radar Ngách (${params.country}), đối chiếu biên lời tại tab Tính lợi nhuận${median ? ` quanh mốc giá trung vị ~${median} ${params.defaultCurrency}` : ''}, sau đó chạy Soi Pháp nhân QC cho các store D2C có gắn nhãn Meta Ads.`
      : `Chọn các từ khóa ngách con gợi ý bên dưới để quét sâu hơn hoặc bấm thêm các Store Shopify đối thủ vào hàng đợi crawl R/TR.`;

  return {
    topProductFormats,
    winningAngles,
    priceSweetSpot: {
      min,
      median,
      max,
      currency: params.defaultCurrency,
      sampleSize: validPrices.length,
    },
    recommendedActionVi,
    provider: 'local_heuristic',
  };
}

async function enhanceBriefWithGemini(
  baseline: NicheTrendBrief,
  context: {
    keyword: string;
    country: string;
    products: DiscoveredTrendProduct[];
    breakoutKeywords: BreakoutKeywordSignal[];
    adClusters: AdVelocityCluster[];
  },
  geminiApiKey?: string | null
): Promise<NicheTrendBrief> {
  const key = geminiApiKey?.trim();
  if (!key || (context.products.length === 0 && context.adClusters.length === 0)) return baseline;

  const models = Array.from(
    new Set([process.env.CRH_GEMINI_API_MODEL?.trim(), 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'].filter((m): m is string => !!m))
  );

  const compactInput = {
    keyword: context.keyword,
    country: context.country,
    sampleProducts: context.products.slice(0, 12).map((p) => ({
      title: p.title,
      platform: p.sourcePlatform,
      price: p.salePrice,
      currency: p.currency,
      reviews: p.reviewCount,
      badges: p.badges,
    })),
    breakoutKeywords: context.breakoutKeywords.slice(0, 8).map((b) => b.query),
    adClusters: context.adClusters.slice(0, 4).map((c) => ({
      concept: c.conceptTitle,
      totalAds: c.totalAds,
      advertisers: c.uniqueAdvertisers,
      new7d: c.newAds7d,
    })),
  };

  for (const model of models) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(6500),
          body: JSON.stringify({
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text:
                      'Bạn là Giám đốc Nghiên cứu Sản phẩm E-commerce & POD quốc tế. Dựa CHỈ trên dữ liệu sản phẩm/từ khóa/cụm quảng cáo thực tế đính kèm, trả về đúng 1 JSON tiếng Việt ngắn gọn, thực chiến gồm: ' +
                      '{"topProductFormats": ["3 dòng phôi/dạng sản phẩm cụ thể đang hot nhất"], "winningAngles": ["3 góc thông điệp/quote/hook chuyển đổi cao nhất"], "recommendedActionVi": "1 câu khuyến nghị chọn kèo & test ads"}.\n\nDữ liệu:\n' +
                      JSON.stringify(compactInput),
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.35,
            },
          }),
        }
      );
      if (!res.ok) continue;
      const json = await res.json().catch(() => null);
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (typeof rawText !== 'string' || !rawText.trim()) continue;
      const cleaned = rawText.replace(/^```json\s*|\s*```$/gi, '').trim();
      const parsed = JSON.parse(cleaned);
      const formats = Array.isArray(parsed?.topProductFormats)
        ? parsed.topProductFormats.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [];
      const angles = Array.isArray(parsed?.winningAngles)
        ? parsed.winningAngles.map((s: unknown) => String(s).trim()).filter(Boolean).slice(0, 4)
        : [];
      const action = typeof parsed?.recommendedActionVi === 'string' ? parsed.recommendedActionVi.trim() : '';
      if (formats.length > 0 && angles.length > 0) {
        return {
          ...baseline,
          topProductFormats: formats,
          winningAngles: angles,
          recommendedActionVi: action || baseline.recommendedActionVi,
          provider: model,
        };
      }
    } catch {
      // Try next fast model or fall back to baseline
    }
  }

  return baseline;
}

/**
 * Orchestrates Multi-Platform Product-First Trend Discovery, Breakout Sub-Niches,
 * and AI/Heuristic Trend Synthesis in parallel.
 */
export async function discoverTrendingProductsAndSignals(params: {
  keyword: string;
  country: string;
  ads: DiscoveredAdCandidate[];
  adClusters: AdVelocityCluster[];
  keys: {
    serperApiKey?: string | null;
    tavilyApiKey?: string | null;
    geminiApiKey?: string | null;
    etsyApiKey?: string | null;
    serpApiKey?: string | null;
    apifyApiToken?: string | null;
    metaAccessToken?: string | null;
  };
}): Promise<{
  trendingProducts: DiscoveredTrendProduct[];
  breakoutKeywords: BreakoutKeywordSignal[];
  trendBrief: NicheTrendBrief;
  telemetry: TrendDiscoveryTelemetry;
}> {
  const country = (params.country || 'US').toUpperCase();
  const defaultCurrency = getMarketInfo(country)?.defaultCurrency || 'USD';

  const [breakoutSettled, etsySettled, shopifySettled, amzShopSettled, tiktokSettled] = await Promise.allSettled([
    collectBreakoutKeywords({
      keyword: params.keyword,
      country,
      serpApiKey: params.keys.serpApiKey,
      serperApiKey: params.keys.serperApiKey,
    }),
    collectEtsyTrendingProducts({
      keyword: params.keyword,
      country,
      defaultCurrency,
      etsyApiKey: params.keys.etsyApiKey,
      serperApiKey: params.keys.serperApiKey,
      tavilyApiKey: params.keys.tavilyApiKey,
    }),
    collectDirectShopifyProducts({
      keyword: params.keyword,
      country,
      defaultCurrency,
      ads: params.ads,
      serperApiKey: params.keys.serperApiKey,
      tavilyApiKey: params.keys.tavilyApiKey,
    }),
    collectAmazonAndShoppingProducts({
      keyword: params.keyword,
      country,
      defaultCurrency,
      serperApiKey: params.keys.serperApiKey,
      serpApiKey: params.keys.serpApiKey,
    }),
    collectTikTokTrendingSignals({
      keyword: params.keyword,
      country,
      defaultCurrency,
      apifyApiToken: params.keys.apifyApiToken,
      serperApiKey: params.keys.serperApiKey,
      tavilyApiKey: params.keys.tavilyApiKey,
    }),
  ]);

  const breakoutRes =
    breakoutSettled.status === 'fulfilled' ? breakoutSettled.value : { items: [], provider: 'fallback' };
  const etsyItems = etsySettled.status === 'fulfilled' ? etsySettled.value : [];
  const shopifyItems = shopifySettled.status === 'fulfilled' ? shopifySettled.value : [];
  const amzShopItems = amzShopSettled.status === 'fulfilled' ? amzShopSettled.value : [];
  const tiktokItems = tiktokSettled.status === 'fulfilled' ? tiktokSettled.value : [];

  const allProducts = [...etsyItems, ...shopifyItems, ...amzShopItems, ...tiktokItems].sort(
    (a, b) => b.trendScore - a.trendScore
  );

  const byPlatform: Record<TrendSourcePlatform, number> = {
    etsy: 0,
    shopify_d2c: 0,
    amazon: 0,
    google_shopping: 0,
    tiktok: 0,
  };
  for (const p of allProducts) {
    byPlatform[p.sourcePlatform] = (byPlatform[p.sourcePlatform] || 0) + 1;
  }

  const baselineBrief = buildHeuristicTrendBrief({
    keyword: params.keyword,
    country,
    defaultCurrency,
    products: allProducts,
    breakoutKeywords: breakoutRes.items,
    adClusters: params.adClusters,
  });

  const trendBrief = await enhanceBriefWithGemini(
    baselineBrief,
    {
      keyword: params.keyword,
      country,
      products: allProducts,
      breakoutKeywords: breakoutRes.items,
      adClusters: params.adClusters,
    },
    params.keys.geminiApiKey
  );

  const missingOptionalKeys: TrendDiscoveryTelemetry['missingOptionalKeys'] = [];
  if (!params.keys.etsyApiKey) {
    missingOptionalKeys.push({
      keyName: 'ETSY_API_KEY',
      label: 'Etsy Open API v3',
      benefit: 'Đang dùng Serper Etsy Index; gắn thêm ETSY_API_KEY để lấy chính xác số lượt thả tim (favorers), views & giờ lên kệ.',
    });
  }
  if (!params.keys.serpApiKey) {
    missingOptionalKeys.push({
      keyName: 'SERPAPI_API_KEY',
      label: 'SerpApi Google Trends',
      benefit: 'Đang dùng Google Autocomplete; gắn thêm SERPAPI_API_KEY để lấy % tăng trưởng Breakout thật từ Google Trends.',
    });
  }
  if (!params.keys.metaAccessToken) {
    missingOptionalKeys.push({
      keyName: 'META_AD_LIBRARY_ACCESS_TOKEN',
      label: 'Meta Ad Library API',
      benefit: 'Đang dùng trình duyệt nội bộ; gắn thêm Meta Token để quét lô lớn quảng cáo nhanh & không bị giới hạn.',
    });
  }
  if (!params.keys.apifyApiToken) {
    missingOptionalKeys.push({
      keyName: 'APIFY_API_TOKEN',
      label: 'Apify TikTok & Ads Cloud',
      benefit: 'Tùy chọn nâng cao khi cần quét sâu TikTok Shop / Creative Center quy mô lớn.',
    });
  }

  const hasSearchKey = Boolean(params.keys.serperApiKey || params.keys.tavilyApiKey || params.keys.etsyApiKey || params.keys.serpApiKey);

  return {
    trendingProducts: allProducts.slice(0, 28),
    breakoutKeywords: breakoutRes.items,
    trendBrief,
    telemetry: {
      trendProducts: {
        status: allProducts.length > 0 ? 'ok' : hasSearchKey ? 'partial' : 'not_configured',
        count: allProducts.length,
        byPlatform,
        message:
          allProducts.length > 0
            ? `Phát hiện ${allProducts.length} sản phẩm đang trend (Etsy: ${byPlatform.etsy}, D2C/Shopify: ${byPlatform.shopify_d2c}, Amazon/Shopping: ${byPlatform.amazon + byPlatform.google_shopping}, TikTok: ${byPlatform.tiktok}).`
            : 'Chưa phát hiện sản phẩm lẻ phù hợp; kiểm tra từ khóa hoặc cấu hình API tìm kiếm.',
      },
      breakoutTrends: {
        status: breakoutRes.provider === 'serpapi_google_trends' ? 'ok' : 'fallback',
        provider: breakoutRes.provider,
        count: breakoutRes.items.length,
        message:
          breakoutRes.provider === 'serpapi_google_trends'
            ? `Đã kéo ${breakoutRes.items.length} từ khóa bứt tốc từ Google Trends.`
            : `Đã gợi ý ${breakoutRes.items.length} ngách con từ Google Autocomplete.`,
      },
      missingOptionalKeys,
    },
  };
}
