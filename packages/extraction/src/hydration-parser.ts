import * as cheerio from 'cheerio';
import type { ExtractedProductData } from './jsonld-parser';
import { cleanInvisibleChars } from './sitemap';

/**
 * Universal embedded hydration state extractor for modern e-commerce storefronts
 * (Next.js __NEXT_DATA__ & RSC flight payloads, Nuxt, Remix, Redux/initial state,
 * Sapo/Haravan/Nhanh/custom SPAs like self.PDPData / window.__INITIAL_STATE__).
 *
 * Strictly uses JSON.parse (never eval) with bounded traversal depth & node count.
 */

const UNAMBIGUOUS_CURRENCY_PATTERNS: Array<[RegExp, string]> = [
  [/\b(VND|VNĐ)\b/i, 'VND'],
  [/\b(USD|US\$)\b/i, 'USD'],
  [/\b(GBP)\b/i, 'GBP'],
  [/\b(EUR)\b/i, 'EUR'],
  [/\b(AUD|AU\$)\b/i, 'AUD'],
  [/\b(CAD|CA\$)\b/i, 'CAD'],
  [/\b(NZD|NZ\$)\b/i, 'NZD'],
  [/\b(SGD|SG\$)\b/i, 'SGD'],
  [/\b(HKD|HK\$)\b/i, 'HKD'],
  [/\b(TWD|NT\$)\b/i, 'TWD'],
  [/\b(JPY)\b/i, 'JPY'],
  [/\b(KRW)\b/i, 'KRW'],
  [/\b(THB)\b/i, 'THB'],
  [/\b(MYR)\b/i, 'MYR'],
  [/\b(IDR)\b/i, 'IDR'],
  [/\b(PHP)\b/i, 'PHP'],
  [/\b(INR)\b/i, 'INR'],
  [/\b(CHF)\b/i, 'CHF'],
  [/\b(CNY|RMB)\b/i, 'CNY'],
  [/₫/, 'VND'],
  [/\d\s*đ(?![a-zA-ZÀ-ỹ])/i, 'VND'],
  [/£/, 'GBP'],
  [/€/, 'EUR'],
  [/₩/, 'KRW'],
  [/₹/, 'INR'],
  [/฿/, 'THB'],
  [/\bRp\.?\s*\d/i, 'IDR'],
  [/\bRM\s*\d/, 'MYR'],
];

const VALID_ISO_CURRENCIES = new Set([
  'USD', 'GBP', 'EUR', 'AUD', 'CAD', 'NZD', 'SGD', 'HKD', 'TWD', 'VND',
  'JPY', 'KRW', 'THB', 'MYR', 'IDR', 'PHP', 'INR', 'CHF', 'CNY', 'SEK',
  'NOK', 'DKK', 'PLN', 'BRL', 'MXN', 'AED', 'SAR',
]);

export function detectUnambiguousCurrency(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const upper = trimmed.toUpperCase();
  if (VALID_ISO_CURRENCIES.has(upper)) return upper;
  for (const [pattern, code] of UNAMBIGUOUS_CURRENCY_PATTERNS) {
    if (pattern.test(trimmed)) return code;
  }
  return undefined;
}

/**
 * Parse formatted prices across US/UK ("1,299.00"), EU ("1.299,00", "12,99"),
 * and zero-decimal / dot-thousands markets ("299.000", "1.490.000đ", "299,000 VND").
 */
