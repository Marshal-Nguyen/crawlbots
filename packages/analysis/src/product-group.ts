/**
 * One taxonomy for every store, so products can be compared across competitors even though each
 * store names its product types differently. Rules run in order; the first match wins, so the more
 * specific groups (car ornament) come before the general ones (ornament).
 */
export const PRODUCT_GROUP_RULES: Array<{ group: string; pattern: RegExp }> = [
  { group: 'Ornament treo xe', pattern: /car (hanging )?ornament|rear ?view|car charm|car hanger/i },
  { group: 'Phụ kiện ô tô', pattern: /visor clip|car (coaster|keychain|accessor)|seat ?belt|steering/i },
  { group: 'Ornament', pattern: /ornament/i },
  { group: 'Pocket hug', pattern: /pocket hug/i },
  // Specific gift types before the generic groups below ("jewelry box" is a box, "golf bag flask" a flask).
  { group: 'Hộp kỷ niệm & hộp quà', pattern: /keepsake|memory box|jewel(le)?ry box|watch box|valet tray|gift box|ring box/i },
  { group: 'Decanter & ly rượu', pattern: /decanter|whiske?y (glass|stones)|rocks glass|beer (glass|mug|stein)|wine glass|pint glass|glassware|stemless|bourbon glass/i },
  { group: 'Flask', pattern: /\bflasks?\b/i },
  { group: 'Thớt & khay charcuterie', pattern: /cutting board|chopping board|charcuterie|serving (board|tray)|cheese board/i },
  { group: 'Puzzle', pattern: /puzzle/i },
  { group: 'Dao & dụng cụ', pattern: /knife|knives|multi-?tool|pocket tool|hatchet|\baxe\b/i },
  { group: 'Ví & phụ kiện da', pattern: /card ?holder|money clip|key ?case|passport (holder|cover)/i },
  { group: 'Ốp điện thoại', pattern: /phone case|iphone case|airpods? case|magsafe/i },
  { group: 'Cooler & giữ nhiệt', pattern: /cooler|koozie|can holder/i },
  { group: 'Acrylic plaque', pattern: /plaque|acrylic (block|sign|stand)/i },
  { group: 'Mug & tumbler', pattern: /\bmugs?\b|tumbler|\bcups?\b|water bottle/i },
  { group: 'Áo thun & hoodie', pattern: /t-?shirt|hoodie|sweatshirt|\btees?\b|áo thun|áo phông|apparel|clothing/i },
  { group: 'Thảm chùi chân', pattern: /door ?mat|\bmats?\b|\brugs?\b/i },
  { group: 'Cờ', pattern: /\bflags?\b/i },
  { group: 'Chăn', pattern: /blanket|throw\b/i },
  { group: 'Gối', pattern: /pillow|cushion/i },
  { group: 'Biển hiệu', pattern: /\bsigns?\b|plate\b/i },
  { group: 'Túi & balo', pattern: /tote\s*bag|canvas\s*(tote|bag)|bucket\s*bag|leather\s*bag|toiletry\s*bag|túi|balo|backpack|handbag|tote|wallet|ví da/i },
  { group: 'Tranh canvas & poster', pattern: /canvas|poster|wall art|\bprints?\b/i },
  { group: 'Trang sức', pattern: /necklace|bracelet|earrings?|\brings?\b|jewel/i },
  { group: 'Móc khóa', pattern: /key ?chain|key ?ring/i },
  { group: 'Đèn LED', pattern: /\bled\b|\blamp\b|night ?light|light banner/i },
  { group: 'Hũ & lọ', pattern: /\bjars?\b/i },
  { group: 'Suncatcher', pattern: /suncatcher|sun catcher/i },
  { group: 'Áo polo', pattern: /\bpolo\b|áo polo/i },
  { group: 'Áo sơ mi', pattern: /sơ mi|\bshirt\b|blouse/i },
  { group: 'Áo khoác', pattern: /áo khoác|jacket|coat|cardigan|blazer|windbreaker|vest/i },
  { group: 'Quần', pattern: /quần|jeans?|trousers?|pants?|shorts?|trunks?|leggings?/i },
  { group: 'Váy & đầm', pattern: /váy|đầm|\bdress\b|\bskirt\b/i },
  { group: 'Giày dép', pattern: /giày|dép|sneakers?|shoes?|boots?|sandals?/i },
  { group: 'Chăm sóc da (Skincare)', pattern: /serum|cleanser|moisturiz|sunscreen|toner|retinol|niacinamide|skincare|face cream|kem chống nắng|sữa rửa mặt|dưỡng ẩm|tẩy trang|mặt nạ|\b(eye|face|sheet|gel|lip|sleeping) (masks?|patch(es)?)\b|collagen|essence|ampoule|face mist/i },
  { group: 'Trang điểm (Makeup)', pattern: /lipstick|lip gloss|mascara|foundation|concealer|blush|eyeshadow|makeup|son môi|phấn phủ|kem nền|kẻ mắt/i },
  { group: 'Chăm sóc tóc & Cơ thể', pattern: /shampoo|conditioner|body wash|lotion|perfume|fragrance|dầu gội|dầu xả|sữa tắm|nước hoa|dưỡng thể/i },
  { group: 'Đồ bếp & Gia dụng', pattern: /cookware|skillet|pan\b|blender|kettle|kitchen|nồi|chảo|bếp|gia dụng/i },
  { group: 'Phụ kiện thú cưng', pattern: /pet bed|dog bed|cat tree|collar|leash|pet bowl|thú cưng/i },
  // Generic nouns last, after apparel and decor, so "Book Lover T-Shirt" stays a t-shirt.
  { group: 'Mũ', pattern: /\bcaps?\b|\bhats?\b|beanie|headwear|snapback|trucker/i },
  { group: 'Tất', pattern: /\bsocks?\b/i },
  { group: 'Sổ & sách', pattern: /journal|notebook|\bbooks?\b|storybook|planner/i },
  { group: 'Khung ảnh', pattern: /photo frame|picture frame|\bframes?\b/i },
  { group: 'Đồng hồ', pattern: /\bwatch(es)?\b/i },
  { group: 'Nến', pattern: /candles?\b/i },
  { group: 'Lót ly', pattern: /coasters?\b/i },
  { group: 'Đồ sơ sinh', pattern: /onesie|bodysuit|\bbibs?\b|baby shower/i },
  { group: 'Trang trí nhà', pattern: /\bvase|lantern|figurine|statue|\bdecor\b|magnet|wall hanging/i },
  { group: 'Giỏ quà', pattern: /basket/i },
  { group: 'Con dấu', pattern: /\bstamps?\b/i },
  { group: 'Golf', pattern: /\bgolf\b/i },
];

