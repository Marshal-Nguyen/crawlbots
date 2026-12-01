# Commerce Research Hub — Kế hoạch sửa lỗi và nghiệm thu sử dụng thực tế

**Ngày audit:** 11/11/2026 · **Môi trường:** ứng dụng local tại `http://localhost:3333/`, workspace US và UK/EU · **Đối tượng:** AI coding agent, developer, QA và người quản lý dự án.

## 0. Chỉ thị giao trực tiếp cho AI

Bạn là senior full-stack engineer và QA. Hãy đọc toàn bộ tài liệu này cùng source code, README, schema, migrations, test và `Commerce_Research_Hub_Full_Spec.md` nếu có. Kiểm tra `git status`, giữ các thay đổi có sẵn. **Thực hiện sửa, chạy test và hoàn thiện các luồng thực sự có thể hoàn thành; không dừng ở kế hoạch, scaffold, UI mô phỏng hoặc báo cáo đề xuất.**

Phân loại kết quả trung thực: `observed` (đã thấy), `hypothesis` (cần điều tra), `fixed and verified`, `mock-tested`, `real-tested`, `blocked`. Không suy đoán nguyên nhân từ dấu hiệu giao diện. Không gắn nhãn đã kết nối/production-ready chỉ do UI có badge, mock test pass hoặc có code adapter. Nếu cần credentials/quyền xét duyệt/extension hoặc tài khoản, hoàn thành phần độc lập và nêu chính xác blocker, cách cấu hình và test thực. Không tự tạo/chạy ads, mua dịch vụ, cấp quyền, tắt bảo mật, deploy public hoặc xóa dữ liệu có sẵn.

Dùng môi trường test tách biệt; seed có nhãn demo. Không đưa giá, token hay dữ liệu công ty vào report/log. Không sửa test để che lỗi. Giữ API contracts, tạo migration khi cần và kiểm tra rollback. Sau mỗi nhóm sửa, chạy kiểm thử liên quan rồi kiểm tra hồi quy. Ghi lệnh và kết quả thực, cả lỗi và giới hạn.

## 1. Đánh giá nhanh và phạm vi

| ID | Vấn đề / bằng chứng | Ưu tiên | Phân loại |
|---|---|---|---|
| F01 | Form tạo sản phẩm: hai lần nhập thử và bấm tạo, modal đóng, không thấy record sau reload | P0 | Quan sát qua UI; nguyên nhân chưa biết |
| F02 | Đưa URL Pawfect House vào job trích xuất: hiển thị `[object Object]`, số job không đổi 3 và không thấy kết quả mới trong lần quan sát | P0 | Quan sát qua UI; chưa kết luận website chặn bot |
| F03 | Unit Economics Ceramic: pre-ad 191,44; CPA nhập 85; “sau Ads” 56,88 thay vì 106,44 nếu áp dụng CPA đó | P0 | Bất nhất hiển thị; cần xác minh công thức |
| F04 | CSV importer nhập một bản ghi, vẫn còn sau reload; ma trận nguồn lại ghi “Chưa hỗ trợ” | P1 | Quan sát; chưa xác minh import mọi trường hợp |
| F05 | Ma trận hiển thị Shopify own `unsupported/mock_demo`, Meta thủ công/chờ, TikTok API chờ/mock, Google thủ công/chưa hỗ trợ | P0 sản phẩm | Chưa có bằng chứng kết nối thực |
| F06 | Extension được nhắc đến nhưng chưa được kiểm thử end-to-end | P1 | Chưa xác minh; không kết luận không tồn tại |
| F07 | Workspace UK trống nhưng ghi “Tất cả sản phẩm đã có kịch bản chi phí” và “Tất cả ... đã chấm đủ” | P2 | Quan sát qua UI |
| F08 | Tác vụ demo hiển thị như trạng thái vận hành; chưa xác minh circuit breaker, SSRF, PII filter, queue thật | P1 | Cần xác minh và minh bạch |
| F09 | Export CSV thử nhưng phiên điều khiển trình duyệt timeout | P1 | Chưa kết luận export hỏng |