export function parseLocalePrice(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  // Reject explicit negative amounts (e.g. "-10.00") instead of stripping '-' into +10.
  if (/^\s*[-−]\s*[$€£¥₫]?\s*\d/.test(trimmed)) return NaN;
  // If string is a price range like "$19.99 - $29.99", parse only the first price token instead of concatenating digits.
  const rangeFirst = trimmed.split(/\s*(?:[-–—~]|to)\s+/i)[0] || trimmed;
  const text = rangeFirst.replace(/[^0-9.,]/g, '');
  if (!text) return NaN;

  // European comma decimal: "12,99" or "1.299,50"
  if (/^\d{1,3}(\.\d{3})*,\d{1,2}$/.test(text) || /^\d+,\d{1,2}$/.test(text)) {
    return parseFloat(text.replace(/\./g, '').replace(',', '.'));
  }
  // Dot-only thousands separator (VND, IDR, DE/NL/IT integer prices): "49.000" or "1.299.000"
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    return parseFloat(text.replace(/\./g, ''));
  }
  // Comma-only thousands separator: "49,000" or "1,299,000"
  if (/^\d{1,3}(,\d{3})+$/.test(text)) {
    return parseFloat(text.replace(/,/g, ''));
  }
  // Standard decimal with optional comma thousands: "1,299.99" or "49.99"
  return parseFloat(text.replace(/,/g, ''));
}

function stripHtmlToPlainText(raw: string, maxLength = 1500): string {
  if (!raw) return '';
  if (!/[<>]/.test(raw)) return cleanInvisibleChars(raw).slice(0, maxLength);
  const $ = cheerio.load(`<div>${raw}</div>`);
  $('script, style, noscript').remove();
  $('br, p, div, li, h1, h2, h3, h4, h5, h6, tr').after(' ');
  return cleanInvisibleChars($.text()).slice(0, maxLength);
}

function readPositiveNumber(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    if (!(key in obj) || obj[key] == null || obj[key] === '') continue;
    const val = parseLocalePrice(obj[key]);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

function readString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) return cleanInvisibleChars(val);
  }
  return undefined;
}

function extractCurrencyFromObject(obj: Record<string, unknown>): string | undefined {
  const direct = readString(obj, [
    'currency', 'priceCurrency', 'price_currency', 'currencyCode', 'currency_code',
  ]);
  const directIso = detectUnambiguousCurrency(direct);
  if (directIso) return directIso;

  const formatted = readString(obj, [
    'sale_price_with_symbol', 'original_price_with_symbol',
    'price_with_symbol', 'formatted_price', 'formattedPrice', 'priceFormatted',
  ]);
  return detectUnambiguousCurrency(formatted);
}

function collectImageUrls(obj: Record<string, unknown>): string[] {
  const out: string[] = [];
  const push = (val: unknown) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed && (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')) && !out.includes(trimmed)) {
        out.push(trimmed);
      }
    } else if (val && typeof val === 'object') {
      const rec = val as Record<string, unknown>;
      push(rec.image_url ?? rec.imageUrl ?? rec.src ?? rec.url ?? rec.original ?? rec.large);
    }
  };

  for (const key of ['image', 'imageUrl', 'image_url', 'featured_image', 'featuredImage', 'thumbnail', 'main_image']) {
    if (key in obj) push(obj[key]);
  }
  for (const key of ['images', 'gallery', 'media', 'additionalImages']) {
    const arr = obj[key];
    if (Array.isArray(arr)) {
      for (const item of arr.slice(0, 20)) push(item);
    }
  }
  return out;
}

const SALE_PRICE_KEYS = [
  'sale_price', 'salePrice', 'special_price', 'specialPrice',
  'final_price', 'finalPrice', 'discounted_price', 'discountedPrice',
  'selling_price', 'sellingPrice', 'current_price', 'currentPrice',
  'price', 'min_price', 'minPrice', 'price_min',
];

const ORIGINAL_PRICE_KEYS = [
  'original_price', 'originalPrice', 'compare_at_price', 'compareAtPrice',
  'regular_price', 'regularPrice', 'list_price', 'listPrice',
  'market_price', 'marketPrice', 'retail_price', 'retailPrice',
  'old_price', 'oldPrice', 'base_price', 'basePrice',
];

