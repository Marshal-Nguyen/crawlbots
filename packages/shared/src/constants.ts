export const SUPPORTED_MARKETS = [
  { code: 'US', name: 'Hoa Kỳ (United States)', region: 'North America', flag: '🇺🇸', defaultCurrency: 'USD' },
  { code: 'GB', name: 'Vương quốc Anh (United Kingdom)', region: 'Europe', flag: '🇬🇧', defaultCurrency: 'GBP' },
  { code: 'AU', name: 'Úc (Australia)', region: 'Oceania', flag: '🇦🇺', defaultCurrency: 'AUD' },
  { code: 'DE', name: 'Đức (Germany)', region: 'Europe (EU)', flag: '🇩🇪', defaultCurrency: 'EUR' },
  { code: 'FR', name: 'Pháp (France)', region: 'Europe (EU)', flag: '🇫🇷', defaultCurrency: 'EUR' },
  { code: 'IT', name: 'Ý (Italy)', region: 'Europe (EU)', flag: '🇮🇹', defaultCurrency: 'EUR' },
  { code: 'ES', name: 'Tây Ban Nha (Spain)', region: 'Europe (EU)', flag: '🇪🇸', defaultCurrency: 'EUR' },
  { code: 'NL', name: 'Hà Lan (Netherlands)', region: 'Europe (EU)', flag: '🇳🇱', defaultCurrency: 'EUR' },
  { code: 'SE', name: 'Thụy Điển (Sweden)', region: 'Europe (EU)', flag: '🇸🇪', defaultCurrency: 'SEK' },
  { code: 'PL', name: 'Ba Lan (Poland)', region: 'Europe (EU)', flag: '🇵🇱', defaultCurrency: 'PLN' },
  { code: 'BE', name: 'Bỉ (Belgium)', region: 'Europe (EU)', flag: '🇧🇪', defaultCurrency: 'EUR' },
  { code: 'AT', name: 'Áo (Austria)', region: 'Europe (EU)', flag: '🇦🇹', defaultCurrency: 'EUR' },
  { code: 'IE', name: 'Ireland', region: 'Europe (EU)', flag: '🇮🇪', defaultCurrency: 'EUR' },
  { code: 'CA', name: 'Canada', region: 'North America', flag: '🇨🇦', defaultCurrency: 'CAD' },
  { code: 'VN', name: 'Việt Nam', region: 'Asia', flag: '🇻🇳', defaultCurrency: 'VND' },
] as const;

export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'CAD', 'SEK', 'PLN', 'VND'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export function getMarketInfo(code: string) {
  return SUPPORTED_MARKETS.find((m) => m.code.toUpperCase() === code.toUpperCase());
}

export function isMarketSupported(code: string): boolean {
  if (!code || typeof code !== 'string') return false;
  return SUPPORTED_MARKETS.some((m) => m.code === code.toUpperCase());
}

export function getMarketDisplay(code: string): string {
  const found = getMarketInfo(code);
  return found ? `${found.flag} ${found.name} (${found.code})` : code;
}

export const DEMO_WATERMARK = 'DỮ LIỆU DEMO';

export const WORKFLOW_STATE_LABELS: Record<string, string> = {
  discovered: '1. Khám phá mới',
  researching: '2. Đang nghiên cứu',
  sourcing: '3. Đang tìm nguồn hàng',
  proposed: '4. Đề xuất phát triển',
  testing: '5. Đang chạy thử nghiệm',
  continue: '6. Mở rộng (Scale / Tiếp tục)',
  pause: 'Tạm dừng theo dõi',
  reject: 'Từ chối / Loại bỏ',
};

export const OBSERVATION_STATUS_LABELS: Record<string, string> = {
  observed_active: 'Quan sát thấy đang chạy',
  observed_inactive: 'Quan sát thấy đã ngừng',
  not_seen: 'Không tìm thấy trong lần quét',
  unknown: 'Chưa rõ trạng thái chạy',
  source_unavailable: 'Nguồn tạm thời không phản hồi',
};

export const EVIDENCE_STATUS_LABELS: Record<string, string> = {
  unverified: 'Chưa xác minh (Tuyên bố từ quảng cáo)',
  needs_review: 'Cần kiểm chứng thêm',
  verified: 'Đã xác minh có bằng chứng',
  disputed: 'Nghi vấn / Mâu thuẫn dữ liệu',
};

export const DATA_MODE_LABELS: Record<string, string> = {
  demo: 'Dữ liệu mẫu (Demo)',
  user_entered: 'Người dùng nhập',
  observed: 'Quan sát từ nguồn công khai',
  estimated: 'Giả định ước tính',
  ai_inferred: 'Gợi ý tự động (Heuristic/AI)',
  company_account: 'Tài khoản thực công ty',
};

export const JOB_STATE_LABELS: Record<string, string> = {
  queued: 'Đang chờ trong hàng đợi',
  running: 'Đang thu thập',
  partial: 'Thu thập một phần',
  succeeded: 'Hoàn thành',
  retry_scheduled: 'Đã lên lịch thử lại',
  blocked: 'Bị dừng — cần xử lý',
  failed: 'Thất bại',
  cancelled: 'Đã hủy',
};