Các lỗi cũ đã thấy cải thiện qua UI: The Ridge → Unit Economics chọn đúng sản phẩm trong một trường hợp; workspace UK trống hiển thị dashboard và lifecycle 0, không còn sản phẩm US; ranking demo thống nhất với dashboard (The Ridge 4,46/5); bộ lọc có thêm DE/FR; sidebar thay menu ngang; kịch bản tích cực không còn tự tăng giá như trước. Đây chỉ là **quan sát điểm**, vẫn cần test chống hồi quy.

### Dữ liệu thử được tạo

Bản ghi `[AUDIT CSV] Pawfect Mat` đã được tạo trong workspace US từ CSV; giá và thương hiệu nhập thủ công. Bản ghi là test, **không phải bằng chứng crawler hoạt động**. Không xóa tự động dữ liệu này hoặc các bản ghi khác; developer có thể dọn dẹp theo quy trình test đã thống nhất. Hai lượt form có tên `[AUDIT 11-11]...` và `[AUDIT FORM]...` không thấy trong UI; trước khi thử lại, tìm theo tên/URL trong môi trường test để tránh tạo bản ghi trùng.

## 2. F01 — Sửa form tạo sản phẩm

**Tái hiện:** Workspace US → Sản phẩm → Thêm Sản phẩm → điền tên, thương hiệu, giá `34.99`, giá gốc `44.99`, market US, URL `https://pawfecthouse.com/` hoặc URL sản phẩm công khai hợp lệ → Tạo Sản phẩm → quan sát toast, modal, list; reload và search. Kiểm tra request/response, log có redaction, data store và cache. Không dựa vào một lần refresh ngay sau submit: đợi đến trạng thái kết thúc có timeout rõ ràng.

**Yêu cầu:**
- Truy vết form → validation → API → auth/workspace → DB transaction → response → cache invalidation/list. Kiểm tra workspace ID, định dạng tiền, domain, URL dài/query và ràng buộc schema thay vì tự giả định lỗi ở bất kỳ tầng nào.
- Nút có loading/disabled khi submit; thành công chỉ báo khi server xác nhận, đóng modal sau thành công; thất bại giữ nguyên giá trị và form, hiện lỗi field hoặc lỗi tổng hợp dễ hiểu và request ID, không lộ stack/secret. Xử lý network timeout và duplicate submission với idempotency.
- Persist product và initial price snapshot theo một transaction khi có hỗ trợ. Record bao gồm workspace, market, currency, variant nếu có, original/source URL, thời điểm quan sát, phương thức `manual`, người nhập; nhập thủ công không tự nhận là crawl hay đã xác minh giá.
- URL có fragment/query hợp lệ không bị mất thông tin cần thiết; chuẩn hóa/dedupe có kiểm soát, không tự gộp hai biến thể. Nếu record đã tồn tại, thông báo và cho mở record hoặc ghi observation có xác nhận.
- Cập nhật danh sách và count sau thành công; reload vẫn thấy record; quyền workspace được kiểm tra server-side; không làm hỏng CSV import.

**Nghiệm thu:** test API và UI cho required/invalid fields, URL dài, duplicate, 401/403/500/offline, double-click, hai workspaces, lưu thành công + reload. Không báo success khi DB thất bại; không im lặng đóng form khi lỗi.

## 3. F02 — Job thu thập và hiển thị lỗi

**Tái hiện:** Hàng đợi & Nguồn → URL sản phẩm công khai được phép, market US, loại trích xuất → Đưa vào Hàng đợi. Audit ghi nhận `[object Object]`, không thấy job mới. Tìm root cause qua API response/schema, enqueue, DB, Redis, worker, network và parser; xác định tại bước nào lỗi thay vì cho rằng site chặn.