function extractVariantFromObj(
  raw: unknown,
  fallbackCurrency?: string
): {
  title: string;
  sku?: string;
  price: number | null;
  originalPrice: number | null;
  currency?: string;
  isAvailable: boolean;
  images: string[];
} | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = raw as Record<string, unknown>;
  const sale = readPositiveNumber(v, SALE_PRICE_KEYS);
  const orig = readPositiveNumber(v, ORIGINAL_PRICE_KEYS);
  const effectiveSale = sale ?? orig;
  const currency = extractCurrencyFromObject(v) ?? fallbackCurrency;
  const sku = readString(v, ['sku', 'code', 'barcode', 'variant_code']);

  const colorName =
    typeof v.color === 'object' && v.color ? readString(v.color as Record<string, unknown>, ['name', 'title']) :
    typeof v.color === 'string' ? v.color : undefined;
  const sizeName =
    typeof v.size === 'object' && v.size ? readString(v.size as Record<string, unknown>, ['name', 'title']) :
    typeof v.size === 'string' ? v.size : undefined;

  const title =
    readString(v, ['name', 'title', 'variant_name', 'label']) ||
    [colorName, sizeName].filter(Boolean).join(' / ') ||
    sku ||
    'Default Variant';

  if (effectiveSale === null && !sku && title === 'Default Variant') return null;

  let isAvailable = true;
  if (typeof v.in_stock === 'boolean') isAvailable = v.in_stock;
  else if (typeof v.inStock === 'boolean') isAvailable = v.inStock;
  else if (typeof v.available === 'boolean') isAvailable = v.available;
  else if (typeof v.isAvailable === 'boolean') isAvailable = v.isAvailable;
  else if (typeof v.inventory === 'number' && v.inventory <= 0 && v.in_stock !== true) isAvailable = false;
  else if (typeof v.stock === 'number' && v.stock <= 0) isAvailable = false;

  return {
    title,
    sku,
    price: effectiveSale,
    originalPrice: orig && effectiveSale && orig > effectiveSale ? orig : null,
    currency,
    isAvailable,
    images: collectImageUrls(v),
  };
}

interface CandidateMatch {
  score: number;
  data: Partial<ExtractedProductData>;
}

