import type { Ad, Experiment, NicheDefinition, Product, ProductObservation, Store } from '@crh/shared';
import {
  RankSignalType,
  canonicalProductUrlKey,
  isBackdatedManualRank,
  isTrustedSalesRankSource,
  isTrustedTrendRankSource,
  resolveCurrentRank,
} from '@crh/shared';
import { classifyProductGroup } from './product-group';

/**
 * Niche-first Trend & Dual-Rank Analytics Engine.
 *
 * Domain semantics (strictly enforced):
 * - Rank (R): Overall sales performance rank across the shop/niche (lower is better: #1 is top).
 *   R14 = 14 days ago, R7 = 7 days ago, R3 = 3 days ago, R1 = yesterday, R0 = current/latest.
 * - Trending Rank (TR): Current interest/momentum rank (searches, views, engagement, velocity;
 *   does not require large cumulative sales yet; lower is better: #1 is hottest).
 *   TR14 = 14 days ago, TR7 = 7 days ago, TR3 = 3 days ago, TR1 = yesterday, TR0 = current/latest.
 * - Crucial distinction: Low TR + High R is NOT a winning product yet — it is an Early Design /
 *   Creative Trend signal showing market interest in the concept before proven sales conversion.
 */

export interface NicheRule {
  id: string;
  label: string;
  pattern: RegExp;
}

export const POD_INDICATOR_PATTERN =
  /personalized|personaliz|customiz|custom name|custom photo|custom face|ornament|pocket hug|acrylic plaque|suncatcher|sun catcher|bible verse|memorial gift|car hanging|visor clip|photo mug|custom mug|birth flower|quà tặng cá nhân|\bpod\b/i;

export const POD_SUBNICHE_RULES: NicheRule[] = [
  {
    id: 'pod_memorial',
    label: 'POD · Tưởng niệm (Memorial)',
    pattern:
      /memorial|in loving memory|sympathy|bereavement|heaven|angel wings?|cardinal|still talk about you|always in my heart|miss you|grief|remembrance/i,
  },
  {
    id: 'pod_pets',
    label: 'POD · Thú cưng (Pets)',
    pattern:
      /\bdog\b|\bdogs\b|\bcat\b|\bcats\b|\bpet\b|\bpets\b|puppy|kitten|paw print|fur baby|dog mom|dog dad|cat mom|cat dad|chihuahua|golden retriever|dachshund|frenchie|corgi/i,
  },
  {
    id: 'pod_faith',
    label: 'POD · Công giáo & Đức tin',
    pattern:
      /christian|bible|jesus|christ\b|\bgod\b|faith|prayer|pray|cross\b|scripture|psalm|blessing|church|catholic|rosary|lord\b|grace\b/i,
  },
  {
    id: 'pod_holiday',
    label: 'POD · Lễ hội & Mùa vụ',
    pattern:
      /christmas|xmas|gingerbread|santa|snowman|reindeer|halloween|pumpkin|spooky|thanksgiving|easter|valentine|patriotic|4th of july|mother'?s day|father'?s day|holiday/i,
  },
  {
    id: 'pod_family',
    label: 'POD · Gia đình & Cặp đôi',
    pattern:
      /family|couple|husband|wife|anniversary|wedding|soulmate|grandma|grandpa|nana|papa|gigi|mimi|mom\b|dad\b|mother|father|sister|brother|daughter|son\b|bestie|friendship|parent|you & me|you and me/i,
  },
  {
    id: 'pod_hobby',
    label: 'POD · Sở thích & Nghề nghiệp',
    pattern:
      /fishing|camping|book lover|loves books|reading|librarian|garden|gardener|teacher|nurse|nursing|doctor|firefighter|police|veteran|military|golf|pickleball|baseball|football|soccer|guitar|music|sewing|baking|coffee lover|whiskey|bar & grill|salon|travel/i,
  },
];

