import { lookup } from 'node:dns/promises';
import {
  extractShopifyCurrency,
  isPrivateOrInternalIp,
  isSafeExternalUrl,
  parseShopifyCollectionsJson,
  pickShopifyRankCollections,
} from '@crh/extraction';
import { getMarketInfo } from '@crh/shared';
import { generateNicheResearchLinks } from '@crh/connectors';
import { clusterAdsByVelocity, type AdVelocityCluster } from '@crh/analysis';
import { discoverCompetitorAds, type DiscoveredAdCandidate } from './ad-library-collector';
import {
  discoverTrendingProductsAndSignals,
  type BreakoutKeywordSignal,
  type DiscoveredTrendProduct,
  type NicheTrendBrief,
  type TrendDiscoveryTelemetry,
} from './trend-product-hunter';

const MAX_PROBE_BYTES = 1_500_000;

async function isDnsSafePublicHost(hostname: string): Promise<boolean> {
  const clean = hostname.trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!clean || isPrivateOrInternalIp(clean)) return false;
  try {
    const records = await lookup(clean, { all: true });
    if (!records.length) return false;
    return records.every((r) => !isPrivateOrInternalIp(r.address));
  } catch {
    return false;
  }
}

async function readPrefixText(res: Response, maxBytes = 250_000): Promise<string | null> {
  const reader = res.body?.getReader();
  if (!reader) {
    const full = await res.text().catch(() => null);
    return full ? full.slice(0, maxBytes) : null;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - total;
      if (value.byteLength >= remaining) {
        chunks.push(value.subarray(0, remaining));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch {
    return chunks.length > 0 ? Buffer.concat(chunks).toString('utf8') : null;
  }
}

async function readBoundedText(res: Response, maxBytes = MAX_PROBE_BYTES): Promise<string | null> {
  const cl = Number(res.headers.get('content-length') || 0);
  if (Number.isFinite(cl) && cl > maxBytes) return null;
  const reader = res.body?.getReader();
  if (!reader) return res.text().catch(() => null);
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } catch {
    return null;
  }
}

const EXCLUDED_DOMAINS = new Set([
  'facebook.com',
  'fb.com',
  'fb.me',
  'm.facebook.com',
  'l.facebook.com',
  'instagram.com',
  'l.instagram.com',
  'tiktok.com',
  'youtube.com',
  'youtu.be',
  'google.com',
  'google.com.vn',
  'bit.ly',
  'tinyurl.com',
  'linktr.ee',
  'beacons.ai',
  'twitter.com',
  'x.com',
  'pinterest.com',
  'amazon.com',
  'etsy.com',
  'ebay.com',
  'walmart.com',
  'shopee.vn',
  'lazada.vn',
  'tiki.vn',
  'aliexpress.com',
  'alibaba.com',
  'temu.com',
  'wikipedia.org',
  'reddit.com',
  'metastatus.com',
  'meta.com',
  'whatsapp.com',
  'wa.me',
  'messenger.com',
  'apple.com',
  'play.google.com',
  'apps.apple.com',
  'itunes.apple.com',
  'target.com',
  // Editorial magazines, wedding/lifestyle blogs & listicle publishers (never D2C competitor storefronts)
  'theknot.com',
  'womansday.com',
  'thesavvysparrow.com',
  'goodhousekeeping.com',
  'nytimes.com',
  'forbes.com',
  'buzzfeed.com',
  'cosmopolitan.com',
  'gq.com',
  'esquire.com',
  'menshealth.com',
  'oprahdaily.com',
  'countryliving.com',
  'townandcountrymag.com',
  'brides.com',
  'marthastewart.com',
  'realsimple.com',
  'parade.com',
  'today.com',
  'people.com',
  'usatoday.com',
  'businessinsider.com',
  'architecturaldigest.com',
  'glamour.com',
  'allure.com',
  'elle.com',
  'vogue.com',
  'medium.com',
  'quora.com',
  'substack.com',
  'huffpost.com',
  'cnn.com',
  'nbcnews.com',
  'cbsnews.com',
  'blogspot.com',
  'wordpress.com',
  'tumblr.com',
  'wixsite.com',
  'hitched.co.uk',
  'lovetoknow.com',
  'bestlifeonline.com',
]);

function isEditorialListicleUrl(rawUrl: string): boolean {
  try {
    const p = new URL(rawUrl).pathname.toLowerCase();
    if (p.includes('/products/') || p.includes('/collections/')) return false;
    return /\/(?:content|article|articles|blog|blogs|news|story|stories|reviews|roundup|gift-ideas)\//i.test(p);
  } catch {
    return false;
  }
}

export interface DiscoveredStoreCandidate {
  domain: string;
  url: string;
  storeName: string;
  foundVia: 'meta_ads' | 'web_search' | 'manual_batch';
  isShopify: boolean;
  hasBestSellersRank: boolean;
  hasTrendingCollection: boolean;
  bestSellersHandle?: string | null;
  trendingHandle?: string | null;
  sampleProductCount: number;
  sampleTitles: string[];
  adCount: number;
  reachable: boolean;
  relevanceScore: number;
  relevanceLevel: 'high' | 'medium' | 'low';
  matchedTerms: string[];
  storeCurrency?: string | null;
  isBaseStoreCurrency?: boolean;
}

export interface NicheDiscoveryResponse {
  keyword: string;
  matchMode: 'broad' | 'exact';
  country: string;
  stores: DiscoveredStoreCandidate[];
  ads: DiscoveredAdCandidate[];
  adClusters?: AdVelocityCluster[];
  trendingProducts?: DiscoveredTrendProduct[];
  breakoutKeywords?: BreakoutKeywordSignal[];
  trendBrief?: NicheTrendBrief;
  researchLinks: ReturnType<typeof generateNicheResearchLinks>;
  sources: {
    metaAds: { status: 'ok' | 'blocked' | 'skipped'; count: number; message: string };
    webSearch: { status: 'ok' | 'not_configured' | 'error'; provider: string | null; count: number; message: string };
    trendProducts?: TrendDiscoveryTelemetry['trendProducts'];
    breakoutTrends?: TrendDiscoveryTelemetry['breakoutTrends'];
    missingOptionalKeys?: TrendDiscoveryTelemetry['missingOptionalKeys'];
  };
}

export function cleanHost(raw: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    let candidate = raw.trim();
    const normalized = /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`;
    let u = new URL(normalized);
    // Unwrap Facebook / Instagram outbound link shims (l.facebook.com/l.php?u=...)
    if (
      (u.hostname.toLowerCase().endsWith('facebook.com') || u.hostname.toLowerCase().endsWith('instagram.com')) &&
      u.pathname === '/l.php' &&
      u.searchParams.get('u')
    ) {
      candidate = u.searchParams.get('u')!;
      u = new URL(candidate);
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!isSafeExternalUrl(u.toString()).safe) return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || !host.includes('.') || host === 'localhost') return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
    if (EXCLUDED_DOMAINS.has(host)) return null;
    for (const ex of EXCLUDED_DOMAINS) {
      if (host.endsWith(`.${ex}`)) return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function deriveStoreName(domain: string): string {
  const base = domain.replace(/^www\./i, '').split('.')[0] || domain;
  return base
    .replace(/[-_]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map((w) => (w.length <= 3 ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export function extractPrimaryHostFromAd(ad: DiscoveredAdCandidate): string | null {
  let host = ad.landingUrl ? cleanHost(ad.landingUrl) : null;
  if (!host) {
    const textBlob = `${ad.headline || ''} ${ad.adCopy || ''}`;
    const matches = textBlob.match(/\b[a-z0-9][a-z0-9-]{1,40}\.(?:com|co|net|org|io|shop|store|us|uk|gg)\b/gi) || [];
    for (const m of matches) {
      const cleaned = cleanHost(m);
      if (cleaned) {
        host = cleaned;
        break;
      }
    }
  }
  return host;
}

export function extractStoreDomainsFromAds(ads: DiscoveredAdCandidate[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const ad of ads) {
    const host = extractPrimaryHostFromAd(ad);
    if (!host) continue;
    counts.set(host, (counts.get(host) || 0) + 1);
  }
  return counts;
}

async function searchStoresViaPluggableApi(
  keyword: string,
  country: string,
  keys?: { serperApiKey?: string | null; tavilyApiKey?: string | null }
): Promise<{
  status: 'ok' | 'not_configured' | 'error';
  provider: string | null;
  domains: string[];
  searchTitlesByDomain: Map<string, string[]>;
  message: string;
}> {
  const serperKey = keys?.serperApiKey?.trim() || process.env.SERPER_API_KEY?.trim();
  const tavilyKey = keys?.tavilyApiKey?.trim() || process.env.TAVILY_API_KEY?.trim();
  const searchTitlesByDomain = new Map<string, string[]>();
  let serperFailureReason: string | null = null;

  const recordHit = (domain: string, title?: string, url?: string) => {
    const parts: string[] = [];
    if (title?.trim()) parts.push(title.trim());
    if (url) {
      try {
        const slug = new URL(url).pathname.replace(/[/_-]+/g, ' ').trim();
        if (slug.length >= 3) parts.push(slug);
      } catch {
        // ignore invalid url
      }
    }
    if (parts.length > 0) {
      const prev = searchTitlesByDomain.get(domain) || [];
      searchTitlesByDomain.set(domain, [...prev, ...parts].slice(0, 4));
    }
  };

  if (serperKey) {
    try {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: `${keyword} ("/collections/" OR "/products/" OR "Add to cart")`,
          gl: country.toLowerCase(),
          num: 15,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        serperFailureReason = `Serper API trả về HTTP ${res.status}.`;
      } else {
        const data = await res.json();
        const organic: Array<{ link?: string; title?: string }> = Array.isArray(data.organic) ? data.organic : [];
        const domainList: string[] = [];
        const seenDom = new Set<string>();
        for (const o of organic) {
          if (o.link && isEditorialListicleUrl(o.link)) continue;
          const dom = o.link ? cleanHost(o.link) : null;
          if (!dom) continue;
          recordHit(dom, o.title, o.link);
          if (!seenDom.has(dom)) {
            seenDom.add(dom);
            domainList.push(dom);
          }
        }
        const domains = domainList;
        if (domains.length > 0 || !tavilyKey) {
          return {
            status: 'ok',
            provider: 'serper',
            domains,
            searchTitlesByDomain,
            message: `Serper tìm thấy ${domains.length} store tiềm năng trong ngách "${keyword}".`,
          };
        }
        serperFailureReason = 'Serper không trả về tên miền store phù hợp.';
      }
    } catch (err) {
      serperFailureReason = `Lỗi kết nối Serper API: ${err instanceof Error ? err.message : 'timeout'}.`;
    }

    if (!tavilyKey && serperFailureReason) {
      return {
        status: 'error',
        provider: 'serper',
        domains: [],
        searchTitlesByDomain,
        message: serperFailureReason,
      };
    }
  }

  if (tavilyKey) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: `${keyword} online store shopify buy`,
          max_results: 15,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        const tavilyMsg = `Tavily API trả về HTTP ${res.status}.`;
        return {
          status: 'error',
          provider: 'tavily',
          domains: [],
          searchTitlesByDomain,
          message: serperFailureReason ? `${serperFailureReason} Fallback thất bại: ${tavilyMsg}` : tavilyMsg,
        };
      }
      const data = await res.json();
      const results: Array<{ url?: string; title?: string }> = Array.isArray(data.results) ? data.results : [];
      const domainList: string[] = [];
      const seenDom = new Set<string>();
      for (const r of results) {
        if (r.url && isEditorialListicleUrl(r.url)) continue;
        const dom = r.url ? cleanHost(r.url) : null;
        if (!dom) continue;
        recordHit(dom, r.title, r.url);
        if (!seenDom.has(dom)) {
          seenDom.add(dom);
          domainList.push(dom);
        }
      }
      const domains = domainList;
      return {
        status: 'ok',
        provider: 'tavily',
        domains,
        searchTitlesByDomain,
        message: serperFailureReason
          ? `Tavily (dự phòng) tìm thấy ${domains.length} store tiềm năng trong ngách "${keyword}".`
          : `Tavily tìm thấy ${domains.length} store tiềm năng trong ngách "${keyword}".`,
      };
    } catch (err) {
      const tavilyMsg = `Lỗi kết nối Tavily API: ${err instanceof Error ? err.message : 'timeout'}.`;
      return {
        status: 'error',
        provider: 'tavily',
        domains: [],
        searchTitlesByDomain,
        message: serperFailureReason ? `${serperFailureReason} Fallback thất bại: ${tavilyMsg}` : tavilyMsg,
      };
    }
  }

  if (serperFailureReason) {
    return { status: 'error', provider: 'serper', domains: [], searchTitlesByDomain, message: serperFailureReason };
  }

  return {
    status: 'not_configured',
    provider: null,
    domains: [],
    searchTitlesByDomain,
    message: 'Chưa cắm key tìm kiếm Google (tùy chọn — có thể dán trực tiếp trong mục Cài đặt & Cắm Tool). Hệ thống vẫn săn đối thủ qua Meta Ad Library, dán URL hàng loạt và link tra cứu đa sàn.',
  };
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'your', 'our', 'new', 'best', 'shop', 'store', 'online', 'buy', 'set', 'kit', 'pack', 'pro',
  'cho', 'cua', 'choi', 'hang', 'san', 'pham', 'ngach', 'mua', 'ban', 'gia', 'tot',
]);

function normalizeForMatch(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Scores how closely a candidate store matches the user's niche keywords using
 * real Shopify sample product titles, domain/brand name, and linked Meta ad copy.
 * Filters out loosely matched Meta Ads noise (e.g. pet food / health ads matching "box").
 */
export function scoreStoreRelevance(
  candidate: Pick<DiscoveredStoreCandidate, 'domain' | 'storeName' | 'foundVia' | 'sampleTitles'>,
  keywords: string[],
  linkedAds: DiscoveredAdCandidate[] = []
): { relevanceScore: number; relevanceLevel: 'high' | 'medium' | 'low'; matchedTerms: string[] } {
  if (candidate.foundVia === 'manual_batch') {
    return { relevanceScore: 100, relevanceLevel: 'high', matchedTerms: ['URL bạn nhập'] };
  }

  const phrases = Array.from(new Set(keywords.map((k) => normalizeForMatch(k)).filter((k) => k.length >= 2)));
  const tokens = Array.from(
    new Set(
      phrases
        .flatMap((p) => p.split(/\s+/))
        .filter((t) => t.length >= 3 && !STOP_WORDS.has(t))
    )
  );
  if (phrases.length === 0) {
    return { relevanceScore: 50, relevanceLevel: 'medium', matchedTerms: [] };
  }

  const productHaystack = normalizeForMatch((candidate.sampleTitles || []).join(' '));
  const brandHaystack = normalizeForMatch(`${candidate.domain.replace(/\.[a-z]+$/i, '')} ${candidate.storeName}`);
  const adHaystack = normalizeForMatch(
    linkedAds.map((a) => `${a.advertiserName || ''} ${a.headline || ''} ${a.adCopy || ''} ${a.landingUrl || ''}`).join(' ')
  );

  let score = 0;
  const matched = new Set<string>();

  // 1. Exact phrase matches (strongest signal)
  for (const phrase of phrases) {
    if (productHaystack.includes(phrase)) {
      score += 55;
      matched.add(phrase);
    } else if (brandHaystack.includes(phrase.replace(/\s+/g, ''))) {
      score += 50;
      matched.add(phrase);
    } else if (adHaystack.includes(phrase)) {
      score += 42;
      matched.add(phrase);
    }
  }

  // 2. Meaningful token matches across real product titles & brand
  let productTokenHits = 0;
  let brandTokenHits = 0;
  let adTokenHits = 0;
  for (const tok of tokens) {
    const re = new RegExp(`(?:^|\\b)${tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    if (re.test(productHaystack)) {
      productTokenHits++;
      matched.add(tok);
    }
    if (brandHaystack.includes(tok)) {
      brandTokenHits++;
      matched.add(tok);
    }
    if (re.test(adHaystack)) {
      adTokenHits++;
    }
  }

  score += Math.min(40, productTokenHits * 20);
  score += Math.min(30, brandTokenHits * 18);
  // Require at least 2 distinct token hits in ad copy if multi-word query had no exact phrase & no product/brand hit
  if (productTokenHits === 0 && brandTokenHits === 0 && score === 0) {
    if (tokens.length >= 2 && adTokenHits >= 2) score += 20;
    else if (tokens.length === 1 && adTokenHits >= 1) score += 25;
  }

  // Penalty if store has real Shopify product titles & brand but ZERO tokens matched any of them
  if (productHaystack.length > 10 && productTokenHits === 0 && brandTokenHits === 0 && score < 40) {
    score = Math.min(score, 15);
  }

  const clamped = Math.max(0, Math.min(100, score));
  const relevanceLevel: 'high' | 'medium' | 'low' = clamped >= 42 ? 'high' : clamped >= 20 ? 'medium' : 'low';
  return {
    relevanceScore: clamped,
    relevanceLevel,
    matchedTerms: Array.from(matched).slice(0, 4),
  };
}

export async function probeCandidateStore(
  domain: string,
  foundVia: DiscoveredStoreCandidate['foundVia'],
  adCount = 0
): Promise<DiscoveredStoreCandidate> {
  const origin = `https://${domain}`;
  const fallback: DiscoveredStoreCandidate = {
    domain,
    url: origin,
    storeName: deriveStoreName(domain),
    foundVia,
    isShopify: false,
    hasBestSellersRank: false,
    hasTrendingCollection: false,
    bestSellersHandle: null,
    trendingHandle: null,
    sampleProductCount: 0,
    sampleTitles: [],
    adCount,
    reachable: false,
    relevanceScore: foundVia === 'manual_batch' ? 100 : 0,
    relevanceLevel: foundVia === 'manual_batch' ? 'high' : 'low',
    matchedTerms: [],
  };

  const safety = isSafeExternalUrl(origin);
  if (!safety.safe || !(await isDnsSafePublicHost(domain))) return fallback;

  const safeFetch = async (url: string, init: RequestInit): Promise<Response | null> => {
    let current = url;
    for (let hop = 0; hop <= 2; hop++) {
      if (!isSafeExternalUrl(current).safe) return null;
      let parsed: URL;
      try { parsed = new URL(current); } catch { return null; }
      if (!(await isDnsSafePublicHost(parsed.hostname))) return null;
      const res = await fetch(current, { ...init, redirect: 'manual' });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) return res;
        try {
          current = new URL(loc, current).toString();
        } catch {
          return null;
        }
        continue;
      }
      return res;
    }
    return null;
  };

  try {
    const pRes = await safeFetch(`${origin}/products.json?limit=6`, {
      signal: AbortSignal.timeout(5500),
      headers: { Accept: 'application/json', 'User-Agent': 'CommerceResearchHub/1.0' },
    });
    if (pRes && pRes.ok) {
      const pText = await readBoundedText(pRes);
      const json = pText ? JSON.parse(pText) : null;
      const products: Array<{ title?: string }> = Array.isArray(json?.products) ? json.products : [];
      if (products.length > 0) {
        // Dynamically inspect `/collections.json` first to find real store handles for R & TR
        let bestSellerHandles = ['best-sellers', 'bestsellers'];
        let trendingHandles = ['trending', 'viral', 'new-arrivals'];
        try {
          const colRes = await safeFetch(`${origin}/collections.json?limit=250`, {
            signal: AbortSignal.timeout(3500),
            headers: { Accept: 'application/json' },
          });
          if (colRes && colRes.ok) {
            const colTxt = await readBoundedText(colRes);
            const picked = pickShopifyRankCollections(parseShopifyCollectionsJson(colTxt ? JSON.parse(colTxt) : null));
            if (picked.bestSellerHandles.length > 0) {
              bestSellerHandles = Array.from(new Set([...picked.bestSellerHandles.slice(0, 2), ...bestSellerHandles]));
            }
            if (picked.trendingHandles.length > 0) {
              trendingHandles = Array.from(new Set([...picked.trendingHandles.slice(0, 2), ...trendingHandles]));
            }
          }
        } catch {
          // Optional collections index probe
        }

        const firstWorkingHandle = async (handles: string[]): Promise<string | null> => {
          for (const h of handles.slice(0, 3)) {
            const res = await safeFetch(`${origin}/collections/${encodeURIComponent(h)}/products.json?limit=1`, {
              signal: AbortSignal.timeout(3000),
              headers: { Accept: 'application/json' },
            }).catch(() => null);
            if (!res || !res.ok) continue;
            const txt = await readBoundedText(res);
            if (!txt) continue;
            const body = JSON.parse(txt);
            if (Array.isArray(body?.products) && body.products.length > 0) return h;
          }
          return null;
        };

        const [bsHandle, trHandle, homeCurrencyInfo] = await Promise.all([
          firstWorkingHandle(bestSellerHandles),
          firstWorkingHandle(trendingHandles),
          (async (): Promise<{ active: string; isBaseCurrency: boolean } | null> => {
            const homeHtmlRes = await safeFetch(origin, {
              signal: AbortSignal.timeout(3500),
              headers: { Accept: 'text/html', 'User-Agent': 'CommerceResearchHub/1.0' },
            }).catch(() => null);
            if (!homeHtmlRes || !homeHtmlRes.ok) return null;
            const html = await readPrefixText(homeHtmlRes, 220_000);
            return html ? extractShopifyCurrency(html) : null;
          })(),
        ]);
        return {
          ...fallback,
          isShopify: true,
          reachable: true,
          hasBestSellersRank: !!bsHandle,
          hasTrendingCollection: !!trHandle && trHandle !== bsHandle,
          bestSellersHandle: bsHandle,
          trendingHandle: trHandle && trHandle !== bsHandle ? trHandle : null,
          sampleProductCount: products.length,
          sampleTitles: products.map((p) => String(p.title || '').trim()).filter(Boolean).slice(0, 5),
          storeCurrency: homeCurrencyInfo?.active || null,
          isBaseStoreCurrency: homeCurrencyInfo?.isBaseCurrency ?? false,
        };
      }
    }

    // Fallback: verify website is reachable (strictly 2xx/3xx, not 403/405 WAF block)
    const homeRes = await safeFetch(origin, {
      method: 'HEAD',
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'CommerceResearchHub/1.0' },
    }).catch(() => null);
    return {
      ...fallback,
      reachable: !!homeRes && homeRes.status >= 200 && homeRes.status < 400,
    };
  } catch {
    return fallback;
  }
}

