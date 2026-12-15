import type { NicheDefinition, Workspace } from '@crh/shared';
import { OCCASION_LABELS, type OccasionId } from '@crh/analysis';

export interface NicheHunterLaunchPrefill {
  occasionId?: OccasionId;
  occasionLabel?: string;
  nicheName: string;
  keywords: string[];
  market: string;
  /** Optional real product niche to stamp on ingested products when saveAsNiche is false. */
  productNiche?: string;
  /** Default true for standard niche hunts; false for occasion hunts so Radar customNiches stays clean. */
  saveAsNiche?: boolean;
}

const OCCASION_QUERY_SEEDS: Record<OccasionId, { core: string; variants: string[] }> = {
  valentine: {
    core: 'valentine gift',
    variants: ['personalized valentine gift', 'valentines day gift for him', 'valentines day gift for her'],
  },
  st_patricks: {
    core: 'st patricks day gift',
    variants: ['funny st patricks shirt', 'shamrock mug gift', 'irish gift personalized'],
  },
  easter: {
    core: 'easter gift',
    variants: ['personalized easter basket', 'custom easter gift kids', 'easter home decor'],
  },
  mothers_day: {
    core: 'mothers day gift',
    variants: ['personalized gift for mom', 'custom mom mug', 'mothers day gift from daughter'],
  },
  graduation: {
    core: 'graduation gift',
    variants: ['personalized graduation gift', 'custom class of 2026 gift', 'college graduation gift'],
  },
  fathers_day: {
    core: 'fathers day gift',
    variants: ['personalized gift for dad', 'custom dad mug', 'engraved fathers day gift'],
  },
  july_4th: {
    core: '4th of july gift',
    variants: ['patriotic shirt usa', 'july 4th tumbler', 'american flag decor'],
  },
  halloween: {
    core: 'halloween gift',
    variants: ['spooky personalized mug', 'halloween sweatshirt custom', 'halloween home decor'],
  },
  thanksgiving: {
    core: 'thanksgiving gift',
    variants: ['fall home decor gift', 'thanksgiving hostess gift', 'personalized autumn mug'],
  },
  black_friday: {
    core: 'holiday gift bundle',
    variants: ['bestselling christmas gift', 'personalized holiday gift', 'gift set bestseller'],
  },
  christmas: {
    core: 'christmas gift',
    variants: ['personalized christmas ornament', 'custom christmas gift', 'stocking stuffer gift'],
  },
  hanukkah: {
    core: 'hanukkah gift',
    variants: ['personalized hanukkah gift', 'modern menorah gift', 'hanukkah decor'],
  },
  birthday: {
    core: 'birthday gift',
    variants: ['personalized birthday gift', 'milestone birthday gift', 'funny birthday mug'],
  },
  anniversary: {
    core: 'anniversary gift',
    variants: ['personalized anniversary gift', 'custom couple gift', 'wedding anniversary plaque'],
  },
  wedding: {
    core: 'wedding gift',
    variants: ['personalized wedding gift', 'custom mr and mrs gift', 'bridesmaid gift box'],
  },
  baby: {
    core: 'new baby gift',
    variants: ['personalized baby shower gift', 'custom newborn blanket', 'baby keepsake box'],
  },
  retirement: {
    core: 'retirement gift',
    variants: ['personalized retirement gift', 'funny retirement mug', 'custom coworker retirement'],
  },
  memorial: {
    core: 'memorial gift',
    variants: ['personalized memorial ornament', 'in loving memory gift', 'pet memorial suncatcher'],
  },
};

const GENERIC_INDUSTRY_RE = /^(general(\s+e-?commerce)?|other|khác|all|multi[- ]?niche|e-?commerce)$/i;

const INDUSTRY_TRANSLATIONS: Array<[RegExp, string]> = [
  [/mỹ phẩm|làm đẹp|skincare|beauty|cosmetic/i, 'skincare'],
  [/thú cưng|\bpets?\b/i, 'pet'],
  [/tưởng niệm|memorial/i, 'memorial'],
  [/công giáo|đức tin|christian|faith/i, 'christian'],
  [/gia đình|cặp đôi|family|couple/i, 'family'],
  [/thời trang|phụ kiện|fashion|apparel/i, 'apparel'],
  [/nhà cửa|đời sống|home|living|decor/i, 'home decor'],
  [/điện tử|công nghệ|tech|edc|everyday carry/i, 'edc'],
  [/sức khỏe|wellness|health/i, 'wellness'],
  [/thể thao|ngoài trời|sport|outdoor|golf|pickleball/i, 'outdoor'],
  [/quà tặng|pod/i, 'personalized'],
];

