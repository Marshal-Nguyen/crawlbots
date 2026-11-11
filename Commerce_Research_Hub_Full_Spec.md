# COMMERCE RESEARCH HUB — ĐẶC TẢ SẢN PHẨM VÀ KẾ HOẠCH TRIỂN KHAI

**Phiên bản:** 1.0 · **Ngày:** 11/11/2026 · **Ngôn ngữ giao diện:** tiếng Việt ưu tiên, hỗ trợ tiếng Anh · **Đối tượng:** AI agent, kỹ sư và team nghiên cứu nội bộ.

> Đây là tài liệu giao việc để xây dựng sản phẩm hoàn chỉnh. Các tính năng phụ thuộc quyền API, nguồn dữ liệu và tài khoản chỉ được coi là hoạt động khi tích hợp thực và xác minh được; không giả lập thành dữ liệu thật, không hứa phạm vi không được nguồn hỗ trợ.

## 0. Chỉ thị trực tiếp cho AI triển khai

Bạn là kỹ sư full-stack chịu trách nhiệm thiết kế, thực hiện, kiểm thử, viết tài liệu và bàn giao ứng dụng production nội bộ. Đọc toàn bộ tài liệu; kiểm tra repository và tài liệu chính thức hiện hành trước khi chọn phiên bản, API, quyền truy cập. Nếu repository đã tồn tại, tôn trọng kiến trúc, dữ liệu, quy ước và thay đổi người dùng; không xóa hay ghi đè ngoài phạm vi. Nếu chưa có, tạo monorepo theo thiết kế. Làm việc qua từng milestone, nhưng **mục tiêu là hoàn thiện toàn bộ phạm vi được định nghĩa**, không dừng sau scaffold hay MVP.

Khi thiếu credential, tài khoản, xét duyệt, nhà cung cấp hoặc điều kiện bên ngoài: xây luồng cấu hình, kiểm thử bằng mock/fixture được đánh dấu, triển khai fallback thủ công thực sự dùng được; đánh dấu connector `requires_configuration`, `pending_approval` hoặc `unsupported`. Không giả mạo kết nối thành công, số liệu, chức năng, test hay tuyên bố đã kiểm thử thực tế. Ghi rõ blocker, thông tin còn thiếu và bước để kích hoạt. Không hỏi các lựa chọn kỹ thuật thông thường nếu có thể tự quyết và ghi lý do. Không tạo hoặc chạy quảng cáo, mua dịch vụ, deploy công khai hay gửi thông báo ra ngoài nếu chưa được giao quyền rõ ràng.

Bàn giao: source đầy đủ, migrations, fixture, kiểm thử, cấu hình mẫu không chứa secret, local Docker Compose, deployment guide, extension build và cài đặt, tài liệu API, nguồn dữ liệu/capability matrix, hướng dẫn vận hành, backup/restore, kết quả kiểm thử thực tế và danh sách hạn chế. Không gắn nhãn production-ready khi chưa đáp ứng mục 22.

## 1. Bối cảnh và mục tiêu

- Công ty nghiên cứu đa ngành; thị trường US, UK, Australia và từng quốc gia châu Âu; tối đa 10 người nội bộ.
- Tìm store, sản phẩm, quảng cáo, landing page và tín hiệu thị trường; so sánh giá/offer/creative; xác minh cơ hội, tính unit economics, tổ chức thử nghiệm và đo kết quả của công ty.
- Chạy trên Mac mini M4 16 GB bằng local setup và deploy để team dùng chung. Dashboard + Chrome extension + API + worker + database là một hệ thống.
- Phân biệt **nghiên cứu đối thủ từ dữ liệu công khai** với **số liệu campaign/đơn hàng thuộc tài khoản công ty**. Không cho rằng ads công khai chứng minh campaign thành công, doanh số, ROAS hay targeting thực tế.
- Có chức năng vận hành trọn vòng đời: khám phá → lưu bằng chứng → làm giàu có quyền → đánh giá → quyết định → chạy thử trên nền tảng được cấp quyền → theo dõi → báo cáo và rút kinh nghiệm.

## 2. Phạm vi chức năng sản phẩm hoàn chỉnh

### 2.1 Workspace, người dùng và phân quyền

- Đăng nhập, đăng xuất, quản lý phiên và thu hồi phiên; triển khai một cơ chế xác thực thực tế phù hợp môi trường, mật khẩu hash an toàn nếu dùng mật khẩu. Invitation chỉ do admin tạo; không gửi email khi chưa cấu hình nhà cung cấp và được cho phép. Hỗ trợ local bootstrap admin an toàn, thay mật khẩu đầu tiên.
- Workspace gồm tên, mục tiêu, ngành, quốc gia ISO 3166-1 alpha-2, trạng thái, tiền tệ báo cáo tùy chọn, người phụ trách và tag. Admin/Researcher/Viewer theo workspace; server kiểm tra quyền trên mọi API/job/file/export. Viewer chỉ đọc; Researcher thao tác nghiên cứu; Admin quản lý thành viên và kết nối. Kiểm tra tránh truy cập chéo workspace kể cả ID bị đoán được.
- Nhật ký các thay đổi quan trọng: người, thời điểm, hành động, đối tượng và before/after đã ẩn secret. Xử lý xung đột cập nhật bằng version hoặc updated_at; export và xóa theo quyền.

