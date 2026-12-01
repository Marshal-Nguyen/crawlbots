# CRH — Kết quả triển khai audit thực tế

Ngày: 11/11/2026. Nhánh: `fix/real-integration-audit`. Bản gốc có nhiều thay đổi chưa commit; giữ nguyên, không reset/commit/push/deploy. Không xóa bản ghi audit cũ. `RTK.md` được nhắc trong hướng dẫn nhưng không tìm thấy ở workspace hoặc thư mục hướng dẫn người dùng đã kiểm tra.

## Kết quả theo finding

| ID | Trạng thái và nguyên nhân có bằng chứng | Thay đổi và giới hạn |
|---|---|---|
| F01 | **fixed and verified local**. ID seed có tiền tố chữ không thỏa UUID; payload form gửi null vào trường không nullable; caller bỏ qua lỗi API rồi đóng modal. Repository chỉ có RAM. | Chấp nhận ID legacy có định dạng giới hạn, giữ UUID cho bản ghi mới; sửa payload; ném/hiện lỗi và request ID, giữ form; timeout request; transaction local cho product/observation/audit; chống trùng theo URL nguyên gốc + workspace + market + currency. Browser đã test server 500 và lưu/reload, HTTP đã test URL dài, required, duplicate, workspace không tồn tại. Chưa có Idempotency-Key với payload hash hoặc hệ thống auth. |
| F02 | **mock-tested + real-tested partial**. Worker cũ không fetch/parse, tự đặt succeeded; các process dùng bộ nhớ riêng. Error object bị ép thành chuỗi. | Collector thật có allowlist/kill switch, DNS kiểm tra và pin IP vào socket, kiểm tra lại redirect, timeout chung, cap 1 MiB, backpressure 100 jobs, claim transaction, rate limit domain lưu chung, retry/runAfter/Retry-After, recovery stalled; job/demo tách biệt, polling + heartbeat. Ghi kết quả và snapshot/job trong một transaction. Pipeline thành công được mock transport, không gọi đó là live-success. |
| F03 | **fixed and verified**. `estimatedProfitPerOrder` dùng target contribution; margin dùng numerator pre-ad. Schema defaults còn che các trường legacy khi lưu qua API. | Post-ad dùng pre-ad trừ CPA; target riêng; margin cùng numerator; alias chuẩn hóa trước defaults; included tax loại một lần trên phần doanh thu sau dự phòng refund; minor units theo currency. Ceramic trong test và UI khớp expected audit. API save/reload cũng khớp. ROAS basis là checkout sau discount, trước refund; chưa gồm fixed costs. |
| F04 | **fixed and verified local**. Có hai parser CSV không nhất quán, parser tách theo dòng nên hỏng quoted newline; UI JSON gửi vào nhánh CSV; badge dùng approval thay vì trạng thái tính năng. | Dùng một parser có BOM/UTF-8/escaped quotes/newline, kiểm tra header/cột/giới hạn, preview rồi confirm; import products/ads với partial errors, provenance và dedupe products; UI JSON đúng nhánh. Không có upload file, Shopify orders/refunds, Trends hoặc cost importer. Ad import chưa có bộ kiểm tra đầy đủ tương đương product import. |
| F05 | **fallback verified / platform integrations blocked or not implemented**. Ma trận khai implemented/sync timestamp nhưng không có OAuth/adapter tương ứng. | Bỏ timestamp/sync guarantee không có evidence, phân biệt planned/manual/not_connected; sửa fallback cho đúng products/ads. Chưa triển khai Shopify OAuth/orders/refunds/webhooks, Meta API, TikTok API hoặc own ads adapters. Không coi chỉ thêm token là hoàn thành. |
| F06 | **build/typecheck verified; Chrome end-to-end unverified**. Extension tồn tại; manifest trỏ file TS không tồn tại trong dist; standalone preview tạo dữ liệu mock không rõ nhãn; capture toàn DOM. | Manifest trỏ JS đã build; bỏ fallback tạo mock; capture giới hạn metadata thay vì DOM/forms; extract nhận workspace; không bỏ query/variant khi check duplicate; không mặc định USD khi thiếu currency. Chưa có auth extension, configurable production endpoint, xác nhận quyền bằng Chrome activeTab thực, session expiry hoặc service-worker lifecycle E2E. Không cài vào browser người dùng. |
| F07 | **fixed and verified UI**. Empty workspace rơi vào nhánh “Tất cả…”. | Hai empty states chính xác; US/UK deep link và screenshot 390/768/1440 đã kiểm tra; chỉnh header responsive và nhãn tài chính để tránh chèn nhau. |
| F08 | **fixed disclosure / partial operational verification**. Circuit breaker cards, PII active và tenant isolation là khẳng định tĩnh. | Card mô phỏng ghi nhãn, jobs seed gắn demo, queued không ghi completed, worker có heartbeat, footer nói rõ chưa có auth/RBAC, PII filter ghi chưa triển khai. Circuit breaker runtime vẫn giữ trong RAM; chưa có telemetry per-source đầy đủ hoặc kiểm chứng nhiều worker. |
| F09 | **real-tested local download**. Timeout audit trước không đủ để kết luận export hỏng. | Playwright bấm tải CSV thật, đọc stream và đối chiếu sản phẩm form/import + header currency. HTTP test includeDemo=false và formula injection, Unicode/newline roundtrip. Không export secrets. |

