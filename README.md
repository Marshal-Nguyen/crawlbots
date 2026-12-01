# COMMERCE RESEARCH HUB (CRH)

> **Trạng thái đã xác minh ngày 13/11/2026:** PostgreSQL + Redis, đăng nhập và phân quyền theo workspace (admin/researcher/viewer), khởi tạo không có dữ liệu demo. Stack Docker production (Caddy HTTPS, dashboard, worker, migrate) đã chạy và nghiệm thu cục bộ. Kết nối Shopify, Meta, TikTok, Google **chưa được nghiệm thu với tài khoản thật**. Chi tiết: [báo cáo kỹ thuật](docs/CRH_Audit_Implementation_Report.md).

> **Hệ thống Nghiên cứu Thị trường & Đối thủ E-commerce Đa Quốc gia (US, UK, AU, EU)**  
> Dành cho đội ngũ kỹ sư và team nghiên cứu nội bộ doanh nghiệp.

---

## 1. Giới thiệu & Cấu trúc Monorepo

Hệ thống được thiết kế theo kiến trúc **Monorepo TypeScript** hiện đại quản lý bằng `pnpm`, tương thích hoàn toàn với macOS Apple Silicon (M-series) và Linux:

```
├── apps/
│   ├── dashboard/       # Ứng dụng Next.js 15 App Router (UI chuyên nghiệp, API RESTful, SSR)
│   ├── extension/       # Chrome Extension Manifest V3 (activeTab, preview/edit, duplicate check)
│   └── worker/          # Background Collection Worker (Rate limit, Circuit breaker, retry/backoff)
├── packages/
│   ├── shared/          # Types, Enums, Zod validation schemas, Trọng số & Checklists chuyên ngành
│   ├── db/              # Drizzle ORM schema, Singleton Repository & Bộ dữ liệu mẫu phong phú
│   ├── extraction/      # Extractor JSON-LD, OpenGraph, nhận diện Shopify & phát hiện chặn bot
│   ├── analysis/        # Engine Điểm cơ hội (0-5), Unit Economics 3 kịch bản, Product grouping
│   └── connectors/      # Ma trận năng lực 8 connectors, CSV formula injection sanitizer, URL generators
├── fixtures/            # HTML mẫu trang Shopify, Cloudflare challenge để kiểm thử
├── infra/               # Dockerfile cho Dashboard & Worker
├── tests/               # Test suites tự động (Unit, Domain, Security, Detection)
├── docker-compose.yml   # Khởi chạy PostgreSQL 16 & Redis 7
└── vitest.config.ts     # Cấu hình kiểm thử
```

---

## 2. Hướng dẫn Chạy Local & Cài đặt

### Yêu cầu môi trường
- **Node.js**: >=22.13 (đã kiểm thử v26.8.1)
- **pnpm**: v10+ (Đã cấu hình tự động cho pnpm v12)
- **Docker & Docker Compose** (Tùy chọn khi chạy PostgreSQL/Redis)

### Bước 1: Cài đặt Dependencies & Build
```bash
# Clone và chuyển vào thư mục dự án
cd /Users/teamscs/Projects/crawlBot

# Cài đặt toàn bộ dependencies của Monorepo
pnpm install

# Build tất cả các packages, dashboard và Chrome Extension
pnpm -r run build
```

### Bước 2: Chạy PostgreSQL/Redis thử nghiệm và Dashboard
Dashboard và worker luôn cần PostgreSQL (`DATABASE_URL`); không còn chế độ chạy chỉ trong RAM.
```bash
export CRH_TEST_DB_PASSWORD=$(openssl rand -hex 16)
docker compose -f infra/compose.acceptance.yml -p crh-dev up -d
export DATABASE_URL=postgres://crh_test:$CRH_TEST_DB_PASSWORD@127.0.0.1:55432/crh_acceptance
export REDIS_URL=redis://127.0.0.1:56379 APP_BASE_URL=http://localhost:3333
pnpm db:migrate
CRH_BOOTSTRAP_EMAIL=you@example.com CRH_BOOTSTRAP_NAME=Admin CRH_BOOTSTRAP_PASSWORD='mật-khẩu-tối-thiểu-12-ký-tự' pnpm db:bootstrap
pnpm dev            # http://localhost:3333
```