### 2.2 Đối thủ, store và discovery

- Tạo/sửa/lưu trữ competitor, brand, domain, kênh xã hội, quốc gia, danh mục, note, owner và tags; một brand có nhiều store và page. Nhập thủ công, CSV, URL từ extension; lưu nguồn và ngày quan sát.
- Discovery từ từ khóa/nguồn/URL/CSV; chỉ chạy connector có quyền và năng lực thực tế; bổ sung workflow mở trang nguồn chính thức cho nhân viên tìm và lưu. Các kết quả là tập quan sát, không phải toàn thị trường.
- Nhận diện Shopify theo evidence và độ tin cậy, trạng thái `confirmed|probable|unknown|not_shopify`; cho user sửa, không khẳng định tuyệt đối theo một dấu hiệu. Không cần xác nhận Shopify để lưu store.
- Theo dõi collection, product URL, landing page; tôn trọng canonical URL nhưng giữ URL gốc và tham số cần thiết. Lưu bảng source/market và trạng thái thu thập, lỗi, thời điểm thành công gần nhất.

### 2.3 Product intelligence

- CRUD sản phẩm; tên, mô tả, danh mục, brand, store, URL, ảnh tham chiếu, variants, market, currency, original price, sale price, offer, shipping/returns và review tóm tắt có nguồn. Không giả định giá = giá cho mọi biến thể, quốc gia hay gồm thuế; lưu giá trị chưa biết là null.
- Snapshot bất biến theo thời gian, trích trường có nguồn, người quan sát, phương thức, version parser, thời gian nguồn (nếu có) và thời gian quan sát. So sánh chỉ khi market/currency/variant/quantity/tax và điều kiện giá tương thích; nếu không, yêu cầu xác nhận, không tính % tự động.
- Quản lý group sản phẩm có thể tương tự dựa trên tiêu đề, thuộc tính, hình ảnh được phép dùng; máy đề xuất mức confidence, người dùng xác nhận/từ chối. Không tự đồng nhất SKU, nhà sản xuất hay chất lượng. Cho merge/unmerge có audit.
- Product list filter theo market, category, price/currency, date, store, user, trạng thái, completeness; chi tiết gồm timeline, ads liên quan, source links, notes, cost, scoring, decision.
- Reviews: chỉ lấy phần công khai và được phép, lưu tối thiểu thông tin cần thiết; không thu thập PII không cần thiết. AI tóm tắt theo bằng chứng và nêu kích thước mẫu, thời điểm; không suy diễn toàn bộ khách hàng.

### 2.4 Ad intelligence và creative

- Tạo bản ghi từ link, nhập tay, extension, connector chính thức đủ quyền hoặc provider được công ty cấp phép; lưu platform, advertiser, external ID nếu có, creative format, copy, CTA, landing URL, country, source URL, phương thức, thời gian và nguồn từng trường.
- Trạng thái quan sát `observed_active`, `observed_inactive`, `not_seen`, `unknown`, `source_unavailable`; chỉ gắn active/inactive khi nguồn thực sự cho biết. Một lần không thấy hoặc lỗi thu thập không đồng nghĩa quảng cáo tắt. Lưu `source_start_at` nếu nguồn cung cấp, `first_seen_at`, `last_seen_at`; khoảng quan sát không phải thời gian chạy liên tục.
- Nhiều ad creative có thể gắn nhiều product và ngược lại; link có confidence và trạng thái confirmed. Không suy ra campaign/ad set nội bộ hay mối liên hệ từ creative giống nhau. Creative grouping chỉ mang tính gợi ý, cho xác nhận.
- Bộ phân loại: hook, vấn đề, lợi ích, proof/claim được trình bày, offer, CTA, format, landing page, ngôn ngữ, audience giả định; có bằng chứng, phương thức, độ tin cậy và người chỉnh sửa. Không tạo nhãn winning, ROAS, spend hay số đơn đối thủ nếu nguồn không công khai; ước tính từ provider phải được đánh dấu và giữ phương pháp nếu có.
- Lưu link/metadata mặc định; chỉ tải/lưu ảnh/video hoặc nguyên văn khi có quyền tương ứng. Không sao chép quảng cáo hay tài sản thương hiệu để phát lại.

### 2.5 Xu hướng, so sánh và cơ hội

