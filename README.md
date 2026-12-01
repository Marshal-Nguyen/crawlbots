# COMMERCE RESEARCH HUB (CRH)

> **Trạng thái đã xác minh:** PostgreSQL + Redis, đăng nhập và phân quyền theo workspace (`admin` / `researcher` / `viewer`), khởi tạo sạch không có dữ liệu demo. Đã xác minh thực tế (live) các luồng: crawl catalog Shopify & sản phẩm lẻ, **Radar Ngách (R/TR)**, **Săn Ngách Mới** (Serper + fallback Tavily), **AI Phân tích & Thí nghiệm** (Gemini), **Soi Pháp nhân QC** (Google Ads Transparency Center qua Playwright + Gemini Vision), xuất báo cáo Excel công thức động, chia sẻ nhóm qua **Cloudflare Tunnel** (`pnpm tunnel`), và toàn bộ bộ test tự động (`18/18` suites, `172/172` tests PASS). Kết nối OAuth Shopify/Meta/TikTok của tài khoản quảng cáo nội bộ cần cấu hình ứng dụng thực tế riêng. Chi tiết kiến trúc & kiểm định: [báo cáo kỹ thuật](docs/CRH_Audit_Implementation_Report.md).

> **Hệ thống Nghiên cứu Thị trường & Đối thủ E-commerce Đa Quốc gia (US, UK, AU, EU)**  
> Dành cho đội ngũ kỹ sư và team nghiên cứu nội bộ doanh nghiệp.
>
> **Hướng dẫn sử dụng chi tiết cho người dùng & team nghiên cứu:** xem [docs/USER_GUIDE.md](docs/USER_GUIDE.md) (quy trình 5 bước, hướng dẫn từng màn hình, Soi Pháp nhân QC, Tính lợi nhuận, Chấm điểm, Xuất Excel và xử lý lỗi thường gặp).

---

## 1. Giới thiệu & Cấu trúc Monorepo

Hệ thống được thiết kế theo kiến trúc **Monorepo TypeScript** quản lý bằng `pnpm`, tương thích hoàn toàn với macOS Apple Silicon (M-series), Intel và Linux:

```
├── apps/
│   ├── dashboard/       # Ứng dụng Next.js 15 App Router (UI chuyên nghiệp, API RESTful, SSR)
│   ├── extension/       # Chrome Extension Manifest V3 (activeTab, preview/edit, duplicate check)
│   └── worker/          # Background Collection Worker (Rate limit, Circuit breaker, retry/backoff)
├── packages/
│   ├── shared/          # Types, Enums, Zod validation schemas, Trọng số & Checklists chuyên ngành
│   ├── db/              # Drizzle ORM schema, PostgreSQL repositories, migrate & bootstrap CLI
│   ├── extraction/      # Extractor JSON-LD, OpenGraph, nhận diện Shopify & phát hiện chặn bot
│   ├── analysis/        # Engine Điểm cơ hội (0-5), Unit Economics 3 kịch bản, Radar Ngách (R/TR)
│   └── connectors/      # Ma trận năng lực 8 connectors, CSV formula injection sanitizer, URL generators
├── scripts/             # Khởi tạo production, backup/restore mã hóa, Cloudflare Tunnel (start-tunnel.mjs)
├── fixtures/            # HTML mẫu trang Shopify, Cloudflare challenge để kiểm thử
├── infra/               # Dockerfile cho Dashboard & Worker, compose.acceptance.yml (Postgres + Redis)
├── tests/               # Test suites tự động (Unit, Domain, Security, Detection, Advertiser Intel)
├── docker-compose.yml   # Stack production (PostgreSQL 16, Redis 7, Dashboard, Worker, Caddy HTTPS)
└── vitest.config.ts     # Cấu hình kiểm thử
```

---

## 2. Hướng dẫn Cài đặt & Chạy Local trên máy mới

