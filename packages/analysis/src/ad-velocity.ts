import { canonicalProductKey, adActiveDaysCount } from './niche-ranking';

export interface VelocityAdLike {
  id?: string;
  externalAdId?: string;
  advertiserName?: string;
  headline?: string;
  adCopy?: string;
  hookText?: string;
  landingUrl?: string | null;
  sourceUrl?: string;
  activeDays?: number | null;
  sourceReportedStartAt?: string | null;
  /** Optional observation status; paused/inactive/archived ads are excluded from live velocity by default. */
  status?: string | null;
}

export type AdVelocityTier = 'multi_store_wave' | 'scaling_hot' | 'evergreen_proven' | 'early_test';

export interface AdVelocityCluster {
  clusterId: string;
  conceptTitle: string;
  keyTokens: string[];
  totalAds: number;
  uniqueAdvertisers: number;
  advertiserNames: string[];
  domains: string[];
  primaryLandingUrl: string | null;
  newAds7d: number;
  provenAds14dPlus: number;
  maxActiveDays: number | null;
  sampleHooks: string[];
  velocityScore: number;
  velocityTier: AdVelocityTier;
  velocityLabel: string;
  reasonVi: string;
  adRefs: string[];
}

const AD_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'your', 'you', 'our', 'from', 'that', 'this', 'have', 'has', 'are', 'was', 'were',
  'will', 'can', 'not', 'but', 'all', 'any', 'one', 'two', 'get', 'got', 'now', 'new', 'best', 'top', 'more',
  'shop', 'buy', 'order', 'today', 'sale', 'off', 'free', 'shipping', 'delivery', 'worldwide', 'limited', 'time',
  'edition', 'only', 'just', 'here', 'click', 'link', 'bio', 'store', 'official', 'online', 'promo', 'code',
  'discount', 'deal', 'save', 'up', 'to', 'on', 'in', 'at', 'of', 'by', 'is', 'it', 'as', 'be', 'my', 'me', 'we',
  'us', 'they', 'them', 'his', 'her', 'its', 'who', 'what', 'when', 'where', 'why', 'how', 'perfect', 'great',
  'amazing', 'awesome', 'love', 'loved', 'make', 'made', 'day', 'year', 'years', 'check', 'out', 'available',
  'http', 'https', 'www', 'com', 'net', 'org', 'shopnow', 'learn', 'cho', 'cua', 'voi', 'nhung', 'nay', 'khi',
  'mua', 'ngay', 'giam', 'gia', 'mien', 'phi', 'van', 'chuyen', 'san', 'pham', 'chinh', 'hang',
]);

function extractDomain(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host.endsWith('facebook.com') || host.endsWith('instagram.com') || host.endsWith('google.com')) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function extractAdConceptTokens(ad: VelocityAdLike): string[] {
  const urlSlug = (() => {
    const key = canonicalProductKey(ad.landingUrl);
    if (!key) return '';
    const idx = key.indexOf('/products/');
    return idx >= 0 ? key.slice(idx + '/products/'.length).replace(/[-_/]+/g, ' ') : '';
  })();

  const raw = `${urlSlug} ${ad.headline || ''} ${ad.hookText || ''} ${(ad.adCopy || '').slice(0, 320)}`
    .toLowerCase()
    .normalize('NFKC')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ');

  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of raw.split(/\s+/)) {
    const t = part.trim();
    if (t.length < 3 || /^\d+$/.test(t) || AD_STOPWORDS.has(t)) continue;
    // Basic English plural stem normalization so "gifts" and "gift" match cleanly
    const stem = t.length > 4 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t;
    if (AD_STOPWORDS.has(stem) || seen.has(stem)) continue;
    seen.add(stem);
    tokens.push(stem);
    if (tokens.length >= 16) break;
  }
  return tokens;
}