- Track keyword + quốc gia + khoảng thời gian + link nguồn, import CSV/API khi được phép; với nguồn tương đối như Google Trends, hiển thị đúng đơn vị, mốc chuẩn và giới hạn, không chuyển thành doanh số hay khối lượng tìm kiếm tuyệt đối.
- Bảng so sánh 2–5 store/sản phẩm: thị trường, giá gốc, currency, biến thể, offer, shipping, review hiển thị, ads đã lưu, evidence, độ mới; không trộn dữ liệu khác điều kiện. Các số lượng mô tả phạm vi đã thu thập, không đại diện toàn thị trường.
- Opportunity score mặc định theo thang 0–5: nhu cầu 20%, biên lợi nhuận 25%, nguồn hàng/giao hàng 20%, khác biệt 15%, khả năng làm creative 10%, rủi ro thấp 10%. `score=sum(score_i/5 * weight_i)` với tổng trọng số 100. Nếu thiếu tiêu chí, hiển thị `incomplete`, checklist và coverage; chỉ tính điểm đầy đủ khi tất cả tiêu chí thiết yếu có bằng chứng, không thay null bằng 0 hay điểm tùy đoán. Người dùng cấu hình trọng số, phiên bản rule, giải thích/evidence; lịch sử điểm không bị ghi đè.
- Checklist tùy ngành: thời trang (size/return), mỹ phẩm (thành phần, claim, nhãn), điện tử (pin/điện/tương thích), đồ gia dụng (kích thước/dễ vỡ), thực phẩm (hạn dùng/vận chuyển). Chỉ là checklist nghiên cứu, không thay thế quyết định chuyên môn hay khẳng định đủ điều kiện bán.

### 2.6 Profit calculator và lựa chọn

- Kịch bản thận trọng/cơ sở/tích cực; input: market, currency, số lượng/đơn, gross product revenue, shipping thu từ khách, discounts, refunds/returns giả định, giá vốn, inbound, fulfillment, outbound, packaging, payment processing, variable platform fee, thuế phù hợp, chi phí biến đổi khác; không trừ trùng thuế/giảm giá. Định nghĩa rõ input gross hay net, thời kỳ và giả định. Tất cả chi phí/doanh thu cùng currency trước phép tính; tỷ giá có nguồn/thời điểm, giữ bản gốc.
- `net_order_revenue = gross_product_revenue + shipping_charged - discounts - expected_refunds - excluded_tax`; `pre_ad_contribution = net_order_revenue - variable_costs`; `break_even_CPA = pre_ad_contribution` và `target_CPA = pre_ad_contribution - target_contribution` trên cùng đơn và định nghĩa attribution; nếu ≤ 0, hiển thị không khả thi ở giả định hiện tại, không tính ROAS bằng 0/âm. `break_even_ROAS = ad_attributed_revenue_basis / break_even_CPA` chỉ khi mẫu số dương, nêu rõ basis đồng nhất với nền tảng ads; không dùng net/gross lẫn lộn. Không bao gồm fixed costs trừ khi nhập riêng; LTV không mặc định.
- Cho nhập kịch bản, ghi nguồn và thời điểm, lưu phiên bản, giải thích công thức. Trạng thái workflow `discovered → researching → sourcing → proposed → testing → continue|pause|reject`; chỉ người được phép đổi, audit lý do.

### 2.7 Kết quả công ty và experiment

- Shopify thuộc công ty: OAuth/quyền được cấp, đồng bộ products/orders/refunds theo scope tối thiểu, xác minh webhook signature, webhook idempotent, backfill và reconciliation; không lưu PII khách không cần thiết. Số tiền và trạng thái được xử lý theo currency, refund, timezone và ngày dữ liệu thực.
- Ads thuộc công ty: module read-only cho tài khoản được kết nối của Meta/TikTok/Google khi tài liệu/quyền cho phép; tài khoản, campaign/ad group/ad, spend, impressions, clicks, conversions và attributed revenue theo provider. Lưu provider, account, currency, timezone, reporting window, attribution setting, ngày đồng bộ. Dashboard hiển thị nền tảng và Shopify song song, không cộng trùng, không giả định attribution giống nhau. Connector chưa được phê duyệt có trạng thái rõ và import CSV thực sự hoạt động.
- Experiment: hypothesis, product, market, landing, creative, ngân sách tối đa, ngưỡng CPA/chi phí theo công ty, thời gian, owner, metrics, quyết định và lý do. Không tự động tạo/sửa/bật/tắt campaign, không suy diễn ý nghĩa thống kê khi chưa đủ mẫu. Cho xuất brief, report và ghi bài học.

### 2.8 AI có thể tắt

