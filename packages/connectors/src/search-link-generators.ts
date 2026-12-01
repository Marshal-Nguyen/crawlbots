export function generateMetaAdLibraryUrl(
  query: string,
  country: string = 'US',
  options: { exactPhrase?: boolean } = {}
): string {
  const clean = query.trim();
  const useExact = Boolean(options.exactPhrase && clean.includes(' '));
  const params = new URLSearchParams({
    active_status: 'active',
    ad_type: 'all',
    country: country.toUpperCase(),
    q: useExact ? `"${clean.replace(/^"+|"+$/g, '')}"` : clean,
    search_type: useExact ? 'keyword_exact_phrase' : 'keyword_unordered',
    media_type: 'all',
  });
  return `https://www.facebook.com/ads/library/?${params.toString()}`;
}

export function generateTikTokCreativeCenterUrl(country: string = 'US'): string {
  const region = country.toUpperCase() === 'US' ? 'US' : country.toUpperCase();
  return `https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?period=30&region=${region}`;
}

export function generateGoogleTransparencyUrl(domainOrAdvertiser: string, country: string = 'US'): string {
  const cleanDomain = domainOrAdvertiser.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const params = new URLSearchParams({
    region: country.toUpperCase(),
    domain: cleanDomain,
  });
  return `https://adstransparency.google.com/?${params.toString()}`;
}

export function generateGoogleTrendsUrl(keyword: string, country: string = 'US'): string {
  const params = new URLSearchParams({
    geo: country.toUpperCase(),
    q: keyword.trim(),
  });
  return `https://trends.google.com/trends/explore?${params.toString()}`;
}

export function generateAmazonSearchUrl(keyword: string, country: string = 'US'): string {
  const hostMap: Record<string, string> = {
    GB: 'amazon.co.uk',
    DE: 'amazon.de',
    FR: 'amazon.fr',
    IT: 'amazon.it',
    ES: 'amazon.es',
    AU: 'amazon.com.au',
    CA: 'amazon.ca',
    NL: 'amazon.nl',
    SE: 'amazon.se',
    PL: 'amazon.pl',
  };
  const host = hostMap[country.toUpperCase()] || 'amazon.com';
  return `https://www.${host}/s?k=${encodeURIComponent(keyword.trim())}&s=exact-aware-popularity-rank`;
}

export function generateEtsySearchUrl(keyword: string): string {
  return `https://www.etsy.com/search?q=${encodeURIComponent(keyword.trim())}&order=most_relevant`;
}

export function generateShopifyStoreSearchUrl(keyword: string): string {
  const q = `"${keyword.trim()}" "Add to cart" inurl:products`;
  return `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

export function generateNicheResearchLinks(keyword: string, country: string = 'US') {
  const q = keyword.trim();
  const c = country.toUpperCase();
  return [
    { id: 'meta', label: 'Meta Ad Library', url: generateMetaAdLibraryUrl(q, c), description: 'Quảng cáo Facebook & Instagram đang chạy trong ngách' },
    { id: 'tiktok', label: 'TikTok Top Ads', url: generateTikTokCreativeCenterUrl(c), description: 'Creative & video bán hàng đang viral trên TikTok' },
    { id: 'google_trends', label: 'Google Trends', url: generateGoogleTrendsUrl(q, c), description: 'Chỉ số quan tâm tìm kiếm 0–100 theo quốc gia' },
    { id: 'amazon', label: 'Amazon Best Sellers', url: generateAmazonSearchUrl(q, c), description: 'Sản phẩm bán chạy theo độ phổ biến trên Amazon' },
    { id: 'etsy', label: 'Etsy Trending', url: generateEtsySearchUrl(q), description: 'Ý tưởng mẫu mã, handmade & quà tặng trên Etsy' },
    { id: 'google_d2c', label: 'Tìm Store D2C (Google)', url: generateShopifyStoreSearchUrl(q), description: 'Tìm nhanh các website D2C / Shopify bán ngách này' },
  ];
}