/** What a researcher should understand from an error code, and what to do next. */
export const JOB_ERROR_LABELS: Record<string, string> = {
  POLICY_RESTRICTION: 'Tên miền chưa được phép thu thập',
  ROBOTS_DISALLOWED: 'robots.txt của nguồn không cho phép',
  ROBOTS_UNAVAILABLE: 'Không đọc được robots.txt, sẽ thử lại',
  RATE_LIMITED: 'Nguồn giới hạn tốc độ, sẽ thử lại',
  SOURCE_DOWN: 'Nguồn đang lỗi, sẽ thử lại',
  TIMEOUT: 'Nguồn phản hồi quá chậm, sẽ thử lại',
  PARSER_INCOMPLETE: 'Trang không công bố đủ tên/giá/tiền tệ',
  STORE_NOT_SHOPIFY: 'Store không phải Shopify',
  CURRENCY_UNKNOWN: 'Không xác định được tiền tệ gốc',
  PAGE_LIMIT: 'Đã lấy mẫu nhanh theo giới hạn trang',
  EMPTY_CATALOG: 'Store không có sản phẩm công khai',
  DOMAIN_CIRCUIT_OPEN: 'Tạm ngắt do bị chặn nhiều lần',
  RESPONSE_TOO_LARGE: 'Trang quá lớn',
  UNSAFE_URL: 'URL không an toàn',
  UNSAFE_ADDRESS: 'Địa chỉ mạng không công khai',
  WORKER_INTERRUPTED: 'Worker bị gián đoạn, sẽ thử lại',
  cloudflare_challenge: 'Nguồn yêu cầu xác minh chống bot',
  datadome: 'Nguồn yêu cầu xác minh chống bot',
  perimeterx: 'Nguồn yêu cầu xác minh chống bot',
  recaptcha: 'Nguồn yêu cầu CAPTCHA',
  login_required: 'Nguồn yêu cầu đăng nhập',
  forbidden: 'Nguồn từ chối truy cập',
};

export const JOB_KIND_LABELS: Record<string, string> = {
  product_scrape: 'Crawl trang sản phẩm',
  store_check: 'Crawl toàn bộ store (Shopify / Sitemap)',
  ad_check: 'Kiểm tra mẫu quảng cáo',
  price_refresh: 'Cập nhật giá sản phẩm',
};

// Opportunity score criteria weights as specified in section 2.5
// demand 20%, margin 25%, sourcing/fulfillment 20%, differentiation 15%, creative ease 10%, low risk 10%
export const OPPORTUNITY_WEIGHTS = {
  demand: 0.20,
  margin: 0.25,
  sourcing: 0.20,
  differentiation: 0.15,
  creative: 0.10,
  risk: 0.10,
} as const;

// Industry research checklists as specified in section 2.5
export const INDUSTRY_CHECKLISTS = {
  fashion: [
    { id: 'size_guide', label: 'Bảng quy đổi kích cỡ (Size chart/fit guide) rõ ràng theo chuẩn US/EU', required: true },
    { id: 'return_policy', label: 'Chính sách đổi trả trong vòng 14-30 ngày cho đồ may mặc', required: true },
    { id: 'material_spec', label: 'Thành phần chất liệu vải công khai (Cotton, Poly, Spandex...)', required: false },
    { id: 'seasonal_timing', label: 'Tính chu kỳ theo mùa (Xuân/Hè vs Thu/Đông)', required: false },
  ],
  cosmetics: [
    { id: 'inci_list', label: 'Danh sách thành phần INCI đầy đủ, không chứa chất cấm FDA/EU', required: true },
    { id: 'safety_claim', label: 'Bằng chứng cho các công bố (Dermatologist tested, Cruelty-free)', required: true },
    { id: 'expiration_pae', label: 'Ký hiệu thời hạn sử dụng sau khi mở nắp (PAO/HSD)', required: true },
    { id: 'labelling_req', label: 'Quy chuẩn ghi nhãn ngôn ngữ bản địa theo nước đích', required: true },
  ],
  electronics: [
    { id: 'battery_shipping', label: 'Quy chuẩn vận chuyển pin Lithium (UN38.3, MSDS hàng không)', required: true },
    { id: 'voltage_plug', label: 'Tương thích điện áp (110V US vs 230V UK/EU) và chuẩn chân cắm', required: true },
    { id: 'certifications', label: 'Chứng nhận an toàn bắt buộc (FCC US, CE/RoHS châu Âu, RCM Úc)', required: true },
    { id: 'warranty_support', label: 'Quy trình bảo hành và xử lý linh kiện thay thế', required: false },
  ],
  home_goods: [
    { id: 'dimension_weight', label: 'Kích thước kiện hàng và cân nặng tính phí thể tích (Dim weight)', required: true },
    { id: 'fragile_packaging', label: 'Rủi ro dễ vỡ, yêu cầu xốp định hình hoặc đóng thùng carton sóng 5 lớp', required: true },
    { id: 'assembly_manual', label: 'Hướng dẫn lắp ráp tự làm (DIY/Manual) đơn giản cho khách', required: false },
  ],
  food: [
    { id: 'shelf_life', label: 'Thời hạn bảo quản tối thiểu 6-12 tháng không cần bảo quản lạnh', required: true },
    { id: 'food_cert', label: 'Chứng nhận vệ sinh an toàn thực phẩm, FDA registration nếu bán vào US', required: true },
    { id: 'allergen_warning', label: 'Cảnh báo dị ứng bắt buộc (Đậu phộng, sữa, gluten, đậu nành)', required: true },
  ],
} as const;

