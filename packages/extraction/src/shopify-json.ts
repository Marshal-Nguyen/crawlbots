/**
 * Parsers for the public storefront JSON that every Shopify store serves
 * (`/products.json` for the catalog, `/products/<handle>.js` for one product).
 * Prices in `/products.json` are decimal strings; prices in `.js` are integer minor units.
 */

export interface CrawledVariant {
  title: string;
  sku?: string;
  price: number | null;
  compareAtPrice: number | null;
  isAvailable: boolean;
}

export interface CrawledProduct {
  sourceId: string;
  title: string;
  url: string;
  brand?: string;
  category?: string;
  description?: string;
  imageUrl?: string;
  additionalImages: string[];
  salePrice: number | null;
  originalPrice: number | null;
  isAvailable: boolean;
  variants: CrawledVariant[];
  sourceUpdatedAt?: string;
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const stripHtml = (html?: string | null) =>
  (html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 2000) || undefined;

const httpsUrl = (src?: string | null) => {
  if (!src) return undefined;
  const value = src.startsWith('//') ? `https:${src}` : src;
  return /^https?:\/\//i.test(value) ? value : undefined;
};

/** Cheapest available variant is the price a shopper sees first; fall back to cheapest overall. */
function summarisePrices(variants: CrawledVariant[]) {
  const priced = variants.filter((v) => v.price !== null);
  const pool = priced.some((v) => v.isAvailable) ? priced.filter((v) => v.isAvailable) : priced;
  const lead = pool.reduce<CrawledVariant | null>((min, v) => (min === null || (v.price as number) < (min.price as number) ? v : min), null);
  const compare = lead?.compareAtPrice ?? null;
  return {
    salePrice: lead?.price ?? null,
    // A compare-at price at or below the sale price is not a discount and must not be shown as one.
    originalPrice: compare !== null && lead?.price !== null && compare > (lead?.price as number) ? compare : null,
  };
}

export function parseShopifyProductsJson(payload: unknown, storeOrigin: string): CrawledProduct[] {
  const products = (payload as any)?.products;
  if (!Array.isArray(products)) return [];
  const origin = new URL(storeOrigin).origin;
  return products
    .filter((p: any) => p && p.handle && p.title)
    .map((p: any) => {
      const variants: CrawledVariant[] = (Array.isArray(p.variants) ? p.variants : []).map((v: any) => ({
        title: String(v.title || 'Default Title'),
        sku: v.sku || undefined,
        price: toNumber(v.price),
        compareAtPrice: toNumber(v.compare_at_price),
        isAvailable: v.available !== false,
      }));
      const images = (Array.isArray(p.images) ? p.images : []).map((i: any) => httpsUrl(i?.src)).filter(Boolean) as string[];
      return {
        sourceId: String(p.id ?? p.handle),
        title: String(p.title),
        url: `${origin}/products/${encodeURIComponent(p.handle)}`,
        brand: p.vendor || undefined,
        category: p.product_type || undefined,
        description: stripHtml(p.body_html),
        imageUrl: images[0],
        additionalImages: images.slice(1, 6),
        ...summarisePrices(variants),
        isAvailable: variants.length === 0 ? true : variants.some((v) => v.isAvailable),
        variants,
        sourceUpdatedAt: p.updated_at || undefined,
      };
    });
}

export function parseShopifyProductJs(payload: unknown, productUrl: string): CrawledProduct | null {
  const p = payload as any;
  if (!p || !p.title || !Array.isArray(p.variants)) return null;
  const cents = (value: unknown) => {
    const n = toNumber(value);
    return n === null ? null : n / 100;
  };
  const variants: CrawledVariant[] = p.variants.map((v: any) => ({
    title: String(v.title || 'Default Title'),
    sku: v.sku || undefined,
    price: cents(v.price),
    compareAtPrice: cents(v.compare_at_price),
    isAvailable: v.available !== false,
  }));
  const images = (Array.isArray(p.images) ? p.images : []).map((src: string) => httpsUrl(src)).filter(Boolean) as string[];
  return {
    sourceId: String(p.id ?? p.handle),
    title: String(p.title),
    url: productUrl,
    brand: p.vendor || undefined,
    category: p.type || undefined,
    description: stripHtml(p.description),
    imageUrl: httpsUrl(p.featured_image) || images[0],
    additionalImages: images.slice(1, 6),
    ...summarisePrices(variants),
    isAvailable: p.available !== false,
    variants,
  };
}

/**
 * `Shopify.currency = {"active":"USD","rate":"1.0"}` is printed by every storefront theme.
 * A rate other than 1 means the page shows a converted presentment currency, not the store's
 * own currency, so catalog prices from /products.json would be in a currency we cannot name.
 */
export function extractShopifyCurrency(html: string): { active: string; isBaseCurrency: boolean } | null {
  const match = html.match(/Shopify\.currency\s*=\s*(\{[^}]*\})/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]);
    if (typeof parsed.active !== 'string' || !/^[A-Z]{3}$/.test(parsed.active)) return null;
    return { active: parsed.active, isBaseCurrency: Number(parsed.rate ?? 1) === 1 };
  } catch {
    return null;
  }
}

