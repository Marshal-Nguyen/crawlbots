# ADR 0001: Chính sách crawl dữ liệu đối thủ

Trạng thái: Đã áp dụng · Ngày: 13/11/2026

## Bối cảnh

Nhân viên phân tích cần giá, giảm giá, biến thể và sản phẩm mới của các store đối thủ (chủ yếu Shopify) để so sánh với store công ty. Shopify và Cloudflare giới hạn tốc độ theo IP (`429 local_rate_limited`) và thường từ chối `/products.json` với bot ẩn danh, trong khi trang HTML và `sitemap.xml` vẫn công khai.

## Quyết định

- Chỉ crawl tên miền admin đã cho phép (danh sách trong giao diện cộng `CRH_ALLOWED_COLLECTION_HOSTS`); API từ chối ngay job cho tên miền khác.
- Tuân thủ robots.txt (RFC 9309); robots.txt cho phép không thay thế danh sách tên miền được phép.
- Tự xưng là bot (`Mozilla/5.0 (compatible; CommerceResearchHub/1.0)`). Không xoay IP, không giả trình duyệt, không vượt CAPTCHA hay trang chống bot.
- Giãn cách mọi request tới cùng tên miền (mặc định 2,5 giây, tuần tự hóa giữa các job song song). Gặp 429 thì chờ đúng `Retry-After` và nhân đôi giãn cách cho tên miền đó (tối đa 30 giây), giảm dần khi ổn định.
- Thứ tự nguồn dữ liệu cho một store Shopify: `/products.json` → nếu bị từ chối thì `sitemap.xml` và crawl từng trang sản phẩm; dữ liệu biến thể và giá gốc lấy từ chính trang HTML (`ShopifyAnalytics.meta`, phần tử compare-at) khi JSON bị giới hạn.
- Tiền tệ chỉ lấy từ nguồn (JSON-LD, meta, `Shopify.currency`, ký hiệu £/€); không đoán `$`. Store hiển thị tiền tệ quy đổi thì không crawl toàn store.
- Lỗi không bao giờ xóa giá cũ; lịch sử giá chỉ thêm dòng khi giá hoặc tình trạng còn hàng thay đổi (crawl lại thủ công một sản phẩm luôn ghi một dòng).

## Hệ quả

- Crawl chậm hơn công cụ né chặn, khoảng 12 trang sản phẩm mỗi phút cho mỗi tên miền. Store 1.000 sản phẩm cần khoảng 1,5 giờ khi phải đi đường sitemap.
- Store dùng chống bot mạnh sẽ dừng ở trạng thái "bị dừng"; khi đó dùng Chrome Extension hoặc nhập CSV.
- Bộ nhận diện trang chống bot phải chính xác: một lần nhận nhầm (ví dụ chuỗi `dd.js` khớp `/cart/add.js` của Shopify) kích hoạt cơ chế tự ngắt và bỏ cả loạt job. Mọi quy tắc nhận diện mới cần test với trang Shopify bình thường.