### Bước 3: Chạy Worker thu thập
Cùng các biến môi trường ở trên, trong terminal khác. Collector mặc định tắt; chỉ bật cho tên miền đã xác minh được phép thu thập:
```bash
CRH_COLLECTION_ENABLED=true CRH_ALLOWED_COLLECTION_HOSTS=ten-mien-duoc-phep.example pnpm dev:worker
```

### Bước 4: Chạy bộ kiểm thử tự động
```bash
pnpm test
```

### Bước 5: Cài đặt Chrome Extension (Manifest V3)
1. `pnpm --filter @crh/extension build`.
2. Chrome → `chrome://extensions/` → bật Developer mode → **Load unpacked** → chọn `apps/extension/dist`.
3. Sao chép **ID** của extension, thêm vào `ALLOWED_EXTENSION_IDS` (phân tách bằng dấu phẩy) trong cấu hình server rồi khởi động lại dashboard.
4. Trên dashboard, tạo token extension; trong popup nhập địa chỉ server (HTTPS, hoặc localhost khi chạy local) và token. Chrome sẽ hỏi quyền truy cập đúng địa chỉ đó.

---

## 3. Tài khoản quản trị

Hệ thống không có tài khoản mẫu. Tài khoản admin đầu tiên được tạo bằng lệnh bootstrap (mục 2 hoặc mục 6); mật khẩu không được ghi ra log. Admin thêm thành viên và vai trò theo từng workspace trong mục quản lý truy cập:

| Vai trò | Quyền |
|---|---|
| Admin | Toàn quyền workspace, quản lý thành viên, kết nối nguồn dữ liệu |
| Researcher | Tạo/sửa store, sản phẩm, ad, job thu thập, chấm điểm, thử nghiệm |
| Viewer | Chỉ xem và xuất báo cáo |

---

## 4. Các luồng giao diện và domain logic (trạng thái nghiệm thu ở báo cáo audit)

### 4.1. Dashboard Điều hành & Giao diện Chuyên nghiệp
- **KPI Metrics**: Thống kê số lượng store đối thủ, sản phẩm quan sát, ad creatives, và thử nghiệm đang chạy.
- **Vòng đời nghiên cứu 5 giai đoạn**: `Khám phá` → `Nghiên cứu` → `Nguồn hàng` → `Đề xuất` → `Thử nghiệm` → `Scale / Dừng / Từ chối`.
- **Đánh dấu dữ liệu mẫu (Watermark)**: Luôn hiển thị nhãn `DỮ LIỆU DEMO` trên giao diện theo đúng đặc tả Mục 9.

### 4.2. Quản lý Store & Nhận diện Shopify Độc lập
- Nhận diện kỹ thuật: Kiểm tra `window.Shopify`, `cdn.shopify.com`, `cart.js`, biểu mẫu `/cart/add`.
- Phân loại độ tin cậy: `confirmed` (≥80%), `probable` (≥25%), `not_shopify`, `unknown`.
- Workflow mở nhanh trang tìm kiếm chính thức: Meta Ad Library, TikTok Creative Center, Google Ads Transparency Center.

### 4.3. Product Intelligence & Snapshots
- Quản lý sản phẩm, giá bán quan sát, giá gốc niêm yết, % giảm giá, đánh giá sao & review count.
- Theo dõi các biến thể (variants), chính sách giao hàng và đổi trả có nguồn.
- Thanh đo lường mức độ đầy đủ dữ liệu (Completeness score 0-100%).

### 4.4. Ad Intelligence & Phân tích Creative
- Phân loại cấu trúc: Hook 3s đầu, vấn đề nêu ra (Pain Point), lợi ích cốt lõi (Benefit), bằng chứng xã hội / khoa học (Proof Mechanism), CTA, đường dẫn trang đích.
- Lưu trữ URL dẫn chứng chính thức từ Meta Ad Library và TikTok Top Ads.

