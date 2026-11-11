export const SUPPORTED_MARKETS = [
  { code: 'US', name: 'United States', flag: '🇺🇸', defaultCurrency: 'USD' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧', defaultCurrency: 'GBP' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺', defaultCurrency: 'AUD' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪', defaultCurrency: 'EUR' },
  { code: 'FR', name: 'France', flag: '🇫🇷', defaultCurrency: 'EUR' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹', defaultCurrency: 'EUR' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸', defaultCurrency: 'EUR' },
  { code: 'VN', name: 'Vietnam', flag: '🇻🇳', defaultCurrency: 'VND' },
] as const;

export const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'AUD', 'VND'] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const DEMO_WATERMARK = 'DỮ LIỆU DEMO';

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