function tryBuildProductFromObject(obj: Record<string, unknown>): CandidateMatch | null {
  const title = readString(obj, ['name', 'title', 'product_name', 'productName']);
  if (!title || title.length < 3 || title.length > 300) return null;

  const topCurrency = extractCurrencyFromObject(obj);
  const topSale = readPositiveNumber(obj, SALE_PRICE_KEYS);
  const topOrig = readPositiveNumber(obj, ORIGINAL_PRICE_KEYS);

  const rawVariants = Array.isArray(obj.variants)
    ? obj.variants
    : Array.isArray(obj.skus)
      ? obj.skus
      : Array.isArray(obj.items) && obj.items.length > 0 && typeof obj.items[0] === 'object' && ('sku' in obj.items[0] || 'sale_price' in obj.items[0])
        ? obj.items
        : [];

  const parsedVariants = rawVariants
    .slice(0, 80)
    .map((v) => extractVariantFromObj(v, topCurrency))
    .filter((v): v is NonNullable<typeof v> => v !== null);

  let salePrice = topSale;
  let originalPrice = topOrig && topSale && topOrig > topSale ? topOrig : null;
  let currency = topCurrency;

  if (parsedVariants.length > 0) {
    const priced = parsedVariants.filter((v) => v.price !== null && v.price > 0);
    const inStockPriced = priced.filter((v) => v.isAvailable);
    const preferred = inStockPriced.length > 0 ? inStockPriced : priced;
    if (preferred.length > 0) {
      // Choose lowest active sale price among preferred variants
      preferred.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
      const best = preferred[0]!;
      if (salePrice === null) salePrice = best.price;
      if (originalPrice === null && best.originalPrice && salePrice !== null && best.originalPrice > salePrice) {
        originalPrice = best.originalPrice;
      }
      if (!currency && best.currency) currency = best.currency;
    }
    if (!currency) {
      currency = parsedVariants.find((v) => v.currency)?.currency;
    }
  }

  // Must carry at least a real positive price (from product or variants) to qualify as a product candidate
  if (salePrice === null) return null;

  // Reject objects that look like individual variants rather than the parent product when they have no variants and very little product context
  const hasRichProductContext =
    parsedVariants.length > 0 ||
    'description' in obj ||
    'short_description' in obj ||
    'category' in obj ||
    'product_type' in obj ||
    'images' in obj ||
    'slug' in obj ||
    'handle' in obj;
  if (!hasRichProductContext) return null;

  const rawDesc = readString(obj, [
    'short_description', 'shortDescription', 'description', 'summary', 'seo_description', 'meta_description',
  ]);
  const description = rawDesc ? stripHtmlToPlainText(rawDesc, 1500) : undefined;

  const brand =
    (typeof obj.brand === 'object' && obj.brand
      ? readString(obj.brand as Record<string, unknown>, ['name', 'title'])
      : readString(obj, ['brand', 'brand_name', 'brandName', 'vendor', 'manufacturer'])) || undefined;

  const category =
    (typeof obj.category === 'object' && obj.category
      ? readString(obj.category as Record<string, unknown>, ['name', 'title'])
      : readString(obj, ['category', 'category_name', 'categoryName', 'product_type', 'productType'])) || undefined;

  const images = collectImageUrls(obj);
  for (const v of parsedVariants) {
    for (const img of v.images) {
      if (!images.includes(img)) images.push(img);
      if (images.length >= 16) break;
    }
    if (images.length >= 16) break;
  }

  let reviewCount = 0;
  let reviewRating = 0;
  const ratingObj = (obj.rating && typeof obj.rating === 'object' ? obj.rating : obj.reviews) as Record<string, unknown> | undefined;
  if (ratingObj && typeof ratingObj === 'object' && !Array.isArray(ratingObj)) {
    reviewRating = Number(ratingObj.average ?? ratingObj.value ?? ratingObj.ratingValue ?? 0) || 0;
    reviewCount = Number(ratingObj.count ?? ratingObj.total ?? ratingObj.reviewCount ?? 0) || 0;
  } else {
    reviewRating = Number(obj.rating_average ?? obj.ratingAverage ?? obj.reviewRating ?? 0) || 0;
    reviewCount = Number(obj.review_count ?? obj.reviewCount ?? obj.reviews_count ?? 0) || 0;
  }

  let score = 20;
  if (currency) score += 25;
  if (parsedVariants.length > 0) score += 25;
  if (images.length > 0) score += 15;
  if (description && description.length > 20) score += 10;
  if (category) score += 5;
  if (brand) score += 5;
  if (originalPrice !== null) score += 5;

  return {
    score,
    data: {
      title,
      description,
      brand,
      category,
      imageUrl: images[0],
      additionalImages: images.slice(1, 10),
      currency,
      salePrice,
      originalPrice,
      reviewCount,
      reviewRating,
      variants: parsedVariants.map((v) => ({
        title: v.title,
        sku: v.sku,
        price: v.price,
        currency: v.currency || currency,
        isAvailable: v.isAvailable,
      })),
      sourceType: 'jsonld',
    },
  };
}

function scanTreeForBestProduct(root: unknown): CandidateMatch | null {
  let best: CandidateMatch | null = null;
  const queue: Array<{ node: unknown; depth: number }> = [{ node: root, depth: 0 }];
  let visited = 0;
  const MAX_NODES = 2500;
  const MAX_DEPTH = 9;

  while (queue.length > 0 && visited < MAX_NODES) {
    const { node, depth } = queue.shift()!;
    if (!node || typeof node !== 'object') continue;
    visited++;

    if (Array.isArray(node)) {
      if (depth < MAX_DEPTH) {
        for (let i = 0; i < Math.min(node.length, 40); i++) {
          queue.push({ node: node[i], depth: depth + 1 });
        }
      }
      continue;
    }

    const rec = node as Record<string, unknown>;
    const candidate = tryBuildProductFromObject(rec);
    if (candidate && (!best || candidate.score > best.score)) {
      best = candidate;
      if (best.score >= 100) break;
    }

    if (depth < MAX_DEPTH) {
      for (const val of Object.values(rec)) {
        if (val && typeof val === 'object') {
          queue.push({ node: val, depth: depth + 1 });
        }
      }
    }
  }

  return best;
}