export const OTHER_PRODUCT_GROUP = 'Khác';

export function classifyProductGroup(title: string, storeCategory?: string | null): string {
  // The title is checked first: store product types are often generic ("General", "Personalized").
  for (const text of [title, storeCategory || '']) {
    const match = PRODUCT_GROUP_RULES.find((rule) => rule.pattern.test(text));
    if (match) return match.group;
  }
  return OTHER_PRODUCT_GROUP;
}

/**
 * Checkout add-ons stores list as products ("Engraving Option", "Size", "Shipping Protection",
 * "<Brand> Gift Card"). They are not research candidates and skew counts, price bands and comparisons.
 * Matching is on short, whole titles only: "Money Holder Gift Card" or "Anniversary Gift Cards" are real products.
 */
const ADD_ON_TITLE_PATTERNS: RegExp[] = [
  /^[\p{L}\d&' ]{0,30}\boptions?(\s*&\s*[\p{L}]+)?$/iu,
  /^(sizes?|add[- ]?ons?|upgrade|tip|donation)$/i,
  /^[\p{L} ]{0,20}(shipping|package|order|route)\s+(protection|insurance)$/iu,
];

export function isAddOnListing(title: string, storeCategory?: string | null): boolean {
  const t = (title || '').trim();
  if (!t) return false;
  if (ADD_ON_TITLE_PATTERNS.some((re) => re.test(t))) return true;
  // A shipping upsell written as a sentence ("...arrives in time ... priority shipping").
  if (/\b(priority|express|rush)\s+(shipping|processing)\b/i.test(t) && /\b(arrives?|in time|extra care)\b/i.test(t)) return true;
  // A store-credit gift card: "<Brand> Gift Card", at most 5 words, not a money/card holder product.
  if (/\bgift\s?card$/i.test(t) && t.split(/\s+/).length <= 5 && !/holder|money|cash/i.test(t)) return true;
  return /^gift\s?cards?$/i.test((storeCategory || '').trim());
}
