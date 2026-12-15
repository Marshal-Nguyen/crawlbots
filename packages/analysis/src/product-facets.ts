import type { Product } from '@crh/shared';
import { classifyProductGroup } from './product-group';

/**
 * Research facets for a product, from its title, the store's tags and the store's product type.
 * A product can serve several occasions and recipients at once ("Dog Dad Father's Day Christmas Flask"),
 * so facets are lists — unlike the single niche label, which loses the occasion.
 */
export interface ProductFacets {
  occasions: OccasionId[];
  recipients: RecipientId[];
  personalised: boolean;
  productType: string;
}

export type OccasionId =
  | 'valentine'
  | 'st_patricks'
  | 'easter'
  | 'mothers_day'
  | 'graduation'
  | 'fathers_day'
  | 'july_4th'
  | 'halloween'
  | 'thanksgiving'
  | 'black_friday'
  | 'christmas'
  | 'hanukkah'
  | 'birthday'
  | 'anniversary'
  | 'wedding'
  | 'baby'
  | 'retirement'
  | 'memorial';

export const OCCASION_LABELS: Record<OccasionId, string> = {
  valentine: 'Valentine',
  st_patricks: "St. Patrick's Day",
  easter: 'Easter',
  mothers_day: "Mother's Day",
  graduation: 'Tốt nghiệp',
  fathers_day: "Father's Day",
  july_4th: '4th of July',
  halloween: 'Halloween',
  thanksgiving: 'Thanksgiving',
  black_friday: 'Black Friday / Cyber Monday',
  christmas: 'Christmas',
  hanukkah: 'Hanukkah',
  birthday: 'Sinh nhật',
  anniversary: 'Kỷ niệm ngày cưới',
  wedding: 'Đám cưới',
  baby: 'Em bé / Baby shower',
  retirement: 'Nghỉ hưu',
  memorial: 'Tưởng niệm',
};

