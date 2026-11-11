import * as cheerio from 'cheerio';
import { ExtractedProductData, parseJsonLd } from './jsonld-parser';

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

  const title =
    getMeta(['og:title', 'twitter:title']) ||
    $('h1').first().text().trim() ||
    $('title').text().trim();

  const description =
    getMeta(['og:description', 'twitter:description', 'description']) ||
    $('meta[name="description"]').attr('content');

  const imageUrl =
    getMeta(['og:image:secure_url', 'og:image', 'twitter:image']) ||
    $('img[class*="product"]').first().attr('src');

  const canonicalUrl =
    $('link[rel="canonical"]').attr('href') ||
    getMeta(['og:url']);

  const brand =
    getMeta(['og:site_name', 'product:brand']) ||
    $('meta[property="og:site_name"]').attr('content');

  // Price meta tags
  const rawAmount = getMeta(['product:price:amount', 'og:price:amount']);
  const currency = getMeta(['product:price:currency', 'og:price:currency']) || 'USD';

  let salePrice: number | null = null;
  if (rawAmount) {
    const parsed = parseFloat(rawAmount.replace(/[^0-9.]/g, ''));
    if (!isNaN(parsed)) salePrice = parsed;
  }

  // Heuristic DOM price search if meta price not found
  if (salePrice === null) {
    const priceText = $('[class*="price"], [id*="price"]').first().text().trim();
    const match = priceText.match(/[$€£¥]\s*([0-9]+(?:\.[0-9]{2})?)/);
    if (match && match[1]) {
      salePrice = parseFloat(match[1]);
    }
  }

  return {
    title,
    description,
    brand,
    canonicalUrl,
    imageUrl,
    currency,
    salePrice,
    sourceType: 'opengraph',
  };
}

export function extractUnifiedProduct(html: string, pageUrl?: string): ExtractedProductData {
  const jsonLdData = parseJsonLd(html);
  const metaData = parseMetaAndOpenGraph(html);

  const title = jsonLdData?.title || metaData.title || 'Sản phẩm không có tiêu đề';
  const description = jsonLdData?.description || metaData.description || '';
  const brand = jsonLdData?.brand || metaData.brand || '';
  const canonicalUrl = metaData.canonicalUrl || pageUrl || '';
  const imageUrl = jsonLdData?.imageUrl || metaData.imageUrl || '';
  const additionalImages = jsonLdData?.additionalImages || [];
  const currency = jsonLdData?.currency || metaData.currency || 'USD';
  const salePrice = jsonLdData?.salePrice ?? metaData.salePrice ?? null;
  const originalPrice = jsonLdData?.originalPrice ?? null;
  const reviewCount = jsonLdData?.reviewCount || 0;
  const reviewRating = jsonLdData?.reviewRating || 0;
  const variants = jsonLdData?.variants || [];
  const sourceType = jsonLdData ? 'jsonld' : 'opengraph';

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