export async function discoverNicheLandscape(params: {
  keyword: string;
  keywords?: string[];
  matchMode?: 'broad' | 'exact';
  country?: string;
  seedUrls?: string[];
  scanMetaAds?: boolean;
  scanTrendProducts?: boolean;
  metaAccessToken?: string | null;
  serperApiKey?: string | null;
  tavilyApiKey?: string | null;
  geminiApiKey?: string | null;
  etsyApiKey?: string | null;
  serpApiKey?: string | null;
  apifyApiToken?: string | null;
}): Promise<NicheDiscoveryResponse> {
  const keyword = params.keyword.trim();
  const matchMode = params.matchMode === 'exact' ? 'exact' : 'broad';
  const allKeywords = Array.from(
    new Set([keyword, ...(params.keywords || [])].map((k) => k.trim()).filter((k) => k.length >= 2))
  );
  const country = (params.country || 'US').toUpperCase();
  const researchLinks = generateNicheResearchLinks(keyword, country);

  // When Apify Cloud is active, 1 focused run (16 ads) returns rich commercial ads in ~11s without burning 2x cloud credits
  const scanQueries = allKeywords.slice(0, params.apifyApiToken ? 1 : 2);
  const [metaResults, searchResult] = await Promise.all([
    (async () => {
      if (params.scanMetaAds === false) return [];
      const out = [];
      for (const q of scanQueries) {
        out.push(
          await discoverCompetitorAds({
            query: q,
            platform: 'meta',
            country,
            limit: params.apifyApiToken ? 15 : scanQueries.length > 1 ? 12 : 18,
            metaAccessToken: params.metaAccessToken,
            apifyApiToken: params.apifyApiToken,
            exactPhrase: matchMode === 'exact',
          })
        );
      }
      return out;
    })(),
    searchStoresViaPluggableApi(keyword, country, {
      serperApiKey: params.serperApiKey,
      tavilyApiKey: params.tavilyApiKey,
    }),
  ]);

  const seenAdKey = new Set<string>();
  const mergedAds: DiscoveredAdCandidate[] = [];
  for (const mr of metaResults) {
    for (const ad of mr.candidates) {
      const k = ad.externalAdId || `${ad.advertiserName}::${ad.headline}`;
      if (seenAdKey.has(k)) continue;
      seenAdKey.add(k);
      mergedAds.push(ad);
    }
  }
  const metaPrimary = metaResults[0] || null;
  const anyMetaBlocked = metaResults.some((mr) => mr.blocked);
  const adDomains = extractStoreDomainsFromAds(mergedAds);
  const adsByHost = new Map<string, DiscoveredAdCandidate[]>();
  for (const ad of mergedAds) {
    const host = extractPrimaryHostFromAd(ad);
    if (!host) continue;
    const list = adsByHost.get(host);
    if (list) list.push(ad);
    else adsByHost.set(host, [ad]);
  }

  const candidatesMap = new Map<string, { foundVia: DiscoveredStoreCandidate['foundVia']; adCount: number }>();

  for (const raw of params.seedUrls || []) {
    const h = cleanHost(raw);
    if (h && !candidatesMap.has(h)) candidatesMap.set(h, { foundVia: 'manual_batch', adCount: 0 });
  }

  // Balance Meta Ads domains and Web Search category/storefront domains so neither crowds out the other
  const sortedAdEntries = [...adDomains.entries()].sort((a, b) => b[1] - a[1]);
  for (const [host, count] of sortedAdEntries.slice(0, 8)) {
    const prev = candidatesMap.get(host);
    if (!prev) candidatesMap.set(host, { foundVia: 'meta_ads', adCount: count });
    else prev.adCount += count;
  }
  for (const host of searchResult.domains.slice(0, 10)) {
    if (!candidatesMap.has(host)) candidatesMap.set(host, { foundVia: 'web_search', adCount: 0 });
  }
  for (const [host, count] of sortedAdEntries.slice(8)) {
    const prev = candidatesMap.get(host);
    if (!prev) candidatesMap.set(host, { foundVia: 'meta_ads', adCount: count });
    else prev.adCount += count;
  }

  const allEntries = [...candidatesMap.entries()];
  const manualEntries = allEntries.filter(([, meta]) => meta.foundVia === 'manual_batch');
  const autoEntries = allEntries.filter(([, meta]) => meta.foundVia !== 'manual_batch').slice(0, Math.max(0, 16 - manualEntries.length));
  const toProbe = [...manualEntries, ...autoEntries];
  const probedDomainSet = new Set(toProbe.map(([d]) => d));
  const adClusters = clusterAdsByVelocity(mergedAds);

  const [initialProbedRaw, trendSignals] = await Promise.all([
    Promise.all(toProbe.map(([domain, meta]) => probeCandidateStore(domain, meta.foundVia, meta.adCount))),
    params.scanTrendProducts === false
      ? Promise.resolve(null)
      : discoverTrendingProductsAndSignals({
          keyword,
          country,
          ads: mergedAds,
          adClusters,
          keys: {
            serperApiKey: params.serperApiKey,
            tavilyApiKey: params.tavilyApiKey,
            geminiApiKey: params.geminiApiKey,
            etsyApiKey: params.etsyApiKey,
            serpApiKey: params.serpApiKey,
            apifyApiToken: params.apifyApiToken,
            metaAccessToken: params.metaAccessToken,
          },
        }),
  ]);

  // Promote verified Shopify D2C domains discovered by Trend Product Hunter into candidate stores
  // so multi-category D2C stores (e.g. Faithcorner, Printbelle, Geckocustom, GroovyGuyGifts) get crawled too!
  const d2cMatchedTitlesByDomain = new Map<string, string[]>();
  const extraD2cDomains: string[] = [];
  for (const tp of trendSignals?.trendingProducts || []) {
    if (tp.sourcePlatform !== 'shopify_d2c') continue;
    const dom = cleanHost(tp.url || tp.domain);
    if (!dom) continue;
    const prevTitles = d2cMatchedTitlesByDomain.get(dom) || [];
    if (tp.title) prevTitles.push(tp.title);
    d2cMatchedTitlesByDomain.set(dom, prevTitles);
    if (!probedDomainSet.has(dom) && extraD2cDomains.length < 6) {
      probedDomainSet.add(dom);
      extraD2cDomains.push(dom);
    }
  }

  const extraProbedRaw =
    extraD2cDomains.length > 0
      ? await Promise.all(extraD2cDomains.map((dom) => probeCandidateStore(dom, 'web_search', adDomains.get(dom) || 0)))
      : [];
  const probedRaw = [...initialProbedRaw, ...extraProbedRaw];

  const expectedMarketCurrency = getMarketInfo(country)?.defaultCurrency?.toUpperCase() || null;
  const probed = probedRaw.map((st) => {
    const d2cTitles = d2cMatchedTitlesByDomain.get(st.domain) || [];
    const searchHitTitles = searchResult.searchTitlesByDomain.get(st.domain) || [];
    // Include verified on-niche D2C product titles and actual Google collection/product page titles
    // so multi-category stores (e.g. GroovyGuyGifts) are scored against the actual matched page, not synthetic text.
    const augmentedSampleTitles = Array.from(
      new Set([...d2cTitles, ...(st.sampleTitles || []), ...(st.isShopify ? searchHitTitles : [])])
    );
    const rel = scoreStoreRelevance(
      { ...st, sampleTitles: augmentedSampleTitles },
      allKeywords,
      adsByHost.get(st.domain) || []
    );
    const currencyMismatch =
      st.foundVia !== 'manual_batch' &&
      expectedMarketCurrency &&
      st.isBaseStoreCurrency &&
      st.storeCurrency &&
      st.storeCurrency.toUpperCase() !== expectedMarketCurrency;

    return {
      ...st,
      sampleTitles: Array.from(new Set([...d2cTitles, ...(st.sampleTitles || [])])).slice(0, 6),
      relevanceScore: currencyMismatch ? Math.min(15, rel.relevanceScore) : rel.relevanceScore,
      relevanceLevel: currencyMismatch ? ('low' as const) : rel.relevanceLevel,
      matchedTerms: currencyMismatch ? [`Khác tiền tệ gốc (${st.storeCurrency})`] : rel.matchedTerms,
    };
  });

  const relWeight = { high: 2, medium: 1, low: 0 } as const;
  probed.sort(
    (a, b) =>
      relWeight[b.relevanceLevel] - relWeight[a.relevanceLevel] ||
      Number(b.isShopify) - Number(a.isShopify) ||
      Number(b.hasBestSellersRank) - Number(a.hasBestSellersRank) ||
      Number(b.hasTrendingCollection) - Number(a.hasTrendingCollection) ||
      b.relevanceScore - a.relevanceScore ||
      b.adCount - a.adCount ||
      Number(b.reachable) - Number(a.reachable)
  );

  return {
    keyword,
    matchMode,
    country,
    stores: probed,
    ads: mergedAds,
    adClusters,
    trendingProducts: trendSignals?.trendingProducts || [],
    breakoutKeywords: trendSignals?.breakoutKeywords || [],
    trendBrief: trendSignals?.trendBrief,
    researchLinks,
    sources: {
      metaAds: metaPrimary
        ? {
            status: mergedAds.length === 0 && anyMetaBlocked ? 'blocked' : 'ok',
            count: mergedAds.length,
            message:
              scanQueries.length > 1 && mergedAds.length > 0
                ? `Đã quét ${mergedAds.length} mẫu quảng cáo đang chạy từ ${scanQueries.length} từ khóa (${scanQueries.join(', ')}) trên Meta Ad Library.`
                : anyMetaBlocked && mergedAds.length === 0
                  ? metaResults.find((m) => m.blocked)?.message || metaPrimary.message
                  : metaPrimary.message,
          }
        : { status: 'skipped', count: 0, message: 'Bỏ qua quét Meta Ads theo lựa chọn.' },
      webSearch: {
        status: searchResult.status,
        provider: searchResult.provider,
        count: searchResult.domains.length,
        message: searchResult.message,
      },
      ...(trendSignals
        ? {
            trendProducts: trendSignals.telemetry.trendProducts,
            breakoutTrends: trendSignals.telemetry.breakoutTrends,
            missingOptionalKeys: trendSignals.telemetry.missingOptionalKeys,
          }
        : {}),
    },
  };
}