const OCCASION_PATTERNS: Array<[OccasionId, RegExp]> = [
  ['valentine', /valentine|galentine|\bv-?day\b/i],
  ['st_patricks', /st\.? ?patrick|shamrock|\bpaddy'?s\b/i],
  ['easter', /\beaster\b/i],
  ['mothers_day', /mother'?s'?\s?day|mothering sunday|\bmum'?s day\b|\bmom'?s day\b/i],
  ['graduation', /graduat|\bgrad (gift|cap)|class of 20\d\d/i],
  ['fathers_day', /father'?s'?\s?day|\bdad'?s day\b|fathersday/i],
  ['july_4th', /4th of july|fourth of july|independence day|\bjuly 4/i],
  ['halloween', /hallowe'?en|spooky|trick or treat/i],
  ['thanksgiving', /thanksgiving|friendsgiving/i],
  ['black_friday', /black friday|cyber monday|\bbfcm\b/i],
  ['christmas', /christmas|\bxmas\b|\bsanta\b|stocking stuffer|ugly sweater|reindeer|gingerbread|snowman|\bnoel\b|secret santa/i],
  ['hanukkah', /hanukk?ah|chanukah|menorah/i],
  ['birthday', /birthday|\bbday\b/i],
  ['anniversary', /anniversary/i],
  ['wedding', /wedding|bridesmaid|bridal|\bbride\b|groomsm[ae]n|engagement|mr\.? (and|&) mrs/i],
  ['baby', /baby shower|newborn|new baby|gender reveal|first christmas|1st christmas|baby'?s first/i],
  ['retirement', /retire/i],
  ['memorial', /memorial|in loving memory|sympathy|remembrance|bereavement|loss of (a|my|your)/i],
];

export type RecipientId =
  | 'husband'
  | 'wife'
  | 'boyfriend'
  | 'girlfriend'
  | 'couple'
  | 'dad'
  | 'mom'
  | 'grandpa'
  | 'grandma'
  | 'son'
  | 'daughter'
  | 'kids'
  | 'sibling'
  | 'friend'
  | 'teacher'
  | 'coworker'
  | 'pet_lover'
  | 'him'
  | 'her';

export const RECIPIENT_LABELS: Record<RecipientId, string> = {
  husband: 'Chồng',
  wife: 'Vợ',
  boyfriend: 'Bạn trai',
  girlfriend: 'Bạn gái',
  couple: 'Cặp đôi',
  dad: 'Bố',
  mom: 'Mẹ',
  grandpa: 'Ông',
  grandma: 'Bà',
  son: 'Con trai',
  daughter: 'Con gái',
  kids: 'Trẻ em',
  sibling: 'Anh chị em',
  friend: 'Bạn bè',
  teacher: 'Giáo viên',
  coworker: 'Đồng nghiệp / Sếp',
  pet_lover: 'Người nuôi thú cưng',
  him: 'Nam (chung)',
  her: 'Nữ (chung)',
};

const RECIPIENT_PATTERNS: Array<[RecipientId, RegExp]> = [
  ['husband', /husband|hubby/i],
  ['wife', /\bwife\b|wifey/i],
  ['boyfriend', /boyfriend/i],
  ['girlfriend', /girlfriend/i],
  ['couple', /\bcouples?\b|his (and|&) hers|mr\.? (and|&) mrs/i],
  ['grandpa', /grandpa|grandfather|granddad|\bpop ?pop\b|\bpapa\b/i],
  ['grandma', /grandma|grandmother|\bnana\b|\bgigi\b|\bmimi\b/i],
  ['dad', /\bdad(dy|s)?\b|(?<!grand|god)father|\bpops\b/i],
  ['mom', /\bmom(my|s)?\b|\bmum(my|s)?\b|(?<!grand|god)mother|\bmama\b/i],
  ['son', /\bsons?\b/i],
  ['daughter', /daughter/i],
  ['kids', /\bkids?\b|children|toddler|\bboys?\b|\bgirls?\b/i],
  ['sibling', /\bsister|\bbrother|sibling/i],
  ['friend', /\bfriends?\b|bestie|\bbff\b/i],
  ['teacher', /teacher/i],
  ['coworker', /coworker|co-worker|\bboss\b|colleague|employee/i],
  ['pet_lover', /dog (mom|dad|lover|owner)|cat (mom|dad|lover|owner)|fur ?(mama|baby|parent)|pet (lover|owner|parent)/i],
  ['him', /for (him|men)\b|\bmen'?s\b|\bmanly\b/i],
  ['her', /for (her|women)\b|\bwomen'?s\b/i],
];

const PERSONALISED_PATTERN =
  /personali[sz]ed|personali[sz]ation|\bcustom(i[sz]ed|i[sz]able)?\b|engrav|monogram|\bwith (your )?name|your (name|photo|text|pet)|photo upload|upload (your )?photo|name sign/i;

function facetText(product: Pick<Product, 'title' | 'category'> & { sourceTags?: string[] }): string {
  return [product.title, ...(product.sourceTags || []), product.category && product.category !== 'General' ? product.category : '']
    .filter(Boolean)
    .join(' | ');
}

export function computeProductFacets(
  product: Pick<Product, 'title' | 'category'> & { sourceTags?: string[]; occasions?: string[] }
): ProductFacets {
  const text = facetText(product);
  const detectedOccasions = OCCASION_PATTERNS.filter(([, re]) => re.test(text)).map(([id]) => id);
  const explicitOccasions = (product.occasions || []).filter(
    (id): id is OccasionId => Object.prototype.hasOwnProperty.call(OCCASION_LABELS, id)
  );
  const occasions = explicitOccasions.length
    ? Array.from(new Set<OccasionId>([...detectedOccasions, ...explicitOccasions]))
    : detectedOccasions;
  return {
    occasions,
    recipients: RECIPIENT_PATTERNS.filter(([, re]) => re.test(text)).map(([id]) => id),
    personalised: PERSONALISED_PATTERN.test(text),
    productType: classifyProductGroup(product.title, product.category),
  };
}