**Yêu cầu:**
1. Chuẩn hóa error shape `{code,message,requestId,details?}`. Trường hợp API trả object/validation errors, UI render nội dung thân thiện theo trường, không `String(object)`. Redact dữ liệu nhạy cảm.
2. Sau enqueue thành công trả job ID, state và link tới chi tiết; UI cập nhật đúng workspace và cho biết queued/running/partial/succeeded/blocked/failed/cancelled. Lưu last attempted/success, source, market, attempts và error code. Nếu worker offline, báo đúng, không giả vờ hoàn thành.
3. Thực thi qua một job thật với nguồn công khai được phép. Lưu evidence và output chuẩn hóa; test chuỗi URL → enqueue → worker → response → parse → observation/product → dashboard/reload. Đối chiếu giá, tên, currency, biến thể với trang nguồn tại thời điểm test; nếu thiếu trường, ghi `unknown`, không đoán.
4. Bảo vệ dữ liệu: các lần thất bại không thay giá cũ bằng null, không suy ra sản phẩm bị xóa/ad dừng; idempotency chống job trùng, scheduler/retry không nhân bản snapshot. Có timeout, response-size cap, per-domain limits, queue backpressure và kill switch.
5. Phân loại 403, 429, `Retry-After`, timeout, HTTP 200 challenge, CAPTCHA/login wall, parser unsupported, policy restriction. Với challenge/blocked, dừng và hiện fallback: user xem trang theo quyền, dùng extension nếu được phép hoặc nhập tay/CSV. Không tự giải CAPTCHA, giả fingerprint, xoay IP né chặn hay truy cập trái phép. Tuân thủ chính sách nguồn; robots không tự cấp quyền.
6. Bảo vệ SSRF: chỉ HTTP(S), xác thực DNS và IP tại kết nối và mỗi redirect, chặn localhost/private/link-local/metadata IPv4/IPv6, DNS rebinding; browser renderer nếu có phải chặn subresource private network. Không gửi cookies/tokens vào nguồn ngoài. Test độc lập, không chỉ dựa trên nhãn UI.

**Nghiệm thu:** test mocked 200 thành công, 200 challenge, 403, 429, timeout, redirect nội bộ, parser thiếu dữ liệu, duplicate/retry, worker down/recovery và snapshot cũ. Chạy live test được phép tối thiểu một source nếu môi trường cho phép, lưu URL nguồn/thời gian/thị trường/đầu ra và hạn chế. Nếu thiếu quyền hay hạ tầng, phân loại blocked, không coi mock là live.

## 4. F03 — Unit Economics và kiểm thử tài chính

**Bằng chứng:** Ceramic base case hiển thị `pre-ad contribution=191.44 USD`, `CPA dự kiến=85 USD`, `lợi nhuận đóng góp sau Ads=56.88 USD`, `net revenue=379.20`, `target margin=15%`. Theo phép tính nếu dùng CPA dự kiến: `191.44 - 85 = 106.44 USD`; `379.20 × 15% = 56.88 USD`. Đây là dấu hiệu UI có thể hiển thị lợi nhuận mục tiêu dưới nhãn sau Ads; kiểm tra source để xác định thực tế.

**Yêu cầu:**
- Định nghĩa rõ doanh thu gộp, ship thu khách, discount, thuế, khoản refund dự kiến, tiền tệ, số lượng/đơn và chi phí biến đổi. Không trừ trùng. Mỗi giả định kịch bản tách biệt và có thể xem.
- Với basis nhất quán: `net_revenue = gross + shipping_charged - discount - refund_reserve - excluded_tax`; `pre_ad = net_revenue - non_ad_variable_costs`; `post_ad_at_entered_cpa = pre_ad - entered_CPA`; `target_contribution = target_margin × documented_revenue_basis`; `target_CPA = pre_ad - target_contribution`. Hiển thị basis và thuế, refund thực tế theo chính sách công ty; không khẳng định số mẫu bao gồm fixed costs.
- Phân biệt post-ad thực tính từ CPA người dùng nhập với target contribution. Tính margin của mỗi chỉ số bằng đúng numerator và basis, không hiển thị phần trăm pre-ad cạnh post-ad. Break-even ROAS dùng revenue basis khớp attribution của platform; nếu mẫu số <=0, trả not viable/không xác định, không NaN/Infinity.
- Dùng decimal/minor units phù hợp currency, không assume mọi currency có 2 decimals; rounding ở ranh giới quy định. Không tự tăng gross khi chỉ thay COGS/shipping; không sao chép chi phí sản phẩm khác thành dữ liệu thật. Thiếu COGS → incomplete; cost scenarios gắn product/market/currency/version/provenance và nhãn demo.
- Cung cấp unit tests bằng chính số trên (expected sau ads 106.44 nếu input CPA và pre-ad như UI), basis khác nhau, refund, discounts, shipping, nhiều units, phí %, tax, zero/negative, giá trị lớn, precision và USD/GBP/EUR/AUD; kiểm tra lưu/reload scenario.