### 4.5. Điểm Cơ hội Sản phẩm (Opportunity Scorecard)
- **Công thức chuẩn hóa 6 tiêu chí (Tổng trọng số 100%)**:
  - Nhu cầu thị trường (Demand): 20%
  - Biên lợi nhuận gộp (Margin): 25%
  - Nguồn hàng & Giao vận (Sourcing): 20%
  - Sự khác biệt & Rào cản (Differentiation): 15%
  - Tiềm năng Ad Creative (Creative): 10%
  - Mức độ rủi ro thấp (Low Risk): 10%
- **Cơ chế chống làm sai lệch dữ liệu**: Nếu thiếu tiêu chí, trạng thái hiển thị `INCOMPLETE` cùng % độ bao phủ; tuyệt đối không tự biến `null` thành `0` hay số bịa đặt.
- **Checklist chuyên ngành**: Đồ gia dụng (Home), Thời trang (Fashion), Mỹ phẩm (Cosmetics), Điện tử (Electronics), Thực phẩm (Food).

### 4.6. Công cụ Lợi nhuận & Unit Economics (3 Kịch bản)
- Mô phỏng đồng thời 3 kịch bản: **Thận trọng** (+15% COGS, +25% ship, tăng tỷ lệ hoàn trả), **Cơ sở**, **Tích cực** (-10% COGS).
- Tính toán đầy đủ chi phí: Doanh thu ròng, Chi phí biến đổi, Pre-ad contribution, Ngưỡng hòa vốn CPA tối đa (Break-even CPA), CPA mục tiêu, Break-even ROAS và Target ROAS.
- Cảnh báo tự động nếu Pre-ad contribution âm hoặc bằng 0 (Không thể chạy ads có lãi).

### 4.7. Thử nghiệm Giả thuyết (Experiments) & Đối soát Song song
- Quản lý giả thuyết kiểm chứng (Hypothesis), ngân sách tối đa, CPA & ROAS mục tiêu vs thực tế, bài học rút ra.
- Hiển thị số liệu Shopify Admin Store song song với Meta/TikTok Ads, có chú thích chống cộng trùng và không suy diễn attribution giống nhau.

### 4.8. Crawl dữ liệu đối thủ

**Nhân viên phân tích dùng như thế nào**
- *Theo dõi cả store đối thủ (Shopify):* mục **Đối thủ & Store** → thẻ store → **Crawl sản phẩm**. Hệ thống lấy toàn bộ catalog công khai (tên, giá bán, giá gốc, biến thể, ảnh, thương hiệu, loại sản phẩm), gắn vào store đó và lưu lịch sử giá. Các store được phép tự crawl lại theo chu kỳ (`CRH_AUTO_RECRAWL_HOURS`, mặc định 24 giờ); lịch sử chỉ thêm bản ghi khi giá hoặc tình trạng còn hàng thay đổi.
- *Một trang sản phẩm bất kỳ nền tảng:* mục **Đối thủ → Lịch sử crawl** → "Một trang sản phẩm" → dán URL. Đọc dữ liệu có cấu trúc (JSON-LD, OpenGraph, microdata); với Shopify lấy thêm giá gốc và biến thể.
- *Cập nhật giá một sản phẩm:* mở chi tiết sản phẩm → **Crawl lại giá từ trang**.
- Kết quả và lý do dừng (nếu có) hiển thị bằng tiếng Việt ở lịch sử crawl; dữ liệu crawl gắn nhãn "Quan sát từ nguồn công khai", tách khỏi dữ liệu nhập tay.
- *Phân tích nhiều store:* **Phân tích & báo cáo → Báo cáo & Excel → Tải file phân tích (.xlsx)**. File gồm Tổng quan store, Theo nhóm sản phẩm, Sản phẩm, Biến thể, Lịch sử giá và Nguồn dữ liệu. Bảng dữ liệu có bộ lọc; số tổng hợp là công thức (COUNTIFS/SUMIFS/MINIFS/MAXIFS) trỏ về bảng gốc. Mở bằng Excel, hoặc tải lên Google Drive rồi mở bằng Google Sheets. Kiểm tra file xuất bằng `tests/scripts/verify-analysis-export.mjs`.