- Provider adapter cấu hình bằng secret server-side; dùng structured output/schema validation; có giới hạn chi phí, timeout, retry, version model/prompt, cache có TTL và loại bỏ PII trước khi gửi. User xem dữ liệu nào sẽ gửi; chỉ gửi nội dung cần thiết sau khi chủ động yêu cầu. Không sử dụng dữ liệu công ty cho huấn luyện nếu thỏa thuận provider không cho phép.
- Công dụng: phân loại creative, tóm tắt review, đề xuất nhóm sản phẩm, research brief, câu hỏi cần xác minh. Mỗi output gồm evidence refs, source type, model, thời điểm, uncertainty và human-reviewed state. Dữ liệu web là nội dung không tin cậy: prompt injection không thể thay system policy, gọi tool, tiết lộ secret hay tự thực hiện hành động; đầu ra được escape.
- Không có AI key: mọi luồng lõi và nhập thủ công vẫn hoạt động; UI nêu rõ `not_configured`, không tạo phân tích giả.

### 2.9 Báo cáo và teamwork

- Reports theo workspace/market/ngành: top candidates có evidence/coverage, store/product/ads count trong dữ liệu nội bộ, thay đổi được xác nhận, chi phí dự kiến, experiment và quyết định. Filter, tìm kiếm, pagination, export CSV UTF-8 và định dạng bảng tính nếu triển khai; chống CSV formula injection.
- Comment nội bộ, owner, trạng thái và nhắc việc trong ứng dụng. Không tự gửi email/Slack/notification bên ngoài; khi có cấu hình và user bật mới thực hiện. Export không lộ token, cookie hoặc PII không cần thiết.

## 3. Chrome extension — sản phẩm đầy đủ

### 3.1 Trải nghiệm

- Manifest V3, React/TypeScript, popup hoặc side panel; trạng thái đăng nhập, workspace, môi trường, kết nối. Mặc định local `localhost` trong dev; production chỉ endpoint HTTPS được admin cấu hình và xác thực; hiển thị môi trường rõ ràng.
- User chủ động bấm phân tích tab hiện tại: phân loại product/store/ad/landing/unknown; trích nội dung hiển thị phù hợp, JSON-LD/schema.org và metadata khi có thể; ưu tiên nguồn có cấu trúc rồi DOM, gắn evidence + confidence + parser version. Xem trước, sửa từng trường, chọn market/variant và xác nhận trước khi lưu. Không tự thu thập mọi trang.
- Chọn văn bản bằng context menu hoặc panel; lưu offer, hook, claim, note và source URL. Lưu trang ad bằng URL + nhập tay khi parser không hỗ trợ; không hứa lấy được mọi ads library.
- Kiểm tra duplicate theo workspace + normalized URL + market + variant; trả `existing|candidate|new`, cho mở bản ghi/lưu observation mới. Hiển thị dữ liệu đang có và market, compare phù hợp. Có retry an toàn, idempotency key, thông báo thành công/thất bại; không lưu secret/PII trong log.
- Nếu web/extension không truy cập được: ghi `blocked|unsupported|requires_user_action`; cho user tự mở trang, nhập metadata/URL hoặc CSV; không tự vượt bảo vệ. Nếu tab cần đăng nhập, không trích cookie, session hay hidden/private content; không tự động giải CAPTCHA.
- Chỉ xin quyền tối thiểu: ưu tiên `activeTab` + `scripting` sau thao tác của user; optional host permissions nếu connector cần, giải thích trước khi cấp. Không cấp blanket host access nếu không cần. Phân biệt quyền content script và cross-origin API; cho phép/revoke quyền ở Settings. Service worker MV3 có thể bị ngủ: job cần bền vững lưu server-side, không phụ thuộc bộ nhớ service worker.
- Không gửi toàn bộ DOM, cookie, localStorage, form values hoặc thông tin nhạy cảm; chỉ gửi trường được chọn và source metadata sau xác nhận. Khi user chọn AI, hiển thị dữ liệu rời trình duyệt và provider.
- Hướng dẫn build/load unpacked trên Chrome, cập nhật, tắt/gỡ; kiểm thử Chrome profile local và production; hướng dẫn phân phối nội bộ phù hợp chính sách Chrome/IT; không giả vờ đã publish extension.

## 4. Nguồn dữ liệu và capability matrix

Mỗi connector phải khai báo `source`, `purpose`, `access_method`, `data_types`, `countries`, `history`, `auth`, `approval`, `rate_limit`, `storage_rights`, `last_verified_at`, `documentation_url`, `status`, `fallback`. Độ bao phủ có thể thay đổi; xác minh bằng tài liệu chính thức tại thời điểm code, không dùng catalog giả.