function extractWorkspaceContextNoun(
  workspace?: Pick<Workspace, 'industry' | 'name'> | null,
  customNiches: Array<Pick<NicheDefinition, 'name' | 'keywords'>> = []
): { noun: string | null; productNiche?: string } {
  // If the workspace is focused on a single custom niche (e.g. "gift for husband"), anchor the hunt on it!
  if (customNiches.length === 1) {
    const primary = customNiches[0]!;
    const clean = primary.name.trim();
    if (clean && !GENERIC_INDUSTRY_RE.test(clean) && /^[a-z0-9\s'&-]+$/i.test(clean)) {
      const short = clean.split(/\s+/).slice(0, 3).join(' ').toLowerCase();
      return { noun: short, productNiche: primary.name };
    }
    const enKw = (primary.keywords || []).find((k) => /^[a-z0-9\s'&-]+$/i.test(k.trim()));
    if (enKw) {
      return { noun: enKw.trim().split(/\s+/).slice(0, 3).join(' ').toLowerCase(), productNiche: primary.name };
    }
    return { noun: null, productNiche: primary.name };
  }

  const rawIndustry = (workspace?.industry || '').trim();
  if (!rawIndustry || GENERIC_INDUSTRY_RE.test(rawIndustry)) {
    return { noun: null };
  }
  for (const [re, en] of INDUSTRY_TRANSLATIONS) {
    if (re.test(rawIndustry)) return { noun: en };
  }
  if (/^[a-z0-9\s'&-]+$/i.test(rawIndustry)) {
    return { noun: rawIndustry.split(/\s+/).slice(0, 2).join(' ').toLowerCase() };
  }
  return { noun: null };
}

/**
 * Builds high-signal, concise (2–4 word primary) hunt keywords combining a seasonal occasion
 * with the workspace's target market and focus niche/industry, without polluting customNiches.
 */
export function buildOccasionHuntPrefill(
  occasionId: OccasionId,
  workspace?: Pick<Workspace, 'industry' | 'name' | 'targetMarket'> | null,
  customNiches: Array<Pick<NicheDefinition, 'name' | 'keywords'>> = []
): NicheHunterLaunchPrefill {
  const seed = OCCASION_QUERY_SEEDS[occasionId] || {
    core: `${occasionId.replace(/_/g, ' ')} gift`,
    variants: [],
  };
  const label = OCCASION_LABELS[occasionId] || occasionId;
  const rawMarket = (workspace?.targetMarket || 'US').toUpperCase();
  const market = rawMarket === 'UK' ? 'GB' : rawMarket;
  const { noun, productNiche } = extractWorkspaceContextNoun(workspace, customNiches);

  const keywords: string[] = [];
  if (noun) {
    // Avoid duplicating words like "gift" when combining "valentine gift" + "gift for husband"
    const occasionHead = seed.core.replace(/\bgift\b/i, '').trim() || seed.core;
    const combined = /\bgift\b/i.test(noun)
      ? `${occasionHead} ${noun}`.replace(/\s+/g, ' ').trim()
      : `${occasionHead} ${noun} gift`.replace(/\s+/g, ' ').trim();
    // Keep keyword #1 concise (<= 4 words) so Etsy/Shopify/Amazon/Meta return high-recall results
    keywords.push(combined.split(/\s+/).slice(0, 4).join(' '));
  }
  keywords.push(seed.core, ...seed.variants);

  const deduped = Array.from(new Set(keywords.map((k) => k.trim()).filter(Boolean))).slice(0, 5);
  const nicheName = productNiche ? `${label} · ${productNiche}` : `${label} (${market})`;

  return {
    occasionId,
    occasionLabel: label,
    nicheName,
    keywords: deduped,
    market,
    productNiche,
    saveAsNiche: false,
  };
}