## 5. F04/F09 — CSV import/export thật

- Import một dòng ở audit đã lưu và tồn tại sau reload; xác định phạm vi thật của importer và sửa capability matrix cho khớp, tách paste CSV/JSON so với upload file. Không tuyên bố importer toàn diện khi chỉ hỗ trợ paste/một loại entity.
- Chuẩn hóa parser có quoted comma, newline, BOM, UTF-8, số tiền, header mapping, validation, lỗi theo dòng, preview trước commit, idempotency/dedupe, giới hạn số dòng/kích thước, atomicity hoặc thông báo partial rõ ràng. Gắn data mode `user_entered`, provenance, workspace và market; không ghi nhận là crawler.
- Export test: chọn lọc demo, tạo và tải CSV thật, đọc lại nội dung bằng test runner được phép; kiểm tra header, số dòng, market/currency, source, record loại demo/real và UTF-8. Chống CSV formula injection khi mở trong bảng tính; không export secrets/PII không cần thiết. Lần audit trước bị timeout công cụ: **điều tra lại, không ghi sẵn export fail**.
- Test import một dòng, nhiều dòng, malformed, duplicate, quote/newline, partial error, limit, cross-workspace và reload; test export đối chiếu database và CSV injection.

## 6. F05 — Kết nối nền tảng: chỉ nghiệm thu bằng dữ liệu thực

Xây capability matrix có `implementation_status`, `auth_status`, `approval_status`, `connection_status`, `data_mode`, `country/endpoint`, quyền/điều khoản sử dụng, `last_tested_at`, `last_success_at`, `error` và fallback. Phân biệt `not_implemented`, `requires_configuration`, `pending_approval`, `connected`, `degraded`, `unsupported`; `manual` không đồng nghĩa connected. Không hard-code quota/market chưa được tài liệu chính thức xác minh. Nếu implementation thực khác UI, sửa cả UI và backend.

| Nguồn | Hướng nghiệm thu | Nếu thiếu quyền |
|---|---|---|
| Shopify store của công ty | OAuth + scopes tối thiểu, test store được cấp quyền, đối chiếu sản phẩm/orders/refunds theo ID và thời gian; webhook verify + idempotency nếu hỗ trợ | cấu hình hoặc CSV/manual, ghi rõ chưa kết nối thật |
| Store đối thủ | public page/extension/source được phép, đối chiếu dữ liệu theo market/variant | ghi blocked hoặc manual; không suy ra doanh số/tồn kho nội bộ |
| Meta Ad Library | kiểm tra API và phạm vi ads/market chính thức thực tế; manual source links | không tuyên bố API cung cấp mọi quảng cáo thương mại toàn cầu |
| TikTok Creative Center | mở nguồn và lưu thủ công khi được phép; phân biệt Top Ads chọn lọc | manual nếu không có API hợp lệ |
| TikTok Commercial Content API | test approval, endpoint/country, hạn mức và field theo tài liệu hiện hành | pending approval; mock phải gắn nhãn |
| Google Ads Transparency | xác minh nguồn/khả năng truy cập dữ liệu trước khi triển khai; manual link/import nếu phù hợp | không nhầm Google Ads API own-account với đối thủ |
| Google Trends | dùng nguồn truy cập hợp lệ hoặc CSV/manual; relative index giữ context | hiển thị chưa kết nối, không biến index thành sales |
| Ads account công ty | read-only với account được cấp quyền; đối chiếu metrics, currency, timezone, attribution | không giả lập số thật; import phù hợp nếu được phép |