export function shopifyProductHandle(url: string): string | null {
  try {
    const match = new URL(url).pathname.match(/\/products\/([^/?#.]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

/**
 * Data every Shopify storefront page already contains, so no extra request is needed:
 * - `var meta = {"product":{"variants":[{"price":3499,"public_title":"…"}]}}` (prices in minor units)
 * - the theme's compare-at price element (first one in the document = the main product block).
 * Only meant for pages already identified as Shopify, where the currency is known separately.
 */
export function extractShopifyPageData(html: string, salePrice: number | null): { variants: CrawledVariant[]; compareAtPrice: number | null } {
  let variants: CrawledVariant[] = [];
  const meta = html.match(/var meta\s*=\s*(\{[\s\S]*?\});\s*(?:\n|for\b|window\.)/);
  if (meta) {
    try {
      const parsed = JSON.parse(meta[1]);
      const list = parsed?.product?.variants;
      if (Array.isArray(list)) {
        variants = list.map((v: any) => ({
          title: String(v.public_title || v.name || 'Default Title'),
          sku: v.sku || undefined,
          price: typeof v.price === 'number' ? v.price / 100 : null,
          compareAtPrice: null,
          isAvailable: true,
        }));
      }
    } catch { /* theme printed something unexpected; ignore */ }
  }
  let compareAtPrice: number | null = null;
  if (salePrice != null) {
    const match = html.match(/class="[^"]*compare[^"]*"[^>]*>\s*(?:<[^>]+>\s*)*[^0-9<]{0,6}([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?)/i);
    const value = match ? Number(match[1].replace(/,/g, '')) : NaN;
    // A compare-at price must be a real discount and plausible for this product.
    if (Number.isFinite(value) && value > salePrice && value < salePrice * 5) compareAtPrice = value;
  }
  return { variants, compareAtPrice };
}

export interface ShopifyCollectionSummary {
  handle: string;
  title: string;
  productsCount: number | null;
}

/**
 * Parses Shopify's public `/collections.json` payload into clean collection handles & titles.
 */
export function parseShopifyCollectionsJson(payload: unknown): ShopifyCollectionSummary[] {
  const list = (payload as any)?.collections;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: ShopifyCollectionSummary[] = [];
  for (const raw of list) {
    const handle = typeof raw?.handle === 'string' ? raw.handle.trim().toLowerCase() : '';
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    const title = typeof raw?.title === 'string' ? raw.title.trim() : handle;
    const count = typeof raw?.products_count === 'number' && Number.isFinite(raw.products_count)
      ? raw.products_count
      : null;
    out.push({ handle, title, productsCount: count });
  }
  return out;
}

const BEST_SELLER_TIERS: RegExp[] = [
  /\bbest[-_\s]?sellers?\b/i,
  /\bbest[-_\s]?selling\b/i,
  /\btop[-_\s]?sellers?\b/i,
  /\bmost[-_\s]?popular\b/i,
  /\bfan[-_\s]?fav(ou?rites?)?\b/i,
  /\bcustomer[-_\s]?fav(ou?rites?)?\b/i,
  /\btop[-_\s]?rated\b/i,
  /\bpopular\b/i,
];

const TRENDING_TIERS: RegExp[] = [
  /\btrending([-_\s]?now)?\b/i,
  /\bviral\b/i,
  /\btiktok\b/i,
  /\bhot[-_\s]?(now|items?|picks?|products?|list)?\b/i,
  /\brising\b/i,
  /\bwhat.?s[-_\s]?new\b/i,
  /\bjust[-_\s]?(dropped|in|landed)\b/i,
  /\bnew[-_\s]?(arrivals?|releases?|drops?|in)\b/i,
  /\bfeatured\b/i,
];

/**
 * Dynamically ranks a Shopify store's real public collections into best-seller (`R`) and
 * trending (`TR`) candidates so crawlers don't miss stores using custom handles like
 * `bestsellers`, `tiktok-viral`, `viral-favorites`, or `new-arrivals`.
 */
export function pickShopifyRankCollections(collections: ShopifyCollectionSummary[]): {
  bestSellerHandles: string[];
  trendingHandles: string[];
} {
  const nonEmpty = collections.filter((c) => c.productsCount === null || c.productsCount > 0);
  const rankAgainst = (tiers: RegExp[], exclude: Set<string>): string[] => {
    const scored: Array<{ handle: string; tier: number; count: number }> = [];
    for (const c of nonEmpty) {
      if (exclude.has(c.handle)) continue;
      const haystack = `${c.handle} ${c.title}`;
      const tier = tiers.findIndex((re) => re.test(haystack));
      if (tier === -1) continue;
      scored.push({ handle: c.handle, tier, count: c.productsCount ?? 10 });
    }
    scored.sort((a, b) => a.tier - b.tier || b.count - a.count);
    return scored.map((s) => s.handle);
  };

  const bestSellerHandles = rankAgainst(BEST_SELLER_TIERS, new Set(['all', 'frontpage']));
  const excludeForTrend = new Set(['all', 'frontpage', ...bestSellerHandles.slice(0, 2)]);
  const trendingHandles = rankAgainst(TRENDING_TIERS, excludeForTrend);
  return { bestSellerHandles, trendingHandles };
}