Toàn bộ cấu hình local được lưu bền vững trong file `.crh/dev.env` (đã nằm trong `.gitignore`, **không bao giờ đẩy lên Git**), giúp máy khởi động lại vẫn giữ nguyên mật khẩu database và khóa mã hóa `ENCRYPTION_KEY`.

### Yêu cầu môi trường
- **Node.js**: `>= 22.13` (khuyến nghị Node 22 LTS hoặc mới hơn)
- **pnpm**: `v10+` (nếu chưa có: `corepack enable && corepack prepare pnpm@12.3.4 --activate` hoặc `npm i -g pnpm`)
- **Docker & Docker Compose**: bắt buộc để chạy PostgreSQL 16 và Redis 7 (macOS dùng Docker Desktop hoặc OrbStack)
- **Google Chrome** hoặc **Playwright Chromium**: cần cho các tính năng tự động mở trình duyệt (*Soi Pháp nhân QC — Google Ads Transparency*, tìm quảng cáo công khai, và `CRH_JS_RENDER_FALLBACK=true`)
- **Cloudflared** *(tùy chọn)*: chỉ cần nếu muốn chia sẻ bản local cho team truy cập qua HTTPS miễn phí (`brew install cloudflared` trên macOS)

### Bước 1: Clone repo & cài đặt Dependencies
```bash
git clone https://github.com/Marshal-Nguyen/crawlbots.git
cd crawlbots

# Cài đặt toàn bộ dependencies của Monorepo
pnpm install

# Nếu máy CHƯA cài sẵn Google Chrome (hoặc chạy trên Linux), cài Chromium cho Playwright:
pnpm exec playwright install chromium
```

### Bước 2: Tạo file biến môi trường bền vững `.crh/dev.env` (chỉ làm 1 lần trên máy mới)
Dashboard và Worker luôn cần PostgreSQL (`DATABASE_URL`), Redis (`REDIS_URL`) và khóa mã hóa 64 ký tự hex (`ENCRYPTION_KEY`). Chạy đoạn lệnh sau để tự sinh mật khẩu & khóa ngẫu nhiên và lưu vào `.crh/dev.env`:

```bash
mkdir -p .crh && chmod 700 .crh
DB_PASS=$(openssl rand -hex 16)
ENC_KEY=$(openssl rand -hex 32)

cat > .crh/dev.env <<EOF
NODE_ENV=development
APP_BASE_URL=http://localhost:3333
CRH_TEST_DB_PASSWORD=${DB_PASS}
DATABASE_URL=postgres://crh_test:${DB_PASS}@127.0.0.1:55432/crh_acceptance
REDIS_URL=redis://127.0.0.1:56379
ENCRYPTION_KEY=${ENC_KEY}
CRH_COLLECTION_ENABLED=true
CRH_JS_RENDER_FALLBACK=true
CRH_STORE_CRAWL_MAX_PAGES=8
CRH_STORE_CRAWL_MAX_PRODUCTS=10000
CRH_DOMAIN_GAP_MS=2500
EOF
chmod 600 .crh/dev.env
```

> **Lưu ý quan trọng:** Không xóa hoặc đổi `ENCRYPTION_KEY` và `CRH_TEST_DB_PASSWORD` sau khi đã khởi tạo database, nếu đổi sẽ không kết nối được Postgres hoặc không giải mã được các API key đã lưu trong `Cài đặt & Cắm Tool`. Có thể tham khảo thêm toàn bộ biến tùy chọn trong [.env.example](.env.example).

