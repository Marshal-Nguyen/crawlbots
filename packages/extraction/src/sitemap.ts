/**
 * Sitemap discovery & parsing utilities inspired by WaterCrawl's SitemapScrapper.
 * Supports robots.txt `Sitemap:` directives, sitemap indexes, nested/gzipped sitemaps,
 * and product URL heuristics across Shopify, WooCommerce, BigCommerce, Magento and custom stores.
 */

const NON_PAGE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'bmp', 'svg', 'tif', 'tiff', 'webp', 'avif', 'ico',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'rtf',
  'zip', 'rar', '7z', 'tar', 'mp3', 'wav', 'mp4', 'mov', 'avi', 'webm',
  'css', 'js', 'mjs', 'json', 'woff', 'woff2', 'ttf', 'eot', 'map',
]);

/** Remove zero-width & invisible Unicode formatting characters that corrupt titles and prices. */
export function cleanInvisibleChars(text: string): string {
  return text.replace(/[\u200B\u200C\u200D\uFEFF\u2060\u180E\u00A0\u202F\u2061\u2062\u2063\u2064]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Extract `Sitemap:` directive URLs declared in a site's robots.txt (RFC 9309). */
export function extractSitemapsFromRobots(robotsTxt: string | null | undefined, origin?: string): string[] {
  if (!robotsTxt) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const rawLine of robotsTxt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!/^sitemap\s*:/i.test(line)) continue;
    const value = line.slice(line.indexOf(':') + 1).trim();
    if (!value) continue;
    try {
      const resolved = new URL(value, origin).href;
      if ((resolved.startsWith('https://') || resolved.startsWith('http://')) && !seen.has(resolved)) {
        seen.add(resolved);
        result.push(resolved);
      }
    } catch {
      // Ignore malformed sitemap directives
    }
  }
  return result;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

export interface ParsedSitemap {
  kind: 'index' | 'urlset';
  sitemaps: string[];
  urls: string[];
}

/**
 * Parse a sitemap XML document (either `<sitemapindex>` or `<urlset>`).
 * Handles XML namespaces (e.g. `<sm:loc>`) and nested `.xml` / `.xml.gz` links.
 */
export function parseSitemapXml(xml: string, baseOrigin?: string): ParsedSitemap {
  if (!xml) return { kind: 'urlset', sitemaps: [], urls: [] };
  const isIndex = /<(?:[a-z0-9_-]+:)?sitemapindex\b/i.test(xml);
  const sitemaps: string[] = [];
  const urls: string[] = [];
  const seenSitemaps = new Set<string>();
  const seenUrls = new Set<string>();

  const locRegex = /<(?:[a-z0-9_-]+:)?loc>\s*(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]+))\s*<\/(?:[a-z0-9_-]+:)?loc>/gi;
  for (const match of xml.matchAll(locRegex)) {
    const raw = decodeXmlEntities(match[1] ?? match[2] ?? '');
    if (!raw) continue;
    let href: string;
    try {
      href = new URL(raw, baseOrigin).href;
    } catch {
      continue;
    }
    const lowerPath = new URL(href).pathname.toLowerCase();
    const looksLikeSitemap = isIndex || lowerPath.endsWith('.xml') || lowerPath.endsWith('.xml.gz');
    if (looksLikeSitemap) {
      if (!seenSitemaps.has(href)) {
        seenSitemaps.add(href);
        sitemaps.push(href);
      }
    } else if (!seenUrls.has(href)) {
      seenUrls.add(href);
      urls.push(href);
    }
  }

  return { kind: isIndex ? 'index' : 'urlset', sitemaps, urls };
}

/** Whether a child sitemap URL is specifically for products (Shopify, WooCommerce, Magento, BigCommerce, etc.). */
export function isProductSitemapUrl(url: string): boolean {
  try {
    const target = `${new URL(url).pathname}${new URL(url).search}`.toLowerCase();
    return /(?:sitemap[_-]?products?|products?[_-]?sitemap)/i.test(target);
  } catch {
    return false;
  }
}

/** Whether a sitemap URL is clearly non-product (blog posts, pages, categories, tags, images). */
export function isNonProductSitemapUrl(url: string): boolean {
  try {
    const target = `${new URL(url).pathname}${new URL(url).search}`.toLowerCase();
    if (isProductSitemapUrl(url)) return false;
    return /(?:sitemap[_-]?(?:pages?|blogs?|collections?|posts?|categories?|tags?|authors?|images?)|(?:page|post|blog|category|tag|author|collection)[_-]?sitemap)/i.test(target);
  } catch {
    return false;
  }
}

/**
 * Check whether a URL is a likely e-commerce product detail page across major platforms:
 * - Shopify: `/products/<handle>` (or `/collections/<c>/products/<handle>`)
 * - WooCommerce: `/product/<slug>`
 * - Generic / Magento / BigCommerce / Custom: `/p/<slug>`, `/item/<slug>`, `/dp/<id>`, `/pd/<slug>`, `/shop/<cat>/<item>`
 */
export function isLikelyProductUrl(url: string, options?: { shopifyOnly?: boolean }): boolean {
  try {
    const parsed = new URL(url);
    const pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname || pathname === '/') return false;

    const extMatch = pathname.match(/\.([a-z0-9]{1,6})$/i);
    if (extMatch && NON_PAGE_EXTENSIONS.has(extMatch[1].toLowerCase())) return false;

    if (/\/products\/[^/?#]+$/i.test(pathname)) return true;
    if (options?.shopifyOnly) return false;

    return (
      /\/product\/[^/?#]+$/i.test(pathname) ||
      /\/(?:san-pham|sp|p|pd|dp|item|items|sku|merch|goods)\/[^/?#]+$/i.test(pathname) ||
      /-p\d+\.html$/i.test(pathname)
    );
  } catch {
    return false;
  }
}
