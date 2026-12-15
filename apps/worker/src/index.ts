import { dbRepository } from '@crh/db';
import type { CrawledProductInput } from '@crh/db';
import { JobState, CollectionJob, ShopifyDetectionStatus } from '@crh/shared';
import {
  detectBotChallenge,
  detectShopify,
  extractShopifyCurrency,
  extractShopifyPageData,
  extractSitemapsFromRobots,
  extractUnifiedProduct,
  isLikelyProductUrl,
  isNonProductSitemapUrl,
  isPathAllowedByRobots,
  isProductSitemapUrl,
  normalizeUrl,
  parseRetryAfterHeader,
  parseShopifyCollectionsJson,
  parseShopifyProductJs,
  parseShopifyProductsJson,
  parseSitemapXml,
  pickShopifyRankCollections,
  shopifyProductHandle,
} from '@crh/extraction';
import { domainCircuitBreaker } from './circuit-breaker';
import { startQueue, canRequestDomain, recordDomainResult } from './queue';
import { CollectionError, safeFetch } from './safe-fetch';
import { isJsRenderFallbackEnabled, renderPageWithPlaywright } from './js-renderer';

type FetchResult = Awaited<ReturnType<typeof safeFetch>>;

/** Pages often use relative image paths ("../../media/x.jpg"); store them as absolute http(s) URLs or not at all. */
function absoluteHttpUrl(value: string | undefined, base: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const DOMAIN_LAST_ACCESS = new Map<string, number>();
const ROBOTS_CACHE = new Map<string, { body: string | null; expiresAt: number }>();
const JSON_COOLDOWN = new Map<string, number>();
const storeMaxProducts = () => {
  const raw = Number(process.env.CRH_STORE_CRAWL_MAX_PRODUCTS ?? 5000);
  if (raw === 0) return 50000;
  return Math.max(1, Math.min(50000, Number.isFinite(raw) ? raw : 5000));
};
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const baseGapMs = () => Number(process.env.CRH_DOMAIN_GAP_MS ?? 1000);
const MAX_ADAPTIVE_GAP_MS = 30000;
/**
 * Per-domain pacing that follows the source: every 429 doubles the gap for that domain (up to 30 s),
 * every successful response shrinks it by 10% back toward the configured base.
 */
const ADAPTIVE_GAP = new Map<string, number>();
const domainGapMs = (domain?: string) => Math.max(baseGapMs(), (domain && ADAPTIVE_GAP.get(domain)) || 0);
function adaptPace(domain: string, status: number) {
  const current = domainGapMs(domain);
  if (status === 429) ADAPTIVE_GAP.set(domain, Math.min(MAX_ADAPTIVE_GAP_MS, Math.max(current * 2, Number(process.env.CRH_RATE_LIMIT_GAP_MS ?? 5000))));
  else if (status < 400 && ADAPTIVE_GAP.has(domain)) {
    const next = current * 0.9;
    if (next <= baseGapMs()) ADAPTIVE_GAP.delete(domain); else ADAPTIVE_GAP.set(domain, next);
  }
}
export const currentDomainGapMs = domainGapMs;
const storeMaxPages = () => Math.max(1, Math.min(200, Number(process.env.CRH_STORE_CRAWL_MAX_PAGES ?? 40)));
const SHOPIFY_PAGE_SIZE = 250;
const SHOPIFY_FALLBACK_PAGE_SIZES = [250, 50, 20, 10] as const;

function smallerShopifyPageSize(current: number): number | null {
  for (const candidate of SHOPIFY_FALLBACK_PAGE_SIZES) {
    if (candidate < current) return candidate;
  }
  return null;
}

async function fetchShopifyCollectionAdaptive(
  origin: string,
  pathWithoutLimit: string,
  hosts: string[],
  startSize: number
): Promise<{ items: CrawledProductInput[]; rateLimited: boolean }> {
  const candidateSizes = Array.from(new Set([startSize, 50, 20, 10])).sort((a, b) => b - a);
  for (const sz of candidateSizes) {
    const sep = pathWithoutLimit.includes('?') ? '&' : '?';
    const fullUrl = `${origin}${pathWithoutLimit}${sep}limit=${sz}&page=1`;
    try {
      const colProdRes = await politeFetch(fullUrl, hosts, 'application/json');
      if (colProdRes.status === 429) return { items: [], rateLimited: true };
      if (colProdRes.status !== 200) return { items: [], rateLimited: false };
      return { items: parseShopifyProductsJson(JSON.parse(colProdRes.html), origin), rateLimited: false };
    } catch (err) {
      if (err instanceof RateLimitedError) return { items: [], rateLimited: true };
      if (err instanceof CollectionError && err.code === 'RESPONSE_TOO_LARGE') {
        continue;
      }
      return { items: [], rateLimited: false };
    }
  }
  return { items: [], rateLimited: false };
}

/** Environment list (ops) plus the list admins manage in the dashboard. */
export async function allowedHosts(): Promise<string[]> {
  const fromEnv = (process.env.CRH_ALLOWED_COLLECTION_HOSTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const fromDb = await dbRepository.getCollectionHosts().catch(() => [] as string[]);
  return Array.from(new Set([...fromEnv, ...fromDb]));
}

const DOMAIN_QUEUE = new Map<string, Promise<void>>();
/**
 * At most one request per domain per gap, across every request any concurrent job makes
 * (robots, page, JSON). Requests to one domain are chained so concurrent jobs cannot fire together.
 */
function paceDomain(domain: string): Promise<void> {
  const turn = (DOMAIN_QUEUE.get(domain) || Promise.resolve()).then(async () => {
    const wait = domainGapMs(domain) - (Date.now() - (DOMAIN_LAST_ACCESS.get(domain) || 0));
    if (wait > 0) await delay(wait);
    DOMAIN_LAST_ACCESS.set(domain, Date.now());
  });
  const settled = turn.catch(() => undefined);
  DOMAIN_QUEUE.set(domain, settled);
  settled.finally(() => {
    if (DOMAIN_QUEUE.get(domain) === settled) DOMAIN_QUEUE.delete(domain);
  });
  return turn;
}

class RateLimitedError extends CollectionError {
  constructor(public retryAfterSeconds: number) { super('RATE_LIMITED', 'Nguồn giới hạn tốc độ truy cập.'); }
}

async function robotsTxt(origin: string, hosts: string[]): Promise<string | null> {
  const now = Date.now();
  const cached = ROBOTS_CACHE.get(origin);
  if (cached && cached.expiresAt > now) return cached.body;
  if (ROBOTS_CACHE.size > 200) {
    for (const [k, v] of ROBOTS_CACHE.entries()) if (v.expiresAt <= now) ROBOTS_CACHE.delete(k);
  }
  await paceDomain(new URL(origin).hostname);
  const res = await safeFetch(`${origin}/robots.txt`, hosts, Date.now() + 15000, 0, { accept: 'text/plain', maxBytes: 512 * 1024 });
  adaptPace(new URL(origin).hostname, res.status);
  // RFC 9309: 4xx means no restrictions; 5xx or 429 means we cannot know, so we must not crawl yet.
  if (res.status === 429) throw new RateLimitedError(parseRetryAfterHeader(res.retryAfter || '') ?? 60);
  if (res.status >= 500) throw new CollectionError('ROBOTS_UNAVAILABLE', 'Không đọc được robots.txt của nguồn; thử lại sau.');
  const body = res.status === 200 ? res.html : null;
  ROBOTS_CACHE.set(origin, { body, expiresAt: Date.now() + 60 * 60 * 1000 });
  return body;
}

/**
 * Every hop of a redirect chain is a request of its own: it gets the allowlist, robots.txt and per-domain
 * pacing checks (safeFetch alone would only check the allowlist and SSRF rules on redirects).
 */
async function politeFetch(url: string, hosts: string[], accept?: string): Promise<FetchResult> {
  const deadline = Date.now() + 45000;
  let current = url;
  for (let hop = 0; hop <= 3; hop++) {
    const target = new URL(current);
    if (!hosts.includes(target.hostname.toLowerCase())) throw new CollectionError('POLICY_RESTRICTION', 'Tên miền chưa được cho phép thu thập.');
    const robots = await robotsTxt(target.origin, hosts);
    if (robots && !isPathAllowedByRobots(robots, target.pathname + target.search, 'CommerceResearchHub')) {
      throw new CollectionError('ROBOTS_DISALLOWED', `robots.txt của ${target.hostname} không cho phép thu thập đường dẫn này.`);
    }
    await paceDomain(target.hostname);
    const res = await safeFetch(current, hosts, Math.min(deadline, Date.now() + 20000), 0, { ...(accept ? { accept } : {}), followRedirects: false });
    adaptPace(target.hostname, res.status);
    if (!res.location) return res;
    current = res.location;
  }
  throw new CollectionError('REDIRECT_LIMIT', 'Vượt giới hạn chuyển hướng.');
}

// Being asked to slow down is not a failure of the page, so rate-limited jobs get more patience.
const RATE_LIMIT_MAX_ATTEMPTS = 8;
async function scheduleRetry(job: CollectionJob, code: string, seconds: number, message = 'Nguồn tạm thời chưa khả dụng. Giữ nguyên dữ liệu cũ.') {
  const limit = code === 'RATE_LIMITED' ? Math.max(job.maxAttempts, RATE_LIMIT_MAX_ATTEMPTS) : job.maxAttempts;
  await dbRepository.updateJob(job.id, {
    state: job.attemptCount >= limit ? JobState.FAILED : JobState.RETRY_SCHEDULED,
    runAfter: new Date(Date.now() + seconds * 1000 + Math.random() * 1000).toISOString(),
    errorCode: code, errorCategory: code.toLowerCase(), errorMessage: message,
  });
}

const blocked = (job: CollectionJob, code: string, message: string) =>
  dbRepository.updateJob(job.id, { state: JobState.BLOCKED, errorCode: code, errorCategory: code.toLowerCase(), errorMessage: message });
const partial = (job: CollectionJob, code: string, message: string) =>
  dbRepository.updateJob(job.id, { state: JobState.PARTIAL, errorCode: code, errorCategory: code.toLowerCase(), errorMessage: message });

async function recordBlock(domain: string, reason: string) {
  if (process.env.VITEST) domainCircuitBreaker.recordBlock(domain, reason); else await recordDomainResult(domain, false);
}
async function recordSuccess(domain: string) {
  if (process.env.VITEST) domainCircuitBreaker.recordSuccess(domain); else await recordDomainResult(domain, true);
}

/** Returns true when the response ended the job (retry scheduled or blocked). */
async function handleUnusableResponse(job: CollectionJob, domain: string, response: FetchResult): Promise<boolean> {
  if (response.status === 429) {
    const seconds = parseRetryAfterHeader(response.retryAfter || '') ?? 60;
    await scheduleRetry(job, 'RATE_LIMITED', Math.max(seconds, 60), 'Nguồn giới hạn tốc độ truy cập; tự thử lại sau thời gian nguồn yêu cầu.');
    return true;
  }
  if (response.status >= 500 || response.status === 408) { await scheduleRetry(job, 'SOURCE_DOWN', 60); return true; }
  const challenge = detectBotChallenge(response.status, response.html);
  if (challenge.isBlocked) {
    await recordBlock(domain, challenge.reason || 'Source blocked');
    await blocked(job, challenge.category || 'SOURCE_BLOCKED', 'Nguồn yêu cầu xác minh hoặc từ chối truy cập. Giữ nguyên dữ liệu cũ; dùng nhập tay/CSV.');
    return true;
  }
  if (response.status !== 200) { await blocked(job, `HTTP_${response.status}`, 'Nguồn không trả về trang thành công. Giữ nguyên dữ liệu cũ.'); return true; }
  return false;
}

async function crawlProduct(job: CollectionJob, hosts: string[], domain: string) {
  const response = await politeFetch(job.targetUrl, hosts);
  if (await handleUnusableResponse(job, domain, response)) return;
  const extracted = extractUnifiedProduct(response.html, response.url);
  let item: CrawledProductInput = {
    url: job.targetUrl,
    title: extracted.title && extracted.title !== 'Sản phẩm không có tiêu đề' ? extracted.title : '',
    salePrice: extracted.salePrice != null && Number.isFinite(extracted.salePrice) ? extracted.salePrice : null,
    originalPrice: extracted.originalPrice ?? null,
    brand: extracted.brand || undefined,
    category: extracted.category || undefined,
    description: extracted.description || undefined,
    imageUrl: absoluteHttpUrl(extracted.imageUrl, response.url),
    additionalImages: (extracted.additionalImages || []).map((u) => absoluteHttpUrl(u, response.url)).filter((u): u is string => !!u),
    variants: (extracted.variants || []).map((v) => ({ title: v.title, sku: v.sku, price: v.price ?? null, isAvailable: v.isAvailable })),
  };
  // Currency must come from the source (metadata or the storefront's own currency setting), never a default.
  const storefrontCurrency = extractShopifyCurrency(response.html);
  let currency = extracted.currency || storefrontCurrency?.active;

  const handle = shopifyProductHandle(response.url);
  const isShopify = !!storefrontCurrency || detectShopify(response.html).status === ShopifyDetectionStatus.CONFIRMED;
  // Collection paths, ?variant= and the pre-redirect host all point to the same Shopify product; the store
  // crawl saves it as <origin>/products/<handle>, so a page crawl must use that URL too or it creates a copy.
  const canonicalUrl = handle && isShopify ? `${new URL(response.url).origin}/products/${encodeURIComponent(handle)}` : job.targetUrl;
  item.url = canonicalUrl;
  if (handle && isShopify) {
    // The storefront product JSON has the compare-at price and every variant, which page metadata lacks.
    if ((JSON_COOLDOWN.get(domain) || 0) < Date.now()) try {
      const js = await politeFetch(`${new URL(response.url).origin}/products/${encodeURIComponent(handle)}.js`, hosts, 'application/json');
      // A rate-limited JSON endpoint does not invalidate the page data; stop asking it for a while.
      if (js.status === 429) JSON_COOLDOWN.set(domain, Date.now() + (parseRetryAfterHeader(js.retryAfter || '') ?? 60) * 1000 * 10);
      const parsed = js.status === 200 ? parseShopifyProductJs(JSON.parse(js.html), job.targetUrl) : null;
      if (parsed && parsed.salePrice != null && (storefrontCurrency?.active || currency)) {
        item = { ...item, ...parsed, url: canonicalUrl, title: parsed.title || item.title, brand: parsed.brand || item.brand };
        // .js prices are in the session's presentment currency, which is what Shopify.currency.active names.
        currency = storefrontCurrency?.active || currency;
      }
    } catch (error) {
      // Page data alone is still valid; a rate limit on the JSON request must still stop the job.
      if (error instanceof RateLimitedError) throw error;
      if (!(error instanceof SyntaxError) && !(error instanceof CollectionError)) throw error;
    }
  }

  if (isShopify && item.salePrice != null) {
    // Fill what the product JSON would have given us from data already present in the page.
    const pageData = extractShopifyPageData(response.html, item.salePrice);
    if ((item.variants?.length || 0) <= 1 && pageData.variants.length > 1) item.variants = pageData.variants;
    if (item.originalPrice == null && pageData.compareAtPrice != null) item.originalPrice = pageData.compareAtPrice;
  }

  // Optional built-in headless Playwright JS-rendering fallback for client-rendered SPA storefronts
  // (only invoked after allowlist + robots.txt + HTTP 200 already succeeded natively).
  if ((!item.title || item.salePrice == null || !currency) && isJsRenderFallbackEnabled()) {
    const rendered = await renderPageWithPlaywright(response.url);
    if (rendered?.html) {
      const renderedChallenge = detectBotChallenge(200, rendered.html);
      if (renderedChallenge.isBlocked) {
        await recordBlock(domain, renderedChallenge.reason || 'Source blocked');
        await blocked(job, renderedChallenge.category || 'SOURCE_BLOCKED', 'Nguồn yêu cầu xác minh hoặc từ chối truy cập. Giữ nguyên dữ liệu cũ; dùng nhập tay/CSV.');
        return;
      }
      const reExtracted = extractUnifiedProduct(rendered.html, rendered.url);
      const reCurrency = reExtracted.currency || extractShopifyCurrency(rendered.html)?.active;
      if (!item.title && reExtracted.title && reExtracted.title !== 'Sản phẩm không có tiêu đề') item.title = reExtracted.title;
      if (item.salePrice == null && reExtracted.salePrice != null && Number.isFinite(reExtracted.salePrice)) item.salePrice = reExtracted.salePrice;
      if (item.originalPrice == null && reExtracted.originalPrice != null) item.originalPrice = reExtracted.originalPrice;
      if (!currency && reCurrency) currency = reCurrency;
      if (!item.brand && reExtracted.brand) item.brand = reExtracted.brand;
      if (!item.category && reExtracted.category) item.category = reExtracted.category;
      if (!item.description && reExtracted.description) {
        item.description = reExtracted.description.slice(0, 1500);
      }
      if (!item.imageUrl && reExtracted.imageUrl) item.imageUrl = absoluteHttpUrl(reExtracted.imageUrl, rendered.url);
      if ((!item.additionalImages || item.additionalImages.length === 0) && reExtracted.additionalImages?.length) {
        item.additionalImages = reExtracted.additionalImages.map((u) => absoluteHttpUrl(u, rendered.url)).filter((u): u is string => !!u);
      }
      if ((!item.variants || item.variants.length === 0) && reExtracted.variants?.length) {
        item.variants = reExtracted.variants.map((v) => ({ title: v.title, sku: v.sku, price: v.price ?? null, isAvailable: v.isAvailable }));
      }
    }
  }

  if (!item.title || item.salePrice == null || !currency) {
    await partial(job, 'PARSER_INCOMPLETE', 'Trang không công bố đủ tên, giá hoặc tiền tệ dưới dạng dữ liệu có cấu trúc. Không thay đổi sản phẩm/snapshot cũ.');
    return;
  }
  await dbRepository.recordCollectionResult(job, { ...item, currency });
  await recordSuccess(domain);
}

async function crawlStore(job: CollectionJob, hosts: string[], domain: string) {
  const home = await politeFetch(`${new URL(job.targetUrl).origin}/`, hosts);
  if (await handleUnusableResponse(job, domain, home)) return;
  // Use the host the store redirected to (bare domain → www), so product URLs match page crawls.
  const origin = new URL(home.url).origin;
  const currency = extractShopifyCurrency(home.html);
  const isShopify = !!currency || detectShopify(home.html).status === ShopifyDetectionStatus.CONFIRMED;
  if (!isShopify) {
    // Generic multi-platform fallback (WooCommerce, BigCommerce, Magento, etc.) via robots.txt & XML sitemaps.
    const queuedFromSitemap = await queueFromSitemap(job, hosts, domain, origin, { isShopify: false });
    if (!queuedFromSitemap) {
      await partial(job, 'STORE_NOT_SHOPIFY', 'Store không phải Shopify và không có sitemap sản phẩm công khai. Hãy gửi từng URL sản phẩm.');
    }
    return;
  }
  if (!currency || !currency.isBaseCurrency) {
    await partial(job, 'CURRENCY_UNKNOWN', 'Store đang hiển thị tiền tệ quy đổi nên không xác định được tiền tệ gốc của catalog. Gửi từng URL sản phẩm để lấy giá theo tiền tệ hiển thị.');
    return;
  }

  const items: CrawledProductInput[] = [];
  const seenItemUrls = new Set<string>();
  let stop: { code: string; message: string } | undefined;
  let activePageSize: number = SHOPIFY_PAGE_SIZE;
  const targetMaxProducts = storeMaxProducts();
  const maxPages = storeMaxPages();

  for (let page = 1; page <= maxPages; page++) {
    let res: FetchResult;
    try {
      res = await politeFetch(`${origin}/products.json?limit=${activePageSize}&page=${page}`, hosts, 'application/json');
    } catch (err) {
      if (err instanceof CollectionError && err.code === 'RESPONSE_TOO_LARGE') {
        const nextSize = smallerShopifyPageSize(activePageSize);
        if (nextSize !== null) {
          const prevOffset = (page - 1) * activePageSize;
          const nextPage = Math.floor(prevOffset / nextSize) + 1;
          activePageSize = nextSize;
          if (nextPage > maxPages) {
            stop = {
              code: 'PAGE_LIMIT',
              message: `Đã thu thập nhanh ${items.length.toLocaleString('en-US')} sản phẩm đầu + bảng xếp hạng R/TR của store.`,
            };
            break;
          }
          page = nextPage - 1; // loop `page++` advances to `nextPage`
          continue;
        }
        if (items.length > 0) {
          stop = {
            code: 'RESPONSE_TOO_LARGE',
            message: `Trang sản phẩm vượt giới hạn dung lượng ở trang ${page}; đã lưu ${items.length.toLocaleString('en-US')} sản phẩm thu được.`,
          };
          break;
        }
      }
      throw err;
    }
    if (res.status !== 200) {
      // Shopify often refuses anonymous /products.json (429 local_rate_limited) while pages stay public.
      if (page === 1 && [403, 404, 429].includes(res.status)) { await queueFromSitemap(job, hosts, domain, origin, { isShopify: true, catalogStatus: res.status }); return; }
      if (page === 1) { if (!(await handleUnusableResponse(job, domain, res))) await blocked(job, `HTTP_${res.status}`, 'Store không công khai catalog JSON.'); return; }
      stop = { code: res.status === 429 ? 'RATE_LIMITED' : `HTTP_${res.status}`, message: `Nguồn dừng trả dữ liệu ở trang ${page}; đã lưu phần thu được. Chạy lại sau để lấy tiếp.` };
      break;
    }
    let batch;
    try { batch = parseShopifyProductsJson(JSON.parse(res.html), origin); }
    catch { stop = { code: 'PARSER_UNSUPPORTED', message: `Không đọc được catalog JSON ở trang ${page}; đã lưu phần thu được.` }; break; }
    for (const item of batch) {
      if (!seenItemUrls.has(item.url)) {
        seenItemUrls.add(item.url);
        items.push(item);
      }
    }
    if (batch.length < activePageSize) break;
    if (items.length >= targetMaxProducts || page === maxPages) {
      stop = { code: 'PAGE_LIMIT', message: `Đã thu thập nhanh ${items.length.toLocaleString('en-US')} sản phẩm đầu + bảng xếp hạng R/TR của store.` };
      break;
    }
  }
  if (!items.length && !stop) { await partial(job, 'EMPTY_CATALOG', 'Store không có sản phẩm công khai.'); return; }

  // Best-effort Shopify ranking discovery: strictly respects robots.txt, allowlist & rate limits.
  // Shopify's default robots.txt disallows `/collections/*sort_by*`, so we first probe clean named
  // best-seller collections (`/collections/best-sellers/products.json`, `/collections/best-selling/products.json`)
  // and fall back to `?sort_by=best-selling` only if robots.txt allows it. Never fails the catalog crawl.
  // Run best-sellers & trending collection discovery on healthy crawls and PAGE_LIMIT crawls
  // (large POD stores always hit PAGE_LIMIT; only skip on rate-limit/HTTP errors).
  if ((!stop || stop.code === 'PAGE_LIMIT' || stop.code === 'RESPONSE_TOO_LARGE') && items.length > 0) {
    const itemByUrl = new Map<string, CrawledProductInput>();
    for (const item of items) itemByUrl.set(item.url, item);

    // Dynamic Shopify collection discovery: inspect `/collections.json` first to pick each
    // store's actual best-seller (`R`) and trending/viral/new-arrival (`TR`) collection handles.
    let dynamicBestSellerHandles: string[] = [];
    let dynamicTrendingHandles: string[] = [];
    let rankPassRateLimited = false;
    try {
      const colRes = await politeFetch(`${origin}/collections.json?limit=250`, hosts, 'application/json');
      if (colRes.status === 429) {
        rankPassRateLimited = true;
      } else if (colRes.status === 200) {
        const parsedCols = parseShopifyCollectionsJson(JSON.parse(colRes.html));
        const picked = pickShopifyRankCollections(parsedCols);
        dynamicBestSellerHandles = picked.bestSellerHandles.slice(0, 4);
        dynamicTrendingHandles = picked.trendingHandles.slice(0, 4);
      }
    } catch (err) {
      if (err instanceof RateLimitedError) rankPassRateLimited = true;
      // Optional collection index probe; fall back cleanly to well-known handles below.
    }

    const dedupeHandles = (handles: string[]) => Array.from(new Set(handles.map((h) => h.trim().toLowerCase()).filter(Boolean)));
    const bsHandles = dedupeHandles([...dynamicBestSellerHandles, 'best-sellers', 'best-selling', 'bestsellers', 'top-sellers']);
    const bestSellerEndpoints = [
      ...bsHandles.map((h) => ({
        path: `/collections/${encodeURIComponent(h)}/products.json`,
        source: `shopify_collection:${h}`,
      })),
      {
        path: `/collections/all/products.json?sort_by=best-selling`,
        source: 'shopify_best_selling',
      },
    ];

    let matchedBestSellerHandle: string | null = null;
    if (!rankPassRateLimited) {
      for (const candidate of bestSellerEndpoints) {
        const { items: bestSellers, rateLimited } = await fetchShopifyCollectionAdaptive(
          origin,
          candidate.path,
          hosts,
          activePageSize
        );
        if (rateLimited) {
          rankPassRateLimited = true;
          break;
        }
        if (bestSellers.length === 0) continue;
        const handleMatch = candidate.source.startsWith('shopify_collection:')
          ? candidate.source.slice('shopify_collection:'.length)
          : null;
        matchedBestSellerHandle = handleMatch;
        bestSellers.forEach((bs, idx) => {
          const rank = idx + 1;
          const existing = itemByUrl.get(bs.url);
          if (existing) {
            if (existing.salesRank == null) {
              existing.salesRank = rank;
              existing.rankScope = 'shop';
              existing.rankSource = candidate.source;
            }
          } else if (bs.salePrice != null) {
            const enriched: CrawledProductInput = {
              ...bs,
              salesRank: rank,
              rankScope: 'shop',
              rankSource: candidate.source,
            };
            items.push(enriched);
            itemByUrl.set(bs.url, enriched);
          }
        });
        break;
      }
    }

    // Dynamic trending/viral/rising collection probe (avoiding whichever handle was already used for R)
    const trHandles = dedupeHandles([
      ...dynamicTrendingHandles,
      'trending',
      'trending-now',
      'viral',
      'tiktok-viral',
      'hot',
      'new-arrivals',
      '2026-trending',
    ]).filter((h) => h !== matchedBestSellerHandle);

    if (!rankPassRateLimited) {
      for (const handle of trHandles) {
        const { items: trendingItems, rateLimited } = await fetchShopifyCollectionAdaptive(
          origin,
          `/collections/${encodeURIComponent(handle)}/products.json`,
          hosts,
          activePageSize
        );
        if (rateLimited) break;
        if (trendingItems.length === 0) continue;
        const trSource = `shopify_collection:${handle}`;
        trendingItems.forEach((trItem, idx) => {
          const rank = idx + 1;
          const existing = itemByUrl.get(trItem.url);
          if (existing) {
            if (existing.trendingRank == null) {
              existing.trendingRank = rank;
              existing.rankScope = existing.rankScope || 'shop';
              existing.rankSource = existing.rankSource || trSource;
            }
          } else if (trItem.salePrice != null) {
            const enriched: CrawledProductInput = {
              ...trItem,
              trendingRank: rank,
              rankScope: 'shop',
              rankSource: trSource,
            };
            items.push(enriched);
            itemByUrl.set(trItem.url, enriched);
          }
        });
        break;
      }
    }
  }

  await dbRepository.recordStoreCrawl(job, currency.active, items, stop);
  await recordSuccess(domain);
}

const MAX_SITEMAP_FETCHES = 100;

/**
 * Multi-stage sitemap product discovery (inspired by WaterCrawl's SitemapScrapper):
 * 1. Read `Sitemap:` directives from robots.txt; fall back to `/sitemap.xml` and `/sitemap_index.xml`.
 * 2. Traverse nested `<sitemapindex>` files (including `.xml.gz`) prioritizing product sitemaps and skipping blogs/pages.
 * 3. Deduplicate product URLs against both the discovered set and already-pending workspace crawl jobs.
 * Returns `true` if the job was finalized here, or `false` (for non-Shopify stores without a usable product sitemap).
 */
async function queueFromSitemap(
  job: CollectionJob,
  hosts: string[],
  domain: string,
  origin: string,
  options: { isShopify: boolean; catalogStatus?: number }
): Promise<boolean> {
  const robots = await robotsTxt(origin, hosts).catch(() => null);
  const fromRobots = extractSitemapsFromRobots(robots, origin);
  const seedSitemaps = fromRobots.length ? fromRobots : [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`];
  const fallbackSeeds = fromRobots.length ? [`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`] : [];

  const visitedSitemaps = new Set<string>();
  const sitemapQueue: string[] = [...seedSitemaps];
  const discoveredUrls = new Set<string>();
  const allowedOriginHost = new URL(origin).hostname.toLowerCase();
  const targetDomain = domain.toLowerCase();
  const maxProducts = storeMaxProducts();
  let fetchedAnySitemap = false;
  let sitemapFetches = 0;

  const enqueueSitemap = (url: string, front = false) => {
    try {
      const host = new URL(url).hostname.toLowerCase();
      if (!hosts.includes(host)) return;
    } catch {
      return;
    }
    if (visitedSitemaps.has(url) || sitemapQueue.includes(url)) return;
    if (front) sitemapQueue.unshift(url);
    else sitemapQueue.push(url);
  };

  while (sitemapQueue.length > 0 && sitemapFetches < MAX_SITEMAP_FETCHES && discoveredUrls.size < maxProducts) {
    const nextUrl = sitemapQueue.shift()!;
    if (visitedSitemaps.has(nextUrl)) continue;
    visitedSitemaps.add(nextUrl);
    sitemapFetches++;

    let res: FetchResult;
    try {
      res = await politeFetch(nextUrl, hosts, 'application/xml,text/xml,application/gzip');
    } catch (error) {
      if (error instanceof RateLimitedError) throw error;
      if (error instanceof CollectionError && error.code === 'ROBOTS_UNAVAILABLE') throw error;
      continue;
    }
    if (res.status !== 200) continue;
    fetchedAnySitemap = true;

    const parsed = parseSitemapXml(res.html, origin);
    // Prioritize product sitemaps and skip obvious blog/page/category sitemaps
    const productChildSitemaps = parsed.sitemaps.filter((u) => isProductSitemapUrl(u));
    const otherChildSitemaps = parsed.sitemaps.filter((u) => !isProductSitemapUrl(u) && !isNonProductSitemapUrl(u));
    for (const s of [...productChildSitemaps].reverse()) enqueueSitemap(s, true);
    if (!productChildSitemaps.length) {
      for (const s of otherChildSitemaps.slice(0, 5)) enqueueSitemap(s, false);
    }

    for (const rawUrl of parsed.urls) {
      if (discoveredUrls.size >= maxProducts) break;
      if (!isLikelyProductUrl(rawUrl, { shopifyOnly: options.isShopify })) continue;
      let normalized: string;
      try {
        const u = new URL(rawUrl);
        const h = u.hostname.toLowerCase();
        if (h !== targetDomain && h !== allowedOriginHost) continue;
        normalized = normalizeUrl(u.href);
      } catch {
        continue;
      }
      discoveredUrls.add(normalized);
    }

    // If we found products from primary sitemaps (e.g. /sitemap.xml), don't waste requests probing /sitemap_index.xml
    if (discoveredUrls.size > 0 && sitemapQueue.every((u) => u === `${origin}/sitemap_index.xml`)) break;

    if (sitemapQueue.length === 0 && discoveredUrls.size === 0 && fallbackSeeds.length > 0) {
      for (const fb of fallbackSeeds.splice(0)) enqueueSitemap(fb);
    }
  }

  if (!fetchedAnySitemap) {
    if (!options.isShopify) return false;
    if (options.catalogStatus === 429) await scheduleRetry(job, 'RATE_LIMITED', 600, 'Store giới hạn catalog JSON và không có sitemap công khai; thử lại sau.');
    else await blocked(job, `HTTP_${options.catalogStatus ?? 404}`, 'Store không công khai catalog JSON và không có sitemap.');
    return true;
  }

  const sameHost = [...discoveredUrls];
  if (options.isShopify) {
    // The store page already proved this is Shopify (Shopify.currency) before we got here.
    const bare = (h: string) => h.toLowerCase().replace(/^www\./, '');
    const store = (await dbRepository.getStores(job.workspaceId)).find((s) => bare(s.domain) === bare(domain));
    if (store && store.shopifyStatus !== ShopifyDetectionStatus.CONFIRMED) {
      await dbRepository.updateStore(store.id, { shopifyStatus: ShopifyDetectionStatus.CONFIRMED, shopifyConfidence: 1, shopifyEvidence: [...(store.shopifyEvidence || []).filter((e) => !/chưa kiểm tra/i.test(e)), 'Trang chủ có Shopify.currency (storefront Shopify)'] });
    }
  }

  if (!sameHost.length) {
    if (!options.isShopify) return false;
    await partial(job, 'EMPTY_CATALOG', 'Sitemap không liệt kê sản phẩm nào.');
    return true;
  }

  // Batch-enqueue all discovered product URLs in one atomic DB transaction (fast even for 3,000+ SKU stores).
  const toEnqueue = sameHost.slice(0, maxProducts).map((url) => ({
    workspaceId: job.workspaceId,
    targetUrl: url,
    domain: new URL(url).hostname,
    kind: 'product_scrape' as const,
    market: job.market,
    state: JobState.QUEUED,
    priority: 2,
    attemptCount: 0,
    maxAttempts: 3,
    isDemo: false,
    storeId: job.storeId,
  }));
  const batchRes = await dbRepository.createJobsBatch(toEnqueue);
  const queued = batchRes.queued;
  const alreadyPending = batchRes.alreadyPending;
  const skipped = (sameHost.length - toEnqueue.length) + batchRes.skippedLimit;
  const prefix = options.isShopify
    ? `Store chặn catalog JSON (HTTP ${options.catalogStatus}); đã xếp ${queued} trang sản phẩm từ sitemap vào hàng đợi`
    : `Đã phát hiện sản phẩm từ sitemap (nền tảng ngoài Shopify); đã xếp ${queued} trang sản phẩm vào hàng đợi`;
  const details = [
    alreadyPending ? `${alreadyPending} trang đã có trong hàng đợi` : '',
    skipped ? `còn ${skipped} trang chưa xếp do giới hạn` : '',
  ].filter(Boolean).join(', ');
  await dbRepository.updateJob(job.id, {
    state: JobState.SUCCEEDED,
    lastSuccessfulAt: new Date().toISOString(),
    resultSummary: `${prefix}${details ? ` (${details})` : ''}. Kết quả từng sản phẩm hiện dần trong lịch sử crawl.`,
    errorCode: null, errorCategory: null, errorMessage: null,
  });
  return true;
}

export async function processJob(jobId: string) {
  if (process.env.CRH_COLLECTION_ENABLED !== 'true') return;
  const candidate = (await dbRepository.getJobs()).find((j) => j.id === jobId);
  if (!candidate || candidate.isDemo) return;
  const hosts = await allowedHosts();
  const domain = new URL(candidate.targetUrl).hostname;
  const job = await dbRepository.claimJob(jobId);
  if (!job) return;
  const cb = process.env.VITEST ? domainCircuitBreaker.canRequest(domain) : { allowed: await canRequestDomain(domain) };
  if (!cb.allowed) { await blocked(job, 'DOMAIN_CIRCUIT_OPEN', 'Nguồn đang tạm ngắt sau nhiều lần bị chặn. Dùng nhập tay/CSV hoặc thử lại sau 30 phút.'); return; }
  try {
    if (job.kind === 'ad_check') { await blocked(job, 'UNSUPPORTED_JOB_KIND', 'Chưa có collector được nghiệm thu cho loại tác vụ này.'); return; }
    if (job.kind === 'store_check') await crawlStore(job, hosts, domain);
    else await crawlProduct(job, hosts, domain);
  } catch (error) {
    if (error instanceof RateLimitedError) {
      await scheduleRetry(job, 'RATE_LIMITED', Math.max(error.retryAfterSeconds, 60), 'Nguồn giới hạn tốc độ truy cập; tự thử lại sau thời gian nguồn yêu cầu.');
    } else if (error instanceof CollectionError) {
      if (['TIMEOUT', 'FETCH_ERROR', 'ROBOTS_UNAVAILABLE'].includes(error.code)) await scheduleRetry(job, error.code, 60);
      else await blocked(job, error.code, error.message);
    } else {
      console.error('[WORKER] Internal job failure:', jobId, error);
      await dbRepository.updateJob(job.id, {
        state: JobState.FAILED,
        errorCode: 'INTERNAL_ERROR',
        errorCategory: 'internal',
        errorMessage: error instanceof Error ? error.message.slice(0, 300) : 'Lỗi nội bộ khi xử lý job.',
      });
    }
  }
}

/** Re-crawls each allowed competitor store on a fixed interval (default 72h for full catalog; daily R/TR is handled by runScheduledRankPulse). */
export async function enqueueScheduledRecrawls(now = Date.now()) {
  const hours = Number(process.env.CRH_AUTO_RECRAWL_HOURS ?? 72);
  if (process.env.CRH_COLLECTION_ENABLED !== 'true' || !(hours > 0)) return 0;
  const hosts = await allowedHosts();
  const jobs = await dbRepository.getJobs();
  let created = 0;
  for (const workspace of await dbRepository.getWorkspaces()) {
    for (const store of await dbRepository.getStores(workspace.id)) {
      if (store.isArchived || store.isDemo) continue;
      let host: string;
      try { host = new URL(store.url).hostname.toLowerCase(); } catch { continue; }
      if (!hosts.includes(host)) continue;
      const related = jobs.filter((j) => {
        if (j.workspaceId !== workspace.id || j.kind !== 'store_check') return false;
        try {
          return new URL(j.targetUrl).hostname.toLowerCase() === host;
        } catch {
          return false;
        }
      });
      const pending = related.some((j) => [JobState.QUEUED, JobState.RUNNING, JobState.RETRY_SCHEDULED].includes(j.state as any));
      const lastRun = Math.max(0, ...related.map((j) => Date.parse(j.lastAttemptedAt || j.createdAt || '') || 0));
      if (pending || now - lastRun < hours * 3600 * 1000) continue;
      await dbRepository.createJob({ workspaceId: workspace.id, targetUrl: store.url, domain: host, kind: 'store_check', market: workspace.targetMarket || 'US', state: JobState.QUEUED, priority: 2, attemptCount: 0, maxAttempts: 3, isDemo: false, storeId: store.id });
      created++;
    }
  }
  return created;
}

const STORE_LAST_RANK_PULSE = new Map<string, number>();
let rankPulseInFlight = false;

/**
 * Lightweight daily Rank Pulse: refreshes ONLY Shopify Best-Sellers (R) & Trending (TR)
 * collections (without re-crawling full catalogs) so R1→R3→R7→R14 & TR1→TR3→TR7→TR14
 * build up automatically every day with minimal requests.
 */
export async function runScheduledRankPulse(now = Date.now()): Promise<number> {
  const hours = Number(process.env.CRH_RANK_PULSE_HOURS ?? 24);
  if (process.env.CRH_COLLECTION_ENABLED !== 'true' || !(hours > 0)) return 0;
  if (rankPulseInFlight) return 0;
  rankPulseInFlight = true;
  try {
    const hosts = await allowedHosts();
    const bareAllowed = new Set(hosts.map((h) => h.toLowerCase().replace(/^www\./, '')));
    let totalUpdated = 0;
    const nowIso = new Date(now).toISOString();

    for (const workspace of await dbRepository.getWorkspaces()) {
      const stores = (await dbRepository.getStores(workspace.id)).filter((s) => !s.isArchived && !s.isDemo);
      const dueStores = stores.filter((store) => {
        let bare: string;
        try { bare = new URL(store.url).hostname.toLowerCase().replace(/^www\./, ''); } catch { return false; }
        if (!bareAllowed.has(bare)) return false;
        const last = STORE_LAST_RANK_PULSE.get(store.id) || 0;
        return now - last >= hours * 3600 * 1000;
      });
      if (dueStores.length === 0) continue;

      const products = await dbRepository.getProducts(workspace.id);
      const productByPath = new Map<string, (typeof products)[number]>();
      for (const p of products) {
        try {
          const u = new URL(p.url);
          const key = `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.toLowerCase().replace(/\/+$/, '')}`;
          productByPath.set(key, p);
        } catch { /* ignore malformed URL */ }
      }

      const batchItems: Array<{ productId: string; snapshots: any[] }> = [];
      const succeededStoreIds: string[] = [];

      for (const store of dueStores) {
        let origin: string;
        try { origin = new URL(store.url).origin; } catch { continue; }

        let bsHandles = ['best-sellers', 'best-selling', 'bestsellers', 'top-sellers'];
        let trHandles = ['trending', 'trending-now', 'viral', 'tiktok-viral', 'hot', 'new-arrivals', '2026-trending'];
        let rateLimited = false;
        try {
          const colRes = await politeFetch(`${origin}/collections.json?limit=250`, hosts, 'application/json');
          if (colRes.status === 429) rateLimited = true;
          else if (colRes.status === 200) {
            const picked = pickShopifyRankCollections(parseShopifyCollectionsJson(JSON.parse(colRes.html)));
            if (picked.bestSellerHandles.length) bsHandles = Array.from(new Set([...picked.bestSellerHandles.slice(0, 4), ...bsHandles]));
            if (picked.trendingHandles.length) trHandles = Array.from(new Set([...picked.trendingHandles.slice(0, 4), ...trHandles]));
          }
        } catch (err) {
          if (err instanceof RateLimitedError) rateLimited = true;
        }
        if (rateLimited) continue;

        const rByPid = new Map<string, { rank: number; source: string }>();
        let matchedR: string | null = null;
        const rEndpoints = [
          ...bsHandles.slice(0, 4).map((h) => ({
            path: `/collections/${encodeURIComponent(h)}/products.json`,
            handle: h,
            source: `shopify_collection:${h}`,
          })),
          {
            path: `/collections/all/products.json?sort_by=best-selling`,
            handle: 'all:best-selling',
            source: 'shopify_best_selling',
          },
        ];
        for (const ep of rEndpoints) {
          const { items: list, rateLimited: rl } = await fetchShopifyCollectionAdaptive(origin, ep.path, hosts, SHOPIFY_PAGE_SIZE);
          if (rl) { rateLimited = true; break; }
          if (!list.length) continue;
          matchedR = ep.handle;
          list.forEach((item, idx) => {
            try {
              const u = new URL(item.url);
              const k = `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.toLowerCase().replace(/\/+$/, '')}`;
              const prod = productByPath.get(k);
              if (prod && !rByPid.has(prod.id)) rByPid.set(prod.id, { rank: idx + 1, source: ep.source });
            } catch { /* ignore */ }
          });
          break;
        }
        if (rateLimited) continue;

        const trByPid = new Map<string, { rank: number; source: string }>();
        for (const h of trHandles.filter((x) => x !== matchedR).slice(0, 4)) {
          const { items: list, rateLimited: rl } = await fetchShopifyCollectionAdaptive(
            origin,
            `/collections/${encodeURIComponent(h)}/products.json`,
            hosts,
            SHOPIFY_PAGE_SIZE
          );
          if (rl) { rateLimited = true; break; }
          if (!list.length) continue;
          list.forEach((item, idx) => {
            try {
              const u = new URL(item.url);
              const k = `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.toLowerCase().replace(/\/+$/, '')}`;
              const prod = productByPath.get(k);
              if (prod && !trByPid.has(prod.id)) trByPid.set(prod.id, { rank: idx + 1, source: `shopify_collection:${h}` });
            } catch { /* ignore */ }
          });
          break;
        }
        if (rateLimited) continue;

        succeededStoreIds.push(store.id);
        for (const pid of new Set([...rByPid.keys(), ...trByPid.keys()])) {
          const r = rByPid.get(pid);
          const tr = trByPid.get(pid);
          batchItems.push({
            productId: pid,
            snapshots: [
              {
                observedAt: nowIso,
                salesRank: r ? r.rank : undefined,
                trendingRank: tr ? tr.rank : undefined,
                rankScope: 'shop',
                rankSource: r?.source || tr?.source || 'shopify_rank_pulse',
                notes: 'Daily Worker Rank Pulse',
                dataMode: 'observed',
              },
            ],
          });
        }
      }

      if (batchItems.length > 0) {
        const { updatedCount } = await dbRepository.recordRankSnapshotsBatch(batchItems, workspace.id, 'Daily Rank Pulse');
        totalUpdated += updatedCount;
      }
      // Only record pulse timestamp after DB persistence succeeds (failed/rate-limited stores retry on next tick)
      for (const sid of succeededStoreIds) STORE_LAST_RANK_PULSE.set(sid, now);
    }
    return totalUpdated;
  } finally {
    rankPulseInFlight = false;
  }
}

export async function startWorkerLoop() {
  await startQueue(processJob, async () => {
    // Run Rank Pulse asynchronously so it never blocks the 1s heartbeat & BullMQ outbox relay loop
    void runScheduledRankPulse().catch((err) => {
      console.error('[WORKER] Scheduled Rank Pulse failed:', err);
    });
    return enqueueScheduledRecrawls();
  });
}
if (require.main === module) startWorkerLoop().catch(() => { console.error('[WORKER] Startup failed. Check database migration and Redis configuration.'); process.exitCode=1; });