### Bước 3: Khởi chạy PostgreSQL + Redis, Migrate & Tạo tài khoản Admin (chỉ bootstrap 1 lần)
```bash
# Nạp biến môi trường từ .crh/dev.env
set -a && source .crh/dev.env && set +a

# 1. Khởi chạy PostgreSQL 16 (127.0.0.1:55432) và Redis 7 (127.0.0.1:56379)
docker compose -f infra/compose.acceptance.yml -p crh-dev up -d

# 2. Chạy migration tạo bảng
pnpm db:migrate

# 3. Tạo tài khoản Admin đầu tiên (mật khẩu tối thiểu 12 ký tự, không in ra log)
CRH_BOOTSTRAP_EMAIL=admin@congty.com \
CRH_BOOTSTRAP_NAME="Admin" \
CRH_BOOTSTRAP_PASSWORD='MatKhauManhToiThieu12KyTu!' \
pnpm db:bootstrap
```

### Bước 4: Chạy Dashboard & Background Worker
Mở **2 terminal** tại thư mục `crawlbots`:

**Terminal 1 — Dashboard Web (`http://localhost:3333`):**
```bash
set -a && source .crh/dev.env && set +a
pnpm dev
```

**Terminal 2 — Background Collection Worker (xử lý job crawl catalog & cập nhật giá):**
```bash
set -a && source .crh/dev.env && set +a
pnpm dev:worker
```

> **Khởi động lại sau khi tắt/mở máy:** Chỉ cần bật Docker, rồi chạy lại `docker compose -f infra/compose.acceptance.yml -p crh-dev up -d` và 2 lệnh ở Bước 4 (KHÔNG cần chạy lại `pnpm db:bootstrap`).
>
> **Lưu ý khi build:** Không chạy `pnpm build` / `next build` đè lên thư mục `.next` trong khi `pnpm dev` đang chạy (sẽ làm hỏng cache dev server). Nếu cần kiểm tra production build song song, dùng `CRH_NEXT_DIST_DIR=.next-prod-check pnpm --filter @crh/dashboard build`.

### Bước 5: Cấu hình API Keys tùy chọn (AI, Săn Ngách, Soi Pháp nhân QC)
Hệ thống vẫn chạy đầy đủ tính năng crawl & phân tích cục bộ khi chưa có API key (dùng Local Heuristic Engine). Để mở khóa toàn bộ tính năng tự động, đăng nhập vào Dashboard → mục **Cài đặt & Cắm Tool** và dán key (mã hóa AES-256-GCM trong PostgreSQL, tự động kế thừa cho mọi workspace mới tạo):

| Key | Mục đích | Gói miễn phí / Ghi chú |
|---|---|---|
| `SERPER_API_KEY` | Tự động tìm store Shopify theo từ khóa trong **Săn Ngách Mới** | Serper.dev (2.500 query miễn phí) |
| `TAVILY_API_KEY` | Fallback tự động cho **Săn Ngách Mới** khi Serper hết quota/lỗi | Tavily (1.000 credit/tháng miễn phí) |
| `GEMINI_API_KEY` | **Phân tích AI & Thí nghiệm** + đọc biểu đồ **Soi Pháp nhân QC** | Google AI Studio (free tier; chuỗi fallback `gemini-3.5-flash-lite` → `gemini-flash-lite-latest` → `gemini-3.5-flash`) |

*(Ngoài ra có thể điền các key này vào `.crh/dev.env` nếu muốn dùng chung ở mức biến môi trường server.)*

### Bước 6: Chia sẻ cho Team qua Cloudflare Tunnel (Miễn phí, HTTPS, không cần thuê VPS)
Khi máy local đang chạy Dashboard ở cổng `3333`, mở **Terminal 3**:

```bash
# Cài cloudflared (chỉ 1 lần; trên macOS):
brew install cloudflared
# (Linux/Windows xem hướng dẫn cài tại https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)

# Khởi chạy tunnel HTTPS công khai
pnpm tunnel
```