function jaccardOverlap(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const setB = new Set(b);
  let inter = 0;
  for (const tok of a) {
    if (setB.has(tok)) inter++;
  }
  if (inter < 2) return 0;
  const union = a.length + b.length - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Groups discovered or saved ads into Creative & Product Concept Velocity Clusters.
 * Identifies multi-store waves (>=2 advertisers pushing the same product/quote),
 * rapid 7-day creative launches, and 14+ day evergreen survivors.
 */
export function clusterAdsByVelocity(
  ads: VelocityAdLike[],
  options: { nowMs?: number; maxAds?: number; includeInactive?: boolean } = {}
): AdVelocityCluster[] {
  const nowMs = options.nowMs ?? Date.now();
  const INACTIVE_STATUSES = new Set(['observed_inactive', 'not_seen', 'archived', 'paused', 'inactive']);
  const liveAds = options.includeInactive
    ? ads
    : ads.filter((ad) => !ad.status || !INACTIVE_STATUSES.has(String(ad.status).toLowerCase()));
  const bounded = liveAds.slice(0, options.maxAds ?? 1000);
  if (bounded.length === 0) return [];

  interface PreparedAd {
    ad: VelocityAdLike;
    ref: string;
    productKey: string | null;
    domain: string | null;
    tokens: string[];
    activeDays: number | null;
  }

  const prepared: PreparedAd[] = bounded.map((ad, idx) => ({
    ad,
    ref: String(ad.id || ad.externalAdId || `idx:${idx}`),
    productKey: canonicalProductKey(ad.landingUrl),
    domain: extractDomain(ad.landingUrl),
    tokens: extractAdConceptTokens(ad),
    activeDays: adActiveDaysCount(
      { activeDays: ad.activeDays ?? undefined, sourceReportedStartAt: ad.sourceReportedStartAt ?? undefined },
      nowMs
    ),
  }));

  interface WorkingBucket {
    productKeys: Set<string>;
    anchorTokens: string[];
    tokenFreq: Map<string, number>;
    items: PreparedAd[];
  }

  const buckets: WorkingBucket[] = [];
  const bucketByProductKey = new Map<string, WorkingBucket>();
  // Inverted token -> bucket index lookup keeps clustering fast without O(N^2) full scans
  const bucketsByToken = new Map<string, Set<WorkingBucket>>();

  const registerBucketTokens = (bucket: WorkingBucket, tokens: string[]) => {
    for (const t of tokens) {
      bucket.tokenFreq.set(t, (bucket.tokenFreq.get(t) || 0) + 1);
      let set = bucketsByToken.get(t);
      if (!set) {
        set = new Set();
        bucketsByToken.set(t, set);
      }
      set.add(bucket);
    }
  };

  for (const item of prepared) {
    let target: WorkingBucket | null = null;

    if (item.productKey && bucketByProductKey.has(item.productKey)) {
      target = bucketByProductKey.get(item.productKey)!;
    } else if (item.tokens.length >= 2) {
      const candidateBuckets = new Set<WorkingBucket>();
      for (const tok of item.tokens) {
        const set = bucketsByToken.get(tok);
        if (set) {
          for (const b of set) candidateBuckets.add(b);
        }
      }
      let bestScore = 0;
      for (const cand of candidateBuckets) {
        const sim = jaccardOverlap(item.tokens, cand.anchorTokens);
        if (sim >= 0.45 && sim > bestScore) {
          bestScore = sim;
          target = cand;
        }
      }
    }

    if (!target) {
      target = {
        productKeys: new Set(),
        anchorTokens: item.tokens.slice(0, 12),
        tokenFreq: new Map(),
        items: [],
      };
      buckets.push(target);
    }

    target.items.push(item);
    if (item.productKey) {
      target.productKeys.add(item.productKey);
      bucketByProductKey.set(item.productKey, target);
    }
    registerBucketTokens(target, item.tokens);
  }

  const usedClusterIds = new Set<string>();
  const clusters: AdVelocityCluster[] = buckets.map((bucket) => {
    const advertiserSet = new Map<string, string>();
    const domainSet = new Set<string>();
    const hooks: string[] = [];
    const seenHooks = new Set<string>();
    let newAds7d = 0;
    let provenAds14dPlus = 0;
    let maxActiveDays: number | null = null;
    let primaryLandingUrl: string | null = null;

    for (const it of bucket.items) {
      const advRaw = (it.ad.advertiserName || it.domain || '').trim();
      if (advRaw) {
        const norm = advRaw.toLowerCase();
        if (!advertiserSet.has(norm)) advertiserSet.set(norm, advRaw);
      }
      if (it.domain) domainSet.add(it.domain);
      if (!primaryLandingUrl && it.ad.landingUrl && /^https?:\/\//i.test(it.ad.landingUrl)) {
        primaryLandingUrl = it.ad.landingUrl;
      }
      if (it.activeDays !== null) {
        if (it.activeDays <= 7) newAds7d++;
        if (it.activeDays >= 14) provenAds14dPlus++;
        if (maxActiveDays === null || it.activeDays > maxActiveDays) maxActiveDays = it.activeDays;
      }
      const cleanDpa = (s?: string | null) =>
        (s || '').replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' ').replace(/^[\s\-–—:|·,]+|[\s\-–—:|·,]+$/g, '').trim();
      const hookCandidate = cleanDpa(it.ad.hookText) || cleanDpa(it.ad.adCopy) || cleanDpa(it.ad.headline);
      const hookNorm = hookCandidate.toLowerCase().slice(0, 60);
      if (hookCandidate.length >= 6 && !seenHooks.has(hookNorm) && hooks.length < 3) {
        seenHooks.add(hookNorm);
        hooks.push(hookCandidate.slice(0, 140));
      }
    }

    const topTokens = [...bucket.tokenFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([tok]) => tok);

    const leadItem = bucket.items[0]!.ad;
    const stripDpa = (s?: string | null) =>
      (s || '').replace(/\{\{[^}]+\}\}/g, '').replace(/\s+/g, ' ').replace(/^[\s\-–—:|·,]+|[\s\-–—:|·,]+$/g, '').trim();
    const cleanLeadTitle = stripDpa(leadItem.headline) || stripDpa(leadItem.hookText) || stripDpa(leadItem.adCopy);
    const conceptTitle =
      cleanLeadTitle.slice(0, 96) ||
      (topTokens.length
        ? topTokens.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' · ')
        : leadItem.advertiserName
          ? `Quảng cáo Dynamic · ${leadItem.advertiserName}`
          : 'Cụm Creative đang chạy');

    const totalAds = bucket.items.length;
    const uniqueAdvertisers = Math.max(1, advertiserSet.size);

    // Transparent Velocity Score (0-100)
    let score = Math.min(35, totalAds * 9) + Math.min(25, (uniqueAdvertisers - 1) * 14);
    score += Math.min(22, newAds7d * 8);
    score += Math.min(18, provenAds14dPlus * 9);
    const velocityScore = Math.min(100, Math.max(15, score));

    let velocityTier: AdVelocityTier = 'early_test';
    let velocityLabel = 'Đang test Creative';
    let reasonVi = `${totalAds} mẫu quảng cáo từ ${uniqueAdvertisers} nhà quảng cáo.`;

    if (uniqueAdvertisers >= 2 && totalAds >= 2) {
      velocityTier = 'multi_store_wave';
      velocityLabel = 'Sóng đa shop cùng vít';
      reasonVi = `${uniqueAdvertisers} nhà quảng cáo độc lập đang cùng chạy ${totalAds} bản ads cho mẫu/thông điệp này${newAds7d > 0 ? ` (${newAds7d} mẫu mới mở ≤7 ngày)` : ''}.`;
    } else if (totalAds >= 3 || (provenAds14dPlus >= 1 && newAds7d >= 2)) {
      velocityTier = 'scaling_hot';
      velocityLabel = 'Đang nhân bản Ads nóng';
      reasonVi =
        provenAds14dPlus >= 1 && newAds7d >= 2
          ? `Đã có ${provenAds14dPlus} mẫu sống ≥14 ngày và tiếp tục nhân bản ${newAds7d} mẫu mới trong 7 ngày qua.`
          : `Một nhà quảng cáo đang dồn ${totalAds} biến thể creative cho cùng sản phẩm/góc bán${newAds7d > 0 ? ` (${newAds7d} mẫu mới ≤7 ngày)` : ''}.`;
    } else if (provenAds14dPlus >= 1) {
      velocityTier = 'evergreen_proven';
      velocityLabel = 'Ads sống bền (≥14 ngày)';
      reasonVi = `Có ${provenAds14dPlus} mẫu duy trì hoạt động ${maxActiveDays} ngày — dấu hiệu chạy có lãi ổn định.`;
    }

    const primaryProductKey = [...bucket.productKeys][0] || null;
    const stableSlugSource =
      primaryProductKey?.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 40) ||
      [...topTokens].sort().slice(0, 4).join('-') ||
      bucket.items[0]!.ref.replace(/[^a-z0-9]+/gi, '-').slice(0, 24) ||
      'ad';
    let clusterId = `cluster-${stableSlugSource}`;
    let collision = 2;
    while (usedClusterIds.has(clusterId)) {
      clusterId = `cluster-${stableSlugSource}-${collision++}`;
    }
    usedClusterIds.add(clusterId);

    return {
      clusterId,
      conceptTitle,
      keyTokens: topTokens,
      totalAds,
      uniqueAdvertisers,
      advertiserNames: [...advertiserSet.values()].slice(0, 6),
      domains: [...domainSet].slice(0, 6),
      primaryLandingUrl,
      newAds7d,
      provenAds14dPlus,
      maxActiveDays,
      sampleHooks: hooks,
      velocityScore,
      velocityTier,
      velocityLabel,
      reasonVi,
      adRefs: bucket.items.map((x) => x.ref),
    };
  });

  const tierOrder: Record<AdVelocityTier, number> = {
    multi_store_wave: 0,
    scaling_hot: 1,
    evergreen_proven: 2,
    early_test: 3,
  };

  return clusters.sort(
    (a, b) =>
      tierOrder[a.velocityTier] - tierOrder[b.velocityTier] ||
      b.velocityScore - a.velocityScore ||
      b.totalAds - a.totalAds
  );
}