| Nguồn | Phương án | Ranh giới và fallback |
|---|---|---|
| Store công ty Shopify | Shopify Admin API, OAuth và webhook | Chỉ store cấp quyền; scope tối thiểu; kiểm thử dev store. |
| Store đối thủ | User mở trang bằng extension; public page connector khi được phép | Không có quyền Admin đối thủ; sản phẩm công khai không chứng minh tồn kho/doanh số; tùy cấu trúc và market. |
| Meta Ad Library | Link/nhập tay; API theo phạm vi và quyền được tài liệu xác nhận | API không mặc định có ads thương mại toàn cầu; user lưu thủ công/provider có hợp đồng khi phù hợp. |
| TikTok Creative Center | User tìm, lưu link và nội dung được phép | Top Ads là tập được chọn, không đầy đủ thị trường; không mặc định có API bulk. |
| TikTok Commercial Content API | Chỉ sau approval; xác minh quốc gia/endpoint | Phạm vi thay đổi theo endpoint; không giả định US/AU. Fallback nhập tay/provider. |
| Google Ads Transparency Center | Tìm bằng giao diện, lưu link/metadata; import nguồn được phép | Không nhầm Google Ads API tài khoản công ty với API dữ liệu toàn bộ đối thủ. Chỉ bật connector đã xác minh. |
| Google Trends | Link và nhập/import; nguồn lập trình chỉ khi có quyền | Chỉ số tương đối; không tự xem là sales. |
| Provider thương mại | Adapter + hợp đồng + quyền truy cập | Chưa chọn nhà cung cấp; cần đánh giá coverage, chi phí, rights, freshness; không mock thành kết nối thật. |
| Own ads | API nền tảng với OAuth/scopes khi được duyệt | Chỉ tài khoản công ty cho phép; read-only mặc định. |

Nguồn tham khảo chính thức: https://www.facebook.com/ads/library/api/ ; https://developers.tiktok.com/products/commercial-content-api ; https://developers.tiktok.com/docs/en/commercial-content-api-supported-countries ; https://adstransparency.google.com/ ; https://shopify.dev/docs/api/storefront/latest ; https://shopify.dev/docs/apps/build/apis ; https://developer.chrome.com/docs/extensions/develop/concepts/activeTab . Kiểm tra lại thực tế trước khi lập trình.

## 5. Website chặn bot: chiến lược xử lý và fallback

Mục tiêu là **thu thập bền vững trong phạm vi cho phép**, không cam kết vượt mọi hệ thống chống bot. Phân biệt 403, 429, timeout, challenge/CAPTCHA, login_required, unsupported layout, invalid data, terms/robots restriction và source_down; không coi HTTP 200 chứa trang challenge là thành công.

1. Trước khi tự động lấy: kiểm tra điều khoản, chính sách nguồn, quyền truy cập, robots khi áp dụng và khả năng dùng API/partner feed; lưu policy, thời điểm kiểm tra và quyết định của admin. robots.txt không tự cấp quyền hoặc thay thế điều khoản.
2. Ưu tiên API/feed được cấp quyền → trang công khai được phép → extension có user chủ động quan sát → nhập tay/CSV → nhà cung cấp được cấp phép. Không chuyển sang giải pháp khác khi giải pháp đó cũng không được phép.
3. Rate limit theo source/domain/endpoint: mặc định bảo thủ có cấu hình; `429` tôn trọng `Retry-After`; exponential backoff + jitter và giới hạn attempt cho lỗi tạm thời. Timeout, response-size cap, concurrency cap, per-domain queue và circuit breaker. Có kill switch theo connector/domain; không retry vô hạn, không chuyển IP nhằm né chặn.
4. Gặp CAPTCHA, login wall, 403 hoặc challenge: dừng hoặc đưa nguồn vào `blocked/needs_review`; hiển thị lý do, thời gian và link; user có thể tự truy cập website theo điều kiện website cho phép, dùng extension lưu thông tin mình thấy hoặc nhập thủ công. Không thu thập credentials/cookies của user; không dùng stealth, giải CAPTCHA tự động, proxy rotation hay fingerprint spoofing để vượt hạn chế.
5. Chống nội dung thiếu/chậm: giới hạn thời gian, nhận diện challenge và chất lượng dữ liệu; nếu cần JS rendering, chỉ dùng browser trong môi trường cô lập cho nguồn được phép, chặn private network, không dùng phiên đăng nhập người dùng và không vượt biện pháp bảo vệ. Thông báo partial và provenance.
6. Lưu source result, attempt count, status, last successful, last attempted, error category; không ghi đè observation trước bằng null/lỗi. Nếu không chắc, trạng thái `unknown` và gắn ngày dữ liệu cũ. Chỉ thông báo giá thay đổi khi snapshot mới hợp lệ và điều kiện tương đương.
7. Theo dõi source health: success, block/challenge, 429, parser-invalid, latency, data freshness, last verified, backlog; UI cho phép pause/resume, manual retry theo policy. Cảnh báo khi error tăng; bảo vệ ngân sách và tài nguyên.

## 6. Kiến trúc kỹ thuật

Monorepo pnpm + TypeScript: `apps/dashboard` Next.js web/API; `apps/extension` MV3; `apps/worker` Node; `packages/db` Drizzle/PostgreSQL; `packages/shared` types/validation; `packages/connectors` adapters/capabilities; `packages/extraction` parsing; `packages/analysis` scores/matching/unit economics; `packages/ui` dùng chung khi hợp lý; `infra`, `docs`, `fixtures`, `tests`. Chọn phiên bản stable tương thích và pin lockfile; không chạy framework trong browser extension nếu không phù hợp CSP/MV3.

