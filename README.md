# COMMERCE RESEARCH HUB (CRH)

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
- **Node.js**: v20+ (Khuyên dùng v22 hoặc v26)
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

### Bước 2: Chạy Dashboard Môi trường Phát triển
```bash
pnpm dev
```
Mở trình duyệt tại: **`http://localhost:3333`**

### Bước 3: Chạy Background Collection Worker
Trong một terminal tab mới:
```bash
pnpm dev:worker
```

### Bước 4: Chạy Toàn bộ Bộ Kiểm thử Tự động (14/14 tests)
```bash
pnpm test
```

### Bước 5: Cài đặt Chrome Extension (Manifest V3)
1. Mở trình duyệt Google Chrome, truy cập: `chrome://extensions/`
2. Bật công tắc **"Chế độ dành cho nhà phát triển" (Developer mode)** ở góc trên bên phải.
3. Bấm **"Tải tiện ích đã giải nén" (Load unpacked)**.
4. Chọn thư mục: **`/Users/teamscs/Projects/crawlBot/apps/extension/dist`**
5. Tiện ích `Commerce Research Hub` sẽ xuất hiện trên thanh công cụ của Chrome!

---

## 3. Tài khoản Bootstrap An toàn

Hệ thống được khởi tạo sẵn với 3 vai trò phân quyền (RBAC) nội bộ:

| Họ và tên | Email | Vai trò (Role) | Phạm vi quyền hạn |
|---|---|---|---|
| **Nguyễn Hải Đăng** | `admin@commerceresearch.internal` | **Admin** | Toàn quyền quản trị workspace, phân quyền thành viên, cấu hình API |
| **Trần Mai Anh** | `researcher@commerceresearch.internal` | **Researcher** | Tạo/sửa đối thủ, trích xuất dữ liệu, chấm điểm cơ hội, tạo thử nghiệm |
| **Lê Hoàng Quân** | `viewer@commerceresearch.internal` | **Viewer** | Chỉ xem (Read-only), xem báo cáo và tải file export bảng tính |

---

## 4. Các Chức năng Đã Triển khai Hoàn chỉnh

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

### 4.8. Thu thập An toàn, Chống Bot & Bảo vệ SSRF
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

## 6. Hướng dẫn Triển khai Production & Sao lưu

### Chạy bằng Docker Compose (PostgreSQL + Redis + Dashboard + Worker)
```bash
docker compose up -d --build
```
Kiểm tra logs:
```bash
docker compose logs -f dashboard
```

### Kịch bản Sao lưu & Phục hồi (RPO 24h, RTO 4h)
```bash
# Sao lưu cơ sở dữ liệu PostgreSQL
docker exec -t crh-postgres pg_dump -U crh_user commerce_research_hub > backup_$(date +%F).sql

# Phục hồi dữ liệu
cat backup_2026-11-11.sql | docker exec -i crh-postgres psql -U crh_user -d commerce_research_hub
```

---

## 7. Báo cáo Giới hạn & Tuân thủ An toàn
- Hệ thống tôn trọng triệt để điều khoản các nền tảng: **Không sử dụng stealth proxy hay tự động giải CAPTCHA**. Khi gặp trang thử thách, hệ thống đánh dấu trạng thái `blocked` rõ ràng và hướng dẫn nhân viên thao tác qua Chrome Extension.
- Khi chưa cung cấp API key cho LLM (`GEMINI_API_KEY`), hệ thống tự động kích hoạt **Local Rule-based Heuristic Engine**, đảm bảo 100% tính năng hoạt động ổn định và trung thực, không bao giờ tạo số liệu phân tích giả lập.

