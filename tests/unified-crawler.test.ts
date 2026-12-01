import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { dbRepository } from '@crh/db';
import { JobState, StoreSchema, WorkspaceSchema } from '@crh/shared';
import {
  cleanInvisibleChars,
  detectUnambiguousCurrency,
  extractMainContentText,
  extractSitemapsFromRobots,
  extractUnifiedProduct,
  isLikelyProductUrl,
  isNonProductSitemapUrl,
  isProductSitemapUrl,
  parseHydrationProduct,
  parseJsonLd,
  parseLocalePrice,
  parseSitemapXml,
} from '@crh/extraction';
import * as transport from '../apps/worker/src/safe-fetch';
import * as jsRenderer from '../apps/worker/src/js-renderer';
import { processJob } from '../apps/worker/src/index';

describe('Unified single-repo sitemap & HTML extraction engine', () => {
  it('extracts Sitemap directives from robots.txt and deduplicates them', () => {
    const robots = [
      'User-agent: *',
      'Disallow: /admin',
      'Sitemap: https://shop.example/sitemap_index.xml',
      'sitemap: /extra-sitemap.xml.gz # comment',
      'Sitemap: https://shop.example/sitemap_index.xml',
    ].join('\n');
    expect(extractSitemapsFromRobots(robots, 'https://shop.example')).toEqual([
      'https://shop.example/sitemap_index.xml',
      'https://shop.example/extra-sitemap.xml.gz',
    ]);
  });

  it('parses namespaced sitemapindex and urlset XML including CDATA and .xml.gz children', () => {
    const indexXml = `<?xml version="1.0"?>
      <sm:sitemapindex xmlns:sm="http://www.sitemaps.org/schemas/sitemap/0.9">
        <sm:sitemap><sm:loc>https://shop.example/product-sitemap.xml.gz</sm:loc></sm:sitemap>
        <sm:sitemap><sm:loc><![CDATA[https://shop.example/post-sitemap.xml]]></sm:loc></sm:sitemap>
      </sm:sitemapindex>`;
    const parsedIndex = parseSitemapXml(indexXml, 'https://shop.example');
    expect(parsedIndex.kind).toBe('index');
    expect(parsedIndex.sitemaps).toEqual([
      'https://shop.example/product-sitemap.xml.gz',
      'https://shop.example/post-sitemap.xml',
    ]);
    expect(isProductSitemapUrl(parsedIndex.sitemaps[0])).toBe(true);
    expect(isNonProductSitemapUrl(parsedIndex.sitemaps[1])).toBe(true);
  });

  it('identifies product URLs across Shopify, WooCommerce, and generic patterns while rejecting static assets', () => {
    expect(isLikelyProductUrl('https://a.example/products/ceramic-mug')).toBe(true);
    expect(isLikelyProductUrl('https://a.example/product/dog-bed/')).toBe(true);
    expect(isLikelyProductUrl('https://a.example/p/sku-123')).toBe(true);
    expect(isLikelyProductUrl('https://a.example/product/dog-bed', { shopifyOnly: true })).toBe(false);
    expect(isLikelyProductUrl('https://a.example/products/image.jpg')).toBe(false);
    expect(isLikelyProductUrl('https://a.example/blog/how-to-clean')).toBe(false);
  });

  it('parses JSON-LD AggregateOffer, priceSpecification (SalePrice + ListPrice) and strips invisible Unicode', () => {
    const html = `
      <html><head><script type="application/ld+json">{
        "@type": "Product",
        "name": "Nordic\u200B Ceramic\u00A0Mug",
        "brand": {"name": "Kinto\uFEFF"},
        "offers": {
          "@type": "AggregateOffer",
          "priceCurrency": "EUR",
          "offers": [{
            "@type": "Offer",
            "name": "350ml White",
            "sku": "KIN-350",
            "availability": "https://schema.org/InStock",
            "priceSpecification": [
              {"@type": "UnitPriceSpecification", "price": "24.50", "priceCurrency": "EUR"},
              {"@type": "UnitPriceSpecification", "priceType": "https://schema.org/ListPrice", "price": "32.00", "priceCurrency": "EUR"}
            ]
          }]
        }
      }</script></head><body></body></html>`;
    const parsed = parseJsonLd(html);
    expect(parsed).toMatchObject({
      title: 'Nordic Ceramic Mug',
      brand: 'Kinto',
      salePrice: 24.5,
      originalPrice: 32,
      currency: 'EUR',
    });
    expect(parsed?.variants).toHaveLength(1);
    expect(parsed?.variants?.[0]).toMatchObject({ title: '350ml White', sku: 'KIN-350', price: 24.5, isAvailable: true });
  });

  it('extracts clean main content text while stripping navigation/header/footer/script noise', () => {
    const html = `<html><body>
      <header>Menu Home Cart</header>
      <nav>Categories</nav>
      <main><h1>Handcrafted Vase</h1><p>Lead-free\u200B stoneware.</p></main>
      <footer>Copyright 2026</footer>
      <script>window.secret = 1;</script>
    </body></html>`;
    const text = extractMainContentText(html);
    expect(text).toBe('Handcrafted Vase Lead-free stoneware.');
    expect(cleanInvisibleChars('Hello\u200B\uFEFFWorld')).toBe('Hello World');
  });
});