Dashboard/API → PostgreSQL, Redis queue → worker → adapter/API/provider. Object storage tùy chọn, local filesystem chỉ cho dev và không lưu bí mật; production S3-compatible nếu cần. Worker độc lập với serverless timeout. Extension chỉ giao tiếp API qua endpoint cho phép. Không xây microservice không cần thiết; thiết kế modular monolith + worker, có interfaces rõ.

### 6.1 Job contract

`id, workspace_id, source_id, kind, input_ref, market, dedupe_key, state, priority, attempt_count, max_attempts, run_after, lease_expires_at, created_by, timestamps, error_code`.

States `queued|running|partial|succeeded|retry_scheduled|blocked|failed|cancelled`. Claim bằng queue, lease timeout/stalled recovery; idempotency theo job/object/observation; mỗi job atomic hoặc transactional outbox cho việc quan trọng; retry không nhân bản observation hoặc thông báo. Limit số job/domain/workspace, backpressure, cancel an toàn, audit manual retry. Scheduler dùng UTC và múi giờ hiển thị do user chọn; không làm mất lịch khi restart. Tài liệu định nghĩa lưu thời gian quan sát UTC.

### 6.2 Bảo mật network và dữ liệu

- User-supplied URL là đầu vào nguy hiểm: chỉ http/https, chặn userinfo, chặn localhost/private/link-local/metadata IPv4/IPv6 và DNS rebinding; resolve và xác thực tại thời điểm kết nối và mỗi redirect, hạn chế redirect, egress firewall cả browser subresources; không sử dụng credentials nội bộ cho truy cập website. Kiểm thử bằng fixture DNS/redirect. Chặn file/data và protocol không hỗ trợ.
- Session HTTP-only Secure SameSite khi HTTPS; CSRF, CORS allowlist, CSP, kiểm tra role server-side, rate-limit login/API, validation Zod, parameterized queries, output escaping, security headers. Extension dùng auth flow an toàn, không để long-lived token vào page/localStorage; refresh/revoke, chống token lộ qua URL/log. Mã hóa secrets OAuth ở rest bằng key tách biệt, xoay key/revoke; không ghi secrets vào git.
- Bảo vệ XSS trong mô tả HTML và AI output, tránh chạy script ngoại vi hoặc render HTML chưa sanitize. Scan uploads/imports, giới hạn size/MIME, CSV formula injection, object storage private với signed URL ngắn hạn. Backup mã hóa, test restore, retention cấu hình theo nguồn và yêu cầu công ty.
- Audit quyền workspace, admin actions và data export; chỉ lưu thông tin tối thiểu, không nhập cookie/captcha/credentials đối thủ.

## 7. Mô hình dữ liệu và nguồn gốc

Mỗi bảng có UUID, workspace_id khi thuộc workspace, created_at/updated_at, indexes cho workspace/time, FK và cascade/archive rõ ràng; tiền dạng decimal/minor units, không dùng float cho tiền. Danh sách gợi ý:

- `users`, `sessions`, `workspaces`, `workspace_members`, `audit_events`.
- `sources`, `source_capabilities`, `source_connections`, `source_policies`, `collection_jobs`, `job_attempts`.
- `competitors`, `stores`, `store_channels`, `products`, `product_variants`, `product_observations`, `product_groups`, `product_group_members`.
- `ads`, `ad_observations`, `ad_creatives`, `ad_product_links`, `landing_pages`.
- `trend_queries`, `trend_observations`, `research_notes`, `tags`, `tasks`.
- `scorecard_versions`, `score_assessments`, `cost_scenarios`, `experiments`, `experiment_results`.
- `own_connections`, `own_campaigns`, `own_campaign_metrics`, `own_orders_aggregates`, `alerts`, `notifications`, `exports`.

Bảng observation nên có: source_url, canonical_url, observed_at, source_reported_at nullable, market_selected, market_observed nullable, currency, variant, raw_value tối thiểu được phép, normalized_value, evidence_ref, collection_method, parser_version, confidence, review_status. Dữ liệu ước tính, AI và user nhập cần phân biệt rõ. Không dùng raw HTML không giới hạn hoặc lưu lại dữ liệu cá nhân ngoài nhu cầu.

Constraints: unique external IDs theo source/account/workspace; normalized URL + market/variant chỉ dùng dedupe candidate khi không chắc, không ép merge; unique job idempotency; index cho query timeline. Kiểm thử migration up/down hoặc recovery hợp lý và rollback deploy, kèm seed dữ liệu demo gắn nhãn.

## 8. API contract gợi ý

Tất cả endpoint xác thực + kiểm tra workspace; input validation, pagination/cursor, stable error format `{code,message,requestId,details?}`. Định nghĩa OpenAPI hoặc tương đương.

