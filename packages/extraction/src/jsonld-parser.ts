import * as cheerio from 'cheerio';
import { cleanInvisibleChars } from './sitemap';
import { parseLocalePrice } from './hydration-parser';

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

      const expandedItems: any[] = [];
      for (const entry of items) {
        if (!entry || typeof entry !== 'object') continue;
        expandedItems.push(entry);
        if (entry.mainEntity && typeof entry.mainEntity === 'object') {
          if (Array.isArray(entry.mainEntity)) expandedItems.push(...entry.mainEntity);
          else expandedItems.push(entry.mainEntity);
        }
      }

      for (const item of expandedItems) {
        if (!item) continue;
        const type = item['@type'];
        const isProduct =
          type === 'Product' ||
          type === 'IndividualProduct' ||
          type === 'ProductModel' ||
          type === 'ProductGroup' ||
          (Array.isArray(type) && (type.includes('Product') || type.includes('ProductGroup')));

        if (isProduct) {
          const rawTitle = item.name || item.headline;
          const title = typeof rawTitle === 'string' ? cleanInvisibleChars(rawTitle) : rawTitle;
          const rawDesc = item.description;
          const description = typeof rawDesc === 'string' ? cleanInvisibleChars(rawDesc) : rawDesc;
          const rawBrand = typeof item.brand === 'object' ? item.brand?.name : item.brand;
          const brand = typeof rawBrand === 'string' ? cleanInvisibleChars(rawBrand) : rawBrand;
          const rawCat = typeof item.category === 'object' ? item.category?.name : item.category;
          const category = typeof rawCat === 'string' ? cleanInvisibleChars(rawCat) : undefined;
          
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

          // Offers can be a single Offer, an AggregateOffer (with nested offers), or an array.
          // ProductGroup (newer Shopify themes) puts offers on each hasVariant entry.
          const variantOffers = Array.isArray(item.hasVariant)
            ? item.hasVariant.flatMap((v: any) => (Array.isArray(v?.offers) ? v.offers : v?.offers ? [{ ...v.offers, name: v.offers.name || v.name, sku: v.offers.sku || v.sku }] : []))
            : [];
          const rawOffers = item.offers ?? (variantOffers.length ? variantOffers : undefined);
          if (rawOffers) {
            const topList = Array.isArray(rawOffers) ? rawOffers : [rawOffers];
            // Flatten AggregateOffer.offers while preserving top-level lowPrice/priceCurrency as fallback
            const offerList: any[] = [];
            for (const entry of topList) {
              if (!entry || typeof entry !== 'object') continue;
              if (entry.priceCurrency && !currency) currency = entry.priceCurrency;
              if (Array.isArray(entry.offers) && entry.offers.length > 0) {
                for (const nested of entry.offers) {
                  if (nested && typeof nested === 'object') {
                    offerList.push({ ...nested, priceCurrency: nested.priceCurrency || entry.priceCurrency });
                  }
                }
              } else {
                offerList.push(entry);
              }
            }
            let chosenInStock = false;
            for (const offer of offerList) {
              const specs = Array.isArray(offer.priceSpecification)
                ? offer.priceSpecification
                : offer.priceSpecification && typeof offer.priceSpecification === 'object'
                  ? [offer.priceSpecification]
                  : [];
              let specSaleExplicit: number | null = null;
              let specRegular: number | null = null;
              let specList: number | null = null;
              let specCurr: string | undefined;
              for (const spec of specs) {
                if (!spec || typeof spec !== 'object') continue;
                if (spec.priceCurrency) specCurr = spec.priceCurrency;
                const val = parseLocalePrice(spec.price ?? spec.minPrice);
                if (Number.isNaN(val)) continue;
                const pType = String(spec.priceType || '');
                if (/ListPrice|StrikethroughPrice/i.test(pType)) {
                  if (specList === null || val > specList) specList = val;
                } else if (/SalePrice/i.test(pType)) {
                  specSaleExplicit = val;
                } else if (specRegular === null) {
                  specRegular = val;
                }
              }
              const specSale = specSaleExplicit ?? specRegular;
              if (specSaleExplicit !== null && specRegular !== null && specRegular > specSaleExplicit && specList === null) {
                specList = specRegular;
              }

              const directPrice = parseLocalePrice(offer.price ?? offer.lowPrice ?? offer.highPrice);
              const priceVal = !Number.isNaN(directPrice) ? directPrice : (specSale ?? NaN);
              const offerCurr = offer.priceCurrency || specCurr;
              const isAvailable = offer.availability ? !/OutOfStock|SoldOut|Discontinued/i.test(String(offer.availability)) : true;

              // Pair (salePrice, originalPrice, currency) from the SAME offer; prefer in-stock offers over out-of-stock.
              if (!Number.isNaN(priceVal) && (salePrice === null || (!chosenInStock && isAvailable))) {
                salePrice = priceVal;
                if (offerCurr) currency = offerCurr;
                originalPrice = specList !== null && specList > priceVal ? specList : null;
                chosenInStock = isAvailable;
              } else if (!currency && offerCurr) {
                currency = offerCurr;
              }

              if (offer.name || offer.sku) {
                variants.push({
                  title: cleanInvisibleChars(String(offer.name || offer.sku || 'Default Variant')),
                  sku: offer.sku,
                  price: !Number.isNaN(priceVal) ? priceVal : null,
                  currency: offerCurr || currency,
                  isAvailable,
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
            category,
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

/** Extract store/organization brand name from JSON-LD (e.g. ClothingStore, Organization, OnlineStore). */
export function parseJsonLdOrganizationBrand(html: string): string | undefined {
  if (!html) return undefined;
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
        if (!item || typeof item !== 'object') continue;
        const typeStr = Array.isArray(item['@type']) ? item['@type'].join(' ') : String(item['@type'] || '');
        if (/(?:Organization|Store|LocalBusiness|Brand|WebSite)/i.test(typeStr) && typeof item.name === 'string' && item.name.trim()) {
          return cleanInvisibleChars(item.name);
        }
      }
    } catch {
      // ignore malformed JSON-LD
    }
  }
  return undefined;
}