export const NICHE_RULES: NicheRule[] = [
  {
    id: 'cosmetics',
    label: 'Mỹ phẩm & Làm đẹp',
    pattern:
      /cosmetic|skincare|skin care|serum|sunscreen|cleanser|moisturiz|toner|retinol|niacinamide|collagen cream|lipstick|lip gloss|mascara|foundation|concealer|makeup|blush|perfume|fragrance|shampoo|conditioner|body lotion|face mask|beauty|mỹ phẩm|mĩ phẩm|dưỡng da|kem chống nắng|sữa rửa mặt|son môi|trang điểm|nước hoa|tẩy trang|mặt nạ|chăm sóc da|làm đẹp/i,
  },
  {
    id: 'pod_gifts',
    label: 'POD · Quà tặng cá nhân hóa',
    pattern: POD_INDICATOR_PATTERN,
  },
  {
    id: 'pets',
    label: 'Thú cưng',
    pattern:
      /\bdog\b|\bdogs\b|\bcat\b|\bcats\b|\bpet\b|\bpets\b|puppy|kitten|paw print|pet bed|dog bed|collar|leash|cat tree|thú cưng/i,
  },
  {
    id: 'mom_baby',
    label: 'Mẹ & Bé',
    pattern: /\bbaby\b|toddler|newborn|stroller|nursery|diaper|kids toy|mẹ và bé|mẹ & bé|trẻ em|bé gái|bé trai|sơ sinh/i,
  },
  {
    id: 'fashion',
    label: 'Thời trang & Phụ kiện',
    pattern:
      /t-?shirt|hoodie|sweatshirt|polo|jacket|coat|cardigan|blazer|dress|skirt|jeans|trousers|pants|shorts|leggings|sneaker|shoes|boots|sandals|handbag|backpack|wallet|rfid|keycase|key\s?organizer|keychain|money clip|card\s?holder|luggage|carry-?on|suitcase|duffel|sling bag|fanny pack|watch band|watch strap|beanie|baseball cap|sunglasses|necklace|bracelet|earring|\brings?\b|jewelry|apparel|fashion|clothing|thời trang|áo thun|áo polo|áo sơ mi|áo khoác|áo nỉ|quần|váy|đầm|đồ bộ|giày|dép|túi xách|ví da|trang sức/i,
  },
  {
    id: 'home_living',
    label: 'Nhà cửa & Đời sống',
    pattern:
      /cookware|kitchen|skillet|ceramic|blanket|pillow|cushion|doormat|rug\b|lamp|night light|canvas|poster|wall art|bedding|home decor|storage|organizer|furniture|mug|tumbler|valet tray|desk tray|\btray\b|bolt action|\bpen\b|bottle opener|flask|cooler|multi-?tool|everyday carry|\bedc\b|nhà cửa|đời sống|gia dụng|đồ bếp|nồi|chảo|chăn|gối|thảm|đèn led|nội thất/i,
  },
  {
    id: 'electronics',
    label: 'Điện tử & Công nghệ',
    pattern:
      /electronics|bluetooth|earbuds|headphone|charger|power bank|smartwatch|smart watch|keyboard|mouse|webcam|microphone|gadget|usb-?c|wireless|camera|điện tử|công nghệ|tai nghe|sạc dự phòng|đồng hồ thông minh/i,
  },
  {
    id: 'health_wellness',
    label: 'Sức khỏe & Thực phẩm',
    pattern:
      /supplement|vitamin|probiotic|protein|matcha|herbal|organic tea|coffee|posture|massage|wellness|detox|gummies|sức khỏe|thực phẩm chức năng|thảo dược|mát xa/i,
  },
  {
    id: 'sports_outdoor',
    label: 'Thể thao & Ngoài trời',
    pattern:
      /fitness|yoga|gym|camping|hiking|cycling|running|workout|sport|outdoor|tent\b|water bottle|thể thao|dã ngoại|tập gym/i,
  },
];

const ALL_NICHE_RULES: NicheRule[] = [...POD_SUBNICHE_RULES, ...NICHE_RULES];

export const DEFAULT_NICHE_LABEL = 'Khác';

export function normalizeNicheLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || /^general$/i.test(trimmed) || /^general e-commerce$/i.test(trimmed)) return null;
  const byId = ALL_NICHE_RULES.find((r) => r.id.toLowerCase() === trimmed.toLowerCase());
  if (byId) return byId.label;
  const byLabel = ALL_NICHE_RULES.find((r) => r.label.toLowerCase() === trimmed.toLowerCase());
  if (byLabel) return byLabel.label;
  return trimmed;
}

export function matchesCustomNiche(haystackLower: string, niche: Pick<NicheDefinition, 'name' | 'keywords'>): boolean {
  const terms = [...(niche.keywords || []), niche.name]
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 2);
  return terms.some((term) => haystackLower.includes(term));
}

export type TrendPlatformKind = 'etsy' | 'tiktok' | 'shopify_d2c' | 'amazon' | 'google_shopping' | 'catalog';