- `POST /api/workspaces`, `GET /api/workspaces/:id`, `GET/POST /api/workspaces/:id/members`.
- `GET/POST /api/competitors`, `/stores`, `/products`, `/ads`; `GET/PATCH /api/products/:id`, `/ads/:id`.
- `POST /api/extractions/preview` với dữ liệu đã user chọn, `POST /api/observations` kèm `Idempotency-Key`; response cho duplicate candidates.
- `POST /api/collection-jobs`, `GET /api/collection-jobs/:id`, `POST /api/collection-jobs/:id/cancel`; kiểm tra policy/source/country trước enqueue.
- `GET /api/products/:id/observations`, `POST /api/product-groups/:id/confirm`, `POST /api/scorecards`, `POST /api/cost-scenarios/calculate`.
- `POST /api/experiments`, `GET /api/reports`, `POST /api/exports`.
- `GET /api/sources/capabilities`, `POST /api/connections/:source/authorize`, `DELETE /api/connections/:id`.
- `POST /api/ai/analyses` chỉ khi user yêu cầu, budget/retention cho phép; không nhận lệnh thực thi từ trang đối thủ.

Mọi mutation có kiểm tra quyền, ghi audit khi cần; endpoint search/sort có giới hạn và indexes; webhook phải verify signature, idempotency và bảo vệ replay.

## 9. UI/UX và chất lượng dữ liệu

Desktop-first, responsive tablet; extension phù hợp cửa sổ hẹp. Keyboard accessible, contrast, label, loading/empty/error/partial states và timezone/currency hiển thị. Điều hướng: Dashboard, Research Workspaces, Competitors, Products, Ads, Trends, Compare, Opportunities, Experiments, Own Performance, Reports, Sources & Jobs, Settings.

Trang chi tiết cung cấp evidence link, timestamp, phương thức, người xác nhận, độ đầy đủ và lịch sử thay đổi. Không hiển thị metric ẩn hoặc giả như fact. Mỗi bảng có pagination/filter/search, thông báo nguồn bị chặn, dữ liệu cũ, trường missing, lỗi parser. User có thể sửa, xác nhận, đánh dấu sai và hủy liên kết sản phẩm. Default demo data phải có watermark `DỮ LIỆU DEMO`, tách khỏi môi trường thực.

## 10. Local setup, cấu hình và deploy

- Hỗ trợ Apple Silicon macOS: Node/pnpm versions pin, Docker Compose cho PostgreSQL/Redis, migration/seed, `pnpm dev` cho dashboard và worker, build extension unpacked; resource limits phù hợp 16GB. README lệnh cụ thể, tài khoản bootstrap, ports, reset demo chỉ sau xác nhận, troubleshooting, health checks. Không chứa key thật trong `.env.example`.
- Production: dashboard/API HTTPS, worker process riêng, Postgres managed hoặc self-host có backup, Redis có auth/private network, storage nếu cần; mô tả Docker images, health/readiness/liveness, deploy/migration, domain, DNS, SSL, secrets, least privilege, logs và rollback.
- Cấu hình cần có: `DATABASE_URL`, `REDIS_URL`, `APP_BASE_URL`, session/secret encryption keys, allowed extension origins/IDs, storage, AI và từng provider. Khi thiếu optional key: UI thông báo chưa cấu hình và vẫn hoạt động thủ công. Không bật endpoint demo trên production.
- Backup theo RPO/RTO doanh nghiệp xác định; cấu hình mặc định đề xuất RPO 24h, RTO 4h là mục tiêu cần chứng minh, không cam kết thực tế khi chưa test. Tài liệu restore vào môi trường riêng và lịch tập khôi phục.
- Local và production tách dữ liệu, tài khoản, secret và extension build; không tự dùng dữ liệu production cho dev.

## 11. Kế hoạch kiểm thử có bằng chứng

### Unit và domain
- Test scoring đủ/thiếu field, đổi weights/version, risk cao/thấp; null không biến thành 0. Test cost với USD/GBP/EUR/AUD, số lượng, discount, refund, thuế, CPA = 0 hoặc âm, quy đổi và rounding.
- Test normalize URL, duplicate, candidate vs confirmed, group merge/unmerge, so sánh đúng variant/market/currency.
- Test parser với fixture được phép: JSON-LD, DOM, missing field, đa currency, layout thay đổi, misleading prices, challenge HTTP 200.

### Integration
- PostgreSQL migrations/constraints, tenant isolation/RBAC, transaction/outbox, job dedupe, retry/backoff/429 Retry-After, 403/challenge không retry vô hạn, dead-letter/requeue/cancel, restart/recovery.
- Mock official API responses: OAuth expired/revoked, webhook invalid signature/replay, cursor pagination, API quota, partial response, updated/reconciled orders; mock luôn đánh dấu, không đếm là tích hợp thật.
- SSRF: localhost, private IPv4/v6, metadata, DNS rebinding, redirect vào mạng nội bộ, subresource browser và scheme xấu; test export formula injection, XSS, file limits, secret redaction.