export type IndustryKey = keyof typeof INDUSTRY_CHECKLISTS;

export const NICHE_PRESETS = [
  { id: 'pod_pets', label: 'POD · Thú cưng (Pets)', shortLabel: 'POD Thú cưng' },
  { id: 'pod_faith', label: 'POD · Công giáo & Đức tin', shortLabel: 'POD Đức tin' },
  { id: 'pod_family', label: 'POD · Gia đình & Cặp đôi', shortLabel: 'POD Gia đình' },
  { id: 'pod_memorial', label: 'POD · Tưởng niệm (Memorial)', shortLabel: 'POD Tưởng niệm' },
  { id: 'pod_holiday', label: 'POD · Lễ hội & Mùa vụ', shortLabel: 'POD Lễ hội' },
  { id: 'pod_hobby', label: 'POD · Sở thích & Nghề nghiệp', shortLabel: 'POD Sở thích' },
  { id: 'pod_gifts', label: 'POD · Quà tặng cá nhân hóa', shortLabel: 'POD Quà tặng' },
  { id: 'cosmetics', label: 'Mỹ phẩm & Làm đẹp', shortLabel: 'Mỹ phẩm' },
  { id: 'fashion', label: 'Thời trang & Phụ kiện', shortLabel: 'Thời trang' },
  { id: 'home_living', label: 'Nhà cửa & Đời sống', shortLabel: 'Nhà cửa' },
  { id: 'pets', label: 'Thú cưng', shortLabel: 'Thú cưng' },
  { id: 'electronics', label: 'Điện tử & Công nghệ', shortLabel: 'Điện tử' },
  { id: 'health_wellness', label: 'Sức khỏe & Thực phẩm', shortLabel: 'Sức khỏe' },
  { id: 'sports_outdoor', label: 'Thể thao & Ngoài trời', shortLabel: 'Thể thao' },
  { id: 'mom_baby', label: 'Mẹ & Bé', shortLabel: 'Mẹ & Bé' },
  { id: 'other', label: 'Khác', shortLabel: 'Khác' },
] as const;

export const RANK_SIGNAL_META: Record<
  string,
  { label: string; shortLabel: string; description: string; tone: 'emerald' | 'amber' | 'sky' | 'slate' }
> = {
  winning: {
    label: 'Sản phẩm Win (Bán tốt & Lên trend)',
    shortLabel: 'Sản phẩm Win',
    description: 'Cả TR (xu hướng) và R (xếp hạng bán) đều thấp — sản phẩm đang thu hút sự quan tâm mạnh và chuyển đổi thành doanh số thực.',
    tone: 'emerald',
  },
  early_trend: {
    label: 'Xu hướng Design / Creative (Chưa Win)',
    shortLabel: 'Trend Design/Creative',
    description: 'TR thấp (được quan tâm/tìm kiếm mạnh) nhưng R vẫn còn cao — chưa tính là sản phẩm Win, phù hợp nghiên cứu mẫu mã, góc creative và theo dõi chuyển đổi.',
    tone: 'amber',
  },
  evergreen: {
    label: 'Bán ổn định lâu năm (Evergreen)',
    shortLabel: 'Bán ổn định',
    description: 'R thấp bền vững (bán tốt ổn định trên toàn shop) dù TR không còn tăng đột biến — sản phẩm chủ lực lâu dài.',
    tone: 'sky',
  },
  watchlist: {
    label: 'Đang theo dõi (Tín hiệu yếu)',
    shortLabel: 'Theo dõi',
    description: 'Đã có dữ liệu R hoặc TR nhưng cả hai chưa lọt nhóm top ngưỡng hiện tại.',
    tone: 'slate',
  },
  untracked: {
    label: 'Chưa có dữ liệu Rank / TR',
    shortLabel: 'Chưa có Rank',
    description: 'Chưa ghi nhận thứ hạng bán (R) hay thứ hạng xu hướng (TR). Hãy crawl shop, nhập CSV hoặc ghi nhận thủ công.',
    tone: 'slate',
  },
};

export const RANK_SCOPE_LABELS: Record<string, string> = {
  shop: 'Toàn shop',
  niche: 'Trong ngách',
  category: 'Danh mục',
  platform: 'Toàn sàn',
};
