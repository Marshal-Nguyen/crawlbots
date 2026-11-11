export function generateMetaAdLibraryUrl(query: string, country: string = 'US'): string {
  const params = new URLSearchParams({
    active_status: 'all',
    ad_type: 'all',
    country: country.toUpperCase(),
    q: query.trim(),
    search_type: 'keyword_unordered',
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