- Lệnh `pnpm tunnel` (chạy `scripts/start-tunnel.mjs`) sẽ in ra link dạng `https://<random-subdomain>.trycloudflare.com` và tự động ghi origin vào `.crh/tunnel-origin` để cơ chế chống CSRF chấp nhận mọi request từ link đó (và tự xóa file khi tắt tunnel).
- **Khuyến nghị bảo mật khi mở cho team:** Đổi mật khẩu admin mạnh hơn trong **Cài đặt → Đổi mật khẩu**, và tạo tài khoản riêng (`researcher` / `viewer`) cho từng thành viên trong **Quản lý truy cập** thay vì dùng chung tài khoản admin.
- Lưu ý: Link Quick Tunnel đổi mỗi khi tắt/bật lại `pnpm tunnel`, và chỉ hoạt động khi máy chủ local đang mở (không sleep).

### Bước 7: Chạy bộ kiểm thử tự động
```bash
pnpm test
```

### Bước 8: Cài đặt Chrome Extension (Manifest V3) *(tùy chọn)*
1. Build extension: `pnpm --filter @crh/extension build`.
2. Mở Chrome → `chrome://extensions/` → bật **Developer mode** → **Load unpacked** → chọn thư mục `apps/extension/dist`.
3. Sao chép **ID** của extension, thêm `ALLOWED_EXTENSION_IDS=<extension-id>` (phân tách bằng dấu phẩy nếu nhiều ID) vào `.crh/dev.env` rồi khởi động lại Dashboard.
4. Trên Dashboard, tạo token extension; trong popup nhập địa chỉ server (`http://localhost:3333` hoặc URL HTTPS) và token. Chrome sẽ hỏi quyền truy cập đúng địa chỉ đó.

---

## 3. Tài khoản quản trị & Phân quyền

Hệ thống không có tài khoản mẫu mặc định. Tài khoản admin đầu tiên được tạo bằng lệnh bootstrap (mục 2 hoặc mục 6); mật khẩu không được ghi ra log. Admin thêm thành viên và phân quyền theo từng workspace trong mục **Cài đặt → Quản lý truy cập**:

| Vai trò | Quyền |
|---|---|
| `admin` | Toàn quyền workspace, quản lý thành viên, kết nối API & nguồn dữ liệu, cấu hình tên miền được phép crawl |
| `researcher` | Tạo/sửa store, sản phẩm, ad, chạy job thu thập, soi pháp nhân QC, chấm điểm cơ hội, thử nghiệm |
| `viewer` | Chỉ xem dữ liệu và xuất báo cáo CSV/Excel |

---

## 4. Các luồng tính năng & Domain Logic

### 4.1. Dashboard Điều hành & Radar Ngách (R/TR)
- **KPI Metrics**: Thống kê số lượng store đối thủ, sản phẩm quan sát, ad creatives, và thử nghiệm đang chạy.
- **Radar Ngách (R/TR)**: Tự động phân loại toàn bộ catalog đã crawl theo nhóm ngách sản phẩm (kèm độ phủ sản phẩm, khoảng giá, biến thể) và tự đồng bộ lại sau khi job crawl hoàn tất.
- **Săn Ngách Mới**: Tìm kiếm store đối thủ Shopify tự động từ từ khóa qua Serper.dev (tự fallback sang Tavily) và đưa thẳng vào hàng đợi theo dõi.
- **Vòng đời nghiên cứu 5 giai đoạn**: `Khám phá` → `Nghiên cứu` → `Nguồn hàng` → `Đề xuất` → `Thử nghiệm` → `Scale / Dừng / Từ chối`.

### 4.2. Quản lý Store & Nhận diện Shopify Độc lập
- Nhận diện kỹ thuật: Kiểm tra `window.Shopify`, `cdn.shopify.com`, `cart.js`, biểu mẫu `/cart/add`.
- Phân loại độ tin cậy: `confirmed` (≥80%), `probable` (≥25%), `not_shopify`, `unknown`.
- Workflow mở nhanh trang tìm kiếm chính thức: Meta Ad Library, TikTok Creative Center, Google Ads Transparency Center.