**Quản trị viên cần làm**
1. Bật `CRH_COLLECTION_ENABLED=true` trong `.env.production`, chạy lại `docker compose ... up -d`.
2. Thêm tên miền được phép ở **Đối thủ → Lịch sử crawl → Tên miền được phép crawl** (cần tài khoản quản trị hệ thống) (hoặc `CRH_ALLOWED_COLLECTION_HOSTS`). Ghi chính xác tên miền store đang dùng (`store.com` khác `www.store.com`). Chỉ thêm tên miền công ty đã xác nhận được phép thu thập.

**Giới hạn đã biết**
- Crawl toàn store chỉ hỗ trợ Shopify (dữ liệu `/products.json`). Nền tảng khác: crawl từng URL sản phẩm.
- Trang không công bố giá dưới dạng dữ liệu có cấu trúc, hoặc chỉ ghi ký hiệu `$` (không rõ USD/AUD/CAD), sẽ dừng ở trạng thái "thu thập một phần" thay vì đoán tiền tệ.
- Store hiển thị tiền tệ quy đổi theo vị trí máy chủ (Shopify Markets) không crawl được toàn store; crawl từng URL vẫn lấy được giá hiển thị.
- Không vượt CAPTCHA, không giả trình duyệt, không xoay IP. Nguồn trả 429 thì chờ đúng `Retry-After`; bị chặn 2 lần liên tiếp thì tạm ngắt tên miền 30 phút.

### 4.9. Thu thập An toàn, Chống Bot & Bảo vệ SSRF
- **robots.txt**: đọc và tuân thủ theo RFC 9309 (nhóm `CommerceResearchHub` hoặc `*`); robots.txt cho phép không thay thế danh sách tên miền được phép.
- **Giãn cách**: mọi request tới cùng tên miền (robots, trang, JSON) cách nhau tối thiểu `CRH_DOMAIN_GAP_MS` (mặc định 2,5 giây), kể cả khi nhiều job chạy song song.
- **SSRF Prevention**: Tự động từ chối và chặn kết nối tới `localhost`, `127.0.0.1`, `10.x.x.x`, `192.168.x.x`, `169.254.x.x` (AWS Metadata).
- **Phát hiện Chặn Bot**: Nhận diện Cloudflare Turnstile, DataDome, PerimeterX, reCAPTCHA, HTTP 429, HTTP 403; không coi trang HTTP 200 challenge là thành công.
- **Circuit Breaker**: Tự động ngắt hàng đợi tên miền sau 2 lần lỗi liên tiếp, chuyển sang khuyến nghị nhân viên lưu qua Chrome Extension.
- **Chống CSV Formula Injection**: Tự động làm sạch các tiền tố nguy hiểm (`=`, `+`, `-`, `@`) trước khi tạo file CSV.

---

## 5. Ma trận Năng lực Connectors (Capability Matrix)

| Connector | Trạng thái kỹ thuật | Phạm vi hoạt động | Phương án Fallback |
|---|---|---|---|
| **Shopify Store (Công ty)** | `configured` | Toàn cầu, US, GB, AU, EU | Nhập file CSV đơn hàng xuất từ Shopify Admin |
| **Store Đối thủ (Public Web)** | `configured` | Dữ liệu công khai không chặn | Extension activeTab hoặc nhập metadata thủ công |
| **Meta Ad Library** | `requires_configuration` | Cần Meta App Access Token | Tạo URL tìm kiếm trực tiếp và lưu link từ Extension |
| **TikTok Creative Center** | `configured` | Top Ads tại US, GB, AU, EU | Mở trang web trực tiếp và phân tích hook thủ công |
| **TikTok Commercial API** | `pending_approval` | Chờ xét duyệt quyền nghiên cứu | Dùng TikTok Top Ads và nhập CSV |
| **Google Ads Transparency** | `configured` | Toàn cầu theo domain | Tự sinh link bộ lọc theo domain nhà quảng cáo |
| **Google Trends** | `configured` | US, GB, AU, EU, VN (Thang 0-100) | Nhập file CSV tải về từ Google Trends |
| **Universal CSV Importer** | `configured` | Tất cả thị trường | Kênh dữ liệu dự phòng chuẩn, chống CSV Injection |