/** Extract a balanced JSON object/array literal or double-quoted JSON string starting at `startIdx`. */
function extractJsonLiteralAt(text: string, startIdx: number, maxLen = 500_000): string | null {
  let i = startIdx;
  while (i < text.length && /\s/.test(text[i]!)) i++;
  if (i >= text.length) return null;

  const first = text[i];
  if (first === '"') {
    // Double-encoded JSON string literal: "\"{\\\"id\\\":...}\""
    let j = i + 1;
    const limit = Math.min(text.length, i + maxLen);
    while (j < limit) {
      const ch = text[j];
      if (ch === '\\') {
        j += 2;
        continue;
      }
      if (ch === '"') return text.slice(i, j + 1);
      j++;
    }
    return null;
  }

  if (first === '{' || first === '[') {
    const closeChar = first === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    const limit = Math.min(text.length, i + maxLen);
    for (let j = i; j < limit; j++) {
      const ch = text[j];
      if (inString) {
        if (ch === '\\') {
          j++;
          continue;
        }
        if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') {
        inString = true;
      } else if (ch === first) {
        depth++;
      } else if (ch === closeChar) {
        depth--;
        if (depth === 0) return text.slice(i, j + 1);
      }
    }
  }

  return null;
}

function safeParseJsonOrDoubleJson(raw: string): unknown | null {
  try {
    const first = JSON.parse(raw);
    if (typeof first === 'string' && (first.startsWith('{') || first.startsWith('['))) {
      try {
        return JSON.parse(first);
      } catch {
        return null;
      }
    }
    return first;
  } catch {
    return null;
  }
}

const GLOBAL_ASSIGNMENT_RE =
  /(?:self|window|globalThis)\s*\.\s*(?:PDPData|__NEXT_DATA__|__NUXT__|__INITIAL_STATE__|__PRELOADED_STATE__|__REMIX_CONTEXT|__APOLLO_STATE__|productData|productDetail|PRODUCT_DATA|pageData|initialState)\s*=/gi;