### 4.3. Product Intelligence & Snapshots
- Quản lý sản phẩm, giá bán quan sát, giá gốc niêm yết, % giảm giá, đánh giá sao & review count.
- Theo dõi các biến thể (variants), chính sách giao hàng và đổi trả có nguồn.
- Thanh đo lường mức độ đầy đủ dữ liệu (Completeness score 0–100%).

### 4.4. Ad Intelligence & Soi Pháp nhân QC (Google Ads Transparency Intel)
- Phân loại cấu trúc creative: Hook 3s đầu, vấn đề nêu ra (Pain Point), lợi ích cốt lõi (Benefit), bằng chứng xã hội / khoa học (Proof Mechanism), CTA, đường dẫn trang đích.
- Lưu trữ URL dẫn chứng chính thức từ Meta Ad Library, TikTok Top Ads và Google Ads Transparency Center.
- **Soi Pháp nhân QC**: Tự động mở Google Ads Transparency Center qua Playwright theo domain hoặc tên pháp nhân, tách rõ số lượng quảng cáo theo định dạng (`IMAGE` / `VIDEO` / `TEXT`) cho cả toàn thời gian và 7 ngày gần nhất, trích xuất biểu đồ phân bổ & nhận định tiếng Việt có dấu qua Gemini Vision.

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
- Cảnh báo tự động nếu Pre-ad contribution âm hoặc bằng 0 (Không thể chạy ads có lãi), và hiển thị minh bạch nguồn chỉ số khi sản phẩm chưa nhập giá vốn (COGS).

### 4.7. Thử nghiệm Giả thuyết (Experiments) & AI Phân tích
- Quản lý giả thuyết kiểm chứng (Hypothesis), ngân sách tối đa, CPA & ROAS mục tiêu vs thực tế, bài học rút ra.
- Đề xuất kế hoạch test từ Gemini AI (kèm schema chuẩn hóa) hoặc Local Heuristic Engine khi chưa gắn `GEMINI_API_KEY`.
- Hiển thị số liệu Shopify Admin Store song song với Meta/TikTok Ads, có chú thích chống cộng trùng và không suy diễn attribution giống nhau.

### 4.8. Crawl dữ liệu đối thủ & Xuất Báo cáo Excel
**Nhân viên phân tích dùng như thế nào**
- *Theo dõi cả store đối thủ (Shopify):* mục **Đối thủ & Store** → thẻ store → **Crawl sản phẩm**. Hệ thống lấy toàn bộ catalog công khai (tên, giá bán, giá gốc, biến thể, ảnh, thương hiệu, loại sản phẩm), gắn vào store đó và lưu lịch sử giá. Các store được phép tự crawl lại theo chu kỳ (`CRH_AUTO_RECRAWL_HOURS`, mặc định 24 giờ); lịch sử chỉ thêm bản ghi khi giá hoặc tình trạng còn hàng thay đổi.
- *Một trang sản phẩm bất kỳ nền tảng:* mục **Đối thủ → Lịch sử crawl** → "Một trang sản phẩm" → dán URL. Đọc dữ liệu có cấu trúc (JSON-LD, OpenGraph, microdata); với Shopify lấy thêm giá gốc và biến thể.
- *Cập nhật giá một sản phẩm:* mở chi tiết sản phẩm → **Crawl lại giá từ trang**.
- Kết quả và lý do dừng (nếu có) hiển thị bằng tiếng Việt ở lịch sử crawl; dữ liệu crawl gắn nhãn "Quan sát từ nguồn công khai", tách khỏi dữ liệu nhập tay.
- *Phân tích nhiều store:* **Phân tích & báo cáo → Báo cáo & Excel → Tải file phân tích (.xlsx)**. File gồm Tổng quan store, Theo nhóm sản phẩm, Sản phẩm, Biến thể, Lịch sử giá và Nguồn dữ liệu. Bảng dữ liệu có bộ lọc; số tổng hợp là công thức (`COUNTIFS`/`SUMIFS`/`MINIFS`/`MAXIFS`) trỏ về bảng gốc. Mở bằng Excel, hoặc tải lên Google Drive rồi mở bằng Google Sheets. Kiểm tra file xuất bằng `tests/scripts/verify-analysis-export.mjs`.

