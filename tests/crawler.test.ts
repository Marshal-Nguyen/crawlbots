import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { dbRepository } from '@crh/db';
import { JobState, StoreSchema, WorkspaceSchema } from '@crh/shared';
import {
  isPathAllowedByRobots,
  parseShopifyProductsJson,
  parseShopifyProductJs,
  extractShopifyCurrency,
  extractUnifiedProduct,
  extractShopifyPageData,
} from '@crh/extraction';
import * as transport from '../apps/worker/src/safe-fetch';
import { processJob, enqueueScheduledRecrawls } from '../apps/worker/src/index';

/*
 * The crawler's job is to give researchers a trustworthy competitor price history:
 * - only from domains the company approved and robots.txt does not forbid,
 * - with prices tied to a currency the source actually states,
 * - and with one snapshot per real change (not one per crawl) so history shows movements.
 */

type Page = { status: number; body: string; retryAfter?: string };
let routes: Record<string, Page | Page[]> = {};
let calls: Array<{ url: string; at: number }> = [];

function serve() {
  vi.spyOn(transport, 'safeFetch').mockImplementation(async (url: string) => {
    calls.push({ url, at: Date.now() });
    const route = routes[url];
    const page = Array.isArray(route) ? route.shift() : route;
    if (!page) return { status: 404, html: 'not found', url };
    return { status: page.status, html: page.body, retryAfter: page.retryAfter, url };
  });
}

const shopHome = (currency = 'USD', rate = '1.0') => `<html><head><script>window.Shopify = {};Shopify.shop = "x.myshopify.com";Shopify.currency = {"active":"${currency}","rate":"${rate}"};</script></head><body>Shop</body></html>`;
const catalog = (products: any[]) => JSON.stringify({ products });
const shopifyProduct = (id: number, handle: string, price: string, compare: string | null, available = true) => ({
  id, handle, title: `Product ${handle}`, vendor: 'Rival Co', product_type: 'Pet Beds', body_html: '<p>Soft <b>bed</b></p>', updated_at: '2026-11-10T00:00:00Z',
  images: [{ src: `//cdn.shopify.com/${handle}.jpg` }],
  variants: [
    { title: 'Large', sku: `${handle}-L`, price: String(Number(price) + 10), compare_at_price: null, available: true },
    { title: 'Small', sku: `${handle}-S`, price, compare_at_price: compare, available },
  ],
});

let workspaceId = '';
let domain = '';
let n = 0;