const RSC_PUSH_RE = /self\.__next_f\.push\(\s*\[\s*\d+\s*,\s*/g;

/**
 * Parse embedded product hydration payloads from modern JS/SSR frameworks without executing JS.
 */
export function parseHydrationProduct(html: string): Partial<ExtractedProductData> | null {
  if (!html) return null;
  const $ = cheerio.load(html);
  const state: { best: CandidateMatch | null } = { best: null };

  const considerRoot = (root: unknown) => {
    if (!root || typeof root !== 'object') return;
    const match = scanTreeForBestProduct(root);
    if (match && (!state.best || match.score > state.best.score)) {
      state.best = match;
    }
  };

  const scripts = $('script').get();
  for (const el of scripts) {
    const type = ($(el).attr('type') || '').toLowerCase();
    const id = $(el).attr('id') || '';
    if (type === 'application/ld+json') continue;

    const raw = $(el).html()?.trim();
    if (!raw || raw.length < 30 || raw.length > 2_000_000) continue;

    // 1. Direct JSON script tags (__NEXT_DATA__, __NUXT_DATA__, type="application/json")
    if (type === 'application/json' || id === '__NEXT_DATA__' || id === '__NUXT_DATA__') {
      const parsed = safeParseJsonOrDoubleJson(raw);
      if (parsed) {
        // Shopify Liquid `{{ product | json }}` scripts store integer cents (e.g. 2999 for $29.99).
        // Normalize cents -> decimal currency units before scoring so prices are never inflated 100x.
        const maybeShopifyCents = (obj: unknown): unknown => {
          if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return obj;
          const rec = obj as Record<string, unknown>;
          const hasShopifyShape =
            typeof rec.handle === 'string' &&
            Array.isArray(rec.variants) &&
            rec.variants.length > 0 &&
            (typeof rec.featured_image === 'string' || typeof rec.published_at === 'string' || 'price_min' in rec);
          if (!hasShopifyShape) return obj;
          const cur = String(rec.currency || '').toUpperCase();
          if (['VND', 'JPY', 'KRW', 'IDR'].includes(cur)) return obj;
          const intPrice = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 100;
          const variantInts = (rec.variants as any[]).every((v) => v && intPrice(v.price));
          if (!variantInts && !intPrice(rec.price)) return obj;
          return {
            ...rec,
            ...(intPrice(rec.price) ? { price: (rec.price as number) / 100 } : {}),
            ...(intPrice(rec.compare_at_price) ? { compare_at_price: (rec.compare_at_price as number) / 100 } : {}),
            ...(intPrice(rec.price_min) ? { price_min: (rec.price_min as number) / 100 } : {}),
            ...(intPrice(rec.price_max) ? { price_max: (rec.price_max as number) / 100 } : {}),
            variants: (rec.variants as any[]).map((v) => ({
              ...v,
              ...(intPrice(v.price) ? { price: v.price / 100 } : {}),
              ...(intPrice(v.compare_at_price) ? { compare_at_price: v.compare_at_price / 100 } : {}),
            })),
          };
        };
        considerRoot(maybeShopifyCents(parsed));
      }
      if (state.best && state.best.score >= 100) break;
      continue;
    }

    // Fast pre-check so we skip unrelated analytics/bundle scripts
    if (!/(?:price|sale_price|salePrice|original_price|variants|__next_f|PDPData)/i.test(raw)) {
      continue;
    }

    // 2. Named global assignments (self.PDPData = "...", window.__INITIAL_STATE__ = {...}, etc.)
    GLOBAL_ASSIGNMENT_RE.lastIndex = 0;
    let assignMatch: RegExpExecArray | null;
    while ((assignMatch = GLOBAL_ASSIGNMENT_RE.exec(raw)) !== null) {
      const literal = extractJsonLiteralAt(raw, assignMatch.index + assignMatch[0].length);
      if (!literal) continue;
      const parsed = safeParseJsonOrDoubleJson(literal);
      if (parsed) considerRoot(parsed);
      if (state.best && state.best.score >= 100) break;
    }
    if (state.best && state.best.score >= 100) break;

    // 3. Next.js App Router RSC flight chunks: self.__next_f.push([1, "..."])
    if (raw.includes('__next_f.push')) {
      RSC_PUSH_RE.lastIndex = 0;
      let rscMatch: RegExpExecArray | null;
      while ((rscMatch = RSC_PUSH_RE.exec(raw)) !== null) {
        const literal = extractJsonLiteralAt(raw, rscMatch.index + rscMatch[0].length);
        if (!literal || !literal.startsWith('"')) continue;
        let unescaped: string;
        try {
          unescaped = JSON.parse(literal);
        } catch {
          continue;
        }
        // Flight lines look like `1a:{"product":{...}}\n` — scan JSON objects inside lines containing price keys
        for (const line of unescaped.split('\n')) {
          if (!/(?:price|sale_price|salePrice|variants)/i.test(line)) continue;
          const colonIdx = line.indexOf(':');
          const start = colonIdx !== -1 && colonIdx < 16 ? colonIdx + 1 : 0;
          const jsonPart = line.slice(start).trim();
          if (jsonPart.startsWith('{') || jsonPart.startsWith('[')) {
            const parsed = safeParseJsonOrDoubleJson(jsonPart);
            if (parsed) considerRoot(parsed);
          }
        }
      }
    }
  }

  return state.best ? state.best.data : null;
}
