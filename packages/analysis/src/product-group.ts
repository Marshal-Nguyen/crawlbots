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
  { group: 'Chăm sóc da (Skincare)', pattern: /serum|cleanser|moisturiz|sunscreen|toner|retinol|niacinamide|skincare|face cream|kem chống nắng|sữa rửa mặt|dưỡng ẩm|tẩy trang|mặt nạ/i },
  { group: 'Trang điểm (Makeup)', pattern: /lipstick|lip gloss|mascara|foundation|concealer|blush|eyeshadow|makeup|son môi|phấn phủ|kem nền|kẻ mắt/i },
  { group: 'Chăm sóc tóc & Cơ thể', pattern: /shampoo|conditioner|body wash|lotion|perfume|fragrance|dầu gội|dầu xả|sữa tắm|nước hoa|dưỡng thể/i },
  { group: 'Đồ bếp & Gia dụng', pattern: /cookware|skillet|pan\b|blender|kettle|kitchen|nồi|chảo|bếp|gia dụng/i },
  { group: 'Phụ kiện thú cưng', pattern: /pet bed|dog bed|cat tree|collar|leash|pet bowl|thú cưng/i },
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