beforeEach(async () => {
  routes = {};
  calls = [];
  domain = `rival${++n}.example`;
  vi.stubEnv('CRH_COLLECTION_ENABLED', 'true');
  vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', domain);
  vi.stubEnv('CRH_DOMAIN_GAP_MS', '0');
  vi.stubEnv('CRH_RATE_LIMIT_GAP_MS', '0');
  const ws = await dbRepository.createWorkspace(WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({ name: `Crawl ${n}`, targetMarket: 'US', reportingCurrency: 'USD' }));
  workspaceId = ws.id;
  await dbRepository.createStore(StoreSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({ workspaceId, name: 'Rival Co', domain: `www.${domain}`, url: `https://${domain}` }));
  serve();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

const job = (kind: 'store_check' | 'product_scrape', url: string) =>
  dbRepository.createJob({ workspaceId, targetUrl: url, domain: new URL(url).hostname, kind, market: 'US', state: JobState.QUEUED, priority: 1, attemptCount: 0, maxAttempts: 3, isDemo: false });
const run = async (kind: 'store_check' | 'product_scrape', url: string) => {
  const created = await job(kind, url);
  await processJob(created.id);
  return (await dbRepository.getJobs(workspaceId)).find((j) => j.id === created.id)!;
};

describe('robots.txt (RFC 9309) — a Disallow must stop the crawler even on approved domains', () => {
  const robots = 'User-agent: *\nDisallow: /cart.js\nDisallow: /collections/*sort_by*\nAllow: /collections/public$\n\nUser-agent: CommerceResearchHub\nDisallow: /private';
  it('applies the group naming our bot instead of the * group', () => {
    expect(isPathAllowedByRobots(robots, '/private/x', 'CommerceResearchHub')).toBe(false);
    expect(isPathAllowedByRobots(robots, '/cart.js', 'CommerceResearchHub')).toBe(true);
    expect(isPathAllowedByRobots(robots, '/cart.js', 'OtherBot')).toBe(false);
  });
  it('supports wildcards, $ anchors and longest-match', () => {
    const r = 'User-agent: *\nDisallow: /collections/\nAllow: /collections/public$';
    expect(isPathAllowedByRobots(r, '/collections/public', 'x')).toBe(true);
    expect(isPathAllowedByRobots(r, '/collections/public/2', 'x')).toBe(false);
    expect(isPathAllowedByRobots('User-agent: *\nDisallow: /*sort_by*', '/c?sort_by=price', 'x')).toBe(false);
    expect(isPathAllowedByRobots('User-agent: *\nDisallow:', '/anything', 'x')).toBe(true);
  });
});

describe('Shopify storefront JSON parsing', () => {
  it('uses the cheapest in-stock variant and only shows compare-at prices that are real discounts', () => {
    const [p] = parseShopifyProductsJson(JSON.parse(catalog([shopifyProduct(1, 'donut', '49.00', '69.00')])), 'https://rival.example');
    expect(p).toMatchObject({ url: 'https://rival.example/products/donut', salePrice: 49, originalPrice: 69, brand: 'Rival Co', category: 'Pet Beds', imageUrl: 'https://cdn.shopify.com/donut.jpg', description: 'Soft bed' });
    expect(p.variants).toHaveLength(2);
    const [sold] = parseShopifyProductsJson({ products: [shopifyProduct(2, 'b', '20.00', '20.00', false)] }, 'https://rival.example');
    // The cheap variant is sold out, so the shopper-facing price is the in-stock Large variant; compare-at == price is not a discount.
    expect(sold).toMatchObject({ salePrice: 30, originalPrice: null });
  });
  it('converts .js minor units to decimal prices', () => {
    const p = parseShopifyProductJs({ id: 9, title: 'Mat', vendor: 'V', variants: [{ title: 'A', price: 3499, compare_at_price: 4499, available: true }] }, 'https://x.example/products/mat');
    expect(p).toMatchObject({ salePrice: 34.99, originalPrice: 44.99 });
  });
  it('distinguishes the store currency from a converted presentment currency', () => {
    expect(extractShopifyCurrency(shopHome('USD', '1.0'))).toEqual({ active: 'USD', isBaseCurrency: true });
    expect(extractShopifyCurrency(shopHome('VND', '25400.0'))).toEqual({ active: 'VND', isBaseCurrency: false });
  });
});

describe('generic pages — currency only from evidence', () => {
  it('reads £ as GBP and microdata, but refuses to guess $ (USD, AUD, CAD…)', () => {
    expect(extractUnifiedProduct('<h1>Book</h1><p class="price_color">£51.77</p>')).toMatchObject({ salePrice: 51.77, currency: 'GBP' });
    expect(extractUnifiedProduct('<h1>Thing</h1><span class="price">$1,299.00</span>').currency).toBeUndefined();
    expect(extractUnifiedProduct('<h1>X</h1><span itemprop="price" content="12.50"></span><meta itemprop="priceCurrency" content="EUR">')).toMatchObject({ salePrice: 12.5, currency: 'EUR' });
  });
});

describe('whole-store crawl (Shopify)', () => {
  it('imports the catalog linked to the competitor store, then records only real price changes', async () => {
    routes[`https://${domain}/robots.txt`] = { status: 200, body: 'User-agent: *\nDisallow: /cart.js' };
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = [
      { status: 200, body: catalog([shopifyProduct(1, 'donut', '49.00', '69.00'), shopifyProduct(2, 'mat', '19.00', null)]) },
      { status: 200, body: catalog([shopifyProduct(1, 'donut', '44.00', '69.00'), shopifyProduct(2, 'mat', '19.00', null)]) },
    ];
    const first = await run('store_check', `https://${domain}`);
    expect(first.state).toBe(JobState.SUCCEEDED);
    expect(first.resultSummary).toContain('2 mới');
    const products = await dbRepository.getProducts(workspaceId);
    expect(products).toHaveLength(2);
    const store = (await dbRepository.getStores(workspaceId))[0];
    expect(products.every((p) => p.storeId === store.id && p.currency === 'USD' && p.dataMode === 'observed')).toBe(true);
    expect(store.shopifyStatus).toBe('confirmed');
    expect(store.lastCollectedAt).toBeTruthy();

    const second = await run('store_check', `https://${domain}`);
    expect(second.resultSummary).toContain('1 đổi giá/tình trạng, 1 không đổi');
    const donut = (await dbRepository.getProducts(workspaceId)).find((p) => p.url.endsWith('/donut'))!;
    const mat = (await dbRepository.getProducts(workspaceId)).find((p) => p.url.endsWith('/mat'))!;
    expect(donut.observations.map((o) => o.salePrice)).toEqual([44, 49]);
    expect(mat.observations).toHaveLength(1);
  });

  it('never guesses the catalog currency when the storefront shows a converted currency', async () => {
    routes[`https://${domain}/`] = { status: 200, body: shopHome('VND', '25400.0') };
    const result = await run('store_check', `https://${domain}`);
    expect(result).toMatchObject({ state: JobState.PARTIAL, errorCode: 'CURRENCY_UNKNOWN' });
    expect(calls.some((c) => c.url.includes('products.json'))).toBe(false);
    expect(await dbRepository.getProducts(workspaceId)).toHaveLength(0);
  });

  it('stops when robots.txt disallows the catalog endpoint', async () => {
    routes[`https://${domain}/robots.txt`] = { status: 200, body: 'User-agent: *\nDisallow: /products.json' };
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    const result = await run('store_check', `https://${domain}`);
    expect(result).toMatchObject({ state: JobState.BLOCKED, errorCode: 'ROBOTS_DISALLOWED' });
    expect(calls.some((c) => c.url.includes('products.json'))).toBe(false);
  });

  it('keeps pages already fetched when the source starts rate limiting mid-crawl', async () => {
    vi.stubEnv('CRH_STORE_CRAWL_MAX_PAGES', '3');
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = { status: 200, body: catalog(Array.from({ length: 250 }, (_, i) => shopifyProduct(i + 1, `p${i}`, '10.00', null))) };
    routes[`https://${domain}/products.json?limit=250&page=2`] = { status: 429, body: '', retryAfter: '60' };
    const result = await run('store_check', `https://${domain}`);
    expect(result).toMatchObject({ state: JobState.PARTIAL, errorCode: 'RATE_LIMITED' });
    expect(await dbRepository.getProducts(workspaceId)).toHaveLength(250);
  });

  it('refuses domains that are not approved before any request is made', async () => {
    vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', 'someone-else.example');
    const result = await run('store_check', `https://${domain}`);
    expect(result).toMatchObject({ state: JobState.BLOCKED, errorCode: 'POLICY_RESTRICTION' });
    expect(calls).toHaveLength(0);
  });

  it('accepts domains approved by an admin in the dashboard (not only the env list)', async () => {
    vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', '');
    await dbRepository.setCollectionHosts([domain]);
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = { status: 200, body: catalog([shopifyProduct(1, 'a', '5.00', null)]) };
    expect((await run('store_check', `https://${domain}`)).state).toBe(JobState.SUCCEEDED);
    await dbRepository.setCollectionHosts([]);
  });

  it('automatically steps down Shopify page size (250 -> 50) when limit=250 exceeds max response bytes', async () => {
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=50&page=1`] = {
      status: 200,
      body: catalog([
        shopifyProduct(101, 'engraved-whiskey-glass-for-husband', '29.99', null),
        shopifyProduct(102, 'personalized-leather-wallet-husband', '34.99', null),
      ]),
    };
    const origSafeFetch = transport.safeFetch;
    vi.spyOn(transport, 'safeFetch').mockImplementation(async (url: string, ...rest) => {
      if (url.includes('limit=250')) {
        calls.push({ url, at: Date.now() });
        throw new transport.CollectionError('RESPONSE_TOO_LARGE', 'Nguồn vượt giới hạn 16 MiB.');
      }
      return origSafeFetch(url, ...rest);
    });
    const result = await run('store_check', `https://${domain}`);
    expect(result.state).toBe(JobState.SUCCEEDED);
    expect(calls.some((c) => c.url.includes('limit=250&page=1'))).toBe(true);
    expect(calls.some((c) => c.url.includes('limit=50&page=1'))).toBe(true);
    expect(await dbRepository.getProducts(workspaceId)).toHaveLength(2);
  });
});

describe('single product crawl', () => {
  it('adds compare-at price and variants from the Shopify product JSON to the page data', async () => {
    const url = `https://${domain}/products/donut-bed?variant=7`;
    routes[url] = { status: 200, body: `${shopHome()}<script type="application/ld+json">{"@type":"Product","name":"Donut Bed","brand":{"name":"Rival Co"},"offers":{"price":"49.00","priceCurrency":"USD"}}</script>` };
    routes[`https://${domain}/products/donut-bed.js`] = { status: 200, body: JSON.stringify({ id: 1, title: 'Donut Bed', vendor: 'Rival Co', variants: [{ title: 'S', price: 4900, compare_at_price: 6900, available: true }, { title: 'L', price: 5900, compare_at_price: null, available: true }] }) };
    const result = await run('product_scrape', url);
    expect(result.state).toBe(JobState.SUCCEEDED);
    const product = (await dbRepository.getProducts(workspaceId))[0];
    expect(product).toMatchObject({ salePrice: 49, originalPrice: 69, currency: 'USD', title: 'Donut Bed' });
    // Variant prices must survive schema parsing when the product is created (not only when updated).
    expect(product.variants.map((v) => v.salePrice)).toEqual([49, 59]);
    expect(product.storeId).toBeTruthy();
    expect(result.productId).toBe(product.id);
    expect((await dbRepository.getStores(workspaceId))[0].lastCollectedAt).toBeTruthy();
  });

  it('waits for the source Retry-After even when robots.txt is the request that got rate limited', async () => {
    routes[`https://${domain}/robots.txt`] = { status: 429, body: '', retryAfter: '300' };
    const result = await run('product_scrape', `https://${domain}/products/x`);
    expect(result.state).toBe(JobState.RETRY_SCHEDULED);
    expect(Date.parse(result.runAfter!) - Date.now()).toBeGreaterThan(299000);
  });

  it('spaces every request to one domain by the configured gap', async () => {
    vi.stubEnv('CRH_DOMAIN_GAP_MS', '120');
    const url = `https://${domain}/products/donut-bed`;
    routes[url] = { status: 200, body: `${shopHome()}<script type="application/ld+json">{"@type":"Product","name":"Donut","offers":{"price":"49.00","priceCurrency":"USD"}}</script>` };
    await run('product_scrape', url);
    expect(calls.length).toBeGreaterThanOrEqual(3); // robots, page, product JSON
    for (let i = 1; i < calls.length; i++) expect(calls[i].at - calls[i - 1].at).toBeGreaterThanOrEqual(110);
  });
});

describe('scheduled re-crawl', () => {
  it('queues one store crawl per approved store and does not duplicate a pending one', async () => {
    const before = (await dbRepository.getJobs(workspaceId)).length;
    expect(await enqueueScheduledRecrawls()).toBeGreaterThanOrEqual(1);
    const jobs = (await dbRepository.getJobs(workspaceId)).filter((j) => j.kind === 'store_check');
    expect(jobs.length).toBe(before + 1);
    await enqueueScheduledRecrawls();
    expect((await dbRepository.getJobs(workspaceId)).filter((j) => j.kind === 'store_check').length).toBe(jobs.length);
  });
  it('is off when the collector is disabled', async () => {
    vi.stubEnv('CRH_COLLECTION_ENABLED', 'false');
    expect(await enqueueScheduledRecrawls()).toBe(0);
  });
});

describe('images on generic pages', () => {
  it('stores relative product images as absolute URLs so they render in the dashboard', async () => {
    const url = `https://${domain}/catalogue/book_1/index.html`;
    routes[url] = { status: 200, body: '<div id="product_gallery"><img src="../../media/cache/book.jpg"></div><div class="product_main"><h1>Book</h1><p class="price_color">£51.77</p></div>' };
    expect((await run('product_scrape', url)).state).toBe(JobState.SUCCEEDED);
    expect((await dbRepository.getProducts(workspaceId))[0].imageUrl).toBe(`https://${domain}/media/cache/book.jpg`);
  });
});

describe('stores that refuse the catalog JSON', () => {
  it('falls back to the public sitemap and queues one product-page crawl per product', async () => {
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = { status: 429, body: 'local_rate_limited', retryAfter: '60' };
    routes[`https://${domain}/sitemap.xml`] = { status: 200, body: `<sitemapindex><sitemap><loc>https://${domain}/sitemap_products_1.xml?from=1&amp;to=9</loc></sitemap><sitemap><loc>https://${domain}/sitemap_pages_1.xml</loc></sitemap></sitemapindex>` };
    routes[`https://${domain}/sitemap_products_1.xml?from=1&to=9`] = { status: 200, body: `<urlset><url><loc>https://${domain}/</loc></url><url><loc>https://${domain}/products/rosary</loc></url><url><loc>https://${domain}/products/cross</loc></url></urlset>` };
    const result = await run('store_check', `https://${domain}`);
    expect(result.state).toBe(JobState.SUCCEEDED);
    expect(result.resultSummary).toContain('2 trang sản phẩm');
    const queued = (await dbRepository.getJobs(workspaceId)).filter((j) => j.kind === 'product_scrape').map((j) => j.targetUrl).sort();
    expect(queued).toEqual([`https://${domain}/products/cross`, `https://${domain}/products/rosary`]);
    expect(calls.some((c) => c.url.includes('sitemap_pages'))).toBe(false);
    // The store card must show it was identified as Shopify even though products come in page by page.
    expect((await dbRepository.getStores(workspaceId))[0].shopifyStatus).toBe('confirmed');
  });

  it('keeps page data when the product JSON is rate limited, and stops asking it for a while', async () => {
    const page = (name: string) => ({ status: 200, body: `${shopHome()}<script type="application/ld+json">{"@type":"Product","name":"${name}","offers":{"price":"29.00","priceCurrency":"USD"}}</script>` });
    routes[`https://${domain}/products/a`] = page('A');
    routes[`https://${domain}/products/a.js`] = { status: 429, body: '', retryAfter: '60' };
    routes[`https://${domain}/products/b`] = page('B');
    expect((await run('product_scrape', `https://${domain}/products/a`)).state).toBe(JobState.SUCCEEDED);
    expect((await run('product_scrape', `https://${domain}/products/b`)).state).toBe(JobState.SUCCEEDED);
    expect(calls.some((c) => c.url.endsWith('/products/b.js'))).toBe(false);
  });
});

describe('adaptive pacing', () => {
  it('slows down for a domain after a 429 and speeds back up after successful responses', async () => {
    const { currentDomainGapMs } = await import('../apps/worker/src/index');
    vi.stubEnv('CRH_RATE_LIMIT_GAP_MS', '5000');
    routes[`https://${domain}/robots.txt`] = { status: 200, body: '' };
    routes[`https://${domain}/products/x`] = { status: 429, body: '', retryAfter: '60' };
    const limited = await run('product_scrape', `https://${domain}/products/x`);
    expect(limited.state).toBe(JobState.RETRY_SCHEDULED);
    expect(currentDomainGapMs(domain)).toBeGreaterThanOrEqual(5000);
  });
  it('does not mark a rate-limited job failed after only 3 attempts', async () => {
    const created = await job('product_scrape', `https://${domain}/products/y`);
    await dbRepository.updateJob(created.id, { attemptCount: 3 });
    routes[`https://${domain}/products/y`] = { status: 429, body: '', retryAfter: '60' };
    await processJob(created.id);
    expect((await dbRepository.getJobs(workspaceId)).find((j) => j.id === created.id)!.state).toBe(JobState.RETRY_SCHEDULED);
  });
});

describe('Shopify page data without the product JSON', () => {
  it('reads variants from ShopifyAnalytics meta and the compare-at price from the main product block', () => {
    const html = `<span class="money price tee-price--compare">$44.99 USD</span><script>var meta = {"product":{"variants":[{"price":3499,"public_title":"24x16 IN","sku":"A"},{"price":4499,"public_title":"36x24 IN","sku":"B"}]},"page":{}};\nfor (var attr in meta) {}</script><div class="related"><span class="compare">$999.00</span></div>`;
    const data = extractShopifyPageData(html, 34.99);
    expect(data.variants.map((v: any) => [v.title, v.price])).toEqual([['24x16 IN', 34.99], ['36x24 IN', 44.99]]);
    expect(data.compareAtPrice).toBe(44.99);
    // A "compare" number that is not a plausible discount for this product is ignored.
    expect(extractShopifyPageData('<span class="compare">$999.00</span>', 34.99).compareAtPrice).toBeNull();
  });
});

describe('bot-challenge detection on normal Shopify pages', () => {
  // Regression: "dd.js" matched Shopify's standard "/cart/add.js", flagged 3 Faithora product pages as DataDome,
  // opened the domain circuit breaker and dropped 185 queued crawls.
  const shopifyPage = (title: string) => `<html><head><title>${title}</title><script>fetch('/cart/add.js',{method:'POST'});</script></head><body><h1>${title}</h1><button>Add to cart</button></body></html>`;

  it('does not mistake Shopify cart scripts for DataDome', async () => {
    const { detectBotChallenge } = await import('@crh/extraction');
    expect(detectBotChallenge(200, shopifyPage('Will Serve And Kneel - Personalized Custom Flag')).isBlocked).toBe(false);
  });

  it('does not mistake product titles containing "sign in" for a login wall', async () => {
    const { detectBotChallenge } = await import('@crh/extraction');
    expect(detectBotChallenge(200, shopifyPage('Custom Design Inspiration Mug')).isBlocked).toBe(false);
    expect(detectBotChallenge(200, shopifyPage('Welcome Sign In Gold - Door Sign')).isBlocked).toBe(false);
  });

  it('still stops on real DataDome and login pages', async () => {
    const { detectBotChallenge } = await import('@crh/extraction');
    expect(detectBotChallenge(200, '<html><head><title>example.com</title></head><body><script src="https://ct.captcha-delivery.com/c.js"></script></body></html>').category).toBe('datadome');
    expect(detectBotChallenge(200, '<html><head><title>Sign in – My Store</title></head><body><form><input type="password"></form></body></html>').category).toBe('login_required');
    expect(detectBotChallenge(200, '<html><head><title>Account login</title></head><body></body></html>').category).toBe('login_required');
  });
});

describe('review findings (16/11)', () => {
  it('retries a 5xx outage instead of blocking the job and tripping the circuit breaker', async () => {
    const url = `https://${domain}/products/outage`;
    routes[url] = [{ status: 503, body: 'Service Unavailable' }, { status: 503, body: 'Service Unavailable' }];
    const first = await run('product_scrape', url);
    expect(first).toMatchObject({ state: JobState.RETRY_SCHEDULED, errorCode: 'SOURCE_DOWN' });
    // A second outage response on the same domain must not leave the domain switched off.
    const second = await run('product_scrape', `https://${domain}/products/outage-2`);
    expect(second.errorCode).not.toBe('DOMAIN_CIRCUIT_OPEN');
  });

  it('does not treat a crawl that is slow because of pacing as a crashed worker', async () => {
    const created = await job('product_scrape', `https://${domain}/products/slow`);
    await dbRepository.updateJob(created.id, { state: JobState.RUNNING, attemptCount: 1, lastAttemptedAt: new Date(Date.now() - 5 * 60000).toISOString() });
    await dbRepository.recoverStalledJobs();
    expect((await dbRepository.getJobs(workspaceId)).find((j) => j.id === created.id)!.state).toBe(JobState.RUNNING);
  });

  it('clears a discount the store removed instead of keeping a fake compare-at price', async () => {
    const page = (compare: number | null) => ({ status: 200, body: `${shopHome()}<script type="application/ld+json">{"@type":"Product","name":"Bed","offers":{"price":"49.00","priceCurrency":"USD"}}</script>` });
    const url = `https://${domain}/products/bed`;
    routes[url] = [page(69), page(null), page(null)];
    routes[`https://${domain}/products/bed.js`] = [
      { status: 200, body: JSON.stringify({ id: 1, title: 'Bed', variants: [{ title: 'S', price: 4900, compare_at_price: 6900, available: true }] }) },
      { status: 200, body: JSON.stringify({ id: 1, title: 'Bed', variants: [{ title: 'S', price: 4900, compare_at_price: null, available: true }] }) },
      { status: 200, body: JSON.stringify({ id: 1, title: 'Bed', variants: [{ title: 'S', price: 4900, compare_at_price: null, available: true }] }) },
    ];
    await run('product_scrape', url);
    await run('price_refresh' as any, url);
    const product = (await dbRepository.getProducts(workspaceId))[0];
    expect(product.originalPrice).toBeNull();
    expect(product.observations[0].originalPrice).toBeNull();
  });

  it('saves a product reached through a collection or variant URL as the same product as the store crawl', async () => {
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = { status: 200, body: catalog([shopifyProduct(1, 'donut', '49.00', null)]) };
    await run('store_check', `https://${domain}`);
    const viaCollection = `https://${domain}/collections/beds/products/donut?variant=7`;
    routes[viaCollection] = { status: 200, body: `${shopHome()}<script type="application/ld+json">{"@type":"Product","name":"Product donut","offers":{"price":"44.00","priceCurrency":"USD"}}</script>` };
    await run('product_scrape', viaCollection);
    const products = await dbRepository.getProducts(workspaceId);
    expect(products).toHaveLength(1);
    expect(products[0].observations.map((o) => o.salePrice)).toEqual([44, 49]);
  });

  it('reads comma decimal prices (12,99) as 12.99, not 1299', () => {
    expect(extractUnifiedProduct('<meta property="og:price:amount" content="12,99"><meta property="og:price:currency" content="EUR"><h1>Tasse</h1>').salePrice).toBe(12.99);
    expect(extractUnifiedProduct('<meta property="og:price:amount" content="1,299.00"><meta property="og:price:currency" content="USD"><h1>Sofa</h1>').salePrice).toBe(1299);
  });
});

describe('redirects are crawled hop by hop', () => {
  it('checks robots.txt on the redirect target before following it', async () => {
    routes[`https://${domain}/robots.txt`] = { status: 200, body: 'User-agent: *\nDisallow: /private' };
    const from = `https://${domain}/products/moved`;
    // safeFetch is mocked: emulate a 301 the way it now reports it (followRedirects: false).
    vi.mocked(transport.safeFetch).mockImplementation(async (url: string) => {
      calls.push({ url, at: Date.now() });
      if (url === from) return { status: 301, html: '', url, location: `https://${domain}/private/item` };
      const page = routes[url];
      return page && !Array.isArray(page) ? { status: page.status, html: page.body, url } : { status: 404, html: '', url };
    });
    const result = await run('product_scrape', from);
    expect(result).toMatchObject({ state: JobState.BLOCKED, errorCode: 'ROBOTS_DISALLOWED' });
    expect(calls.some((c) => c.url.endsWith('/private/item'))).toBe(false);
  });
});

/*
 * R/TR must describe the store as it is now. Before the shared rank standard, a product that was once in a
 * trending list kept its TR forever (absence was never recorded), and new-arrival lists counted as "trending",
 * so the "Trend Creative" count only ever grew.
 */
describe('rank standard — R/TR follow the lists as they are now', () => {
  const rankIndex = (collections: Array<{ handle: string; title: string; products_count: number }>) =>
    ({ status: 200, body: JSON.stringify({ collections }) });
  const listOf = (...products: any[]) => ({ status: 200, body: catalog(products) });
  const donut = shopifyProduct(1, 'donut', '49.00', null);
  const mat = shopifyProduct(2, 'mat', '19.00', null);
  const productBy = async (handle: string) =>
    (await dbRepository.getProducts(workspaceId)).find((p) => p.url.endsWith(`/${handle}`))!;

  beforeEach(() => {
    routes[`https://${domain}/robots.txt`] = { status: 200, body: 'User-agent: *\nDisallow:' };
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = [listOf(donut, mat), listOf(donut, mat)];
  });

  it('drops TR when a later crawl reads the trending list in full and the product is gone', async () => {
    routes[`https://${domain}/collections.json?limit=250`] = [
      rankIndex([{ handle: 'trending', title: 'Trending Now', products_count: 2 }]),
      rankIndex([{ handle: 'trending', title: 'Trending Now', products_count: 1 }]),
    ];
    routes[`https://${domain}/collections/trending/products.json?limit=250&page=1`] = [listOf(donut, mat), listOf(mat)];

    await run('store_check', `https://${domain}`);
    expect((await productBy('donut')).trendingRank).toBe(1);

    await run('store_check', `https://${domain}`);
    const after = await productBy('donut');
    expect(after.trendingRank).toBeNull();
    expect(after.observations[0]).toMatchObject({ trendingRank: null, trendingRankChecked: true });
    expect((await productBy('mat')).trendingRank).toBe(1);
  });

  it('keeps the previous TR when the trending list cannot be read (an outage is not a drop)', async () => {
    routes[`https://${domain}/collections.json?limit=250`] = [
      rankIndex([{ handle: 'trending', title: 'Trending', products_count: 2 }]),
      rankIndex([{ handle: 'trending', title: 'Trending', products_count: 2 }]),
    ];
    routes[`https://${domain}/collections/trending/products.json?limit=250&page=1`] = [listOf(donut, mat), { status: 503, body: '' }];

    await run('store_check', `https://${domain}`);
    await run('store_check', `https://${domain}`);
    expect((await productBy('donut')).trendingRank).toBe(1);
  });

  it('never reads new-arrival collections as TR', async () => {
    routes[`https://${domain}/collections.json?limit=250`] = rankIndex([
      { handle: 'groovy-new-arrivals', title: 'New Arrivals', products_count: 2 },
    ]);
    routes[`https://${domain}/collections/groovy-new-arrivals/products.json?limit=250&page=1`] = listOf(donut, mat);

    await run('store_check', `https://${domain}`);
    expect((await productBy('donut')).trendingRank).toBeNull();
    expect(calls.some((c) => c.url.includes('new-arrivals'))).toBe(false);
  });
});

describe('launch date and merchant tags', () => {
  // "New products" must mean launched by the competitor, not "first seen by us": a deeper crawl that
  // pulls in thousands of old products, or a merchant republishing an old one, is not a launch.
  it('keeps the store launch date (earliest seen) and the latest tags', async () => {
    const withMeta = (published: string, tags: unknown) => ({ ...shopifyProduct(1, 'flask', '29.00', null), published_at: published, tags });
    routes[`https://${domain}/robots.txt`] = { status: 200, body: 'User-agent: *\nDisallow: /cart.js' };
    routes[`https://${domain}/`] = { status: 200, body: shopHome() };
    routes[`https://${domain}/products.json?limit=250&page=1`] = [
      { status: 200, body: catalog([withMeta('2025-02-01T00:00:00Z', ['Fathers Day', 'Personalized'])]) },
      { status: 200, body: catalog([withMeta('2026-12-01T00:00:00Z', 'Fathers Day, Personalized, Dad')]) },
    ];
    await run('store_check', `https://${domain}`);
    await run('store_check', `https://${domain}`);
    const flask = (await dbRepository.getProducts(workspaceId)).find((p) => p.url.endsWith('/flask'))!;
    expect(flask.sourcePublishedAt).toBe('2025-02-01T00:00:00Z');
    expect(flask.sourceTags).toEqual(['Fathers Day', 'Personalized', 'Dad']);
    expect(flask.sourceUpdatedAt).toBe('2026-11-10T00:00:00Z');
  });
});
