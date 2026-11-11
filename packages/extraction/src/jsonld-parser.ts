import * as cheerio from 'cheerio';

export interface ExtractedProductData {
  title?: string;
  description?: string;
  category?: string;
  brand?: string;
  canonicalUrl?: string;
  imageUrl?: string;
  additionalImages: string[];
  currency?: string;
  originalPrice?: number | null;
  salePrice?: number | null;
  offerText?: string;
  reviewCount: number;
  reviewRating: number;
  variants: Array<{
    title: string;
    sku?: string;
    price?: number | null;
    currency?: string;
    isAvailable: boolean;
  }>;
  completenessScore: number;
  sourceType: 'jsonld' | 'opengraph' | 'heuristic_dom';
}

export function parseJsonLd(html: string): Partial<ExtractedProductData> | null {
  if (!html) return null;
  const $ = cheerio.load(html);

  const scripts = $('script[type="application/ld+json"]').get();
  for (const scriptEl of scripts) {
    try {
      const rawText = $(scriptEl).html()?.trim();
      if (!rawText) continue;

      const parsed = JSON.parse(rawText);
      const items = Array.isArray(parsed)
        ? parsed
        : parsed['@graph'] && Array.isArray(parsed['@graph'])
          ? parsed['@graph']
          : [parsed];

      for (const item of items) {
        if (!item) continue;
        const type = item['@type'];
        const isProduct =
          type === 'Product' ||
          type === 'IndividualProduct' ||
          type === 'ProductModel' ||
          (Array.isArray(type) && type.includes('Product'));

        if (isProduct) {
          const title = item.name || item.headline;
          const description = item.description;
          const brand = typeof item.brand === 'object' ? item.brand?.name : item.brand;
          
          let imageUrl: string | undefined;
          const additionalImages: string[] = [];

          if (typeof item.image === 'string') {
            imageUrl = item.image;
          } else if (Array.isArray(item.image)) {
            imageUrl = typeof item.image[0] === 'string' ? item.image[0] : item.image[0]?.url;
            for (let i = 1; i < item.image.length; i++) {
              const u = typeof item.image[i] === 'string' ? item.image[i] : item.image[i]?.url;
              if (u) additionalImages.push(u);
            }
          } else if (item.image && typeof item.image === 'object') {
            imageUrl = item.image.url;
          }

          let currency: string | undefined;
          let salePrice: number | null = null;
          let originalPrice: number | null = null;
          const variants: ExtractedProductData['variants'] = [];

          // Offers can be a single object or an array of offers
          const offers = item.offers;
          if (offers) {
            const offerList = Array.isArray(offers) ? offers : [offers];
            for (const offer of offerList) {
              const priceVal = parseFloat(offer.price || offer.lowPrice || offer.highPrice);
              const offerCurr = offer.priceCurrency;
              if (offerCurr) currency = offerCurr;

              if (!isNaN(priceVal)) {
                if (salePrice === null) {
                  salePrice = priceVal;
                }
              }

              if (offer.name || offer.sku) {
                variants.push({
                  title: offer.name || offer.sku || 'Default Variant',
                  sku: offer.sku,
                  price: !isNaN(priceVal) ? priceVal : null,
                  currency: offerCurr || currency,
                  isAvailable: offer.availability ? String(offer.availability).includes('InStock') : true,
                });
              }
            }
          }

          // Aggregate Rating
          let reviewCount = 0;
          let reviewRating = 0;
          if (item.aggregateRating) {
            reviewRating = parseFloat(item.aggregateRating.ratingValue) || 0;
            reviewCount = parseInt(item.aggregateRating.reviewCount || item.aggregateRating.ratingCount) || 0;
          }

          return {
            title,
            description,
            brand,
            imageUrl,
            additionalImages,
            currency,
            salePrice,
            originalPrice,
            reviewCount,
            reviewRating,
            variants,
            sourceType: 'jsonld',
          };
        }
      }
    } catch {
      // Continue to next script tag on JSON parse error
    }
  }

  return null;
}

