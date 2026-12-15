import * as cheerio from 'cheerio';
import {
  ExtractedProductData,
  parseJsonLd,
  parseJsonLdOrganizationBrand,
} from './jsonld-parser';
import {
  detectUnambiguousCurrency,
  parseHydrationProduct,
  parseLocalePrice,
} from './hydration-parser';
import { cleanInvisibleChars } from './sitemap';

/**
 * Strip boilerplate tags (script, style, nav, header, footer, aside) to extract clean main text,
 * inspired by WaterCrawl's HtmlFilter (only_main_content).
 */
export function extractMainContentText(html: string, maxLength = 1500): string {
  if (!html) return '';
  const $ = cheerio.load(html);
  $('script, style, noscript, template, svg, iframe, header, footer, nav, aside').remove();
  const root = $('main, [role="main"], article, .product-description, .product_description, #product-description').first();
  const target = root.length ? root : $('body');
  target.find('br, p, div, li, h1, h2, h3, h4, h5, h6, tr, section').after(' ');
  const raw = target.text() || '';
  return cleanInvisibleChars(raw).slice(0, maxLength);
}

/**
 * Parse formatted prices across US/UK ("1,299.00"), EU ("1.299,00", "12,99"),
 * and zero-decimal dot-thousands markets ("299.000", "1.490.000đ").
 */
export function parsePriceText(raw: string): number {
  return parseLocalePrice(raw);
}

