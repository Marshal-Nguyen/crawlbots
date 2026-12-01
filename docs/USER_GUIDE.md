# HƯỚNG DẪN SỬ DỤNG CHI TIẾT — COMMERCE RESEARCH HUB (CRH)

Tài liệu này dành cho **nhân viên nghiên cứu sản phẩm (Researcher)**, **Media Buyer**, **Quản trị viên (Admin)** và **Quản lý (Viewer)** để nắm rõ cách sử dụng toàn bộ hệ thống **Commerce Research Hub** từ lúc đăng nhập đến khi chốt kèo sản phẩm và xuất báo cáo Excel.

> Nếu bạn là người cài đặt lần đầu trên máy mới (Docker, PostgreSQL, Redis, `.crh/dev.env`, Cloudflare Tunnel), hãy xem trước [README.md](../README.md).

---

## Mục lục
1. [Bức tranh tổng thể & Quy trình chuẩn 5 bước](#1-bức-tranh-tổng-thể--quy-trình-chuẩn-5-bước)
2. [Đăng nhập, Workspace & Phân quyền](#2-đăng-nhập-workspace--phân-quyền)
3. [Thiết lập 1 lần: Cắm API Keys & Công cụ hỗ trợ](#3-thiết-lập-1-lần-cắm-api-keys--công-cụ-hỗ-trợ)
4. [Hướng dẫn chi tiết từng màn hình](#4-hướng-dẫn-chi-tiết-từng-màn-hình)
   - [4.0. Bắt đầu & Tổng quan](#40-bắt-đầu--tổng-quan)
   - [4.1. Radar Ngách (R/TR) & Săn Ngách Mới](#41-1-radar-ngách-rtr--săn-ngách-mới)
   - [4.2. Kho Sản phẩm & So sánh chi tiết](#42-2-kho-sản-phẩm--so-sánh-chi-tiết)
   - [4.3. Đối thủ, Crawl & Quảng cáo (kèm Soi Pháp nhân QC)](#43-3-đối-thủ-crawl--ads)
   - [4.4. Tính lợi nhuận, Chấm điểm chọn kèo & Thử nghiệm Ads](#44-4-tính-lời--chấm-điểm)
   - [4.5. Nhập / Xuất Excel & CSV](#45-5-nhập--xuất-excel)
5. [Ví dụ thực hành 10 phút: Từ từ khóa ngách đến chốt kèo](#5-ví-dụ-thực-hành-10-phút-từ-từ-khóa-ngách-đến-chốt-kèo)
6. [Xử lý sự cố thường gặp (FAQ)](#6-xử-lý-sự-cố-thường-gặp-faq)

---

## 1. Bức tranh tổng thể & Quy trình chuẩn 5 bước

Thanh menu bên trái của ứng dụng được sắp xếp đúng theo thứ tự làm việc thực tế hằng ngày của một team nghiên cứu E-commerce:

```mermaid
flowchart LR
  A["Tạo / Chọn Workspace"] --> B["1. Săn Ngách & Crawl Store"]
  B --> C["2. Lọc Radar Ngách & Kho Sản phẩm"]
  C --> D["3. Soi Ads & Pháp nhân QC"]
  D --> E["4. Tính Lời, Chấm Điểm & AI Test Plan"]
  E --> F["5. Xuất Báo cáo Excel / CSV"]
```

- **Workspace** là một không gian dự án độc lập (ví dụ: *Ngách Pet US*, *Ngách EDC & Desk*, *Ngách Gia dụng UK*). Dữ liệu store, sản phẩm, ads, bảng tính lợi nhuận và điểm cơ hội của mỗi Workspace được tách biệt hoàn toàn.
- **Vòng đời mỗi sản phẩm** đi qua 5 giai đoạn rõ ràng:  
  `Khám phá` → `Nghiên cứu` → `Nguồn hàng` → `Đề xuất` → `Thử nghiệm` → `Scale / Dừng / Từ chối`.

---

## 2. Đăng nhập, Workspace & Phân quyền

### 2.1. Cách truy cập
- **Chạy trên máy cá nhân:** mở trình duyệt vào `http://localhost:3333`.
- **Truy cập từ xa qua link team (Cloudflare Tunnel):** mở link `https://<ten-ngau-nhien>.trycloudflare.com` do Admin gửi.
- Nhập **Email** và **Mật khẩu** được cấp để đăng nhập.

### 2.2. Vai trò & Quyền hạn
Mỗi thành viên có thể được phân vai trò khác nhau theo từng Workspace:

| Vai trò | Có thể làm gì? | Không thể làm gì? |
|---|---|---|
| **Admin** | Toàn quyền: tạo/sửa/xóa Workspace, thêm/bớt thành viên, gắn API keys, mở khóa tên miền được phép crawl, chạy toàn bộ tính năng nghiên cứu. | — |
| **Researcher** | Thêm store, chạy crawl, săn ngách, soi pháp nhân QC, nhập COGS, tính lợi nhuận, chấm điểm, chạy AI phân tích, tạo thử nghiệm, xuất/nhập file. | Không quản lý thành viên, không sửa API keys hệ thống, không xóa Workspace. |
| **Viewer** | Xem tất cả dashboard, sản phẩm, quảng cáo, bảng chấm điểm và tải báo cáo Excel/CSV. | Không tạo/sửa/xóa dữ liệu, không chạy job crawl mới. |

### 2.3. Quản lý Workspace & Tài khoản
- **Chuyển Workspace:** bấm ô chọn Workspace ở thanh trên cùng (Header). Toàn bộ số liệu và URL trình duyệt tự động đồng bộ theo Workspace đang chọn.
- **Tạo Workspace mới:** chọn **Tạo Workspace** ở thanh trên cùng, đặt tên dự án và chọn thị trường chính (`US`, `GB`, `AU`, `EU`, `VN`...).  
  > **Tiện ích:** Khi Admin tạo Workspace mới, các API key đã cấu hình trước đó (`SERPER_API_KEY`, `TAVILY_API_KEY`, `GEMINI_API_KEY`) sẽ **tự động được kế thừa** sang Workspace mới — không cần dán lại.
- **Đổi mật khẩu / Thêm thành viên:** vào mục **Cài đặt & Cắm Tool** ở cuối menu trái:
  - Đổi mật khẩu cá nhân (khuyến nghị đổi ngay sau lần đăng nhập đầu tiên).
  - Admin vào khối **Quản lý truy cập** để tạo tài khoản mới hoặc gán vai trò `admin` / `researcher` / `viewer` cho thành viên trong Workspace hiện tại.

---

## 3. Thiết lập 1 lần: Cắm API Keys & Công cụ hỗ trợ

Bạn **không bắt buộc** phải có API key để bắt đầu — việc crawl Shopify, phân loại Radar Ngách, tính lợi nhuận, chấm điểm và xuất Excel đều chạy cục bộ miễn phí. Tuy nhiên, để mở khóa 3 tính năng tự động mạnh nhất (**Săn Ngách Mới**, **Phân tích AI**, và **Đọc biểu đồ Soi Pháp nhân QC**), Admin chỉ cần làm 1 lần:

1. Mở mục **Cài đặt & Cắm Tool** ở menu trái.
2. Dán API key vào từng thẻ tương ứng rồi bấm **Lưu** (và bấm **Kiểm tra** để xác nhận kết nối):
   - **Serper.dev (`SERPER_API_KEY`)**: dùng cho nút **Săn Ngách Mới** để tự động tìm các store Shopify theo từ khóa Google (gói free có 2.500 lượt tìm).
   - **Tavily (`TAVILY_API_KEY`)**: nguồn dự phòng tự động khi Serper hết quota hoặc lỗi (gói free 1.000 credit/tháng).
   - **Google Gemini (`GEMINI_API_KEY`)**: dùng cho AI phân tích đề xuất test ads và đọc biểu đồ/nhận định tiếng Việt trong **Soi Pháp nhân QC** (lấy miễn phí từ Google AI Studio).
3. Toàn bộ key được mã hóa **AES-256-GCM** trước khi lưu vào PostgreSQL (giao diện chỉ hiện phần che dạng `****1234`, không lộ key gốc).

> **Khi nào cần Chrome Extension?**  
> Một số website đối thủ bật tường lửa Cloudflare / CAPTCHA khiến bot crawl tự động bị chặn (`blocked`). Hệ thống tuân thủ quy tắc an toàn nên **không vượt CAPTCHA**. Khi đó bạn dùng **Chrome Extension** đi kèm (`apps/extension/dist`) để mở trang sản phẩm trên trình duyệt thật của mình và bấm lưu thẳng về CRH chỉ trong 1 click (hướng dẫn cài xem ở [README.md — Bước 8](../README.md#bước-8-cài-đặt-chrome-extension-manifest-v3-tùy-chọn)).

---

## 4. Hướng dẫn chi tiết từng màn hình

### 4.0. Bắt đầu & Tổng quan
Đây là màn hình nhìn nhanh toàn cảnh Workspace:
- **Thẻ KPI tổng hợp:** tổng số Store đang theo dõi, tổng Sản phẩm đã thu thập, số Ad Creatives, số Thử nghiệm Ads đang chạy.
- **Lối tắt hành động:** đi thẳng tới thêm store mới, mở Radar Ngách, hoặc nhảy vào sản phẩm cần xử lý.

---

### 4.1. `1. Radar Ngách (R/TR)` & Săn Ngách Mới
Dùng để **tìm ngách tiềm năng**, **phát hiện đối thủ mới**, và **đọc cơ cấu catalog** của tất cả store đã crawl.

#### A. Săn Ngách Mới (tìm store Shopify đối thủ tự động)
1. Ở góc trên của màn hình Radar Ngách, bấm nút **Săn Ngách**.
2. Nhập từ khóa ngách bạn muốn tìm (ví dụ: `personalized dog mug`, `everyday carry wallet`, `linen loungewear`) và chọn thị trường (`US`, `GB`, `AU`...).
3. Hệ thống tự tìm kiếm qua Serper (tự fallback sang Tavily nếu cần) và trả về danh sách các store đối thủ khớp từ khóa.
4. Tick chọn các store muốn theo dõi → bấm thêm vào Workspace và chạy crawl ngay.

#### B. Đọc bảng Radar Ngách & Rank (R / TR)
- Hệ thống tự động phân nhóm toàn bộ sản phẩm đã crawl từ các store đối thủ thành từng **ngách sản phẩm** (ví dụ: Ví/EDC, Phụ kiện bàn làm việc, Áo thun, Cốc/Ly, Trang sức...).
- Mỗi dòng hiển thị: số lượng sản phẩm, tỷ trọng % trong tổng catalog, khoảng giá (`min` – `trung bình` – `max`), số biến thể, và điểm xếp hạng **R / TR** để biết đối thủ đang tập trung bán mạnh nhóm hàng nào nhất.
- **Tự đồng bộ không cần F5:** Khi bạn vừa chạy một job crawl mới, ngay khi worker crawl xong, Radar Ngách sẽ tự cập nhật lại số liệu mới nhất.
- Bạn cũng có thể tạo **Ngách tùy chỉnh** bằng từ khóa riêng để gom nhóm chính xác theo đặc thù ngành hàng của team.

---

### 4.2. `2. Kho Sản phẩm` & So sánh chi tiết

#### A. Tab `Kho sản phẩm`
Nơi quản lý toàn bộ sản phẩm đã crawl từ đối thủ hoặc nhập tay:
- **Tìm kiếm & lọc:** lọc theo Store đối thủ, trạng thái vòng đời (`Khám phá`, `Nghiên cứu`...), nguồn dữ liệu (`Quan sát từ nguồn công khai` vs `Nhập tay`).
- **Xem chi tiết sản phẩm:** bấm vào 1 sản phẩm để xem:
  - Giá bán hiện tại, giá gốc niêm yết, % giảm giá, danh sách toàn bộ biến thể (size/màu/giá từng biến thể).
  - **Lịch sử thay đổi giá & tình trạng tồn kho** theo thời gian.
  - **Thanh mức độ đầy đủ dữ liệu (0–100%)** để biết còn thiếu thông tin gì (ảnh, giá vốn COGS, chính sách ship/đổi trả...).
- **Thao tác thường dùng:**
  - Bấm **Crawl lại giá từ trang** để cập nhật tức thời giá mới nhất của sản phẩm đó.
  - Nhập **Giá vốn ước tính (COGS)** để các màn hình *Tính lợi nhuận* và *AI Phân tích* tính chính xác biên lời.
  - Chuyển trạng thái nghiên cứu sang bước tiếp theo (ví dụ từ `Khám phá` → `Nghiên cứu` → `Đề xuất`).

#### B. Tab `So sánh chi tiết`
Dùng để đặt 2–5 sản phẩm lên bàn cân trước khi chốt kèo:
- Gõ từ khóa vào ô tìm kiếm để lọc nhanh sản phẩm (giao diện hiển thị tối đa 24 thẻ chọn gọn gàng kể cả khi kho có hàng nghìn SKU).
- Chọn các sản phẩm cần đối chiếu để so sánh ngang: giá bán, giá gốc, số biến thể, đánh giá, độ đầy đủ dữ liệu.
- Bên dưới có sẵn thẻ **Tra cứu Google Trends động** tự điền theo đúng tên sản phẩm/ngách đang so sánh để mở nhanh kiểm tra xu hướng tìm kiếm theo quốc gia.

---

### 4.3. `3. Đối thủ, Crawl & Ads`

#### A. Tab `Store đối thủ`
1. **Thêm & Crawl nhanh Store đối thủ mới:**
   - Dán tên miền đối thủ (ví dụ `ridge.com` hoặc `pawsionate.com`), chọn thị trường mục tiêu (`US`, `UK`, `AU`, `EU`...).
   - Hệ thống tự kiểm tra kỹ thuật xem đó có phải **Shopify** hay không (`confirmed`, `probable`, `not_shopify`).
   - Bấm **Crawl sản phẩm** trên thẻ store: hệ thống đẩy job sang Worker để thu thập toàn bộ catalog công khai (tên, giá, biến thể, ảnh, thương hiệu, loại sản phẩm).
2. **Đánh dấu Store công ty (tùy chọn):**
   - Nếu bạn thêm chính store của công ty mình vào và đánh dấu là **Store công ty**, file báo cáo Excel xuất ra sẽ tự động thêm cột **so sánh giá đối thủ theo % so với giá công ty** trên cùng nhóm sản phẩm.
3. **Lối tắt kiểm tra quảng cáo ngay trên thẻ Store:**
   - Mở nhanh **Meta Ad Library**, **TikTok Creative Center**, **Google Ads Transparency Center**.
   - Bấm nút **Soi Pháp nhân QC** để nhảy thẳng sang công cụ phân tích Google Ads tự động với tên miền của store đó.

#### B. Tab `Tiến trình Crawl`
Trung tâm giám sát và cấu hình thu thập dữ liệu:
- **Trạng thái Worker:** hiển thị đèn xanh (**Online**) hay đỏ (**Offline**). Nếu thấy Offline, hãy kiểm tra Terminal chạy `pnpm dev:worker`.
- **Theo dõi từng Job:** xem tiến độ (`queued` → `running` → `succeeded` / `partial` / `blocked`), số sản phẩm đã lấy được, và lý do dừng bằng tiếng Việt rõ ràng nếu bị chặn.
- **Crawl 1 trang sản phẩm lẻ:** dành cho các website **không phải Shopify** (WooCommerce, Magento, custom site...) — dán trực tiếp URL 1 trang sản phẩm để hệ thống bóc tách dữ liệu có cấu trúc (JSON-LD, OpenGraph, hoặc JS-render).
- **Tên miền được phép crawl (dành cho Admin):** vì lý do an toàn pháp lý & chống SSRF, Worker chỉ crawl những tên miền có trong danh sách cho phép (allowlist). Admin thêm chính xác tên miền tại đây (lưu ý `example.com` khác `www.example.com`).

#### C. Tab `Quảng cáo` (kèm **Soi Pháp nhân QC**)
Gồm 2 phần chính:

##### 1) Soi Pháp nhân QC (Google Ads Transparency Intel)
Công cụ soi toàn bộ hệ sinh thái quảng cáo Google của một đối thủ chỉ bằng 1 click:
1. Nhập **tên miền đối thủ** (vd: `pawsionate.com`) hoặc **mã nhà quảng cáo Google** (`AR...`), chọn quốc gia mục tiêu (vd: `US`), rồi bấm chạy phân tích.
2. Chờ khoảng 15–45 giây (hệ thống tự mở trình duyệt nền Playwright truy vấn trực tiếp Google Ads Transparency Center).
3. Đọc **Hồ sơ Pháp nhân QC** trả về:
   - **Tên pháp nhân & quốc gia xác minh** của nhà quảng cáo đứng sau store đó.
   - **Danh sách Store chị em (Sister Domains):** phát hiện các website khác chạy chung một pháp nhân quảng cáo → bấm **Thêm nhanh** để đưa store chị em vào danh sách theo dõi ngay.
   - **Bảng số lượng quảng cáo theo định dạng:** tách rõ `IMAGE` (Hình ảnh), `VIDEO`, và `TEXT` cho cả **Toàn thời gian** và **7 ngày gần nhất** (giúp nhận biết ngay đối thủ đang scale mạnh hay đã tắt ads).
   - **Phân tích dòng sản phẩm chủ lực & Biểu đồ:** Gemini Vision đọc biểu đồ phân bổ và gắn nhãn tín hiệu cho từng dòng hàng:
     - `Evergreen Win` (chạy bền vững nhiều tháng)
     - `Đang chạy nóng` (tăng mạnh 7 ngày gần đây)
     - `AOV cao` (giá trị đơn cao)
     - `Kèo ngách mới` (đang test)
   - **Lọc & Lưu Creative:** lọc nhanh theo `ALL` / `EVERGREEN` / `IMAGE` / `VIDEO` / `TEXT` và bấm **Lưu vào kho Ads** cho các mẫu quảng cáo hay.

##### 2) Thư viện Ad Creatives
- Lưu trữ và mổ xẻ cấu trúc từng mẫu quảng cáo đối thủ (Meta, TikTok, Google): **Hook 3 giây đầu**, **Pain Point (Nỗi đau)**, **Benefit (Lợi ích)**, **Proof (Bằng chứng)**, **CTA**, **URL dẫn chứng chính thức**.
- Dùng làm tài liệu đầu vào khi đưa sang team Media / Content dựng creative test.

---

### 4.4. `4. Tính lời & Chấm điểm`

#### A. Tab `Tính lợi nhuận` (Unit Economics — 3 Kịch bản)
Giúp biết chính xác **trần CPA được phép chạy quảng cáo** trước khi đổ tiền:
1. Chọn sản phẩm từ kho (hoặc nhập thông số mới).
2. Nhập **4 con số cơ bản cho 1 đơn hàng**:
   - Giá bán dự kiến (Selling Price)
   - Giá vốn hàng bán (COGS)
   - Chi phí vận chuyển / Fulfillment
   - Tỷ lệ phí thanh toán, phí sàn, tỷ lệ hoàn hàng dự kiến
3. Hệ thống tự tính đồng thời **3 kịch bản**:
   - **Thận trọng** *(COGS +15%, ship +25%, tăng tỷ lệ hoàn)* — dùng để kiểm tra mức an toàn xấu nhất.
   - **Cơ sở** — theo đúng thông số bạn nhập.
   - **Tích cực** *(COGS -10% khi đàm phán được giá sỉ)* — tiềm năng khi scale.
4. Các chỉ số quan trọng cần nhìn:
   - **Pre-ad contribution (Lợi nhuận trước quảng cáo):** nếu ≤ 0, hệ thống hiện cảnh báo đỏ — **tuyệt đối không chạy ads vì càng chạy càng lỗ**.
   - **Break-even CPA (CPA hòa vốn):** chi phí mua 1 đơn tối đa để không lỗ.
   - **Target CPA & Target ROAS:** mục tiêu bàn giao cho Media Buyer để đạt biên lợi nhuận ròng mong muốn.

#### B. Tab `Chấm điểm chọn kèo` (Opportunity Scorecard)
Đánh giá khách quan từng ứng viên sản phẩm trên thang **0 – 5** (hỗ trợ nhập lẻ `0.5`, ví dụ `3.5`, `4.5`) theo **6 tiêu chí chuẩn hóa (tổng trọng số 100%)**:

| Tiêu chí | Trọng số | Ý nghĩa |
|---|---|---|
| Nhu cầu thị trường (Demand) | 20% | Độ lớn thị trường, tín hiệu ads/trends |
| Biên lợi nhuận gộp (Margin) | 25% | Kết quả từ bảng Tính lợi nhuận |
| Nguồn hàng & Giao vận (Sourcing) | 20% | Dễ tìm nhà cung cấp, ít vỡ/lỗi, thời gian ship |
| Sự khác biệt & Rào cản (Differentiation) | 15% | Có góc bán riêng hay bị cạnh tranh thuần giá |
| Tiềm năng Ad Creative (Creative) | 10% | Dễ quay video/làm hình dừng ngón tay |
| Mức độ rủi ro thấp (Low Risk) | 10% | Tránh bản quyền, vi phạm chính sách ads, hàng dễ hoàn |

- **Cơ chế chống bịa số:** nếu bạn mới chấm 4/6 tiêu chí, hệ thống sẽ gắn nhãn `INCOMPLETE` kèm % độ bao phủ, **không tự điền `0`** làm méo bảng xếp hạng.
- **Checklist chuyên ngành:** chọn đúng ngành hàng (*Đồ gia dụng, Thời trang, Mỹ phẩm, Điện tử, Thực phẩm*) để hiện bộ câu hỏi kiểm tra rủi ro đặc thù trước khi chốt.

#### C. Tab `Thử nghiệm Ads` (Experiments & AI Phân tích)
1. **Tạo giả thuyết thử nghiệm:** chọn sản phẩm đã chốt → nhập giả thuyết kiểm chứng (ví dụ: *Angle quà tặng cá nhân hóa đạt CPA < $18 với ngân sách $150*), ngân sách tối đa, CPA/ROAS mục tiêu.
2. **Bấm Phân tích AI:**
   - Nếu đã cắm `GEMINI_API_KEY`, AI sẽ phân tích dữ liệu sản phẩm + bảng lợi nhuận để đề xuất **cấu trúc camp test**, **nhóm đối tượng mục tiêu**, **góc creative nên ưu tiên** và **tiêu chí dừng/scale**.
   - Nếu sản phẩm chưa nhập COGS, hệ thống sẽ hiển thị rõ cảnh báo nguồn chỉ số (tránh hiểu nhầm là lợi nhuận thật).
   - Nếu chưa cắm `GEMINI_API_KEY`, hệ thống tự chuyển sang **Local Heuristic Engine** vẫn cho ra bộ khung kiểm thử chuẩn.
3. **Đối soát song song:** nhập thực tế kết quả từ **Shopify Admin** song song với báo cáo **Meta/TikTok Ads** để tránh cộng trùng doanh thu và đánh giá chính xác bài học rút ra (`Scale` / `Dừng` / `Tối ưu thêm`).

---

### 4.5. `5. Nhập / Xuất Excel`

#### A. Xuất báo cáo
- **Tải file phân tích tổng hợp (`.xlsx`)** *(khuyên dùng nhất để gửi sếp / họp team)*:
  - Gồm 6 sheet chuẩn: *Tổng quan store*, *Theo nhóm sản phẩm*, *Sản phẩm*, *Biến thể*, *Lịch sử giá*, và *Nguồn dữ liệu*.
  - Có sẵn bộ lọc bảng và **công thức Excel động** (`COUNTIFS`, `SUMIFS`, `MINIFS`, `MAXIFS`) trỏ thẳng về dữ liệu gốc — mở mượt trên cả Microsoft Excel và Google Sheets.
- **Xuất các file CSV chuyên biệt** (tải trực tiếp xuống máy, tự động lọc ký tự nguy hiểm chống CSV Formula Injection):
  - `Xu hướng Ngách & Rank (R / TR CSV)`
  - `Danh sách Sản phẩm (Products CSV)`
  - `Dữ liệu Ad Creatives (Ads CSV)`
  - `Bảng Xếp hạng Cơ hội (Ranking CSV)`
- Bảng xem trước ngay trên màn hình có ô **tìm kiếm** và **phân trang 25 dòng/trang** để tra cứu nhanh trước khi tải.

#### B. Nhập dữ liệu hàng loạt (CSV / JSON)
- Dùng để đẩy nhanh dữ liệu xuất từ các công cụ nghiên cứu bên ngoài hoặc file sản phẩm/ads có sẵn của team vào Workspace hiện tại.

---

## 5. Ví dụ thực hành 10 phút: Từ từ khóa ngách đến chốt kèo

Giả sử bạn muốn tìm sản phẩm trong ngách **Phụ kiện bàn làm việc / EDC cho thị trường US**:

1. **Phút 1 — Tạo Workspace:** bấm **Tạo Workspace** → đặt tên `EDC & Desk US`, chọn thị trường `US`.
2. **Phút 2 — Săn đối thủ:** vào **1. Radar Ngách (R/TR)** → bấm **Săn Ngách** → gõ `minimalist edc wallet` → chọn 2–3 store Shopify nổi bật thêm vào Workspace.
3. **Phút 3–4 — Crawl catalog:** vào **3. Đối thủ, Crawl & Ads → Store đối thủ** → bấm **Crawl sản phẩm** (đảm bảo tên miền đã được Admin thêm vào danh sách cho phép). Theo dõi tại tab **Tiến trình Crawl** khoảng 30–60 giây.
4. **Phút 5 — Đọc cơ cấu ngách:** quay lại **1. Radar Ngách (R/TR)** (dữ liệu đã tự cập nhật) → xem nhóm sản phẩm nào chiếm tỷ trọng lớn nhất và có khoảng giá hấp dẫn ($40–$90).
5. **Phút 6–7 — Soi quảng cáo đối thủ:** sang **3. Đối thủ, Crawl & Ads → Quảng cáo** → chạy **Soi Pháp nhân QC** cho domain đối thủ → kiểm tra lượng ads chạy trong 7 ngày gần nhất, phát hiện store chị em, lưu 2–3 mẫu `Evergreen Win`.
6. **Phút 8–9 — Tính lời & Chấm điểm:** sang **4. Tính lời & Chấm điểm**:
   - Chọn 2 sản phẩm nổi bật nhất ở **Tính lợi nhuận**, nhập giá bán & COGS dự kiến → xác nhận Break-even CPA đủ biên chạy ads (kể cả ở kịch bản **Thận trọng**).
   - Chấm 6 tiêu chí ở **Chấm điểm chọn kèo** → tạo 1 kế hoạch ở **Thử nghiệm Ads** và bấm **Phân tích AI**.
7. **Phút 10 — Báo cáo:** vào **5. Nhập / Xuất Excel** → bấm tải file **`.xlsx`** gửi team duyệt ngân sách test.

---

## 6. Xử lý sự cố thường gặp (FAQ)

| Hiện tượng | Nguyên nhân phổ biến | Cách xử lý |
|---|---|---|
| Tạo job crawl nhưng đứng mãi ở trạng thái `queued` | Background Worker chưa chạy (`Worker: Offline`) | Nhờ người vận hành mở Terminal chạy `set -a && source .crh/dev.env && set +a && pnpm dev:worker`. |
| Bấm Crawl báo **tên miền chưa được cấp phép** | Tên miền chưa nằm trong allowlist | Tài khoản **Admin** vào **3. Đối thủ, Crawl & Ads → Tiến trình Crawl → Tên miền được phép crawl** để thêm chính xác tên miền (vd: `ridge.com`). |
| Job báo trạng thái **`blocked`** | Website đối thủ bật Cloudflare Turnstile / CAPTCHA / chặn bot 403/429 | Hệ thống tự tạm dừng tên miền 30 phút để an toàn. Hãy mở trang đó bằng trình duyệt của bạn và lưu sản phẩm bằng **Chrome Extension**, hoặc nhập URL/CSV thủ công. |
| Nút **Săn Ngách** báo thiếu API key | Chưa cấu hình `SERPER_API_KEY` hoặc `TAVILY_API_KEY` | Admin vào **Cài đặt & Cắm Tool** → dán key Serper hoặc Tavily → bấm **Lưu**. |
| **Soi Pháp nhân QC** báo lỗi thiếu trình duyệt | Máy chủ chạy local chưa cài Google Chrome và chưa cài Playwright Chromium | Chạy 1 lần: `pnpm exec playwright install chromium`, sau đó khởi động lại Dashboard. |
| Đang dùng link `trycloudflare.com` thì bị mất kết nối | Máy chủ local đã sleep/tắt hoặc tunnel vừa khởi động lại (link Quick Tunnel thay đổi mỗi phiên) | Nhờ người vận hành kiểm tra `pnpm dev` và `pnpm tunnel`, lấy link `https://*.trycloudflare.com` mới. |
| Thao tác bấm Lưu báo lỗi hết phiên (`401`) | Phiên đăng nhập đã hết hạn | Tải lại trang và đăng nhập lại bằng email/mật khẩu của bạn. |