export function detectProductTrendPlatform(
  product: Pick<Product, 'url' | 'observations'>,
  rankSource?: string | null
): TrendPlatformKind {
  const obsList = product.observations || [];
  const sources = [rankSource || '', ...obsList.map((o) => o.rankSource || '')]
    .join(' ')
    .toLowerCase();

  if (sources.includes('trend_hunter:etsy') || sources.includes('etsy_trend')) return 'etsy';
  if (sources.includes('trend_hunter:tiktok') || sources.includes('tiktok_creative')) return 'tiktok';
  if (sources.includes('trend_hunter:shopify_d2c')) return 'shopify_d2c';
  if (sources.includes('trend_hunter:amazon')) return 'amazon';
  if (sources.includes('trend_hunter:google_shopping')) return 'google_shopping';

  // Keep products with multi-checkpoint salesRank (R) timelines (e.g. Keepa / Kalodata multi-day CSV imports) in Store/Rank Catalog
  const hasSalesRankHistory = obsList.filter((o) => o.salesRank != null).length >= 2;
  if (hasSalesRankHistory) return 'catalog';

  if (sources.includes('kalodata')) return 'tiktok';
  if (sources.includes('keepa')) return 'amazon';

  const rawUrl = (product.url || '').toLowerCase();
  if (/https?:\/\/(?:www\.)?etsy\.com\//i.test(rawUrl)) return 'etsy';
  if (/https?:\/\/(?:www\.|vm\.)?tiktok\.com\//i.test(rawUrl)) return 'tiktok';
  if (/https?:\/\/(?:www\.)?amazon\.[a-z.]+\//i.test(rawUrl)) return 'amazon';
  if (/https?:\/\/(?:www\.)?google\.[a-z.]+\/shopping/i.test(rawUrl) || rawUrl.includes('shopping.google.')) {
    return 'google_shopping';
  }
  return 'catalog';
}

export function isMultiPlatformTrendProduct(
  product: Pick<Product, 'url' | 'observations'>,
  rankSource?: string | null
): boolean {
  return detectProductTrendPlatform(product, rankSource) !== 'catalog';
}

const GENERIC_NICHE_STOPWORDS = new Set([
  'gift',
  'gifts',
  'for',
  'my',
  'our',
  'your',
  'the',
  'a',
  'an',
  'to',
  'from',
  'of',
  'with',
  'and',
  'or',
  'in',
  'on',
  'at',
  'by',
  'best',
  'top',
  'new',
  'hot',
  'trending',
  'trend',
  'unique',
  'funny',
  'cute',
  'cool',
  'luxury',
  'custom',
  'customized',
  'customizable',
  'personalized',
  'personalize',
  'idea',
  'ideas',
  'present',
  'presents',
  'item',
  'items',
  'product',
  'products',
  'shop',
  'store',
  'buy',
  'sale',
  'day',
  'quà',
  'tặng',
  'cho',
  'của',
  'đẹp',
  'mới',
]);

const RECIPIENT_ROLE_PATTERNS: Array<{ role: string; pattern: RegExp; relatedPattern?: RegExp }> = [
  {
    role: 'husband',
    pattern: /\bhusband\b|\bhubby\b/i,
    relatedPattern: /\bfor him\b|\bboyfriend\b|\bsoulmate\b|\bcouples?\b|\banniversary\b/i,
  },
  { role: 'wife', pattern: /\bwife\b|\bwifey\b/i },
  { role: 'daughter', pattern: /\bdaughters?\b/i },
  { role: 'son', pattern: /\bsons?\b/i },
  { role: 'mom', pattern: /\bmom\b|\bmother\b|\bmama\b|\bmum\b/i },
  { role: 'dad', pattern: /\bdad\b|\bfather\b|\bpapa\b|\bdaddy\b/i },
  { role: 'grandma', pattern: /\bgrandma\b|\bgrandmother\b|\bnana\b|\bgigi\b/i },
  { role: 'grandpa', pattern: /\bgrandpa\b|\bgrandfather\b/i },
  { role: 'granddaughter', pattern: /\bgranddaughters?\b/i },
  { role: 'grandson', pattern: /\bgrandsons?\b/i },
  { role: 'sister', pattern: /\bsisters?\b/i },
  { role: 'brother', pattern: /\bbrothers?\b/i },
];

function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractCoreNicheTokens(nicheName: string, keywords: string[]): string[] {
  const tokenize = (text: string) =>
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3 && !GENERIC_NICHE_STOPWORDS.has(t));

  const primary = Array.from(new Set(tokenize(nicheName)));
  if (primary.length > 0) return primary;
  return Array.from(new Set(keywords.flatMap((kw) => tokenize(kw)))).slice(0, 8);
}

/**
 * Smart subject-relevance check for filtering whole-store competitor catalogs:
 * - Matches core subject tokens (e.g. "husband" from "Gift for Husband", "pickleball" from "Pickleball Paddle")
 *   even when competitor titles use "To My Husband - Necklace" instead of the exact phrase "gift for husband".
 * - Blocks mutually exclusive family/recipient items (e.g. "To My Daughter", "Dear Mom", "To My Wife" without "Husband")
 *   when the researched niche specifically targets "Husband".
 */
export function matchesSmartNicheSubject(
  product: Pick<Product, 'title' | 'category' | 'brand'>,
  nicheName: string,
  keywords: string[] = []
): boolean {
  const cleanNiche = nicheName.trim();
  if (!cleanNiche) return true;

  const titleText = `${product.title || ''} ${product.category || ''} ${product.brand || ''}`;
  const haystackLower = titleText.toLowerCase();

  const nicheCorpus = `${cleanNiche} ${keywords.join(' ')}`;
  const targetRoles = RECIPIENT_ROLE_PATTERNS.filter((r) => r.pattern.test(nicheCorpus));

  if (targetRoles.length > 0) {
    // Direct hit on any target recipient role (e.g. "To My Husband", "Wife/Husband")
    if (targetRoles.some((r) => r.pattern.test(titleText))) {
      return true;
    }
    // If product explicitly names a DIFFERENT family recipient role (e.g. "To My Daughter", "Dear Mom", "To My Wife"), exclude it
    const mentionsOtherRole = RECIPIENT_ROLE_PATTERNS.some(
      (r) => !targetRoles.includes(r) && r.pattern.test(titleText)
    );
    if (mentionsOtherRole) {
      return false;
    }
    // Allow closely related couple/recipient terms (e.g. "Anniversary Gift For Couple", "Gift For Him") when no conflicting role exists
    if (targetRoles.some((r) => r.relatedPattern && r.relatedPattern.test(titleText))) {
      return true;
    }
  }

  if (matchesCustomNiche(haystackLower, { name: cleanNiche, keywords })) {
    return true;
  }

  const coreTokens = extractCoreNicheTokens(cleanNiche, keywords);
  if (coreTokens.length === 0) return true;

  return coreTokens.some((token) => {
    if (/^[a-z0-9]+$/i.test(token)) {
      return new RegExp(`\\b${escapeRegex(token)}s?\\b`, 'i').test(titleText);
    }
    return haystackLower.includes(token);
  });
}

export function classifyProductNiche(
  product: Pick<Product, 'title' | 'category' | 'brand' | 'niche'>,
  store?: Pick<Store, 'niche' | 'tags' | 'name'> | null,
  customNiches: Array<Pick<NicheDefinition, 'name' | 'keywords'>> = []
): string {
  const explicitProductNiche = normalizeNicheLabel(product.niche);
  if (explicitProductNiche) {
    // Canonicalize case against user-defined custom niches so "game box" and "Game Box" never split buckets
    const matchedCustom = customNiches.find(
      (cn) => cn.name.trim().toLowerCase() === explicitProductNiche.toLowerCase()
    );
    return matchedCustom ? matchedCustom.name : explicitProductNiche;
  }

  const haystack = [
    product.title || '',
    product.category || '',
    product.brand || '',
    store?.name || '',
    ...(store?.tags || []),
  ].join(' ');
  const haystackLower = haystack.toLowerCase();

  // 1. User-defined custom niches take priority over any built-in taxonomy (truly free & industry-agnostic)
  if (customNiches.length > 0) {
    // Prefer exact store.niche match to a custom niche first
    const storeNicheRaw = store?.niche?.trim();
    if (storeNicheRaw) {
      const matchedStoreCustom = customNiches.find(
        (cn) => cn.name.trim().toLowerCase() === storeNicheRaw.toLowerCase()
      );
      if (matchedStoreCustom) return matchedStoreCustom.name;
    }
    for (const cn of customNiches) {
      if (matchesCustomNiche(haystackLower, cn)) return cn.name;
    }
  }

  const explicitStoreNiche = normalizeNicheLabel(store?.niche);
  const isPodContext =
    POD_INDICATOR_PATTERN.test(haystack) ||
    (explicitStoreNiche ? /pod|quà tặng/i.test(explicitStoreNiche) : false);

  // 2. Built-in fallback classification when no custom niche matched
  if (isPodContext) {
    for (const sub of POD_SUBNICHE_RULES) {
      if (sub.pattern.test(haystack)) return sub.label;
    }
    return explicitStoreNiche || 'POD · Quà tặng cá nhân hóa';
  }

  if (explicitStoreNiche) return explicitStoreNiche;

  for (const rule of NICHE_RULES) {
    if (rule.pattern.test(haystack)) return rule.label;
  }
  return DEFAULT_NICHE_LABEL;
}

export function sanitizeRank(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  return rounded >= 1 ? rounded : null;
}

export interface RankCheckpoint {
  rank: number | null;
  observedAt: string | null;
}

export interface DualRankMetrics {
  // Sales Rank (R) — lower is better
  rCurrent: number | null;
  r1: number | null;
  r3: number | null;
  r7: number | null;
  r14: number | null;
  // Positive delta means rank number DECREASED (improved, moved closer to #1)
  rDelta1d: number | null;
  rDelta3d: number | null;
  rDelta7d: number | null;
  rDelta14d: number | null;
  rDirection: 'improving' | 'declining' | 'stable' | 'unknown';

  // Trending Rank (TR) — lower is better
  trCurrent: number | null;
  tr1: number | null;
  tr3: number | null;
  tr7: number | null;
  tr14: number | null;
  trDelta1d: number | null;
  trDelta3d: number | null;
  trDelta7d: number | null;
  trDelta14d: number | null;
  trDirection: 'improving' | 'declining' | 'stable' | 'unknown';

  rankScope: string;
  rankSource: string | null;
  latestRankObservedAt: string | null;
  observationCountWithRank: number;
  signal: RankSignalType;
  signalReason: string;
}

export interface RankSignalThresholds {
  /** Max Rank (R) considered strong/top sales (default: 50; lower is better). */
  topRankThreshold?: number;
  /** Max Trending Rank (TR) considered hot/high interest (default: 50; lower is better). */
  topTrendingThreshold?: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

interface DatedRankPoint {
  ts: number;
  observedAt: string;
  value: number;
  id: string;
}

function pickBucketPoint(
  points: DatedRankPoint[],
  nowMs: number,
  targetDays: number,
  minDays: number,
  maxDays: number
): DatedRankPoint | null {
  let best: DatedRankPoint | null = null;
  let bestDist = Infinity;
  for (const pt of points) {
    const ageDays = (nowMs - pt.ts) / DAY_MS;
    if (ageDays < minDays || ageDays >= maxDays) continue;
    const dist = Math.abs(ageDays - targetDays);
    if (dist < bestDist) {
      bestDist = dist;
      best = pt;
    }
  }
  return best;
}

function computeDelta(past: DatedRankPoint | null, current: DatedRankPoint | null): number | null {
  if (!past || !current) return null;
  // Never compute a fake 0 delta comparing a checkpoint to itself.
  if (past.id === current.id || current.ts <= past.ts) return null;
  // Lower rank is better: going from #100 -> #20 is +80 positions gained.
  return past.value - current.value;
}

function directionOf(
  d1: number | null,
  d3: number | null,
  d7: number | null,
  d14: number | null
): 'improving' | 'declining' | 'stable' | 'unknown' {
  // Catch sharp recent reversals: if 7d looks positive (+10) but the last 3d crashed (-10+), do not report "improving".
  if (d7 !== null && d3 !== null && d7 > 0 && d3 <= -5) return 'declining';
  if (d7 !== null && d3 !== null && d7 < 0 && d3 >= 5) return 'improving';
  const lead = d7 ?? d3 ?? d14 ?? d1;
  if (lead === null) return 'unknown';
  if (lead > 0) return 'improving';
  if (lead < 0) return 'declining';
  return 'stable';
}

export function classifyRankSignal(
  params: {
    rCurrent: number | null;
    trCurrent: number | null;
    rDelta3d: number | null;
    rDelta7d: number | null;
    trDelta7d: number | null;
  },
  thresholds: RankSignalThresholds = {}
): { signal: RankSignalType; reason: string } {
  const topR = Math.max(1, thresholds.topRankThreshold ?? 50);
  const topTR = Math.max(1, thresholds.topTrendingThreshold ?? 50);
  const { rCurrent, trCurrent, rDelta3d, rDelta7d, trDelta7d } = params;

  if (rCurrent === null && trCurrent === null) {
    return {
      signal: RankSignalType.UNTRACKED,
      reason: 'Chưa có dữ liệu Rank (R) hoặc Trending Rank (TR).',
    };
  }

  const isLowTR = trCurrent !== null && trCurrent <= topTR;
  const isBreakoutTR =
    trCurrent !== null &&
    trCurrent <= Math.round(topTR * 1.5) &&
    trDelta7d !== null &&
    trDelta7d >= 10;
  const isLowR = rCurrent !== null && rCurrent <= topR;
  const isBreakoutR =
    rCurrent !== null &&
    rCurrent <= Math.round(topR * 1.5) &&
    ((rDelta7d !== null && rDelta7d >= 10) || (rDelta3d !== null && rDelta3d >= 5));

  if ((isLowTR || isBreakoutTR) && (isLowR || isBreakoutR)) {
    return {
      signal: RankSignalType.WINNING,
      reason: isLowR
        ? `Cả TR (#${trCurrent}) và R (#${rCurrent} ≤ #${topR}) đều mạnh — nằm trong nhóm vừa có lực đẩy xu hướng vừa bán chạy.`
        : `TR mạnh (#${trCurrent}) đi kèm R đang bứt tốc nhanh vào nhóm bán tốt (#${rCurrent}).`,
    };
  }

  if (isLowTR || isBreakoutTR) {
    return {
      signal: RankSignalType.EARLY_TREND,
      reason: isBreakoutTR && !isLowTR
        ? `TR đang bứt tốc mạnh (+${trDelta7d} bậc trong 7 ngày lên #${trCurrent}) — tín hiệu xu hướng mới lên cần theo dõi.`
        : rCurrent !== null
          ? `TR thấp (#${trCurrent} ≤ #${topTR}) nhưng R còn cao (#${rCurrent} > #${topR}) — mới là xu hướng quan tâm mẫu mã/creative, chưa xác nhận là SP Win.`
          : `TR thấp (#${trCurrent} ≤ #${topTR}) và chưa có R bán thực — tín hiệu xu hướng design/creative cần theo dõi thêm.`,
    };
  }

  if (isLowR) {
    return {
      signal: RankSignalType.EVERGREEN,
      reason:
        trCurrent !== null
          ? `R thấp ổn định (#${rCurrent} ≤ #${topR}) dù TR đang cao (#${trCurrent}) — sản phẩm bán lâu năm, giữ doanh số ổn định.`
          : `R thấp ổn định (#${rCurrent} ≤ #${topR}) — sản phẩm bán tốt trên toàn shop.`,
    };
  }

  return {
    signal: RankSignalType.WATCHLIST,
    reason: `Chưa lọt ngưỡng Top #${topR} (R: ${rCurrent ?? '—'}, TR: ${trCurrent ?? '—'}).`,
  };
}

export function extractDualRankMetrics(
  product: Pick<Product, 'salesRank' | 'trendingRank' | 'observations' | 'updatedAt'>,
  options: { nowMs?: number; thresholds?: RankSignalThresholds } = {}
): DualRankMetrics {
  const nowMs = options.nowMs ?? Date.now();
  const obs: ProductObservation[] = [...(product.observations || [])].sort(
    (a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt)
  );

  const rPoints: DatedRankPoint[] = [];
  const trPoints: DatedRankPoint[] = [];
  const rCurrentCandidates: DatedRankPoint[] = [];
  const trCurrentCandidates: DatedRankPoint[] = [];
  let rankScope = 'shop';
  let rankSource: string | null = null;
  let latestRankObservedAt: string | null = null;
  let observationCountWithRank = 0;

  for (const o of obs) {
    const ts = Date.parse(o.observedAt);
    if (!Number.isFinite(ts)) continue;
    // Only ranks from lists that mean sales (R) or momentum (TR) count; backdated manual entries
    // may serve as historical comparison points (R7/R14) but never stand as a trusted current rank.
    const rTrusted = isTrustedSalesRankSource(o.rankSource, typeof o.salesRankChecked === 'boolean');
    const trTrusted = isTrustedTrendRankSource(o.trendingRankSource || o.rankSource, typeof o.trendingRankChecked === 'boolean');
    const rVal = rTrusted ? sanitizeRank(o.salesRank) : null;
    const trVal = trTrusted ? sanitizeRank(o.trendingRank) : null;
    const rBackdated = isBackdatedManualRank(o, 'salesRank');
    const trBackdated = isBackdatedManualRank(o, 'trendingRank');
    if ((rVal !== null && !rBackdated) || (trVal !== null && !trBackdated)) {
      observationCountWithRank++;
      if (!latestRankObservedAt) {
        latestRankObservedAt = o.observedAt;
        if (o.rankScope) rankScope = o.rankScope;
        if (o.rankSource) rankSource = o.rankSource;
      }
    }
    if (rVal !== null) {
      const pt = { ts, observedAt: o.observedAt, value: rVal, id: o.id };
      rPoints.push(pt);
      if (!rBackdated) rCurrentCandidates.push(pt);
    }
    if (trVal !== null) {
      const pt = { ts, observedAt: o.observedAt, value: trVal, id: o.id };
      trPoints.push(pt);
      if (!trBackdated) trCurrentCandidates.push(pt);
    }
  }

  // Latest point: none once a newer full pass shows the product left the list; backdated manual entries never stand as current;
  // top-level values only apply when a product has no observations at all.
  const hasObservations = obs.length > 0;
  const rDropped = resolveCurrentRank(obs, 'salesRank').dropped;
  const trDropped = resolveCurrentRank(obs, 'trendingRank').dropped;
  const latestRPoint: DatedRankPoint | null = rDropped
    ? null
    : rCurrentCandidates[0] ??
    (!hasObservations && sanitizeRank(product.salesRank) !== null
      ? {
          ts: Date.parse(product.updatedAt || '') || nowMs,
          observedAt: product.updatedAt || new Date(nowMs).toISOString(),
          value: sanitizeRank(product.salesRank)!,
          id: '__product_r__',
        }
      : null);

  const latestTRPoint: DatedRankPoint | null = trDropped
    ? null
    : trCurrentCandidates[0] ??
    (!hasObservations && sanitizeRank(product.trendingRank) !== null
      ? {
          ts: Date.parse(product.updatedAt || '') || nowMs,
          observedAt: product.updatedAt || new Date(nowMs).toISOString(),
          value: sanitizeRank(product.trendingRank)!,
          id: '__product_tr__',
        }
      : null);

  const r1Pt = pickBucketPoint(rPoints, nowMs, 1, 0.5, 2.25);
  const r3Pt = pickBucketPoint(rPoints, nowMs, 3, 2.25, 5.0);
  const r7Pt = pickBucketPoint(rPoints, nowMs, 7, 5.0, 10.5);
  const r14Pt = pickBucketPoint(rPoints, nowMs, 14, 10.5, 21.5);

  const tr1Pt = pickBucketPoint(trPoints, nowMs, 1, 0.5, 2.25);
  const tr3Pt = pickBucketPoint(trPoints, nowMs, 3, 2.25, 5.0);
  const tr7Pt = pickBucketPoint(trPoints, nowMs, 7, 5.0, 10.5);
  const tr14Pt = pickBucketPoint(trPoints, nowMs, 14, 10.5, 21.5);

  const rDelta1d = computeDelta(r1Pt, latestRPoint);
  const rDelta3d = computeDelta(r3Pt, latestRPoint);
  const rDelta7d = computeDelta(r7Pt, latestRPoint);
  const rDelta14d = computeDelta(r14Pt, latestRPoint);

  const trDelta1d = computeDelta(tr1Pt, latestTRPoint);
  const trDelta3d = computeDelta(tr3Pt, latestTRPoint);
  const trDelta7d = computeDelta(tr7Pt, latestTRPoint);
  const trDelta14d = computeDelta(tr14Pt, latestTRPoint);

  const classified = classifyRankSignal(
    {
      rCurrent: latestRPoint?.value ?? null,
      trCurrent: latestTRPoint?.value ?? null,
      rDelta3d,
      rDelta7d,
      trDelta7d,
    },
    options.thresholds
  );

  return {
    rCurrent: latestRPoint?.value ?? null,
    r1: r1Pt?.value ?? null,
    r3: r3Pt?.value ?? null,
    r7: r7Pt?.value ?? null,
    r14: r14Pt?.value ?? null,
    rDelta1d,
    rDelta3d,
    rDelta7d,
    rDelta14d,
    rDirection: directionOf(rDelta1d, rDelta3d, rDelta7d, rDelta14d),

    trCurrent: latestTRPoint?.value ?? null,
    tr1: tr1Pt?.value ?? null,
    tr3: tr3Pt?.value ?? null,
    tr7: tr7Pt?.value ?? null,
    tr14: tr14Pt?.value ?? null,
    trDelta1d,
    trDelta3d,
    trDelta7d,
    trDelta14d,
    trDirection: directionOf(trDelta1d, trDelta3d, trDelta7d, trDelta14d),

    rankScope,
    rankSource,
    latestRankObservedAt,
    observationCountWithRank,
    signal: classified.signal,
    signalReason: classified.reason,
  };
}

export function canonicalProductKey(url?: string | null): string | null {
  return canonicalProductUrlKey(url);
}

export function adActiveDaysCount(ad: Pick<Ad, 'activeDays' | 'sourceReportedStartAt'>, nowMs = Date.now()): number | null {
  if (typeof ad.activeDays === 'number' && Number.isFinite(ad.activeDays) && ad.activeDays >= 0) {
    return Math.round(ad.activeDays);
  }
  if (ad.sourceReportedStartAt) {
    const start = Date.parse(ad.sourceReportedStartAt);
    if (Number.isFinite(start) && nowMs >= start) {
      return Math.floor((nowMs - start) / DAY_MS);
    }
  }
  return null;
}

export interface NicheProductEntry {
  product: Product;
  niche: string;
  productGroup: string;
  storeName: string;
  storeDomain: string;
  isOwnStore: boolean;
  metrics: DualRankMetrics;
  linkedAdsCount: number;
  activeAdsCount: number;
  storeAdsCount: number;
  maxAdActiveDays: number | null;
  matchesNicheKeywords: boolean;
  linkedExperimentsCount: number;
}

export interface NicheStoreSummary {
  storeId: string;
  storeName: string;
  domain: string;
  isOwnStore: boolean;
  productCount: number;
  winningCount: number;
  earlyTrendCount: number;
  evergreenCount: number;
  bestR: number | null;
  bestTR: number | null;
  avgPrice: number | null;
  adsCount: number;
}

export interface NicheSummary {
  niche: string;
  customNicheId?: string;
  keywords?: string[];
  isCustom?: boolean;
  productCount: number;
  storeCount: number;
  winningCount: number;
  earlyTrendCount: number;
  evergreenCount: number;
  watchlistCount: number;
  untrackedCount: number;
  adsCount: number;
  experimentsCount: number;
  bestR: number | null;
  bestTR: number | null;
  avgPrice: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  stores: NicheStoreSummary[];
}

export interface NicheRadarResult {
  niches: NicheSummary[];
  entries: NicheProductEntry[];
  totals: {
    products: number;
    trackedProducts: number;
    winning: number;
    earlyTrend: number;
    evergreen: number;
    watchlist: number;
    untracked: number;
    stores: number;
    ads: number;
    experiments: number;
  };
}

const SIGNAL_ORDER: Record<RankSignalType, number> = {
  [RankSignalType.WINNING]: 0,
  [RankSignalType.EARLY_TREND]: 1,
  [RankSignalType.EVERGREEN]: 2,
  [RankSignalType.WATCHLIST]: 3,
  [RankSignalType.UNTRACKED]: 4,
};

export function compareEntriesByPriority(a: NicheProductEntry, b: NicheProductEntry): number {
  const sigDiff = SIGNAL_ORDER[a.metrics.signal] - SIGNAL_ORDER[b.metrics.signal];
  if (sigDiff !== 0) return sigDiff;
  // Within the same quadrant, lower TR and lower R win ("TR và R càng thấp thì tín hiệu càng tốt")
  const aBest = Math.min(a.metrics.trCurrent ?? Infinity, a.metrics.rCurrent ?? Infinity);
  const bBest = Math.min(b.metrics.trCurrent ?? Infinity, b.metrics.rCurrent ?? Infinity);
  if (aBest !== bBest) return aBest - bBest;
  const aSum = (a.metrics.trCurrent ?? 999999) + (a.metrics.rCurrent ?? 999999);
  const bSum = (b.metrics.trCurrent ?? 999999) + (b.metrics.rCurrent ?? 999999);
  if (aSum !== bSum) return aSum - bSum;
  return (b.metrics.rDelta7d ?? -999999) - (a.metrics.rDelta7d ?? -999999);
}

export function buildNicheRadar(
  products: Product[],
  stores: Store[],
  ads: Ad[] = [],
  experiments: Experiment[] = [],
  options: { nowMs?: number; thresholds?: RankSignalThresholds; customNiches?: NicheDefinition[] } = {}
): NicheRadarResult {
  const nowMs = options.nowMs ?? Date.now();
  const storeById = new Map(stores.map((s) => [s.id, s]));
  const customNiches = options.customNiches || [];
  const customByName = new Map(customNiches.map((cn) => [cn.name.toLowerCase(), cn]));

  // Pre-index ads by productId, canonical product landingUrl key, and storeId (no N+1 scanning!)
  const adsByProduct = new Map<string, Ad[]>();
  const adsByUrlKey = new Map<string, Ad[]>();
  const adsByStore = new Map<string, Ad[]>();
  for (const ad of ads) {
    if (ad.productId) {
      const list = adsByProduct.get(ad.productId);
      if (list) list.push(ad);
      else adsByProduct.set(ad.productId, [ad]);
    }
    const urlKey = canonicalProductKey(ad.landingUrl);
    if (urlKey) {
      const list = adsByUrlKey.get(urlKey);
      if (list) list.push(ad);
      else adsByUrlKey.set(urlKey, [ad]);
    }
    if (ad.storeId) {
      const list = adsByStore.get(ad.storeId);
      if (list) list.push(ad);
      else adsByStore.set(ad.storeId, [ad]);
    }
  }

  const expsByProduct = new Map<string, Experiment[]>();
  for (const exp of experiments) {
    if (exp.productId) {
      const list = expsByProduct.get(exp.productId);
      if (list) list.push(exp);
      else expsByProduct.set(exp.productId, [exp]);
    }
  }

  const entries: NicheProductEntry[] = products.map((product) => {
    const store = product.storeId ? storeById.get(product.storeId) : undefined;
    const niche = classifyProductNiche(product, store, customNiches);
    const metrics = extractDualRankMetrics(product, options);

    // Combine explicit productId-linked ads + automatic canonical URL-matched ads (deduplicated)
    const directMap = new Map<string, Ad>();
    for (const a of adsByProduct.get(product.id) || []) directMap.set(a.id, a);
    const prodKey = canonicalProductKey(product.url);
    if (prodKey) {
      for (const a of adsByUrlKey.get(prodKey) || []) directMap.set(a.id, a);
    }
    const directAds = [...directMap.values()];
    const storeAds = product.storeId ? adsByStore.get(product.storeId) || [] : [];

    // Compute longest running ad duration (product-level first, falling back to store-level only if product has direct ads)
    const activeDayValues = directAds
      .map((a) => adActiveDaysCount(a, nowMs))
      .filter((v): v is number => v !== null);
    const maxAdActiveDays = activeDayValues.length ? Math.max(...activeDayValues) : null;

    // Check strict keyword match on the product's own text (not merely inherited from a multi-category store)
    const customDef = customByName.get(niche.toLowerCase());
    let matchesNicheKeywords = true;
    if (normalizeNicheLabel(product.niche)?.toLowerCase() === niche.toLowerCase()) {
      matchesNicheKeywords = true;
    } else if (customDef && (customDef.keywords?.length || 0) > 0) {
      const ownText = `${product.title || ''} ${product.category || ''} ${product.brand || ''}`.toLowerCase();
      matchesNicheKeywords = matchesCustomNiche(ownText, customDef);
    }

    const linkedExps = expsByProduct.get(product.id) || [];
    let domain = store?.domain || '';
    if (!domain) {
      try {
        domain = new URL(product.url).hostname.replace(/^www\./, '');
      } catch {
        domain = '';
      }
    }
    return {
      product,
      niche,
      productGroup: classifyProductGroup(product.title, product.category),
      storeName: store?.name || product.storeName || domain || 'Chưa gắn store',
      storeDomain: domain,
      isOwnStore: !!store?.isOwnStore,
      metrics,
      linkedAdsCount: directAds.length,
      activeAdsCount: directAds.filter((a) => a.status === 'observed_active').length,
      storeAdsCount: storeAds.length,
      maxAdActiveDays,
      matchesNicheKeywords,
      linkedExperimentsCount: linkedExps.length,
    };
  });

  entries.sort(compareEntriesByPriority);

  const byNiche = new Map<string, NicheProductEntry[]>();
  // Ensure every user-defined custom niche always appears in the radar (even before products are crawled)
  for (const cn of customNiches) {
    byNiche.set(cn.name, []);
  }
  for (const entry of entries) {
    const list = byNiche.get(entry.niche);
    if (list) list.push(entry);
    else byNiche.set(entry.niche, [entry]);
  }

  const niches: NicheSummary[] = [...byNiche.entries()].map(([niche, nicheEntries]) => {
    const storeBuckets = new Map<string, NicheProductEntry[]>();
    const adIdsInNiche = new Set<string>();
    const expIdsInNiche = new Set<string>();
    const rValues: number[] = [];
    const trValues: number[] = [];
    const prices: number[] = [];

    let winningCount = 0;
    let earlyTrendCount = 0;
    let evergreenCount = 0;
    let watchlistCount = 0;
    let untrackedCount = 0;

    for (const e of nicheEntries) {
      const storeKey = e.product.storeId || `domain:${e.storeDomain || e.storeName}`;
      const list = storeBuckets.get(storeKey);
      if (list) list.push(e);
      else storeBuckets.set(storeKey, [e]);

      if (e.metrics.signal === RankSignalType.WINNING) winningCount++;
      else if (e.metrics.signal === RankSignalType.EARLY_TREND) earlyTrendCount++;
      else if (e.metrics.signal === RankSignalType.EVERGREEN) evergreenCount++;
      else if (e.metrics.signal === RankSignalType.WATCHLIST) watchlistCount++;
      else untrackedCount++;

      if (e.metrics.rCurrent !== null) rValues.push(e.metrics.rCurrent);
      if (e.metrics.trCurrent !== null) trValues.push(e.metrics.trCurrent);
      if (e.product.salePrice != null && Number.isFinite(e.product.salePrice) && e.product.salePrice > 0) prices.push(e.product.salePrice);

      for (const a of adsByProduct.get(e.product.id) || []) adIdsInNiche.add(a.id);
      const pKey = canonicalProductKey(e.product.url);
      if (pKey) {
        for (const a of adsByUrlKey.get(pKey) || []) adIdsInNiche.add(a.id);
      }
      if (e.product.storeId) {
        for (const a of adsByStore.get(e.product.storeId) || []) adIdsInNiche.add(a.id);
      }
      for (const exp of expsByProduct.get(e.product.id) || []) expIdsInNiche.add(exp.id);
    }

    const nicheStores: NicheStoreSummary[] = [...storeBuckets.entries()]
      .map(([storeKey, rows]) => {
        const first = rows[0]!;
        const sId = first.product.storeId || storeKey;
        const sPrices = rows.map((x) => x.product.salePrice).filter((v): v is number => v != null && Number.isFinite(v));
        const sR = rows.map((x) => x.metrics.rCurrent).filter((v): v is number => v !== null);
        const sTR = rows.map((x) => x.metrics.trCurrent).filter((v): v is number => v !== null);
        const sAdIds = new Set<string>();
        if (first.product.storeId) {
          for (const a of adsByStore.get(first.product.storeId) || []) sAdIds.add(a.id);
        }
        for (const r of rows) {
          for (const a of adsByProduct.get(r.product.id) || []) sAdIds.add(a.id);
          const rk = canonicalProductKey(r.product.url);
          if (rk) {
            for (const a of adsByUrlKey.get(rk) || []) sAdIds.add(a.id);
          }
        }
        return {
          storeId: sId,
          storeName: first.storeName,
          domain: first.storeDomain,
          isOwnStore: first.isOwnStore,
          productCount: rows.length,
          winningCount: rows.filter((x) => x.metrics.signal === RankSignalType.WINNING).length,
          earlyTrendCount: rows.filter((x) => x.metrics.signal === RankSignalType.EARLY_TREND).length,
          evergreenCount: rows.filter((x) => x.metrics.signal === RankSignalType.EVERGREEN).length,
          bestR: sR.length ? Math.min(...sR) : null,
          bestTR: sTR.length ? Math.min(...sTR) : null,
          avgPrice: sPrices.length ? sPrices.reduce((a, b) => a + b, 0) / sPrices.length : null,
          adsCount: sAdIds.size,
        };
      })
      .sort(
        (a, b) =>
          b.winningCount - a.winningCount ||
          b.earlyTrendCount - a.earlyTrendCount ||
          (a.bestTR ?? Infinity) - (b.bestTR ?? Infinity) ||
          b.productCount - a.productCount
      );

    const matchedCustom = customByName.get(niche.toLowerCase());
    return {
      niche,
      customNicheId: matchedCustom?.id,
      keywords: matchedCustom?.keywords,
      isCustom: !!matchedCustom,
      productCount: nicheEntries.length,
      storeCount: nicheStores.length,
      winningCount,
      earlyTrendCount,
      evergreenCount,
      watchlistCount,
      untrackedCount,
      adsCount: adIdsInNiche.size,
      experimentsCount: expIdsInNiche.size,
      bestR: rValues.length ? Math.min(...rValues) : null,
      bestTR: trValues.length ? Math.min(...trValues) : null,
      avgPrice: prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null,
      minPrice: prices.length ? Math.min(...prices) : null,
      maxPrice: prices.length ? Math.max(...prices) : null,
      stores: nicheStores,
    };
  });

  niches.sort((a, b) => {
    if (a.isCustom && !b.isCustom) return -1;
    if (!a.isCustom && b.isCustom) return 1;
    if (a.niche === DEFAULT_NICHE_LABEL && b.niche !== DEFAULT_NICHE_LABEL) return 1;
    if (b.niche === DEFAULT_NICHE_LABEL && a.niche !== DEFAULT_NICHE_LABEL) return -1;
    return (
      b.winningCount - a.winningCount ||
      b.earlyTrendCount - a.earlyTrendCount ||
      b.productCount - a.productCount
    );
  });

  const winning = entries.filter((e) => e.metrics.signal === RankSignalType.WINNING).length;
  const earlyTrend = entries.filter((e) => e.metrics.signal === RankSignalType.EARLY_TREND).length;
  const evergreen = entries.filter((e) => e.metrics.signal === RankSignalType.EVERGREEN).length;
  const watchlist = entries.filter((e) => e.metrics.signal === RankSignalType.WATCHLIST).length;
  const untracked = entries.filter((e) => e.metrics.signal === RankSignalType.UNTRACKED).length;

  return {
    niches,
    entries,
    totals: {
      products: entries.length,
      trackedProducts: entries.length - untracked,
      winning,
      earlyTrend,
      evergreen,
      watchlist,
      untracked,
      stores: stores.filter((s) => !s.isArchived).length,
      ads: ads.length,
      experiments: experiments.length,
    },
  };
}