describe('Built-in Playwright JS renderer security & lifecycle', () => {
  it('blocks private/SSRF subrequests and heavy media assets inside Playwright route interception', () => {
    expect(jsRenderer.shouldAllowRendererRequest('https://store.example/api/price', 'fetch')).toBe(true);
    expect(jsRenderer.shouldAllowRendererRequest('https://store.example/photo.jpg', 'image')).toBe(false);
    expect(jsRenderer.shouldAllowRendererRequest('https://store.example/font.woff2', 'font')).toBe(false);
    expect(jsRenderer.shouldAllowRendererRequest('http://127.0.0.1:8080/admin', 'xhr')).toBe(false);
    expect(jsRenderer.shouldAllowRendererRequest('http://169.254.169.254/latest/meta-data/', 'fetch')).toBe(false);
    expect(jsRenderer.shouldAllowRendererRequest('http://10.0.0.5/internal', 'document')).toBe(false);
  });

  it('renders hydrated HTML through mocked Chromium and closes context & browser cleanly', async () => {
    const closeContext = vi.fn().mockResolvedValue(undefined);
    const closeBrowser = vi.fn().mockResolvedValue(undefined);
    const mockPage = {
      route: vi.fn().mockResolvedValue(undefined),
      goto: vi.fn().mockResolvedValue({ status: () => 200 }),
      waitForLoadState: vi.fn().mockResolvedValue(undefined),
      waitForTimeout: vi.fn().mockResolvedValue(undefined),
      url: () => 'https://spa.example/products/lamp',
      content: vi.fn().mockResolvedValue('<html><head><title>Lamp</title></head><body><span itemprop="price" content="79.00"></span><meta itemprop="priceCurrency" content="USD"></body></html>'),
    };
    const mockChromium = {
      launch: vi.fn().mockResolvedValue({
        newContext: vi.fn().mockResolvedValue({
          newPage: vi.fn().mockResolvedValue(mockPage),
          close: closeContext,
        }),
        close: closeBrowser,
      }),
    };

    const result = await jsRenderer.renderPageWithPlaywright(
      'https://spa.example/products/lamp',
      { enabled: true, waitTimeMs: 0, timeoutMs: 10000 },
      async () => mockChromium
    );

    expect(result).not.toBeNull();
    expect(result?.url).toBe('https://spa.example/products/lamp');
    expect(result?.html).toContain('79.00');
    expect(closeContext).toHaveBeenCalledTimes(1);
    expect(closeBrowser).toHaveBeenCalledTimes(1);
  });

  it('refuses private/unsafe target URLs before launching Chromium', async () => {
    const loader = vi.fn();
    const res = await jsRenderer.renderPageWithPlaywright(
      'http://127.0.0.1/secret',
      { enabled: true, waitTimeMs: 0, timeoutMs: 5000 },
      loader
    );
    expect(res).toBeNull();
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('Worker multi-platform sitemap crawl & built-in JS fallback', () => {
  type Page = { status: number; body: string; retryAfter?: string };
  let routes: Record<string, Page> = {};
  let calls: string[] = [];
  let workspaceId = '';
  let domain = '';
  let seq = 0;

  beforeEach(async () => {
    routes = {};
    calls = [];
    domain = `unified-${++seq}.example`;
    vi.stubEnv('CRH_COLLECTION_ENABLED', 'true');
    vi.stubEnv('CRH_ALLOWED_COLLECTION_HOSTS', domain);
    vi.stubEnv('CRH_DOMAIN_GAP_MS', '0');
    vi.stubEnv('CRH_RATE_LIMIT_GAP_MS', '0');
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: `Unified ${seq}`,
        targetMarket: 'US',
        reportingCurrency: 'USD',
      })
    );
    workspaceId = ws.id;
    await dbRepository.createStore(
      StoreSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        workspaceId,
        name: 'Woo Rival',
        domain,
        url: `https://${domain}`,
      })
    );
    vi.spyOn(transport, 'safeFetch').mockImplementation(async (url: string) => {
      calls.push(url);
      const page = routes[url];
      if (!page) return { status: 404, html: 'not found', url };
      return { status: page.status, html: page.body, retryAfter: page.retryAfter, url };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  const enqueueAndRun = async (kind: 'store_check' | 'product_scrape', url: string) => {
    const created = await dbRepository.createJob({
      workspaceId,
      targetUrl: url,
      domain: new URL(url).hostname,
      kind,
      market: 'US',
      state: JobState.QUEUED,
      priority: 1,
      attemptCount: 0,
      maxAttempts: 3,
      isDemo: false,
    });
    await processJob(created.id);
    return (await dbRepository.getJobs(workspaceId)).find((j) => j.id === created.id)!;
  };

  it('crawls non-Shopify WooCommerce stores via robots.txt Sitemap directive and deduplicates already-pending jobs', async () => {
    routes[`https://${domain}/robots.txt`] = {
      status: 200,
      body: `User-agent: *\nAllow: /\nSitemap: https://${domain}/wp-sitemap.xml`,
    };
    routes[`https://${domain}/`] = { status: 200, body: '<html><body><h1>WooCommerce Shop</h1></body></html>' };
    routes[`https://${domain}/wp-sitemap.xml`] = {
      status: 200,
      body: `<sitemapindex>
        <sitemap><loc>https://${domain}/product-sitemap.xml</loc></sitemap>
        <sitemap><loc>https://${domain}/post-sitemap.xml</loc></sitemap>
      </sitemapindex>`,
    };
    routes[`https://${domain}/product-sitemap.xml`] = {
      status: 200,
      body: `<urlset>
        <url><loc>https://${domain}/product/linen-apron/?utm_source=ig</loc></url>
        <url><loc>https://${domain}/product/ceramic-bowl/</loc></url>
      </urlset>`,
    };

    const first = await enqueueAndRun('store_check', `https://${domain}`);
    expect(first.state).toBe(JobState.SUCCEEDED);
    expect(first.resultSummary).toContain('2 trang sản phẩm');
    expect(calls.some((u) => u.includes('post-sitemap.xml'))).toBe(false);

    const queued = (await dbRepository.getJobs(workspaceId))
      .filter((j) => j.kind === 'product_scrape')
      .map((j) => j.targetUrl)
      .sort();
    expect(queued).toEqual([`https://${domain}/product/ceramic-bowl`, `https://${domain}/product/linen-apron`]);

    const second = await enqueueAndRun('store_check', `https://${domain}`);
    expect(second.state).toBe(JobState.SUCCEEDED);
    expect(second.resultSummary).toContain('2 trang đã có trong hàng đợi');
    expect((await dbRepository.getJobs(workspaceId)).filter((j) => j.kind === 'product_scrape')).toHaveLength(2);
  });

  it('still returns STORE_NOT_SHOPIFY when a non-Shopify store has no product sitemap', async () => {
    routes[`https://${domain}/`] = { status: 200, body: '<html><body><h1>Static Blog</h1></body></html>' };
    const res = await enqueueAndRun('store_check', `https://${domain}`);
    expect(res).toMatchObject({ state: JobState.PARTIAL, errorCode: 'STORE_NOT_SHOPIFY' });
  });

  it('falls back to built-in Playwright JS rendering when native HTTP 200 lacks hydrated price/title', async () => {
    const productUrl = `https://${domain}/products/spa-kettle`;
    routes[productUrl] = { status: 200, body: '<html><body><div id="root">Loading...</div></body></html>' };

    vi.spyOn(jsRenderer, 'isJsRenderFallbackEnabled').mockReturnValue(true);
    vi.spyOn(jsRenderer, 'renderPageWithPlaywright').mockResolvedValue({
      url: productUrl,
      html: `<html><head>
        <title>Electric Gooseneck Kettle</title>
        <meta property="product:price:amount" content="129.00">
        <meta property="product:price:currency" content="USD">
        <meta property="og:site_name" content="BrewLab">
      </head><body><main><h1>Electric Gooseneck Kettle</h1><p>PID temperature control.</p></main></body></html>`,
    });

    const result = await enqueueAndRun('product_scrape', productUrl);
    expect(result.state).toBe(JobState.SUCCEEDED);
    const product = (await dbRepository.getProducts(workspaceId))[0];
    expect(product).toMatchObject({
      title: 'Electric Gooseneck Kettle',
      salePrice: 129,
      currency: 'USD',
      brand: 'BrewLab',
    });
  });

  it('still blocks if built-in Playwright fallback returns a Cloudflare challenge page', async () => {
    const productUrl = `https://${domain}/products/protected-item`;
    routes[productUrl] = { status: 200, body: '<html><body><div id="root"></div></body></html>' };

    vi.spyOn(jsRenderer, 'isJsRenderFallbackEnabled').mockReturnValue(true);
    vi.spyOn(jsRenderer, 'renderPageWithPlaywright').mockResolvedValue({
      url: productUrl,
      html: '<html><head><title>Just a moment...</title></head><body>Checking your browser before accessing</body></html>',
    });

    const result = await enqueueAndRun('product_scrape', productUrl);
    expect(result).toMatchObject({ state: JobState.BLOCKED, errorCode: 'cloudflare_challenge' });
    expect(await dbRepository.getProducts(workspaceId)).toHaveLength(0);
  });
});

describe('Universal multi-platform hydration, multi-currency DOM & JSON-LD edge cases', () => {
  it('parses locale prices accurately across VND dot-thousands, EU comma-decimals, and US comma-thousands', () => {
    expect(parseLocalePrice('49.000đ')).toBe(49000);
    expect(parseLocalePrice('1.490.000 ₫')).toBe(1490000);
    expect(parseLocalePrice('299,000 VND')).toBe(299000);
    expect(parseLocalePrice('1.299,50 €')).toBe(1299.5);
    expect(parseLocalePrice('12,99')).toBe(12.99);
    expect(parseLocalePrice('$1,299.95')).toBe(1299.95);
    expect(detectUnambiguousCurrency('299.000đ')).toBe('VND');
    expect(detectUnambiguousCurrency('49,99 €')).toBe('EUR');
    expect(detectUnambiguousCurrency('£24.99')).toBe('GBP');
    expect(detectUnambiguousCurrency('$49.99')).toBeUndefined();
  });

  it('extracts full product, variants, VND price & store brand from double-encoded SPA hydration state (self.PDPData)', () => {
    const pdp = JSON.stringify({
      id: 4817,
      name: 'Áo Polo Nam Cafe Bo Trơn',
      description: '<p>Chất liệu <strong>sợi cafe khử mùi</strong> thoáng khí.</p>',
      category: { name: 'Áo Polo Nam' },
      variants: [
        {
          sku: 'APM4225-DDO-L',
          name: 'Đỏ - L',
          currency: 'VND',
          original_price: 299000,
          sale_price: 199000,
          in_stock: true,
          images: [{ image_url: 'https://cdn.example/polo-red.webp' }],
        },
        {
          sku: 'APM4225-DEN-XL',
          name: 'Đen - XL',
          currency: 'VND',
          original_price: 299000,
          sale_price: 249000,
          in_stock: false,
        },
      ],
    });
    const html = `<html><head>
      <meta property="og:title" content="Áo Polo Nam Cafe Bo Trơn">
      <meta property="og:site_name" content="Áo Polo Nam Cafe Bo Trơn">
      <script type="application/ld+json">{"@type":"ClothingStore","name":"YODY"}</script>
      <script>self.PDPData = ${JSON.stringify(pdp)};</script>
    </head><body></body></html>`;

    const extracted = extractUnifiedProduct(html, 'https://yody.vn/product/ao-polo');
    expect(extracted.title).toBe('Áo Polo Nam Cafe Bo Trơn');
    expect(extracted.brand).toBe('YODY');
    expect(extracted.category).toBe('Áo Polo Nam');
    expect(extracted.salePrice).toBe(199000);
    expect(extracted.originalPrice).toBe(299000);
    expect(extracted.currency).toBe('VND');
    expect(extracted.imageUrl).toBe('https://cdn.example/polo-red.webp');
    expect(extracted.variants).toHaveLength(2);
    expect(extracted.description).toContain('sợi cafe khử mùi');
    expect(extracted.description).not.toContain('<strong>');
  });

  it('extracts product from Next.js __NEXT_DATA__ and App Router __next_f payloads', () => {
    const nextHtml = `<html><head>
      <script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
        props: {
          pageProps: {
            product: {
              title: 'Merino Travel Hoodie',
              vendor: 'NordicWear',
              category: 'Outerwear',
              price: 145,
              compareAtPrice: 180,
              currencyCode: 'EUR',
              images: ['https://cdn.example/hoodie.jpg'],
            },
          },
        },
      })}</script>
    </head><body></body></html>`;
    const fromNext = parseHydrationProduct(nextHtml);
    expect(fromNext).toMatchObject({
      title: 'Merino Travel Hoodie',
      brand: 'NordicWear',
      salePrice: 145,
      originalPrice: 180,
      currency: 'EUR',
    });

    const rscChunk = `1a:${JSON.stringify({
      product: {
        name: 'Titanium Tumbler',
        brand: 'PeakGear',
        salePrice: 68,
        originalPrice: 85,
        currency: 'GBP',
        description: 'Double-wall insulated tumbler',
      },
    })}\n`;
    const rscHtml = `<html><body><script>self.__next_f.push([1,${JSON.stringify(rscChunk)}])</script></body></html>`;
    const fromRsc = parseHydrationProduct(rscHtml);
    expect(fromRsc).toMatchObject({
      title: 'Titanium Tumbler',
      salePrice: 68,
      originalPrice: 85,
      currency: 'GBP',
    });
  });

  it('extracts suffix-currency VND & compare-at prices from DOM while keeping bare $ currency unknown', () => {
    const vnHtml = `<html><head><title>Giày Chạy Bộ Pro</title></head><body><main>
      <del class="price-old">1.290.000đ</del>
      <span class="product-price">890.000đ</span>
    </main></body></html>`;
    const vn = extractUnifiedProduct(vnHtml, 'https://shop.vn/san-pham/giay-chay-bo');
    expect(vn.salePrice).toBe(890000);
    expect(vn.originalPrice).toBe(1290000);
    expect(vn.currency).toBe('VND');

    const bareDollarHtml = `<html><head><title>Widget</title></head><body><main><span class="price">$49.99</span></main></body></html>`;
    const bare = extractUnifiedProduct(bareDollarHtml, 'https://shop.example/product/widget');
    expect(bare.salePrice).toBe(49.99);
    expect(bare.currency).toBeUndefined();
  });

  it('unwraps JSON-LD WebPage.mainEntity Product and matches Vietnamese sitemap URLs', () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@type': 'ItemPage',
      mainEntity: {
        '@type': 'Product',
        name: 'Espresso Scale',
        category: 'Coffee Gear',
        offers: { '@type': 'Offer', price: '1,250,000', priceCurrency: 'VND' },
      },
    })}</script></head><body></body></html>`;
    expect(parseJsonLd(html)).toMatchObject({
      title: 'Espresso Scale',
      category: 'Coffee Gear',
      salePrice: 1250000,
      currency: 'VND',
    });
    expect(isLikelyProductUrl('https://shop.vn/san-pham/ao-thun-cotton')).toBe(true);
    expect(isLikelyProductUrl('https://shop.vn/ao-thun-p12345.html')).toBe(true);
  });

  it('falls back to system chrome channel in js-renderer when default bundled Chromium is missing', async () => {
    const close = vi.fn().mockResolvedValue(undefined);
    const launch = vi
      .fn()
      .mockRejectedValueOnce(new Error('Executable does not exist'))
      .mockResolvedValueOnce({
        newContext: async () => ({
          newPage: async () => ({
            route: async () => undefined,
            goto: async () => ({ status: () => 200 }),
            waitForLoadState: async () => undefined,
            waitForTimeout: async () => undefined,
            url: () => 'https://shop.example/product/x',
            content: async () => '<html><body><h1>Hydrated</h1></body></html>',
          }),
          close,
        }),
        close,
      });

    const rendered = await jsRenderer.renderPageWithPlaywright(
      'https://shop.example/product/x',
      { enabled: true, waitTimeMs: 0, timeoutMs: 5000 },
      async () => ({ launch })
    );
    expect(rendered?.html).toContain('Hydrated');
    expect(launch).toHaveBeenCalledTimes(2);
    expect(launch.mock.calls[1]?.[0]).toMatchObject({ channel: 'chrome' });
  });

  it('batch-enqueues full-catalog jobs and requeues incomplete jobs in single atomic operations', async () => {
    const ws = await dbRepository.createWorkspace(
      WorkspaceSchema.omit({ id: true, createdAt: true, updatedAt: true }).parse({
        name: 'Batch Crawl WS',
        targetMarket: 'VN',
        reportingCurrency: 'VND',
        objective: 'Full catalog test',
        leadOwner: 'Analyst',
        isDemo: false,
      })
    );
    const items = Array.from({ length: 12 }, (_, idx) => ({
      workspaceId: ws.id,
      targetUrl: `https://bigstore.example/product/sku-${idx}`,
      domain: 'bigstore.example',
      kind: 'product_scrape' as const,
      market: 'VN',
      state: JobState.QUEUED,
      priority: 2,
      attemptCount: 0,
      maxAttempts: 3,
      isDemo: false,
    }));
    const firstBatch = await dbRepository.createJobsBatch(items);
    expect(firstBatch).toEqual({ queued: 12, alreadyPending: 0, skippedLimit: 0 });
    const dupBatch = await dbRepository.createJobsBatch(items);
    expect(dupBatch).toEqual({ queued: 0, alreadyPending: 12, skippedLimit: 0 });

    const jobs = await dbRepository.getJobs(ws.id);
    for (const j of jobs.slice(0, 5)) {
      await dbRepository.updateJob(j.id, { state: JobState.PARTIAL, errorCode: 'PARSER_INCOMPLETE' });
    }
    const requeued = await dbRepository.requeueIncompleteJobs(ws.id);
    expect(requeued.requeued).toBe(5);
    const after = await dbRepository.getJobs(ws.id);
    expect(after.filter((j) => j.state === JobState.QUEUED)).toHaveLength(12);
  });
});