## Lưu trữ: quyết định và ranh giới

Repository ban đầu là mảng trong RAM; Drizzle schema và Docker PostgreSQL/Redis không được sử dụng ở runtime. Không có migration runner hay driver PostgreSQL trong ứng dụng hiện tại. Chọn SQLite của Node cho **nghiệm thu local**, giữ nguyên API repository và dữ liệu cũ, thay vì giả vờ Docker đã tạo persistence.

`packages/db/src/local-store.ts` lưu version 1 trong bảng `repository_state`; mỗi thao tác đọc lại state trong transaction `BEGIN IMMEDIATE`, commit nguyên tử hoặc rollback. Hàng đợi trong process và khóa SQLite bảo vệ dashboard/worker khỏi ghi đè state của nhau. File mặc định `.crh/local.sqlite`, thư mục riêng và file có quyền hạn chế. Không lưu network response HTML thô. Test mặc định dùng memory hoặc file tạm riêng, không dùng database vận hành.

Đây là snapshot JSON của repository, **không phải** mô hình SQL production chuẩn hóa, không phải migration PostgreSQL và không phù hợp mở rộng tải lớn. Runtime production thiếu `CRH_LOCAL_DB_PATH` từ chối khởi tạo repository để không âm thầm dùng local storage. Dữ liệu chỉ có trong RAM của server cũ không thể khôi phục sau khi server đó đã dừng; không tuyên bố đã chuyển mọi dữ liệu RAM cũ.

Chưa có auth/RBAC. GET một số endpoint vẫn có thể đọc toàn bộ workspace khi không truyền filter. Cross-workspace checks đã test ở product lookup/PATCH chỉ là validation phạm vi được truyền, **không phải tenant authorization**. Việc này cần triển khai trước khi dùng dữ liệu công ty hoặc public deployment.

## Bằng chứng live và tài liệu nguồn