const DOM_PRICE_PATTERNS = [
  // Prefix currency symbol/code: £49.99, €19,99, $39.00, USD 49.99, US$ 29.50, ₩39,000, ₹1,499, ฿590, Rp 150.000, RM 89.90
  /(US\$|AU\$|A\$|CA\$|C\$|SG\$|S\$|HK\$|NT\$|NZ\$|USD|EUR|GBP|AUD|CAD|NZD|SGD|VND|VNĐ|JPY|KRW|THB|MYR|IDR|PHP|INR|CHF|Rp\.?|RM|[$€£¥₩₹฿₫])\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)/i,
  // Suffix currency symbol/code: 299.000đ, 49.000 ₫, 299,000 VND, 49,99 €, 129.00 USD
  /([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\s*(₫|VNĐ|VND|đ(?![a-zA-ZÀ-ỹ])|€|£|₩|₹|฿|USD|EUR|GBP|AUD|CAD|NZD|SGD|JPY|KRW|THB|MYR|IDR|PHP|INR|CHF)/i,
];

function extractDomPriceFromText(text: string): { amount: number; currency?: string } | null {
  const cleaned = cleanInvisibleChars(text);
  if (!cleaned || cleaned.length > 120) return null;

  for (let i = 0; i < DOM_PRICE_PATTERNS.length; i++) {
    const match = cleaned.match(DOM_PRICE_PATTERNS[i]!);
    if (!match) continue;
    const rawNum = i === 0 ? match[2] : match[1];
    const rawToken = i === 0 ? match[1] : match[2];
    if (!rawNum) continue;
    const amount = parseLocalePrice(rawNum);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    // Detect strictly unambiguous currency only (bare "$" and "¥" stay undefined so CRH never guesses USD vs AUD/CAD)
    const currency = detectUnambiguousCurrency(rawToken) ?? detectUnambiguousCurrency(match[0]);
    return { amount, currency };
  }
  return null;
}

export function parseMetaAndOpenGraph(html: string): Partial<ExtractedProductData> {
  if (!html) return {};
  const $ = cheerio.load(html);

  const getMeta = (names: string[]): string | undefined => {
    for (const name of names) {
      const val =
        $(`meta[property="${name}"]`).attr('content') ||
        $(`meta[name="${name}"]`).attr('content') ||
        $(`meta[itemprop="${name}"]`).attr('content');
      if (val && val.trim().length > 0) return val.trim();
    }
    return undefined;
  };

  const rawTitle =
    getMeta(['og:title', 'twitter:title']) ||
    $('h1').first().text().trim() ||
    $('title').text().trim();
  const title = rawTitle ? cleanInvisibleChars(rawTitle) : undefined;

  const rawDescription =
    getMeta(['og:description', 'twitter:description', 'description']) ||
    $('meta[name="description"]').attr('content') ||
    extractMainContentText(html, 500) ||
    undefined;
  const description = rawDescription ? cleanInvisibleChars(rawDescription) : undefined;

  const imageUrl =
    getMeta(['og:image:secure_url', 'og:image', 'twitter:image']) ||
    $('[itemprop="image"]').first().attr('content') ||
    $('[itemprop="image"]').first().attr('src') ||
    $('img[class*="product"], #product_gallery img, .product img, .product_main img').first().attr('src');

  const canonicalUrl =
    $('link[rel="canonical"]').attr('href') ||
    getMeta(['og:url']);

  const rawBrand =
    getMeta(['product:brand', 'og:site_name']) ||
    $('meta[property="og:site_name"]').attr('content');
  const cleanedSiteName = rawBrand ? cleanInvisibleChars(rawBrand) : undefined;
  // Some storefronts (e.g. custom Vietnamese SSR apps) mistakenly copy og:title into og:site_name
  const brand =
    cleanedSiteName && title && cleanedSiteName.toLowerCase() === title.toLowerCase()
      ? undefined
      : cleanedSiteName;

  // Price meta tags: prefer explicit sale_price over regular price:amount when both exist
  const rawSaleMeta = getMeta(['product:sale_price:amount']);
  const rawRegularMeta = getMeta(['product:price:amount', 'og:price:amount']);
  const rawAmount = rawSaleMeta || rawRegularMeta;
  const rawOriginalAmount =
    getMeta(['product:original_price:amount', 'og:price:standard_amount']) ||
    (rawSaleMeta && rawRegularMeta && rawSaleMeta !== rawRegularMeta ? rawRegularMeta : undefined);
  const currency = detectUnambiguousCurrency(
    getMeta(['product:sale_price:currency', 'product:price:currency', 'og:price:currency'])
  );

  let salePrice: number | null = null;
  let originalPrice: number | null = null;

  if (rawAmount) {
    const parsed = parsePriceText(rawAmount);
    if (!Number.isNaN(parsed) && parsed > 0) salePrice = parsed;
  }
  if (rawOriginalAmount) {
    const parsedOrig = parsePriceText(rawOriginalAmount);
    if (!Number.isNaN(parsedOrig) && parsedOrig > 0 && salePrice !== null && parsedOrig > salePrice) {
      originalPrice = parsedOrig;
    }
  }

  let detectedCurrency = currency;

  // schema.org microdata: <span itemprop="price" content="12.00"> + itemprop="priceCurrency"
  if (salePrice === null) {
    const el = $('[itemprop="price"]').first();
    const raw = el.attr('content') || el.text();
    const parsed = raw ? parsePriceText(raw) : NaN;
    if (!Number.isNaN(parsed) && parsed > 0) salePrice = parsed;
    const cur = $('[itemprop="priceCurrency"]').first();
    const microCurr = detectUnambiguousCurrency(cur.attr('content') || cur.text().trim());
    detectedCurrency = detectedCurrency || microCurr;
  }

  // Heuristic DOM price search across main product container (supports prefix & suffix currencies + compare-at prices)
  if (salePrice === null) {
    const scope = $('main, [role="main"], article, .product, .product-detail, #product').first();
    const container = scope.length ? scope : $('body');
    const candidates = container
      .find('[class*="price"], [id*="price"], [data-price], [data-product-price]')
      .slice(0, 30)
      .get();

    const activePrices: Array<{ amount: number; currency?: string }> = [];
    const strikePrices: Array<{ amount: number; currency?: string }> = [];

    for (const el of candidates) {
      const $el = $(el);
      // Skip header/nav/footer/related-product cards
      if ($el.closest('header, nav, footer, aside, [class*="related"], [class*="recommend"]').length > 0) {
        continue;
      }
      const dataPrice = $el.attr('data-price') || $el.attr('data-product-price');
      // Handle WooCommerce / theme `<p class="price"><del>$69.99</del> <ins>$49.99</ins></p>` wrappers:
      // split nested <del>/<s> into strikePrices and <ins> into activePrices instead of grabbing the crossed-out price!
      const $del = $el.find('del, s').first();
      const $ins = $el.find('ins').first();
      if ($del.length > 0 || $ins.length > 0) {
        if ($del.length > 0) {
          const delHit = extractDomPriceFromText($del.text().trim());
          if (delHit) strikePrices.push(delHit);
        }
        if ($ins.length > 0) {
          const insHit = extractDomPriceFromText($ins.text().trim());
          if (insHit) activePrices.push(insHit);
        }
        continue;
      }

      const rawText = $el.text().trim();
      const hit = extractDomPriceFromText(rawText) ||
        (dataPrice ? extractDomPriceFromText(`${dataPrice} ${detectedCurrency || ''}`) : null);
      if (!hit) continue;

      const cls = `${$el.attr('class') || ''} ${$el.parent().attr('class') || ''}`;
      const isStrike =
        $el.is('del, s') ||
        $el.closest('del, s').length > 0 ||
        /line-through|compare|original|old[-_]?price|strike|regular[-_]?price|was[-_]?price/i.test(cls);

      if (isStrike) strikePrices.push(hit);
      else activePrices.push(hit);
    }

    const chosen = activePrices[0] ?? strikePrices[0];
    if (chosen) {
      salePrice = chosen.amount;
      if (!detectedCurrency && chosen.currency) detectedCurrency = chosen.currency;
      const compare = strikePrices.find((p) => p.amount > chosen.amount);
      if (compare) {
        originalPrice = compare.amount;
        if (!detectedCurrency && compare.currency) detectedCurrency = compare.currency;
      }
    }
  }

  return {
    title,
    description,
    brand,
    canonicalUrl,
    imageUrl,
    currency: detectedCurrency,
    salePrice,
    originalPrice,
    sourceType: 'opengraph',
  };
}

export function extractUnifiedProduct(html: string, pageUrl?: string): ExtractedProductData {
  const jsonLdData = parseJsonLd(html);
  const hydrationData =
    !jsonLdData || jsonLdData.salePrice == null || !jsonLdData.currency || (jsonLdData.variants?.length ?? 0) === 0
      ? parseHydrationProduct(html)
      : null;
  const metaData = parseMetaAndOpenGraph(html);
  const orgBrand = parseJsonLdOrganizationBrand(html);

  const title =
    jsonLdData?.title ||
    hydrationData?.title ||
    metaData.title ||
    'Sản phẩm không có tiêu đề';
  const description =
    jsonLdData?.description ||
    hydrationData?.description ||
    metaData.description ||
    '';
  const brand =
    jsonLdData?.brand ||
    hydrationData?.brand ||
    metaData.brand ||
    orgBrand ||
    '';
  const category =
    jsonLdData?.category ||
    hydrationData?.category ||
    undefined;
  const canonicalUrl = metaData.canonicalUrl || pageUrl || '';
  const imageUrl =
    jsonLdData?.imageUrl ||
    hydrationData?.imageUrl ||
    metaData.imageUrl ||
    '';
  const additionalImages =
    (jsonLdData?.additionalImages?.length ? jsonLdData.additionalImages : hydrationData?.additionalImages) || [];
  // Keep salePrice, originalPrice, and currency coherent from the highest-priority layer that provided salePrice
  const priceSource =
    jsonLdData?.salePrice != null
      ? jsonLdData
      : hydrationData?.salePrice != null
        ? hydrationData
        : metaData.salePrice != null
          ? metaData
          : null;
  const currency =
    priceSource?.currency ||
    jsonLdData?.currency ||
    hydrationData?.currency ||
    metaData.currency;
  const salePrice = priceSource?.salePrice ?? null;
  const rawOriginalPrice =
    priceSource?.originalPrice ??
    (jsonLdData?.originalPrice != null && (!jsonLdData.currency || !currency || jsonLdData.currency === currency)
      ? jsonLdData.originalPrice
      : hydrationData?.originalPrice != null && (!hydrationData.currency || !currency || hydrationData.currency === currency)
        ? hydrationData.originalPrice
        : metaData.originalPrice != null && (!metaData.currency || !currency || metaData.currency === currency)
          ? metaData.originalPrice
          : null);
  const originalPrice =
    rawOriginalPrice != null && salePrice != null && rawOriginalPrice > salePrice ? rawOriginalPrice : null;
  const reviewCount = jsonLdData?.reviewCount || hydrationData?.reviewCount || 0;
  const reviewRating = jsonLdData?.reviewRating || hydrationData?.reviewRating || 0;
  const variants =
    (jsonLdData?.variants?.length ? jsonLdData.variants : hydrationData?.variants) || [];
  const sourceType = jsonLdData ? 'jsonld' : hydrationData ? 'jsonld' : 'opengraph';

  // Compute completeness score (0-100)
  let score = 0;
  if (title && title.length > 3) score += 20;
  if (salePrice !== null && salePrice > 0) score += 25;
  if (imageUrl) score += 15;
  if (description && description.length > 20) score += 15;
  if (brand) score += 10;
  if (variants.length > 0) score += 10;
  if (reviewCount > 0) score += 5;

  return {
    title,
    description,
    category,
    brand,
    canonicalUrl,
    imageUrl,
    additionalImages,
    currency,
    salePrice,
    originalPrice,
    reviewCount,
    reviewRating,
    variants,
    completenessScore: Math.min(score, 100),
    sourceType,
  };
}
