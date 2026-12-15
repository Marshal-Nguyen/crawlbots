import type { DriveStep } from 'driver.js';

export type GuideTabId =
  | 'overview'
  | 'niche-radar'
  | 'products'
  | 'stores'
  | 'ads'
  | 'profit-calc'
  | 'opportunity'
  | 'experiments'
  | 'reports';

export interface TourStepSpec {
  /** CSS selector (usually `[data-tour="..."]`). Omit for centered intro card. */
  selector?: string;
  title: string;
  /** Structured explanation: What it is + Logic behind it + Decision rule for RnD. */
  what: string;
  logic: string;
  decision: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export interface ScreenGuideConfig {
  tabId: GuideTabId;
  label: string;
  shortGoal: string;
  steps: TourStepSpec[];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatStepHtml(step: TourStepSpec): string {
  return `
    <div class="crh-tour-body">
      <p class="crh-tour-what">${escapeHtml(step.what)}</p>
      <div class="crh-tour-box crh-tour-logic">
        <span class="crh-tour-tag">Logic hệ thống</span>
        <p>${escapeHtml(step.logic)}</p>
      </div>
      <div class="crh-tour-box crh-tour-decision">
        <span class="crh-tour-tag">Cách RnD ra quyết định</span>
        <p>${escapeHtml(step.decision)}</p>
      </div>
    </div>
  `.trim();
}

export const SCREEN_GUIDES: Record<GuideTabId, ScreenGuideConfig> = {
  overview: {
    tabId: 'overview',
    label: 'Tổng quan',
    shortGoal: 'Đọc nhịp thị trường mỗi sáng, bắt dịp sắp tới và chọn kèo nổi bật trong 2 phút.',
    steps: [
      {
        selector: '[data-tour="header-workspace"]',
        title: '1. Chọn Workspace & Thị trường mục tiêu',
        what: 'Mỗi Workspace là một không gian nghiên cứu độc lập cho 1 nhóm sản phẩm hoặc 1 thị trường (US, UK/GB, AU, EU…).',
        logic: 'Hệ thống dùng thị trường & tiền tệ của Workspace để tự động hiển thị lịch Dịp sắp tới (Mother’s Day / Father’s Day khác ngày ở US, UK, AU, EU) và chống so sánh nhầm giữa các đơn vị tiền tệ khác nhau.',
        decision: 'Mỗi Workspace nên gom các store cùng thị trường & tiền tệ. Bấm nút (+) bên cạnh để tạo Workspace mới cho ngách/thị trường riêng.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="header-search"]',
        title: '2. Tìm nhanh toàn kho (⌘K / Ctrl+K)',
        what: 'Tìm tức thời theo tên sản phẩm, store đối thủ, ngách hoặc nội dung quảng cáo trong Workspace hiện tại.',
        logic: 'Hiển thị nhanh các kết quả khớp nhất và có nút "Xem tất cả" để mở thẳng toàn bộ danh sách trong Kho Sản phẩm.',
        decision: 'Khi thấy 1 ý tưởng ngoài thị trường, gõ ngay từ khóa vào đây để kiểm tra xem đối thủ trong kho đã bán mẫu tương tự chưa.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="overview-kpi"]',
        title: '3. 6 chỉ số nhịp tim Workspace',
        what: 'Tóm tắt tức thời: Sản phẩm Win, Trend Creative, Tổng SP (đã loại phụ kiện add-on), Store đối thủ, Quảng cáo Ads và Thử nghiệm.',
        logic: 'Win = cả thứ hạng bán (R) và thứ hạng xu hướng (TR) đều lọt top; Trend Creative = TR lọt top nhưng R chưa vào top; Ads ≥14 ngày là quảng cáo sống lâu, thường đang có lãi.',
        decision: 'Bấm thẳng vào từng thẻ KPI để nhảy đến đúng danh sách lọc sẵn. Thấy có "Sản phẩm Win" hoặc "Trend Creative" mới → vào soi Radar ngay.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="overview-occasions"]',
        title: '4. Dịp sắp tới & Lịch mốc 10 / 6 / 4 tuần',
        what: 'Theo dõi các ngày lễ mua sắm lớn sắp tới theo đúng thị trường của Workspace và đếm số SP đối thủ hiện có cho từng dịp.',
        logic: 'Chuẩn POD/Dropship quốc tế: Nghiên cứu & chọn mẫu trước 10 tuần, Chốt thiết kế trước 6 tuần, Chạy Ads trước 4 tuần. Số liệu chỉ đếm SP đối thủ (không tính store lưu trữ/công ty).',
        decision: 'Nếu dịp có sẵn nhiều SP → bấm "Xem N SP" để lọc mẫu bán chạy. Nếu dịp còn 0 SP hoặc ít mẫu → bấm "Săn dịp này / Săn thêm" để quét thẳng SP trend đa sàn mà không làm rác Radar Ngách.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="overview-radar-card"]',
        title: '5. Khối Radar Ngách & Nút Săn Ngách / Crawl URL',
        what: 'Cho biết bao nhiêu % catalog đã có xếp hạng R/TR và cung cấp 2 lối vào thu thập dữ liệu nhanh nhất.',
        logic: 'Crawl URL dùng khi bạn đã có link shop đối thủ (tự kéo toàn bộ catalog + giá + R/TR). Săn ngách dùng khi bạn chỉ có từ khóa và muốn quét sản phẩm trend đa sàn (Etsy, Shopify D2C, Amazon, TikTok) + Meta Ads.',
        decision: 'Workspace mới hoặc cần mở rộng kèo: bấm "+ Săn ngách" (nút màu cam) để khám phá đối thủ & SP trend chỉ trong 1 bước.',
        side: 'left',
      },
      {
        selector: '[data-tour="overview-signals-table"]',
        title: '6. Bảng Tín hiệu tuần & Bản tin tuần',
        what: 'Gom toàn bộ biến động thực tế của đối thủ: Tín hiệu R/TR, Lên hạng 7d, Sản phẩm mới 7d, Biến động giá và Cùng tung.',
        logic: '"Sản phẩm mới 7d" tính theo ngày đăng thật (published_at) của shop chứ không phải ngày crawler quét. "Cùng tung" phát hiện khi ≥2 đối thủ độc lập cùng ra mắt sản phẩm vào chung 1 dịp / người nhận / loại sản phẩm trong 30 ngày.',
        decision: 'Ưu tiên soi tab "Lên hạng 7d" và "Cùng tung" — nhiều đối thủ cùng tung vào 1 cụm là bằng chứng nhu cầu đang nóng. Bấm "Bản tin tuần" để copy báo cáo gửi team.',
        side: 'top',
      },
    ],
  },

  'niche-radar': {
    tabId: 'niche-radar',
    label: 'Radar Ngách & R/TR',
    shortGoal: 'Phân biệt chính xác hàng đang bán ra đơn thật (Win) với hàng mới chỉ có trend (Trend Creative).',
    steps: [
      {
        selector: '[data-tour="radar-header"]',
        title: '1. Trung tâm Radar Ngách & Nút Săn Ngách',
        what: 'Nơi gom sản phẩm theo từng ngách nghiên cứu và theo dõi sự dịch chuyển thứ hạng qua nhiều ngày.',
        logic: 'Hệ thống tách riêng dữ liệu "Catalog Store đối thủ" (có R/TR thật từ shop) với "SP Trend đa sàn" (quét từ Etsy, Amazon, Shopping, TikTok) để không lẫn lộn độ tin cậy.',
        decision: 'Bấm "+ Săn ngách mới" để tìm thêm đối thủ/sản phẩm trend, hoặc bấm "Làm mới R/TR" để chụp lại thứ hạng hôm nay.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="radar-kpis"]',
        title: '2. Ma trận 4 nhóm tín hiệu R × TR',
        what: 'Chia toàn bộ sản phẩm có rank thành 4 tầng: Sản phẩm Win, Trend Creative, Bán ổn định (Evergreen) và Đang theo dõi.',
        logic: 'R = thứ hạng bán chạy (Best Sellers), TR = thứ hạng xu hướng (Trending). Hạng càng nhỏ càng mạnh (#1 là mạnh nhất). Win = cả R & TR mạnh; Trend Creative = TR mạnh nhưng R chưa vào top; Evergreen = R mạnh lâu năm.',
        decision: 'SP Win → ưu tiên Shortlist & Tính lợi nhuận ngay. Trend Creative → lưu góc thiết kế/hook và theo dõi 3–7 ngày xem R có nhảy vào top không. Evergreen → chỉ làm nếu tối ưu được giá vốn hoặc cải tiến thiết kế rõ rệt.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="radar-filters"]',
        title: '3. Bộ lọc Ngách, Nguồn dữ liệu & Tín hiệu',
        what: 'Lọc nhanh theo từng ngách cụ thể, theo từng store, hoặc chỉ xem riêng nhóm SP Win / Trend Creative.',
        logic: 'Ngưỡng Top R/TR mặc định là #50 nhưng bạn có thể tự chỉnh phù hợp với quy mô shop (shop nhỏ 100 SP dùng Top #20, shop POD lớn 10.000 SP dùng Top #50–#100).',
        decision: 'Khi mới mở Radar, hãy bấm lọc "SP Win" trước, sau đó xem "Trend Creative" để tìm ý tưởng sớm trước đối thủ.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="radar-table"]',
        title: '4. Đọc chuỗi hạng 14→7→3→1 ngày & Chuyển bước tiếp theo',
        what: 'Hiển thị chi tiết vị trí R và TR theo từng mốc thời gian, độ tăng/giảm bậc và các nút hành động nhanh.',
        logic: 'Delta dương (+20) nghĩa là sản phẩm tăng 20 bậc (tốt). Nếu 7 ngày tăng nhưng 3 ngày gần nhất tụt sâu, hệ thống tự cảnh báo đảo chiều giảm để tránh đu đỉnh.',
        decision: 'Thấy kèo tăng hạng đều + giá bán đủ biên → bấm thẳng "Tính lời" hoặc "Chấm điểm" ngay trên dòng sản phẩm đó.',
        side: 'top',
      },
    ],
  },

  products: {
    tabId: 'products',
    label: 'Kho Sản phẩm',
    shortGoal: 'Lọc sâu hàng chục nghìn sản phẩm theo dịp, người nhận, giá, biến thể và chọn Shortlist.',
    steps: [
      {
        selector: '[data-tour="products-stores"]',
        title: '1. Thanh chia theo Store đối thủ',
        what: 'Cho phép xem tổng quan từng đối thủ (số SP, giá TB, số SP có R/TR) hoặc lọc chỉ xem 1 store duy nhất.',
        logic: 'Mặc định tự động ẩn các store đã lưu trữ (Archived) và loại bỏ các listing phụ kiện/dịch vụ (Shipping Protection, Gift Card, Engraving Option) để số liệu không bị nhiễu.',
        decision: 'Muốn phân tích chiến lược giá & dải sản phẩm của 1 đối thủ cụ thể → bấm thẳng vào thẻ Store đó.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="products-filters"]',
        title: '2. Bộ lọc RnD đa chiều & Phân trang máy chủ',
        what: 'Lọc đồng thời theo Dịp (Christmas, Valentine, Mother’s Day…), Người nhận (Dad, Mom, Husband…), Nhóm SP, Cá nhân hóa (POD), Đang giảm giá, Có R/TR và Shortlist.',
        logic: 'Với kho lớn (hàng chục nghìn SP), hệ thống phân trang trực tiếp trên Postgres (~5ms/trang) và đồng bộ 100% logic lọc giữa server và giao diện.',
        decision: 'Combo lọc vàng cho POD: chọn "Dịp sắp tới" + bật "Cá nhân hóa" + sắp xếp "R tốt nhất" hoặc "Mới ra mắt" để gom nhanh mẫu bán chạy theo mùa.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="products-grid"]',
        title: '3. Đánh dấu Shortlist (★), So sánh & Soi chi tiết',
        what: 'Mỗi thẻ hiển thị ảnh, giá bán/giảm giá, hạng R/TR, nút sao Shortlist (★) và nút chọn So sánh đối đầu.',
        logic: 'Bấm sao ★ sẽ chuyển sản phẩm sang trạng thái Shortlist và tự ghi nhật ký quyết định (Decision Log). Bấm vào thẻ mở ngăn Chi tiết gồm đầy đủ biến thể, lịch sử giá, quảng cáo liên kết và Google Trends.',
        decision: 'Quy trình chuẩn: lọc ra 10–20 mẫu tiềm năng → bấm ★ Shortlist → chọn 2–4 mẫu tốt nhất bấm "So sánh" rồi đẩy qua Tính lợi nhuận.',
        side: 'top',
      },
    ],
  },

  stores: {
    tabId: 'stores',
    label: 'Store đối thủ',
    shortGoal: 'Quản lý danh sách đối thủ, kích hoạt crawl tự động và gắn cờ Store công ty để so giá.',
    steps: [
      {
        selector: '[data-tour="stores-quickcrawl"]',
        title: '1. Dán URL đối thủ để thêm & Crawl ngay',
        what: 'Nhập bất kỳ tên miền website đối thủ nào để hệ thống tự kiểm tra nền tảng (Shopify/Woo/Web), tạo Store và xếp lịch kéo toàn bộ sản phẩm.',
        logic: 'Tự động thu thập giá bán, giá gốc, biến thể, ảnh, ngày đăng (published_at) và quét danh sách Best Sellers / Trending nếu shop có công khai.',
        decision: 'Mỗi khi thấy 1 shop đối thủ chạy quảng cáo mạnh trên Facebook/TikTok, dán domain vào đây để theo dõi toàn bộ catalog của họ tự động.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="stores-list"]',
        title: '2. Đánh dấu "Store công ty" & Lưu trữ store cũ',
        what: 'Danh sách toàn bộ đối thủ trong Workspace kèm số sản phẩm, thời gian crawl gần nhất và nút hành động.',
        logic: 'Store gắn cờ "Công ty" sẽ trở thành mốc chuẩn (baseline) để Tổng quan & file Excel tự tính % đối thủ đang bán đắt/rẻ hơn mình. Store bấm "Lưu trữ" sẽ bị ẩn khỏi số liệu chính nhưng không mất dữ liệu cũ.',
        decision: 'Hãy đánh dấu store của chính công ty (nếu có) và bấm "Lưu trữ" với các store không còn liên quan để giữ bảng số liệu luôn sạch.',
        side: 'top',
      },
    ],
  },

  ads: {
    tabId: 'ads',
    label: 'Quảng cáo (Ads)',
    shortGoal: 'Đọc độ bền quảng cáo & sóng nhân bản đa shop để xác nhận đối thủ đang vít tiền thật.',
    steps: [
      {
        selector: '[data-tour="ads-velocity"]',
        title: '1. Cụm Tốc độ nhân bản Ads (Ad Velocity)',
        what: 'Tự động gom các mẫu quảng cáo cùng sản phẩm/thông điệp thành từng cụm và phân hạng sức nóng.',
        logic: 'Chỉ tính các mẫu đang hoạt động (observed_active): "Sóng đa shop cùng vít" (≥2 nhà quảng cáo cùng chạy), "Đang nhân bản Ads nóng" (≥3 mẫu hoặc có mẫu ≥14 ngày đang nhân bản thêm), "Ads sống bền ≥14 ngày" (mẫu lỗ thường bị tắt trong 3–5 ngày).',
        decision: 'Ưu tiên cụm "Sóng đa shop" hoặc "Ads sống bền ≥14 ngày" — đây là bằng chứng rõ ràng nhất đối thủ đang có ROAS dương.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="ads-filters"]',
        title: '2. Lọc nền tảng & Đẩy thẳng sang Thử nghiệm',
        what: 'Lọc theo Meta / TikTok / Google, tìm theo hook 3 giây hoặc nội dung copy, và xem sản phẩm đã tự động liên kết.',
        logic: 'Hệ thống tự khớp Landing URL của quảng cáo với sản phẩm & store trong Kho để bạn xem giá bán song song với mẫu creative.',
        decision: 'Phân tích Hook 3s + góc đánh (Angle) của các mẫu chạy >14 ngày, sau đó bấm tạo Thử nghiệm Ads ngay từ mẫu quảng cáo đó.',
        side: 'bottom',
      },
    ],
  },

  'profit-calc': {
    tabId: 'profit-calc',
    label: 'Tính lợi nhuận',
    shortGoal: 'Biết chính xác mức CPA hòa vốn, ROAS tối thiểu và kiểm tra độ bền biên lợi nhuận trước khi đốt tiền Ads.',
    steps: [
      {
        selector: '[data-tour="profit-inputs"]',
        title: '1. Nhập 4 con số cơ bản cho 1 đơn hàng',
        what: 'Nhập Giá bán, Giá vốn xưởng (COGS), Phí ship chiều đi và CPA dự kiến (tùy chọn).',
        logic: 'Hệ thống tính theo đơn vị tiền tệ nhỏ nhất (cents), giữ nguyên phí cổng thanh toán & COGS/ship chiều đi không hoàn khi có refund (đúng chính sách Stripe/Shopify Payments) và xử lý chuẩn cả thuế VAT gồm trong giá (UK/EU/AU) lẫn thuế cộng thêm lúc checkout (US/CA).',
        decision: 'Nếu chưa có báo giá xưởng chính thức, bấm nút ước tính nhanh (POD 35% / Dropship 30%) để kiểm tra sơ bộ, sau đó thay bằng báo giá thật trước khi chốt chạy.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="profit-verdict"]',
        title: '2. Đọc 4 chỉ số ra quyết định sống còn',
        what: 'Hiển thị Tiền dư trước Ads (= CPA hòa vốn), ROAS hòa vốn (Checkout & Net trừ VAT/hoàn), CPA mục tiêu và Tiền lời sau Ads.',
        logic: 'CPA hòa vốn là ngân sách quảng cáo tối đa cho 1 đơn — vượt quá mức này là chắc chắn lỗ. ROAS Checkout dùng để so với Meta Ads Manager; ROAS Net dùng để so với TrueProfit/Google Ads (đã trừ VAT/hoàn).',
        decision: 'Trên thị trường US/UK/AU, nếu CPA hòa vốn < $15–$20 thì cực khó chạy Ads 1 sản phẩm lẻ → cần tăng giá bán, làm combo/bundle tăng AOV, hoặc tìm mẫu khác.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="profit-scenarios"]',
        title: '3. Kiểm tra độ bền 3 kịch bản (Thận trọng · Cơ sở · Tích cực)',
        what: 'Tự động thử sức chịu đựng của sản phẩm khi chi phí xấu đi (+15% COGS, +25% ship, +3% hoàn) mà KHÔNG tự tăng ảo giá bán.',
        logic: 'Giúp tránh bẫy "trên giấy thì lời, chạy thật thì lỗ" do biến động cước vận chuyển mùa cao điểm hoặc tỷ lệ hoàn tăng.',
        decision: 'Kèo an toàn để scale là kèo vẫn còn dư CPA hòa vốn thoải mái ngay cả ở Kịch bản Thận trọng.',
        side: 'top',
      },
    ],
  },

  opportunity: {
    tabId: 'opportunity',
    label: 'Chấm điểm kèo',
    shortGoal: 'Đánh giá khách quan 6 tiêu chí, loại sớm kèo rủi ro bản quyền/chính sách trước khi lên camp.',
    steps: [
      {
        selector: '[data-tour="opportunity-criteria"]',
        title: '1. Chấm đủ 6/6 tiêu chí (thang 0–5)',
        what: 'Đánh giá toàn diện: Nhu cầu (20%), Biên lợi nhuận (25%), Nguồn hàng (20%), Khác biệt (15%), Creative (10%), An toàn/Rủi ro (10%).',
        logic: 'Hệ thống bắt buộc đủ 6/6 tiêu chí mới xuất điểm tổng (tuyệt đối không biến ô bỏ trống thành 0 gây sai lệch). Có thể bấm "Gợi ý nhanh từ dữ liệu crawl" để lấy điểm tham khảo ban đầu.',
        decision: 'Chấm trung thực phần Rủi ro (bản quyền thương hiệu, hàng dễ vỡ, dễ vi phạm chính sách Meta/TikTok) và Biên lợi nhuận dựa theo tab Tính lời.',
        side: 'right',
      },
      {
        selector: '[data-tour="opportunity-verdict"]',
        title: '2. Ngưỡng chốt kèo & Cờ chặn Rủi ro cao (High Risk)',
        what: 'Tự động ra khuyến nghị dựa trên tổng điểm và mức độ an toàn.',
        logic: '≥ 4.0: Nên làm / Test ngay · 3.2–3.99: Cân nhắc test ngân sách nhỏ · < 3.2: Nên bỏ qua. Đặc biệt: nếu điểm An toàn/Rủi ro ≤ 2.0, hệ thống bật cờ đỏ "Cảnh báo rủi ro cao" và tự đẩy xuống cuối bảng xếp hạng bất chấp tổng điểm cao.',
        decision: 'Chỉ đưa sang Thử nghiệm Ads những kèo đạt ≥ 3.2 và KHÔNG dính cờ đỏ rủi ro cao.',
        side: 'left',
      },
    ],
  },

  experiments: {
    tabId: 'experiments',
    label: 'Thử nghiệm Ads',
    shortGoal: 'Theo dõi kết quả test camp có kỷ luật: biết chính xác khi nào phải Kill, khi nào giữ theo dõi và khi nào đủ chuẩn Scale.',
    steps: [
      {
        selector: '[data-tour="experiments-portfolio"]',
        title: '1. Tổng quan danh mục Thử nghiệm',
        what: 'Thống kê số camp đang chạy, số camp đang Scale, tổng chi tiêu, doanh thu và Blended ROAS.',
        logic: 'Blended ROAS tự lọc theo tiền tệ chủ đạo của Workspace để không bao giờ cộng gộp USD với VND. Thay đổi trạng thái Thử nghiệm sẽ tự đồng bộ sang giai đoạn của sản phẩm trong Kho.',
        decision: 'Dùng màn này để kiểm soát tổng ngân sách test của team không vượt trần kế hoạch.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="experiments-list"]',
        title: '2. Quy tắc Kill / Giữ theo dõi / Scale chuẩn thống kê',
        what: 'Đánh giá tự động từng chiến dịch dựa trên CPA mục tiêu, ROAS mục tiêu, Stop-loss CPA và số đơn hàng.',
        logic: 'Ưu tiên số đơn & doanh thu xác thực từ Shopify khi có (chống ảo giác attribution của Pixel). Luật hệ thống: chi ≥ 2× CPA mục tiêu mà 0 đơn → Kill; < 3 đơn → Chưa đủ mẫu (không chốt Scale sớm); 3–9 đơn đạt chuẩn → Tín hiệu sớm tốt (theo dõi thêm); ≥ 10 đơn đạt chuẩn → Đủ chuẩn Scale.',
        decision: 'Tuân thủ kỷ luật: chạm 2× CPA mục tiêu không có đơn hoặc vượt Stop-loss CPA thì tắt ngay; đủ ≥ 10 đơn đạt cả CPA & ROAS mới tăng ngân sách +15–20% mỗi 48h.',
        side: 'top',
      },
    ],
  },

  reports: {
    tabId: 'reports',
    label: 'Báo cáo Excel & Nhập/Xuất',
    shortGoal: 'Xuất file Excel công thức động khớp 100% Dashboard để họp team, hoặc nhập thêm dữ liệu từ tool ngoài.',
    steps: [
      {
        selector: '[data-tour="reports-export"]',
        title: '1. Xuất Excel phân tích công thức động (6 sheet)',
        what: 'Tải file .xlsx gồm Tổng quan store, So sánh theo nhóm SP, Danh sách SP, Biến thể, Lịch sử giá và Nguồn dữ liệu.',
        logic: 'Mọi ô trung bình/min/max/so sánh đều là công thức Excel thật (đã kiểm chứng bằng HyperFormula), tự loại phụ kiện add-on & store lưu trữ khớp Dashboard và không so sánh chéo khác tiền tệ.',
        decision: 'Dùng file này để gửi báo cáo tuần cho quản lý hoặc lọc pivot sâu trên Excel/Google Sheets.',
        side: 'bottom',
      },
      {
        selector: '[data-tour="reports-import"]',
        title: '2. Nhập CSV từ công cụ bên ngoài',
        what: 'Import dữ liệu sản phẩm, thứ hạng BSR/rank hoặc quảng cáo từ Keepa, Kalodata, Minea, PipiAds, Shopify CSV.',
        logic: 'Hỗ trợ xem trước dữ liệu trước khi lưu và tự chuẩn hóa cột theo từng preset công cụ.',
        decision: 'Dùng khi cần ghép thêm dữ liệu Amazon BSR / TikTok Shop vào cùng 1 Workspace để phân tích chung.',
        side: 'bottom',
      },
    ],
  },
};

/**
 * Builds Driver.js steps for the requested tab, skipping anchors that aren't currently mounted
 * (e.g. an empty workspace without signals table) so the tour always runs smoothly.
 */
export function buildDriverStepsForTab(tabId: string): DriveStep[] {
  const key = (tabId in SCREEN_GUIDES ? tabId : 'overview') as GuideTabId;
  const config = SCREEN_GUIDES[key];
  const steps: DriveStep[] = [];

  for (const s of config.steps) {
    if (s.selector && typeof document !== 'undefined') {
      const el = document.querySelector(s.selector);
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
    }
    steps.push({
      element: s.selector,
      popover: {
        title: escapeHtml(s.title),
        description: formatStepHtml(s),
        side: s.side || 'bottom',
        align: 'start',
      },
    });
  }

  // Fallback intro card if a screen is completely empty (e.g. brand-new workspace on a sub-tab)
  if (steps.length === 0) {
    steps.push({
      popover: {
        title: escapeHtml(`Hướng dẫn nhanh · ${config.label}`),
        description: formatStepHtml({
          title: config.label,
          what: config.shortGoal,
          logic: 'Màn hình này hiện chưa có dữ liệu nên một số bảng/biểu đồ chưa hiển thị.',
          decision: 'Hãy quay về Tổng quan → bấm "+ Săn ngách" hoặc dán URL store đối thủ để hệ thống thu thập dữ liệu trước.',
        }),
      },
    });
  }

  return steps;
}

export interface DecisionRuleCard {
  id: string;
  badge: string;
  badgeTone: 'coral' | 'emerald' | 'amber' | 'cerulean' | 'rose';
  title: string;
  formula: string;
  rule: string;
}

export const RND_DECISION_CHEATSHEET: DecisionRuleCard[] = [
  {
    id: 'r-tr-matrix',
    badge: 'Radar Ngách',
    badgeTone: 'coral',
    title: 'Phân biệt SP Win vs Trend Creative vs Evergreen',
    formula: 'R = Hạng bán chạy (Best Sellers) · TR = Hạng xu hướng (Trending). Hạng càng nhỏ càng mạnh.',
    rule: 'Win (R thấp + TR thấp) → Tính lời & Test ngay. Trend Creative (TR thấp, R chưa) → Lưu góc creative, theo dõi 3–7 ngày. Evergreen (R thấp lâu năm) → Chỉ vào nếu khác biệt thiết kế hoặc tối ưu giá vốn.',
  },
  {
    id: 'occasions',
    badge: 'Dịp sắp tới',
    badgeTone: 'amber',
    title: 'Lịch chuẩn POD/Dropship quốc tế (10 / 6 / 4 tuần)',
    formula: 'Trước 10 tuần: Nghiên cứu & săn mẫu · Trước 6 tuần: Chốt thiết kế · Trước 4 tuần: Lên Ads.',
    rule: 'Dịp còn 0 SP → bấm "Săn dịp này" ngay tại Tổng quan (mặc định không tạo ngách rác trên Radar). Đừng đợi sát ngày <10 ngày mới chạy vì quá hạn giao hàng quốc tế.',
  },
  {
    id: 'profit-roas',
    badge: 'Tính lợi nhuận',
    badgeTone: 'emerald',
    title: 'CPA hòa vốn & ROAS Checkout vs ROAS Net',
    formula: 'CPA hòa vốn = Doanh thu thuần (sau VAT & hoàn) − (COGS + Ship + Phí cổng không hoàn).',
    rule: 'Vượt CPA hòa vốn là chắc chắn lỗ. Với US/UK/AU, CPA hòa vốn nên ≥ $20–$25 (nếu thấp hơn hãy bán bundle/upsell). Kèo bền là kèo vẫn còn lãi ở Kịch bản Thận trọng.',
  },
  {
    id: 'opportunity-risk',
    badge: 'Chấm điểm kèo',
    badgeTone: 'rose',
    title: 'Ngưỡng điểm 6 tiêu chí & Cờ chặn Rủi ro (High Risk)',
    formula: '≥ 4.0: Test ngay · 3.2–3.99: Test nhỏ · < 3.2: Bỏ qua · Risk ≤ 2.0 → Bật cờ đỏ High Risk.',
    rule: 'Sản phẩm vi phạm bản quyền IP hoặc rủi ro khóa tài khoản Ads (Risk ≤ 2.0) bị chặn ưu tiên bất chấp tổng điểm cao — tuyệt đối không bỏ qua cảnh báo đỏ.',
  },
  {
    id: 'experiment-scale',
    badge: 'Thử nghiệm Ads',
    badgeTone: 'cerulean',
    title: 'Kỷ luật Kill / Theo dõi / Scale theo số đơn',
    formula: '0 đơn khi chi ≥ 2× CPA mục tiêu → Kill · <3 đơn → Chưa đủ mẫu · 3–9 đơn → Tín hiệu sớm · ≥10 đơn → Scale.',
    rule: 'Không Scale theo 1–2 đơn đầu tiên. Luôn ưu tiên đối chiếu đơn xác thực từ Shopify khi có. Khi đủ ≥10 đơn đạt CPA & ROAS, tăng ngân sách từ từ +15–20% mỗi 48h.',
  },
  {
    id: 'ad-velocity',
    badge: 'Quảng cáo Ads',
    badgeTone: 'coral',
    title: 'Đọc độ bền Ads & Sóng đa shop',
    formula: 'Chỉ tính ads đang chạy (observed_active). Mẫu chạy ≥14 ngày = dấu hiệu có lãi ổn định.',
    rule: 'Ưu tiên cụm "Sóng đa shop cùng vít" và "Ads sống bền ≥14 ngày". Học Hook 3 giây và Angle bán hàng của đối thủ rồi cải tiến chứ không copy nguyên bản.',
  },
];