Tài liệu cần kiểm tra lại tại thời điểm code: `https://shopify.dev/docs/apps/build/apis`, `https://www.facebook.com/ads/library/api/`, `https://developers.tiktok.com/products/commercial-content-api`, `https://developers.tiktok.com/docs/en/commercial-content-api-supported-countries`, `https://adstransparency.google.com/`. Không hard-code access guarantees. Không yêu cầu user gửi secret trong chat; dùng luồng cấu hình an toàn.

## 7. F06 — Extension Chrome

Xác định source, build, manifest và trạng thái hiện tại trước khi sửa; audit chưa chứng minh extension tồn tại hay không tồn tại. Nếu có, kiểm thử trên browser test profile với website công khai được phép:

1. Đăng nhập an toàn, chọn workspace, môi trường local hoặc production rõ ràng.
2. User chủ động mở sản phẩm → bấm phân tích → preview và sửa → xác nhận → lưu → dashboard/reload.
3. Đối chiếu tên, giá, currency, variant, URL gốc, country, thời điểm và evidence với trang nguồn; trường không chắc ghi unknown. Test page không hỗ trợ, duplicate, hết phiên, network off, challenge, thiếu quyền.
4. Manifest V3, activeTab/scripting hoặc optional permissions tối thiểu, không đọc mọi tab, không lấy cookies/localStorage/form data/PII; không auto-giải challenge. Không hard-code secrets, service worker bị ngủ không làm mất job server-side.
5. Nếu thiếu extension, thực hiện trong phạm vi repo hoặc ghi blocker chính xác; cung cấp build/load unpacked và test; không tự cài vào trình duyệt user. Không gọi fallback “dùng extension” nếu extension chưa sẵn sàng.

## 8. F07/F08 — Chất lượng dashboard và giám sát

- Workspace 0 sản phẩm: “Chưa có sản phẩm để đánh giá”; không ghi “Tất cả sản phẩm đã…” khi không có sản phẩm. Có empty/loading/error/filtered states và CTA phù hợp.
- Jobs demo, circuit breaker, SSRF, PII filter phải ghi “mô phỏng/chưa xác minh” nếu không có health signal hoặc test thật. Trạng thái theo workspace/source/environment, last verified. Phân biệt `enabled` cấu hình với `verified` kiểm thử; dashboard không khẳng định “đã cách ly dữ liệu” khi chưa kiểm tra server-side.
- Thống nhất rate limit chung và theo domain; có nhãn phạm vi và nguồn cấu hình. Đưa hạ tầng vào System/Jobs, dashboard tập trung sản phẩm mới, tasks, dữ liệu thiếu, thay đổi đã xác minh.
- Audit ad claims: nội dung advertiser, suy luận AI, nhận định researcher và verified evidence tách biệt; source URL, observation time, verified state. Không chứng minh ad thắng hay có doanh thu từ thời gian hiển thị. Review cách phân biệt demo trong dashboard, cards, report, export.

## 9. Kiểm tra hồi quy các lỗi cũ

- Product card → đúng ID cho Economics, Scorecard, Details và reload/deep link; product không hợp lệ/cross-workspace trả lỗi an toàn.
- Dashboard US → UK trống → US: counters, lifecycle, top score, ads/experiments đều theo workspace; API cũng áp dụng tenant/RBAC. Không chỉ lọc client.
- Opportunity ranking: cùng source/rules, tính đúng weights, score đầy đủ, chưa có evidence và null khác 0. Demo tách khỏi dữ liệu thật. Product đã chọn được giữ khi điều hướng.
- Kịch bản lợi nhuận không tự tăng doanh thu do COGS/ship giảm; cost assumptions gắn sản phẩm, không tự dùng mẫu thành giá thực.
- Bộ lọc/các form đồng nhất quốc gia US, GB, AU, DE, FR và các thị trường hỗ trợ; currency gốc, so sánh chỉ khi tương thích; quan sát market chọn và market xác minh là hai trường khác nhau.
- Product details phải có timeline hoặc empty state, source, ngày quan sát; ad form có market, product, landing URL, date, source/claim/evidence, status unknown mặc định.
- Accessibility: form label, popup close có accessible name, focus/Escape; keyboard, responsive trên laptop/tablet/mobile. Không tuyên bố test nếu chưa chạy.