Worker process riêng dùng cùng database acceptance với dashboard. Đã gọi một trang của [Books to Scrape](https://books.toscrape.com/), sandbox công khai ghi rõ cho phép scraping và dữ liệu giá là giả lập:

- URL: `https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html`.
- Lần attempt: `2026-11-11T10:03:19.072Z` (17:03:19 tại Việt Nam). Market **được chọn** GB; chưa xác minh market quan sát.
- Job `8e072882-0e3f-4ee2-a50f-a6f42aae457d`, trạng thái `partial`, code `PARSER_INCOMPLETE`. Trang tải được; parser không có đủ tên/giá/currency được xác nhận để commit. Không tạo product, không thay snapshot cũ.
- Evidence: `.test-artifacts/live-result.json`. Script có lần đầu báo lỗi do đường dẫn ghi artifact theo cwd worker; đã sửa đường dẫn và ghi lại kết quả job đã có, không gửi lại request nguồn. Không có live-success với store thương mại.

Đã mở tài liệu [Shopify APIs](https://shopify.dev/docs/apps/build/apis), [TikTok overview](https://developers.tiktok.com/products/commercial-content-api), [TikTok supported countries](https://developers.tiktok.com/docs/en/commercial-content-api-supported-countries) và [Google Transparency](https://adstransparency.google.com/). TikTok overview và danh sách supported countries mô tả phạm vi khác nhau; không lấy danh sách UI làm bảo đảm endpoint. Meta documentation URL trả 403 trong công cụ đọc; chưa xác nhận coverage, không bypass. Không thử API tài khoản khi chưa có quyền/token được cấp.

## Lệnh và kết quả

Môi trường: Node `26.8.1`, pnpm `12.3.4`, Next `15.5.29`. Local persistence yêu cầu Node >=22.13. Không đọc/in khóa bí mật.

| Lệnh / kiểm tra | Kết quả |
|---|---|
| `pnpm test` trước sửa | 27/27 pass; không bao phủ các lỗi audit chính |
| `pnpm test` sau sửa | 61/61 pass, 7 files; không có skipped tests |
| `pnpm -r run build` | Dashboard, worker, extension và các packages pass; cảnh báo ESLint nêu bên dưới |
| `pnpm --filter @crh/extension exec tsc --noEmit` | Pass; Vite build riêng không thay thế typecheck |
| `pnpm lint` ban đầu | Không chạy được vì `next lint` hỏi cấu hình ESLint tương tác |
| `pnpm lint` sau cấu hình | Exit 0, 0 errors; 3 warnings `<img>` ở AdsView, CompareView, ProductsView |
| `node tests/scripts/audit-local.mjs` | 16/16 kiểm tra HTTP trên localhost:3433; `.test-artifacts/http-acceptance.json` |
| Playwright thực | Form lỗi 500 giữ nội dung/request ID; lưu + reload; enqueue trả ID và queued; CSV preview/confirm/import/download đọc lại stream; Ceramic hiển thị tách đúng; UK empty state |
| Screenshot | `.test-artifacts/economics-desktop.png`, `empty-tablet.png`, `empty-mobile.png`; đã xem ảnh, mobile không tràn ngang |
| SQLite backup/restore | `VACUUM INTO` sang file riêng, mở lại và đối chiếu product count; `.test-artifacts/restore-check.json` |
| `git diff --check` | Pass |

Các lỗi công cụ/kiểm thử trong quá trình làm: build đầu bắt type optional ở extracted title, đã sửa; Vitest/Vite cũ không nhận static import `node:sqlite`, dùng Node createRequire và test lại; Playwright có hai lượt locator không đúng/không unique, đã sửa selector và chạy lại luồng thành công. Khi cấu hình lint, Next từng không nhận diện plugin rồi lỗi đọc rules ở flat config; đã đưa plugin/rules sang config chung và chạy lại build: hết hai lỗi này, chỉ còn 3 cảnh báo img.

## Phạm vi test và phần chưa nghiệm thu

Tests mới ở `tests/real-integration-audit.test.ts`, `tests/collector-network.test.ts`; HTTP acceptance ở `tests/scripts/audit-local.mjs`. Bao phủ contribution/target, currency minor units, tax/refund/quantity, nonfinite/negative CPA, legacy schema defaults, CSV multiline/injection, local restart, dedupe/claim, 200 JSON-LD, challenge, 403, 429 Retry-After, parser thiếu dữ liệu; mock DNS hỗn hợp/private, socket pin, redirect nội bộ/rebinding, response cap/deadline/policy gate.

Chưa nghiệm thu: đăng nhập 401/403 thực; multi-user RBAC; PostgreSQL migration/rollback, Redis, Docker production; full PII filtering; multi-worker circuit breaker; real API OAuth/webhook/pagination; Chrome loaded extension end-to-end; complete keyboard focus trap/screen reader; offline/session-expiry/403 form scenarios đầy đủ; các profile tải và renderer browser subresources. Không có browser renderer trong collector mới nên không tuyên bố đã test renderer egress. Không chạy load test vào bên thứ ba.

Dedupe product dùng URL nguyên gốc, giữ query/fragment và variant; không canonical-merge khác URL. Chưa có Idempotency-Key/payload hash, observation idempotency cho mọi nguồn hoặc UI xác nhận merge candidate. Retry job terminal không ghi thêm snapshot; kết quả job commit chỉ khi state/attempt còn khớp. Breaker RAM reset khi restart là giới hạn vận hành.

## Chạy và cấu hình

```bash
pnpm install
pnpm dev
# Chỉ sau khi nguồn được phép; chính xác hostname, không wildcard:
CRH_COLLECTION_ENABLED=true CRH_ALLOWED_COLLECTION_HOSTS=allowed.example pnpm dev:worker
```

Hai process phải dùng cùng `CRH_LOCAL_DB_PATH` tuyệt đối nếu thay mặc định. Biến worker cần truyền qua shell/process manager; worker không tự nạp `.env`. Collector mặc định tắt, allowlist trống không fetch. Dashboard ở 3333; extension mặc định chỉ gọi localhost:3333, không có endpoint production được nghiệm thu.

Môi trường acceptance đã chạy riêng:

```bash
CRH_LOCAL_DB_PATH="$PWD/.test-artifacts/acceptance.sqlite" CRH_NEXT_DIST_DIR=.next-audit pnpm --filter @crh/dashboard exec next dev -p 3433
node tests/scripts/audit-local.mjs
```

Script HTTP có thể nhập thêm dữ liệu fixture trên database acceptance; giữ file này riêng. Script live tại `apps/worker/src/audit-live-run.ts` chỉ gọi sandbox đã nêu khi chưa có job cùng nguồn; cần đặt `CRH_LOCAL_DB_PATH`, `CRH_COLLECTION_ENABLED=true`, `CRH_ALLOWED_COLLECTION_HOSTS=books.toscrape.com`, `CRH_LIVE_EVIDENCE_PATH` tuyệt đối. Không chạy với database công ty.

Extension: `pnpm --filter @crh/extension build`; nếu Team QA tiếp tục nghiệm thu, dùng Chrome profile test riêng → `chrome://extensions` → Load unpacked `apps/extension/dist`. Không tự cài vào profile người dùng. Không có tài khoản bootstrap đã xác thực; dữ liệu users hiện chỉ là seed.

Không deploy public bản hiện tại. Trước deploy cần auth/membership server-side, storage/queue production thật và từng adapter có quyền. Backup PostgreSQL theo README cũ chưa chứng minh bảo vệ dữ liệu runtime hiện tại. Với local, dừng process hoặc dùng SQLite online backup/VACUUM INTO; rollback bằng code trước đó và **bản sao** file backup đã đóng, giữ file hiện tại để phục hồi. Không chạy downgrade/xóa database tự động.

## Dữ liệu thử và bàn giao

Chỉ tạo trong `.test-artifacts/acceptance.sqlite` hoặc thư mục temp test:

- `[TEST DEMO] Audit form 2026-11-11` (form browser).
- `[TEST DEMO] CSV, Unicode Gốm` (CSV browser).
- `[TEST DEMO] API acceptance`, `[TEST DEMO] multi\nline, quote` và formula-injection fixture (HTTP).
- Jobs fixture `https://fixture.example/products/queue-audit`, `https://fixture.example/api-job`, và sandbox Books to Scrape.
- Các bản ghi unit tests trong process/file temp; không trộn với database local mặc định.

IDs HTTP nằm trong `.test-artifacts/http-acceptance.json`. Artifacts/screenshot/download không commit vì có thể chứa dữ liệu nhập. Không xóa `[AUDIT CSV] Pawfect Mat` hay các records audit cũ. Muốn dọn test, dừng process acceptance, lưu bản sao rồi xử lý **cả file database acceptance riêng** theo quyết định của người vận hành; không xóa theo prefix trên dữ liệu thật.

Các file trọng tâm: `packages/db/src/{repository,local-store}.ts`, `packages/shared/src/{schemas,api-errors}.ts`, `apps/dashboard/src/app/api/{products,jobs,import,extension/extract}`, `apps/worker/src/{index,safe-fetch}.ts`, `packages/analysis/src/profit-calculator.ts`, `packages/connectors/src/{csv-sanitizer,capability-matrix}.ts`, các component form/jobs/reports/overview/settings/economics/header và extension manifest/App. Những chỉnh sửa có sẵn ở nhiều file khác không được coi là toàn bộ do lượt triển khai này tạo ra.

## Cập nhật 12–13/11/2026: chuyển sang production

Thay thế các giới hạn ở mục "Lưu trữ" phía trên. SQLite chỉ còn dùng khi `NODE_ENV` khác production và đặt `CRH_ALLOW_LOCAL_STORAGE=true`.

**Đã triển khai (12/11):** PostgreSQL qua `packages/db/src/postgres.ts` + migrations `0001`–`0003` (khóa advisory, không seed dữ liệu); đăng nhập session cookie, vai trò admin/researcher/viewer theo workspace, kiểm tra Origin cho request ghi, token extension thu hồi được (`packages/db/src/auth.ts`, `apps/dashboard/src/lib/auth.ts`); hàng đợi BullMQ/Redis + circuit breaker lưu trong PostgreSQL (`apps/worker/src/queue.ts`); Shopify OAuth + đồng bộ read-only theo cursor + xác minh chữ ký webhook (chưa nghiệm thu với store thật); CSP/HSTS ở middleware; Docker Compose có Caddy HTTPS, mạng dữ liệu nội bộ; script `init-production`, `bootstrap-production`, `backup-production` (AES-256-GCM). Dữ liệu demo bị chặn ở cả code và ràng buộc CHECK của database; dữ liệu mẫu chuyển sang `tests/fixtures`.

**Nghiệm thu Docker (13/11),** stack đầy đủ build từ `infra/Dockerfile.*`, project riêng `crh-verify`, cấu hình sinh bằng `init-production.mjs`:

| Kiểm tra | Kết quả |
|---|---|
| `docker compose up --wait` | postgres, redis, dashboard, worker, proxy healthy; migrate exit 0, DB trống |
| Bootstrap admin trong container | Tạo thành công, không in mật khẩu |
| `tests/scripts/production-acceptance.mjs` vào container | 36/36 (401 khi chưa đăng nhập, RBAC, cô lập workspace, CSRF, chặn demo, token extension, dedupe) |
| HTTPS qua Caddy | HTTP/2 200, có CSP, HSTS, X-Frame-Options |
| Restart dashboard + worker | Số bản ghi giữ nguyên; worker heartbeat ghi vào PostgreSQL |
| Backup mã hóa → restore DB riêng | Số bản ghi theo loại khớp |
| `tests/scripts/production-browser.mjs` qua HTTPS | 6/6 (đăng nhập, không có nhãn demo, tạo sản phẩm + reload, workspace trống, mobile không tràn ngang, đăng xuất) |
| `pnpm test` / build / lint | 65/65; build pass; 0 lỗi, 3 cảnh báo `<img>` |

Sửa thêm trong lúc nghiệm thu: header mobile (≤390px) để nút "+ Workspace" đè lên logo; Tổng quan hiển thị "Phụ trách: Researcher" khi workspace chưa có người phụ trách, đổi thành "Chưa gán". Hai script nghiệm thu nhận `CRH_BASE_URL` / `CRH_APP_ORIGIN` / `CRH_IGNORE_HTTPS_ERRORS` để chạy được vào stack bất kỳ.

**Chưa nghiệm thu / còn thiếu trước khi dùng rộng:**
- Kết nối Shopify, Meta, TikTok, Google với tài khoản thật (cần credentials/approval).
- Đặt lại mật khẩu khi quên (qua email) chưa có; đổi mật khẩu khi đã đăng nhập đã có từ 13/11.
- Chưa có cron backup tự động và chép backup ra ngoài máy chủ; cần thiết lập ở máy chủ.
- Collector chưa có live-success trên store thương mại.
- Mỗi request ghi khóa toàn cục (`pg_advisory_xact_lock`) và nạp toàn bộ bản ghi: phù hợp một nhóm nội bộ nhỏ, không phù hợp tải lớn.
- Hộp thoại cấp quyền Chrome thật trên máy người dùng chưa được thử (bài test extension dùng quyền cấp sẵn).
- Chưa thử trên máy chủ Linux thật với tên miền công khai và chứng chỉ Let's Encrypt (bản thử dùng CA nội bộ của Caddy cho `crh.localhost`).

Hướng dẫn triển khai: README mục 6.

## Cập nhật 13/11/2026 (chiều): crawl dữ liệu và sửa lỗi nghiệm thu bằng Playwright

**Vì sao crawl trước đây không dùng được:** worker cắt mọi phản hồi trên 1 MiB (trang sản phẩm Shopify thật ~1,2 MB), không giải nén gzip/br, chỉ đọc JSON-LD/OpenGraph, chỉ lưu tên/giá/tiền tệ khi thành công, không có crawl toàn store, danh sách tên miền chỉ sửa được bằng biến môi trường, và job cho tên miền chưa được phép bị kẹt trong hàng đợi không báo lỗi.

**Đã làm:**
- Crawl toàn store Shopify qua `/products.json` (phân trang, tối đa `CRH_STORE_CRAWL_MAX_PAGES`), gắn sản phẩm vào store đối thủ, chỉ thêm snapshot khi giá/tình trạng thay đổi, lưu trong một transaction.
- Crawl một trang: JSON-LD (kể cả `ProductGroup`), OpenGraph, microdata, ký hiệu `£`/`€`; với Shopify bổ sung `/products/<handle>.js` để có giá gốc và biến thể; ảnh đường dẫn tương đối được chuyển thành tuyệt đối.
- Tiền tệ chỉ lấy từ nguồn: không đoán `$`; store hiển thị tiền tệ quy đổi (`Shopify.currency.rate ≠ 1`) bị dừng `CURRENCY_UNKNOWN`.
- robots.txt (RFC 9309) được tuân thủ; 429 ở bất kỳ request nào (kể cả robots.txt) chờ đúng `Retry-After`; giãn cách mọi request cùng tên miền được tuần tự hóa giữa các job song song; gzip/br với giới hạn 6 MiB sau giải nén.
- Tên miền được phép quản lý trong giao diện (admin) cộng với biến môi trường; API từ chối ngay job khi collector tắt hoặc tên miền chưa được phép.
- Tự crawl lại store được phép theo `CRH_AUTO_RECRAWL_HOURS`.
- Nút crawl trên thẻ store, "Crawl lại giá" trong chi tiết sản phẩm, tự làm mới danh sách khi job xong.

**Sửa lỗi phát hiện khi nghiệm thu giao diện:** số liệu demo cố định ở trang Thử nghiệm (57 đơn, $10.086…) và Google Trends (Ceramic 88…); giá 79/99 và danh mục điền sẵn trong form sản phẩm; điểm cơ hội tự điền 3,5–4,5 khi bấm "Gán điểm"; trọng số hiển thị "0.2%"; lưu scorecard lỗi khi để trống URL bằng chứng (`evidenceUrl: Expected string, received null`, cùng lỗi ở form xác minh quảng cáo); banner lỗi treo sang trang khác; nhãn "Khả thi" khi chưa có giá vốn hoặc khi lỗ/dưới mục tiêu ở CPA đã nhập; thử nghiệm tạo ra đã "Đang chạy", ROAS kết luận "chưa đạt" khi chưa có dữ liệu, không có chỗ nhập kết quả; vận chuyển/đổi trả tự ghi "Giao hàng tiêu chuẩn / 30 ngày"; không chọn được store khi thêm sản phẩm; không sửa/xóa được sản phẩm; không gỡ được thành viên; không đổi được mật khẩu; nhân viên thấy nút kết nối Shopify; các chữ "Port 3333/localhost:3333"; thiếu favicon; nhập CSV không có chọn file và xem trước là mã JSON.

Lớp PostgreSQL trước đây không bao giờ xóa bản ghi (chỉ upsert); nay bản ghi bị phương thức repository loại bỏ sẽ bị xóa trong cùng transaction. Hiện chỉ `deleteProduct` loại bỏ bản ghi.

**Kiểm chứng:**

| Kiểm tra | Kết quả |
|---|---|
| `pnpm test` | 88/88 (thêm `tests/crawler.test.ts` 18 test, `tests/unit-economics-labels.test.ts` 4 test, test gzip) |
| Build / lint | Pass; 0 lỗi, 3 cảnh báo `<img>` có từ trước |
| Docker, DB sạch: `production-acceptance.mjs` / `production-browser.mjs` | 36/36, 6/6 |
| Crawl thật `books.toscrape.com` (sandbox cho phép scraping), qua worker Docker | Trang sản phẩm: tạo "A Light in the Attic" 51,77 GBP kèm ảnh, mô tả; crawl lại: thêm snapshot "giá không đổi", không tạo bản trùng; crawl toàn store: dừng `STORE_NOT_SHOPIFY` đúng thiết kế |
| Giao diện (Playwright, vai trò Nghiên cứu và Admin, 1280px và 390px) | Đã xem ảnh chụp; không tràn ngang |

**Chưa kiểm chứng live:** crawl toàn store Shopify mới được kiểm bằng dữ liệu mẫu đúng định dạng Shopify, chưa chạy trên một store Shopify thật. Lần thăm dò Pawfect House ngày 13/11 nhận 429 `local_rate_limited` (giới hạn theo IP của Shopify/Cloudflare) ngay từ request đầu; đã dừng gửi request tới store này. Cần một store được phép thu thập (store của công ty hoặc đối thủ đã được duyệt) để chạy nghiệm thu live. Lưu ý vận hành: Shopify có thể giới hạn theo IP máy chủ; khi đó job tự chờ và thử lại, không vượt giới hạn.

### Crawl live faithora.co (site của công ty, 13/11/2026)

- `/products.json` trả 429 `local_rate_limited` (`Retry-After: 60`) cho bot ẩn danh trong khoảng vài phút; trang chủ, robots.txt và sitemap vẫn trả 200. Worker chờ đúng `Retry-After` rồi thử lại; lần thử lại lấy được catalog.
- Kết quả: 196 sản phẩm, 100% có ảnh và thương hiệu (vendor do store khai báo), gắn vào store Faithora, tiền tệ USD; 38 sản phẩm có giá gốc; 142 sản phẩm có nhiều biến thể. Đối chiếu tay "You Are Who God Says You Are – Acrylic Plaque" với trang thật: $29,99, giá gốc $37,99, 3 biến thể ($29,99/$39,99/$44,99) — khớp.
- Bổ sung đường dự phòng khi catalog JSON bị từ chối (403/404/429): đọc `sitemap.xml` → sitemap sản phẩm → xếp từng trang sản phẩm vào hàng đợi (`CRH_STORE_CRAWL_MAX_PRODUCTS`, mặc định 300); `/products/<handle>.js` bị 429 thì giữ dữ liệu trang và ngừng gọi JSON của tên miền đó một thời gian. Giới hạn hàng đợi nâng thành `CRH_MAX_ACTIVE_JOBS` (mặc định 1000). 90/90 test.
- Không triển khai xoay IP, giả trình duyệt hay vượt chặn bot.

## Cập nhật 16/11/2026: lỗi file Excel, review độc lập, giao diện theo công việc

**File Excel không hiện giá.** Nguyên nhân: ô công thức được ghi không kèm giá trị tính sẵn (`<f>` không có `<v>`); Excel Protected View, bản xem trước Google Drive/Quick Look và ứng dụng điện thoại không tính lại công thức nên hiện trống. Sửa: ghi kèm giá trị cho cả 2.631 ô công thức; test đọc XML của file và so từng giá trị với công thức tính lại bằng HyperFormula (đã chứng minh test thất bại với code cũ). Chi tiết: `docs/adr/0002-file-excel-phan-tich.md`.

**Crawl bị bỏ 185 trang.** Bộ nhận diện chống bot coi chuỗi `dd.js` là DataDome, khớp `/cart/add.js` có trên mọi theme Shopify; 3 trang Faithora bị nhận nhầm, cơ chế tự ngắt chặn tên miền 30 phút. Sửa nhận diện DataDome theo host chính thức và trang đăng nhập theo đầu tiêu đề (tiêu đề sản phẩm chứa "sign in" từng bị nhận nhầm). Crawl lại Faithora: 197/197 thành công.

**Review độc lập (agent), đã kiểm chứng và sửa:** nhân viên Nghiên cứu sửa được danh sách tên miền toàn công ty (tạo workspace riêng để thành admin) — nay chỉ admin hệ thống; lỗi 5xx bị coi là bị chặn và kích hoạt tự ngắt — nay thử lại; crawl chậm do giãn cách bị coi là worker chết sau 120 giây và mất kết quả — ngưỡng 15 phút (`CRH_STALLED_JOB_MS`); giá gốc đã bỏ vẫn hiện như đang giảm giá; giá TB trong Excel tính cả sản phẩm không có giá như 0; cùng một sản phẩm Shopify thành nhiều bản ghi khi URL có `/collections/` hoặc `?variant=`; giá dạng `12,99` đọc thành 1299; chuyển hướng bỏ qua robots.txt và giãn cách. Mỗi lỗi có test tái hiện. Không sửa: `Retry-After` của `/products.json` khi chuyển sang sitemap (giảm tốc thích ứng đã nhân đôi giãn cách ngay sau 429).

**Hiệu năng.** Đo khi worker đang crawl, 496 sản phẩm, khoảng 1.000 job: ghi trung vị 90 ms, đọc dưới 100 ms. Chưa tối ưu; ngưỡng cần chuyển mô hình lưu trữ ghi ở `docs/adr/0003-mo-hinh-luu-tru.md`.

**Giao diện.** Menu 5 mục theo công việc (Tổng quan, Đối thủ, Sản phẩm, Phân tích & báo cáo, Cài đặt) với tab con theo chuẩn WAI-ARIA; giữ `?tab=` cũ. Trang Tổng quan mới: KPI so sánh với công ty, biểu đồ giá theo nhóm sản phẩm (bảng màu đã chạy công cụ kiểm tra mù màu, có nhãn số và chế độ bảng), đối thủ đổi giá, sản phẩm mới (không tính đợt crawl đầu tiên).

**Kiểm chứng:** 118/118 test; nghiệm thu HTTP 37/37 trên stack sạch; build và lint (0 lỗi, 4 cảnh báo `<img>`); ảnh chụp 1440px và 390px, không tràn ngang; phím mũi tên trên tab con hoạt động; file Excel tải thật từ app 2.631 công thức, 0 lỗi, mọi ô có giá trị ghi sẵn.