---

## 6. Triển khai Production & Sao lưu

Yêu cầu máy chủ: Linux có Docker Compose v2.24+, Node >=22.13 (chạy script quản trị), tên miền trỏ DNS về máy chủ, mở cổng 80/443. Caddy tự cấp chứng chỉ HTTPS.

```bash
# 1. Sinh cấu hình và khóa bí mật (chỉ chạy một lần; từ chối ghi đè)
node scripts/init-production.mjs research.congty.com admin@congty.com
#    → .env.production, .crh/bootstrap.env, .crh/backup.key (quyền 600, không in bí mật)

# 2. Build và khởi động: postgres, redis, migrate, dashboard, worker, proxy
docker compose --env-file .env.production up -d --build --wait

# 3. Tạo tài khoản admin đầu tiên. Mật khẩu ngẫu nhiên nằm trong .crh/bootstrap.env:
#    đăng nhập, đổi mật khẩu ở mục Cài đặt → Đổi mật khẩu, rồi xóa file này.
node scripts/bootstrap-production.mjs

# 4. Kiểm tra
curl -fsS https://research.congty.com/api/health/ready
docker compose --env-file .env.production logs -f dashboard worker
```

Cấu hình bổ sung trong `.env.production` (sửa xong chạy lại bước 2):
- `CRH_COLLECTION_ENABLED=true` và `CRH_ALLOWED_COLLECTION_HOSTS` (tên miền chính xác, phân tách bằng dấu phẩy) để bật collector.
- `ALLOWED_EXTENSION_IDS`: ID Chrome Extension của công ty.
- `SHOPIFY_API_KEY`, `SHOPIFY_API_SECRET`, `SHOPIFY_WEBHOOK_SECRET`: từ Shopify app đã được cấp quyền; redirect URL `https://<tên miền>/api/connections/shopify/callback`.

### Sao lưu và khôi phục
Backup PostgreSQL được mã hóa AES-256-GCM bằng `.crh/backup.key`. Lưu bản sao khóa này ở nơi tách biệt máy chủ; mất khóa thì không khôi phục được backup.
```bash
node scripts/backup-production.mjs                     # tạo .crh/backups/postgres-<thời điểm>.crhenc
node scripts/backup-production.mjs restore .crh/backups/<file>.crhenc crh_restore_20261113
```
Restore luôn tạo **database mới riêng** và từ chối file bị sửa đổi. Sau khi đối chiếu dữ liệu, chuyển `DATABASE_URL` sang database đó và chạy lại bước 2. Nên đặt cron chạy backup hằng ngày và chép file `.crhenc` ra ngoài máy chủ.

### Cập nhật phiên bản
`git pull` → `node scripts/backup-production.mjs` → `docker compose --env-file .env.production up -d --build --wait`. Migration chạy tự động trước khi dashboard/worker khởi động; migration không có bước downgrade, nên rollback bằng cách khôi phục backup vào database mới.

---

## 7. Báo cáo Giới hạn & Tuân thủ An toàn
- Hệ thống tôn trọng triệt để điều khoản các nền tảng: **Không sử dụng stealth proxy hay tự động giải CAPTCHA**. Khi gặp trang thử thách, hệ thống đánh dấu trạng thái `blocked` rõ ràng và hướng dẫn nhân viên thao tác qua Chrome Extension.
- Khi chưa cung cấp API key cho LLM (`GEMINI_API_KEY`), hệ thống tự động kích hoạt **Local Rule-based Heuristic Engine**, các phép tính cục bộ không cần LLM; connector và extension vẫn cần nghiệm thu riêng.