### End-to-end và extension
- Hai user hai workspace: save từ extension → preview → confirm → dashboard → compare → score → export, user khác không được truy cập workspace; duplicate và offline.
- Fixture website công khai có cấu trúc; tab unsupported, 403/429/CAPTCHA, thiếu giá, thay đổi variant, user cancel, permission denied, extension service worker restart và hết phiên; không tự gửi thông tin nhạy cảm.
- Manual flow ad link → evidence → mapping product → report; source unavailable không đánh dấu inactive; quan sát lỗi không xóa giá cũ.
- Chạy browser tests dùng Playwright/Chrome, test extension trong persistent context và ghi điều kiện khả dụng; không tuyên bố đã test nền tảng thực nếu chỉ dùng fixture.

### Vận hành và nghiệm thu
- Chạy lint, typecheck, unit/integration/E2E, build dashboard/worker/extension và kiểm thử local Docker. Ghi lệnh, kết quả, phiên bản và lỗi còn lại.
- Test backup/restore mẫu, disconnect provider, hết quota, scheduler restart, logs không lộ token. Thử với người dùng thật và store/nguồn được phép trước rollout.
- Bài test thật theo source chỉ chạy khi có credential/quyền; kết quả ghi rõ thị trường và ngày, không đánh đồng mock với tích hợp thật.

## 12. Milestones và thứ tự thực hiện

1. **Discovery/source verification:** audit nguồn theo từng quốc gia, dữ liệu, approval và fallback; lập capability matrix và decision log.
2. **Foundation:** monorepo, auth/RBAC, schema, migrations, infra local, logging, CI.
3. **Core research:** workspaces/stores/products/ad manual, observations/evidence, filters, compare và reports.
4. **Extension:** auth, activeTab, preview/edit/save, duplicate, manual ad capture, local/prod build và E2E.
5. **Collection worker:** policy gate, queue, domain budget, scheduler, source health, error/blocked fallback, price timeline và alerts.
6. **Analysis:** opportunity scoring, cost scenarios, grouping có xác nhận, experiment workflow.
7. **Own integrations:** OAuth Shopify, own ads adapters khi đủ quyền, import fallback, reconciliation và attribution.
8. **AI + reporting:** optional provider, bằng chứng, quyền riêng tư, chi phí, reports/export.
9. **Production hardening:** security, backup/restore, observability, CI, deployment, documentation, real-source pilot và training.

Mỗi milestone phải có chức năng thực, tests và docs; không coi phase 1 là sản phẩm hoàn chỉnh. Các connector không có quyền vẫn phải có UI giải thích và fallback sử dụng được. Cuối mỗi milestone ghi phần đã hoàn tất, test thực tế, hạng mục chưa xác minh và quyết định kỹ thuật.

## 13. Định nghĩa hoàn thành toàn sản phẩm

Chỉ đánh dấu hoàn thành khi:

- [ ] Người dùng nội bộ đăng nhập, phân quyền và làm việc riêng trong workspace.
- [ ] Extension hoạt động trên fixture và trang nguồn được phép đã chọn: preview, edit, save, duplicate, fallback khi bị chặn; không đòi quyền quá rộng.
- [ ] Dashboard quản lý competitor/store/product/ads/trends, evidence, history, compare, notes, export và báo cáo.
- [ ] Collection jobs, rate limit, circuit breaker, retry, block/fallback, giám sát và lịch chạy hoạt động; lỗi không xóa dữ liệu cũ.
- [ ] Score, completeness, kịch bản lợi nhuận, decision/experiment có test đúng công thức.
- [ ] Các tích hợp có credentials được test thật; tích hợp chưa được duyệt hiển thị chính xác và có manual/CSV fallback, không hứa dữ liệu ẩn.
- [ ] Dashboard own data phân biệt attribution và currency; AI tùy chọn, nêu bằng chứng và không tự thực hiện hành động.
- [ ] Local chạy trên macOS Apple Silicon và đường dẫn deploy được tài liệu hóa và kiểm tra; backup/restore được diễn tập.
- [ ] Các kiểm thử chính pass, có security review, báo cáo giới hạn và checklist vận hành.

## 14. Output cuối cùng AI phải báo cáo

1. Những chức năng đã triển khai và đường dẫn liên quan.
2. Lệnh chạy local, tài khoản bootstrap an toàn, cách cài extension, cấu hình và chạy test.
3. Những connector hoạt động thực tế, quốc gia/fields đã xác minh, ngày kiểm tra; phần chỉ mock hoặc chưa được phê duyệt.
4. Những gì đã kiểm thử, kết quả cụ thể và những test chưa chạy.
5. Hạn chế về nguồn chặn bot, dữ liệu thiếu, provider, chi phí, secrets và các bước kích hoạt.
6. Hướng dẫn deploy, backup/restore, rollback, monitoring.
7. Không nói đã hoàn thành, đã deploy hay đã kết nối nếu chưa có bằng chứng.