**Quản trị viên cần làm**
1. Bật `CRH_COLLECTION_ENABLED=true` trong `.crh/dev.env` (local) hoặc `.env.production` (production).
2. Thêm tên miền được phép ở **Đối thủ → Lịch sử crawl → Tên miền được phép crawl** (cần tài khoản quản trị hệ thống) hoặc biến `CRH_ALLOWED_COLLECTION_HOSTS`. Ghi chính xác tên miền store đang dùng (`store.com` khác `www.store.com`). Chỉ thêm tên miền công ty đã xác nhận được phép thu thập.

**Giới hạn đã biết**
- Crawl toàn store chỉ hỗ trợ Shopify (dữ liệu `/products.json`). Nền tảng khác: crawl từng URL sản phẩm.
- Trang không công bố giá dưới dạng dữ liệu có cấu trúc, hoặc chỉ ghi ký hiệu `$` (không rõ USD/AUD/CAD), sẽ dừng ở trạng thái "thu thập một phần" thay vì đoán tiền tệ.
- Store hiển thị tiền tệ quy đổi theo vị trí máy chủ (Shopify Markets) không crawl được toàn store; crawl từng URL vẫn lấy được giá hiển thị.
- Không vượt CAPTCHA, không giả trình duyệt, không xoay IP. Nguồn trả 429 thì chờ đúng `Retry-After`; bị chặn 2 lần liên tiếp thì tạm ngắt tên miền 30 phút.

### 4.9. Thu thập An toàn, Chống Bot & Bảo vệ SSRF
- **robots.txt**: đọc và tuân thủ theo RFC 9309 (nhóm `CommerceResearchHub` hoặc `*`); `robots.txt` cho phép không thay thế danh sách tên miền được phép.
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
| **Google Ads Transparency** | `configured` | Toàn cầu theo domain / pháp nhân | Tự sinh link bộ lọc & đọc số liệu qua Playwright + Gemini |
| **Google Trends** | `configured` | US, GB, AU, EU, VN (Thang 0–100) | Nhập file CSV tải về từ Google Trends |
| **Universal CSV Importer** | `configured` | Tất cả thị trường | Kênh dữ liệu dự phòng chuẩn, chống CSV Injection |

---

## 6. Triển khai Production & Sao lưu

Yêu cầu máy chủ: Linux có Docker Compose `v2.24+`, Node `>=22.13` (chạy script quản trị), khuyến nghị tối thiểu **4 GB RAM**, tên miền trỏ DNS về máy chủ, mở cổng `80/443`. Caddy tự cấp chứng chỉ HTTPS.

> **Lưu ý về Chromium trong Docker production:** `infra/Dockerfile.dashboard` và `infra/Dockerfile.worker` mặc định dùng `node:22-alpine` gọn nhẹ (chưa kèm sẵn binary Chromium). Nếu triển khai Docker production và muốn dùng các tính năng cần Playwright (*Soi Pháp nhân QC*, *tìm quảng cáo công khai*, hoặc `CRH_JS_RENDER_FALLBACK=true`), cần cài thêm Chromium (ví dụ `pnpm exec playwright install chromium` trong image nền Debian hoặc cài gói `chromium` và trỏ `CRH_CHROMIUM_EXECUTABLE_PATH` cho worker), hoặc chạy trực tiếp trên máy chủ local có Chrome/Playwright như mục 2.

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
- Khi chưa cung cấp API key cho LLM (`GEMINI_API_KEY`), hệ thống tự động kích hoạt **Local Rule-based Heuristic Engine**, các phép tính cục bộ không cần LLM; connector OAuth và extension cần nghiệm thu riêng với tài khoản thực tế.