## 10. Kế hoạch thực hiện và test end-to-end

1. Đọc repo, kiểm tra cấu hình an toàn và git; liệt kê test và version. Lập bảng evidence, reproduce F01/F02, không dùng dữ liệu thật để làm test phá hủy.
2. Sửa mutation + transaction + feedback F01; thêm unit/integration/UI tests.
3. Sửa job error + queue/worker + bảo vệ dữ liệu F02; local integration test, sau đó live test có quyền.
4. Sửa Unit Economics F03 và tests độc lập; đối chiếu ví dụ trong mục 4.
5. Test và đồng bộ trạng thái import/export F04/F09, không khẳng định timeout là lỗi app nếu chưa tái hiện.
6. Khảo sát và thực thi connector/extension thực trong phạm vi quyền; thiếu credentials → hoàn thiện fallback, trạng thái và hướng dẫn, báo blocker.
7. Sửa dashboard/UX, chạy hồi quy mục 9, security tests phù hợp và kiểm tra logging.
8. Chạy lint/typecheck/unit/integration/E2E/build dashboard + worker + extension nếu tồn tại; migration + local boot và export. Kiểm tra phiên bản runtime. Không chạy load test vào bên thứ ba; chỉ test trên fixture/server được cấp quyền.

**Luồng nghiệm thu thật:** một user trong workspace test nhập product thực qua form → reload → tạo job hợp lệ nếu nguồn được phép → xem status/evidence/snapshot hoặc thông báo blocked + fallback → lưu score/cost → export → đối chiếu. Sau đó thử extension và mỗi nguồn có credential/approval riêng. Trường hợp CSV import thành công không chứng minh form/crawler hoạt động; source link mở được không chứng minh API kết nối.

## 11. Tiêu chí hoàn thành và báo cáo

- [ ] Form lưu thành công có xác nhận, lỗi giữ form; reload và workspace isolation đúng.
- [ ] Job tạo được ID; chạy qua worker và hiển thị đúng thành công/blocked/failure, không có `[object Object]`; snapshot cũ không bị xóa.
- [ ] Tài chính tách post-ad dự kiến và target contribution, ví dụ Ceramic khớp; test ranh giới và tiền tệ pass.
- [ ] CSV import/export kiểm tra dữ liệu thực, trạng thái capability khớp tính năng.
- [ ] Từng connector có bằng chứng live riêng hoặc hiển thị blocker + fallback chính xác; không xem demo/mock là live.
- [ ] Extension test end-to-end hoặc công khai blocker, không nói đã hoạt động nếu chưa test.
- [ ] Dashboard empty và trạng thái vận hành trung thực; hồi quy các lỗi cũ pass.
- [ ] RBAC/SSRF/security tests liên quan, lint/typecheck/build/tests chạy và ghi rõ kết quả.
- [ ] Không tuyên bố production-ready nếu còn lỗi P0, chưa có vận hành/backup/bảo mật cần thiết, hoặc chưa có quyền kết nối bắt buộc.

Báo cáo cuối gồm: từng ID F01–F09 và regression, trạng thái, root cause có bằng chứng, file thay đổi, test thực tế, command/results, nguồn/khu vực/thời gian live đã xác minh, những phần mock hoặc chưa test, credentials/approval còn thiếu, nguy cơ, các bước cài/run/deploy. Liệt kê bản ghi test đã tạo và cách xử lý an toàn. Không nói đã hoàn tất mọi tích hợp khi thiếu quyền hoặc không có dữ liệu thực.
