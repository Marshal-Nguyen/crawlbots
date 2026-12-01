Bạn là Senior Full-stack Engineer, QA Engineer và Product Engineer.

Hãy audit lại, sửa và kiểm thử toàn bộ các vấn đề của Commerce Research Hub
được liệt kê bên dưới. Đây là sản phẩm nội bộ để nghiên cứu store Shopify,
sản phẩm, quảng cáo và cơ hội kinh doanh tại Mỹ, Anh, Úc và châu Âu.

MỤC TIÊU

- Sửa toàn bộ lỗi đã được quan sát, không chỉ xử lý một vài lỗi ưu tiên cao.
- Kiểm tra các màn hình liên quan để phát hiện cùng một lỗi xuất hiện ở nơi khác.
- Đảm bảo dữ liệu, công thức và trạng thái được trình bày trung thực.
- Giữ các chức năng đang hoạt động, tránh gây regression.
- Hoàn thiện các luồng được mô tả bên dưới đến mức có thể sử dụng và kiểm thử.
- Không tuyên bố một chức năng đã hoạt động, đã kết nối hoặc đã an toàn nếu
  chưa có bằng chứng.
- Nếu bị thiếu tài khoản, credential, quyền API hoặc điều kiện bên ngoài,
  hoàn thiện các phần độc lập, xây fallback thực sự sử dụng được và báo rõ
  phần còn bị chặn. Không tự tạo dữ liệu giả rồi trình bày như dữ liệu thật.

NGỮ CẢNH SẢN PHẨM

- Dashboard web chạy local và có thể deploy cho team nội bộ dưới 10 người.
- Có nhiều workspace và nhiều thị trường: US, GB, AU và từng nước châu Âu.
- Sản phẩm gồm web dashboard, API, worker và Chrome extension.
- Dữ liệu bao gồm store, sản phẩm, quảng cáo, giá, xu hướng, scorecard,
  kịch bản lợi nhuận, experiment và nguồn dữ liệu.
- Cần phân biệt:
  1. Dữ liệu demo.
  2. Dữ liệu người dùng nhập.
  3. Dữ liệu đã quan sát được từ nguồn.
  4. Dữ liệu ước tính.
  5. Kết quả AI suy luận.
  6. Dữ liệu thật từ tài khoản của công ty.

TRƯỚC KHI SỬA

1. Đọc README, hướng dẫn triển khai, cấu trúc source, schema, migrations,
   tests và cấu hình hiện có.
2. Đọc tài liệu Commerce_Research_Hub_Full_Spec.md nếu có trong repository.
3. Kiểm tra git status và giữ nguyên các thay đổi hiện có của người dùng.
4. Xác định các màn hình, API, database tables và state liên quan.
5. Tái hiện từng lỗi dưới đây khi có thể; ghi lại nguyên nhân thực tế.
6. Không refactor diện rộng nếu không cần thiết. Không xóa dữ liệu.
7. Không sửa dữ liệu thật chỉ để làm các bài kiểm thử pass.
8. Với các lỗi liên quan đến dữ liệu demo, phải sửa logic và cách trình bày,
   không chỉ đổi text.
9. Lập checklist các hạng mục, thực hiện lần lượt cho đến khi hoàn tất.
10. Nếu phát hiện thêm lỗi trực tiếp liên quan đến các hạng mục này, sửa luôn
    và bổ sung test phù hợp.

============================================================
PHẦN A — LỖI P0: CẦN SỬA TRƯỚC
============================================================

A1. ĐIỀU HƯỚNG SAI SẢN PHẨM

Lỗi đã quan sát:

- Vào Sản phẩm.
- Tại thẻ “The Ridge Minimalist Slim Metal RFID Wallet (Gunmetal)”,
  bấm “Unit Economics”.
- Màn hình đích lại chọn “Ceramic Non-Stick Cookware Set (12-Piece)”.
- Tương tự, bấm “Điểm cơ hội” trên thẻ The Ridge cũng mở Ceramic.

Yêu cầu:

- Tìm nguyên nhân làm mất hoặc không truyền productId.
- Sửa tất cả entry point dẫn đến:
  - Product details.
  - Opportunity Score.
  - Unit Economics.
  - Compare.
  - Experiment.
  - Các trang liên quan khác nếu có.
- Màn hình đích phải chọn đúng productId và đúng workspace.
- Nếu productId không tồn tại, đã bị archive hoặc không thuộc workspace:
  hiển thị thông báo rõ ràng, không âm thầm chọn sản phẩm đầu tiên.
- Nếu dùng URL/query params, bảo đảm reload hoặc chia sẻ link nội bộ vẫn
  khôi phục đúng ngữ cảnh khi người dùng có quyền.
- Tránh giữ state cũ của sản phẩm trước khi chuyển sang sản phẩm khác.
- Đảm bảo việc chọn sản phẩm trực tiếp trong trang vẫn hoạt động.

Kiểm thử:

- Từ ít nhất 3 product cards, bấm từng nút Unit Economics và Opportunity Score.
- Xác nhận màn hình đích, giá và tên sản phẩm khớp.
- Kiểm tra productId không hợp lệ và productId thuộc workspace khác.
- Kiểm tra reload/deep link nếu tính năng được hỗ trợ.

A2. DASHBOARD KHÔNG NHẤT QUÁN THEO WORKSPACE

Lỗi đã quan sát:

- Chọn workspace “UK & EU Eco Fashion & Apparel”.
- Danh sách Sản phẩm hiển thị 0 sản phẩm.
- Dashboard hiển thị 0 sản phẩm và 0 experiment.
- Nhưng vẫn hiện “2 đang chạy thực tế”.
- Lifecycle vẫn hiển thị dữ liệu 1 nghiên cứu, 1 đề xuất và 1 thử nghiệm.
- Ứng viên cao nhất vẫn là The Ridge thuộc workspace US.

Yêu cầu:

- Kiểm tra toàn bộ dashboard và những màn hình có dữ liệu tổng hợp.
- Tất cả số liệu phải được tính theo workspace đang chọn và quyền của user:
  - Số store.
  - Số sản phẩm.
  - Số quảng cáo.
  - Số experiment.
  - Lifecycle.
  - Top candidates.
  - Jobs và alerts nếu chúng thuộc workspace.
- Không dùng các phần nội dung cố định cho mọi workspace.
- Nếu workspace không có dữ liệu: hiển thị số 0 và empty state phù hợp.
- Không hiển thị ứng viên top, experiment đang chạy hoặc nhận định chi tiết
  khi không có dữ liệu tương ứng.
- Kiểm tra backend/API/database theo workspaceId; không chỉ lọc dữ liệu ở UI.
- Kiểm tra việc cache và refresh khi user thay đổi workspace.
- Kiểm tra không xảy ra flash dữ liệu của workspace trước.

Kiểm thử:

- Workspace US có dữ liệu và workspace UK trống phải hiển thị đúng.
- Chuyển US → UK → US và kiểm tra các số liệu.
- User không có quyền workspace B không thể lấy dữ liệu B qua API.
- Kiểm tra loading, empty, error và trạng thái dữ liệu cũ.

A3. CÔNG THỨC UNIT ECONOMICS SAI HOẶC KHÔNG RÕ

Lỗi đã quan sát:

- Ceramic:
  - Giá bán: 395 USD.
  - Ship thu từ khách: 0.
  - Discount: 0.
  - Kịch bản tích cực hiển thị net revenue 408,53 USD.
- The Ridge:
  - Giá bán: 76 USD.
  - Ship thu từ khách: 0.
  - Discount: 0.
  - Kịch bản tích cực hiển thị net revenue 78,60 USD.
- Mô tả kịch bản tích cực nói giảm giá vốn/ship, nhưng không giải thích
  khoản doanh thu tăng thêm.

Yêu cầu:

- Đọc và xác minh công thức hiện tại.
- Tách riêng:
  - Giá bán và số lượng mỗi đơn.
  - Shipping thu từ khách.
  - Discount.
  - Refund/returns.
  - Thuế được bao gồm hoặc loại khỏi doanh thu.
  - Giá vốn.
  - Inbound.
  - Fulfillment.
  - Outbound.
  - Packaging.
  - Phí thanh toán.
  - Các biến phí khác.
  - CPA và lợi nhuận mục tiêu.
- Không tăng doanh thu vì giảm COGS hoặc chi phí vận chuyển.
- Mỗi kịch bản phải có giả định rõ ràng, có thể xem và chỉnh được.
- Nếu giả định tăng AOV, giá bán hoặc số lượng, phải hiển thị riêng và
  cho biết cơ sở tính.
- Không dùng float không kiểm soát để tính tiền; dùng cách tính decimal
  hoặc minor units phù hợp.
- Làm rõ công thức refund: tỷ lệ được áp dụng cho khoản nào và chi phí
  nào có thể thu hồi hoặc không thu hồi.
- Không trừ trùng discount, tax, refund hoặc payment fee.
- Giữ currency gốc và nêu rõ market, variant và cơ sở tính.
- Hiển thị CPA hòa vốn, CPA mục tiêu và ROAS dựa trên cùng định nghĩa doanh thu.
- Nếu CPA hòa vốn hoặc CPA mục tiêu <= 0, hiển thị không khả thi theo giả định;
  không chia cho 0 hoặc hiển thị ROAS vô nghĩa.
- Không gọi “lợi nhuận ròng” nếu chưa trừ các khoản cần thiết; dùng tên
  “lợi nhuận đóng góp” khi phù hợp.
- Không kết luận “khả thi” khi thiếu đầu vào bắt buộc hoặc chỉ dùng giá trị mẫu.

Kiểm thử tối thiểu:

- Trường hợp Ceramic và The Ridge như trên.
- Doanh thu không vượt gross revenue + shipping thu được nếu không có giả định
  doanh thu bổ sung.
- Zero, số âm không hợp lệ, giá trị quá lớn, refund 0%, 100%.
- Discount, tax, fee cố định + fee %, nhiều sản phẩm/đơn.
- CPA hòa vốn dương, bằng 0 và âm.
- Làm tròn USD, GBP, EUR, AUD.
- Kết quả của ba kịch bản phải phản ánh đúng từng giả định.
- Không hiển thị NaN hoặc Infinity.

A4. CHI PHÍ MẪU BỊ HIỂU NHẦM LÀ CHI PHÍ THỰC TẾ

Lỗi đã quan sát:

- Đổi từ Ceramic sang The Ridge nhưng cùng giữ các giá trị mặc định như:
  COGS 14,50 USD, inbound 2,50 USD, fulfillment 3,50 USD, outbound 6,80 USD.
- UI lại mô tả là “Thông số thực tế theo khảo sát nhà cung cấp”.

Yêu cầu:

- Gắn cost scenario với productId, workspace, market, currency, version và
  thời điểm; hỗ trợ ghi nguồn, owner và note.
- Sản phẩm chưa có chi phí: để trạng thái “Chưa có dữ liệu nguồn hàng”.
- Nếu có số mẫu để hướng dẫn, phải gắn nhãn “Giả định mẫu / Demo”.
- Không tự truyền chi phí của sản phẩm A sang B như thông tin của B.
- User có thể tạo, sửa và lưu kịch bản nếu đã có tính năng tương ứng.
- Thông báo khi user thay đổi sản phẩm và còn dữ liệu chưa lưu.

Kiểm thử:

- Hai sản phẩm có hai bộ chi phí khác nhau; đổi qua lại và kiểm tra.
- Sản phẩm chưa có cost scenario không hiển thị giả định như dữ liệu thật.
- Reload và kiểm tra persistence nếu đã lưu.

============================================================
PHẦN B — TÍNH ĐÚNG ĐẮN VÀ MINH BẠCH CỦA DỮ LIỆU
============================================================

B1. OPPORTUNITY RANKING KHÔNG NHẤT QUÁN

Lỗi đã quan sát:

- Dashboard ghi ứng viên cao nhất: The Ridge, 4,45/5.
- Báo cáo lại xếp Ceramic #1 và The Ridge #2.
- Bảng không có cột điểm cơ hội; chỉ thấy độ đầy đủ thông tin.

Yêu cầu:

- Xác định dashboard và report đang dựa vào nguồn và quy tắc nào.
- Dùng chung một bộ quy tắc xếp hạng đã được mô tả rõ.
- Hiển thị:
  - Opportunity score.
  - Thang điểm.
  - Độ đầy đủ.
  - Trạng thái đầy đủ/chưa đầy đủ.
  - Ngày đánh giá.
  - Người đánh giá khi có.
  - Quy tắc sắp xếp.
- Không đưa scorecard incomplete vào bảng xếp hạng như một score hoàn chỉnh.
- Không âm thầm xếp theo completeness nhưng đặt tên là opportunity ranking.
- Có trạng thái trống nếu chưa đủ dữ liệu.

Kiểm thử:

- Tạo dữ liệu fixture với thứ tự score và completeness khác nhau.
- Dashboard và report phải thống nhất.
- Test score bằng nhau, score null, thiếu dữ liệu và workspace trống.

B2. SCORECARD, MỨC ĐỘ ĐẦY ĐỦ VÀ BẰNG CHỨNG

Hiện đã quan sát chức năng reset scorecard về null và hiển thị INCOMPLETE.
Hãy giữ và kiểm tra sâu hơn.

Yêu cầu:

- Không biến null thành 0 hoặc giá trị mặc định.
- Công thức và trọng số phải hiển thị được, tổng trọng số hợp lệ.
- Cho biết từng điểm được nhập bởi ai, lúc nào và có evidence nào.
- Không coi đủ 6 con số là đủ bằng chứng nếu quy trình yêu cầu evidence.
- Mỗi lần lưu tạo version hoặc lịch sử có thể truy xuất.
- Chuyển sản phẩm không được làm score của sản phẩm trước hiển thị nhầm.
- Làm rõ “Google Trends” là chỉ số tương đối, không gọi là search volume
  tuyệt đối nếu nguồn không cung cấp dữ liệu đó.

Kiểm thử:

- Đủ và thiếu từng tiêu chí.
- Điểm 0 là điểm có chủ ý, khác với null.
- Đổi sản phẩm/workspace.
- Lưu và tải lại nếu chức năng lưu được hỗ trợ.
- Thay đổi trọng số và kiểm tra tổng.

B3. CÁC CLAIM QUẢNG CÁO VÀ BẰNG CHỨNG

Vấn đề quan sát:

- Dữ liệu demo có các claim mạnh như “an toàn tuyệt đối”, “chất độc hại”,
  “đau cột sống”, chứng nhận hoặc kiểm nghiệm nhưng UI chưa phân biệt rõ
  claim quảng cáo và thông tin đã xác minh.

Yêu cầu:

- Phân biệt rõ:
  - Nội dung nhà quảng cáo tuyên bố.
  - Nhận định của researcher.
  - Nội dung AI suy luận.
  - Bằng chứng đã được xác minh.
- Trạng thái evidence:
  `unverified`, `needs_review`, `verified`, `disputed` hoặc bộ trạng thái
  tương đương rõ ràng.
- Có link nguồn, đoạn trích/ghi chú phù hợp, ngày quan sát và người xác nhận.
- Không mặc định một claim là đúng chỉ vì xuất hiện trong quảng cáo.
- Không hiển thị review, chứng nhận hoặc lợi ích y tế như sự thật được xác nhận
  nếu chưa có evidence.
- Dữ liệu demo cần được nhận diện rõ trong card, chi tiết, report và export.
- Không xóa lịch sử khi người dùng chỉnh sửa claim/evidence.

Kiểm thử:

- Claim không có evidence.
- Claim có link nhưng chưa verified.
- User xác nhận/đổi trạng thái theo quyền.
- AI output không tự chuyển sang verified.

B4. DEMO SO VỚI DỮ LIỆU THẬT

Lỗi quan sát:

- Header có “DỮ LIỆU DEMO” nhưng các card ghi “đang chạy thực tế”,
  “đã đo lường CPA & ROAS” và hiển thị trạng thái bảo vệ như fact.

Yêu cầu:

- Có mô hình dữ liệu hoặc metadata đủ phân biệt demo và dữ liệu thật.
- Các card, report, export, experiment và connector phải thể hiện nguồn.
- Trong chế độ demo:
  - Thay cách diễn đạt “thực tế” bằng “mô phỏng” khi phù hợp.
  - Không dùng badge trạng thái nguồn hoặc bảo mật như bằng chứng production.
- Nếu chưa có dữ liệu thật, hiển thị “Chưa có dữ liệu thực”.
- Đảm bảo có cơ chế ngăn lẫn dữ liệu demo vào báo cáo thật.
- Không làm mất dữ liệu demo cần thiết cho môi trường phát triển.

B5. TRẠNG THÁI AD VÀ THỜI GIAN QUAN SÁT

Yêu cầu:

- Phân biệt `observed_active`, `observed_inactive`, `not_seen`,
  `unknown`, `source_unavailable` hoặc các trạng thái tương đương.
- Không mặc định “Đang chạy” chỉ vì quảng cáo được nhập hoặc tìm thấy.
- Lưu riêng:
  - Ngày bắt đầu do nguồn cung cấp, nếu có.
  - Ngày hệ thống/người dùng phát hiện đầu tiên.
  - Ngày quan sát thành công gần nhất.
  - Ngày không còn nhìn thấy, nếu có đủ điều kiện kiểm tra.
- Một lần nguồn lỗi hoặc một lần không tìm thấy không chứng minh ad đã dừng.
- Không khẳng định campaign thành công hoặc có ROAS cao từ dữ liệu công khai.

============================================================
PHẦN C — CONNECTOR, CRAWL VÀ EXTENSION
============================================================

C1. MA TRẬN NĂNG LỰC NGUỒN PHẢI PHẢN ÁNH TRẠNG THÁI THỰC

Lỗi quan sát:

- Nhiều nguồn hiển thị “ĐÃ KÍCH HOẠT”.
- Không rõ đó là:
  - Có code connector.
  - Đã cấu hình token.
  - Đã được duyệt.
  - Đã kết nối thật.
  - Hay chỉ hỗ trợ mở link thủ công.
- Các nguồn có phương thức thủ công cũng hiển thị “ĐÃ KÍCH HOẠT”.

Yêu cầu:

- Audit từng connector có trong repository:
  Shopify own store, competitor store, Meta Ad Library, TikTok Creative Center,
  TikTok Commercial Content API, Google Ads Transparency, Google Trends,
  CSV/JSON Importer và các nguồn khác.
- Với mỗi connector, phân biệt:
  - Implementation status.
  - Access method: API / manual / extension / provider / CSV.
  - Configuration status.
  - Approval status.
  - Connection status.
  - Data mode: demo / mock / real.
  - Coverage theo quốc gia và loại dữ liệu.
  - Last verified.
  - Last successful sync.
  - Tài liệu nguồn.
  - Fallback.
- Không để “chỉ cần nhập token” tạo hiểu lầm rằng có thể lấy mọi quảng cáo
  thương mại ở mọi quốc gia.
- Không hard-code quota hoặc phạm vi như fact nếu chưa được xác minh.
- Không gọi “đã kết nối” nếu chưa có kết quả kết nối thực.
- Nếu chỉ mở link thủ công, mô tả rõ là thủ công.
- Nếu CSV/JSON importer chưa hoạt động, triển khai đúng phạm vi hoặc đánh dấu
  chưa hỗ trợ; không dùng trạng thái activated chỉ vì có dòng trong bảng.
- Kiểm tra link Docs; link tài liệu nội bộ không được tạo thành URL sai hoặc
  link hỏng.

Kiểm thử:

- Chưa cấu hình / token sai / chờ duyệt / kết nối thành công / mất kết nối.
- Nguồn chỉ manual.
- Source coverage không hỗ trợ country.
- Demo/mock không hiển thị thành dữ liệu thật.

C2. XỬ LÝ WEBSITE CHẶN BOT VÀ JOB THU THẬP

Yêu cầu:

- Kiểm tra implementation của worker, scheduler, queue và source adapters.
- Phân biệt:
  403, 429, CAPTCHA/challenge, login required, timeout, source down,
  parser unsupported, invalid data và policy restriction.
- Phát hiện trường hợp HTTP 200 nhưng nội dung thực tế là challenge page.
- Với 429: xử lý Retry-After khi có, backoff và giới hạn retry.
- Với CAPTCHA, login wall, 403 hoặc challenge: đưa về blocked/needs review,
  dừng hoặc hạn chế job theo policy; không retry vô hạn.
- Không tự vượt CAPTCHA, dùng credential người khác, giả mạo fingerprint,
  xoay proxy để né chặn hoặc bỏ qua giới hạn nguồn.
- Cho user:
  - Mở link nguồn.
  - Lưu dữ liệu đang nhìn thấy bằng extension khi phù hợp.
  - Nhập thủ công.
  - Import CSV nếu nguồn và quyền cho phép.
- Một lần crawl lỗi không được:
  - Xóa giá cũ.
  - Đánh dấu sản phẩm đã xóa.
  - Đánh dấu ad đã dừng.
  - Tạo thay đổi giá giả.
- Hiển thị last attempted, last successful, error category và độ mới dữ liệu.
- Có rate limit theo source/domain, timeout, response size cap,
  circuit breaker và khả năng dừng connector.
- Các thông số hiển thị trên Dashboard và Source Matrix phải nói rõ phạm vi.
  Ví dụ 1 request / 2,5 giây so với 1 request / 5 giây/domain nếu cả hai
  cùng tồn tại.
- Không hiển thị “SSRF Prevention: Bật” hoặc “Circuit Breaker: CLOSED”
  như fact nếu chưa dựa trên trạng thái thực tế hoặc kiểm chứng phù hợp.
- Nếu là demo, gắn nhãn mô phỏng.

Kiểm thử với fixture/mock:

- 200 hợp lệ.
- 200 challenge.
- 403.
- 429 có và không có Retry-After.
- Timeout, redirect, parser thiếu trường.
- Lần crawl thành công → lần sau thất bại: dữ liệu thành công vẫn được giữ.
- Retry, cancel, duplicate job và restart worker.
- Circuit breaker và recovery.
- Logs không lộ token/cookie.

C3. EXTENSION CHROME

Kiểm tra xem extension hiện đã thực sự có source, build và kết nối hay chưa.

Nếu có:

- Kiểm tra Manifest V3, quyền tối thiểu, local/prod API và auth.
- Kiểm tra người dùng chủ động mở trang → phân tích → xem trước → chỉnh sửa
  → chọn workspace → lưu → thấy kết quả trên dashboard.
- Kiểm tra lưu link và ghi chú quảng cáo; không khẳng định đọc được mọi nguồn.
- Kiểm tra duplicate, variant, country, source URL, thời gian quan sát.
- Kiểm tra unsupported page, bị chặn, API offline, token hết hạn,
  quyền truy cập bị từ chối và service worker restart.
- Không gửi toàn bộ DOM, cookie, localStorage, thông tin nhạy cảm hoặc form
  values về server.
- Không phân tích mọi tab tự động khi user chưa yêu cầu.
- Kiểm tra trạng thái demo và dữ liệu thật.

Nếu extension chưa có hoặc chưa hoàn chỉnh:

- Thực hiện các phần khả thi theo đặc tả.
- Nếu không thể hoàn thiện do điều kiện môi trường, báo rõ phần còn thiếu,
  đưa ra fallback và không ghi extension đã hoạt động.
- Cung cấp hướng dẫn build và cài unpacked.
- Không tự ý cài extension vào trình duyệt của người dùng.

C4. BẢO MẬT CÁC URL THU THẬP

Kiểm tra và bổ sung bảo vệ SSRF nếu chưa có:

- Chỉ cho phép HTTP/HTTPS.
- Chặn localhost, private IP, link-local, metadata service, IPv4 và IPv6.
- Kiểm tra DNS và từng redirect; xử lý DNS rebinding.
- Nếu dùng browser rendering, áp dụng giới hạn với subresources và mạng nội bộ.
- Không truyền credential nội bộ sang website đối thủ.
- Có timeout, response limit, redirect limit.
- Test các trường hợp URL nguy hiểm bằng môi trường kiểm thử.

Không khẳng định “SSRF protection đã bật” chỉ vì có UI label.

============================================================
PHẦN D — NGHIỆP VỤ VÀ CÁC MÀN HÌNH
============================================================

D1. EMPTY STATE VÀ ERROR STATE

Lỗi quan sát:

- Workspace UK không có sản phẩm nhưng màn hình Sản phẩm chỉ hiện bộ lọc
  và vùng trắng, không giải thích.

Yêu cầu:

- Xây empty/loading/error/no-search-results states rõ ràng cho tất cả màn hình.
- Phân biệt:
  - Workspace chưa có dữ liệu.
  - Đang tải.
  - API lỗi.
  - Bộ lọc không có kết quả.
  - Nguồn chưa kết nối.
  - Dữ liệu cũ hoặc không thể refresh.
- Cho CTA phù hợp:
  thêm sản phẩm, thêm store, mở hướng dẫn extension, nhập CSV hoặc xóa bộ lọc.
- Không hiển thị empty state như lỗi và ngược lại.

D2. QUỐC GIA, TIỀN TỆ VÀ THỊ TRƯỜNG

Lỗi quan sát:

- Bộ lọc sản phẩm chỉ thấy US, GB và AU.
- Form thêm store có US, GB, AU, DE nhưng chưa đầy đủ các nước liên quan.
- Sản phẩm hỗ trợ cả châu Âu nhưng cách chọn quốc gia chưa đồng nhất.

Yêu cầu:

- Dùng danh sách quốc gia thống nhất giữa các form, filters, workspaces,
  sources, product observations và reports.
- Hỗ trợ chọn US, GB, AU và các quốc gia châu Âu theo yêu cầu.
- Có tìm kiếm theo tên hoặc mã quốc gia.
- Không dùng EU như một quốc gia thay cho DE, FR, NL...
- Lưu market được chọn và market thực tế quan sát được nếu xác định.
- Giá phải giữ nguyên currency gốc.
- Khi quy đổi, lưu tỷ giá, nguồn, thời điểm và hiển thị rõ là quy đổi.
- Không so sánh tự động hai giá khác currency, variant hoặc điều kiện nếu chưa
  chuẩn hóa và xác minh.
- Không giả định shipping/thuế/offer giống nhau giữa các quốc gia.

D3. PRODUCT DETAILS VÀ SNAPSHOT LỊCH SỬ

Lỗi quan sát:

- Bấm “Xem chi tiết & Snapshot lịch sử” nhưng popup chỉ thấy mô tả, offer,
  shipping, variants và thay đổi giai đoạn; chưa thấy lịch sử snapshot.

Yêu cầu:

- Kiểm tra chức năng và dữ liệu hiện có.
- Nếu có snapshot:
  hiển thị timeline/bảng gồm giá, currency, variant, market, thời điểm,
  source URL, collection method và trạng thái.
- Nếu chưa có: hiển thị “Chưa có lịch sử quan sát”.
- Nếu tính năng chưa được triển khai, hoàn thiện hoặc đổi nhãn rõ ràng
  và báo trạng thái chưa hỗ trợ.
- Không tạo snapshot giả để lấp UI.
- Nếu lần thu thập lỗi, giữ observation cũ và hiển thị lỗi riêng.
- Các trạng thái nghiên cứu cần hiển thị tiếng Việt dễ hiểu; kiểm soát quyền
  thay đổi và ghi nhận lịch sử.

D4. FORM GHI NHẬN QUẢNG CÁO

Form hiện có advertiser, platform, hook, pain point, benefit, proof và source URL.

Bổ sung:

- Workspace.
- Quốc gia quan sát.
- Sản phẩm liên quan.
- Landing page.
- Ngày/giờ quan sát.
- Trạng thái theo nguồn.
- Định dạng quảng cáo.
- Người ghi nhận.
- Nội dung quảng cáo gốc và ghi chú riêng.
- Evidence/verification state.
- Các trường chưa biết được để trống.
- Validate URL và thông báo lỗi rõ ràng.
- Kiểm tra duplicate khi có external ID/source URL.
- Không mặc định trạng thái “đang chạy”.
- Có form nhập nhanh và phần nâng cao để tránh làm giao diện quá nặng.
- Kiểm thử lưu, reload và phân quyền bằng test data trong môi trường test.

D5. EXPERIMENT VÀ SỐ LIỆU HIỆU QUẢ

Vấn đề quan sát:

- Một experiment hiển thị ROAS 3,26x nhưng phần đánh giá ghi 3,25x.
- Experiment khác hiển thị 3,77x nhưng mô tả ghi 3,76x.
- Một experiment CPA 92,86 USD so với mục tiêu 85 USD, ROAS đạt mục tiêu,
  nhưng quyết định Scale chưa nêu rõ CPA không đạt.

Yêu cầu:

- Xác định nguồn số liệu trong card và mô tả.
- Dùng cùng quy tắc rounding cho metric tính tự động.
- Ghi chú thủ công phải thể hiện là ghi chú, không giả làm số liệu realtime.
- Cho biết dữ liệu từ nền tảng ads hay Shopify, thời gian, currency,
  attribution window và thời điểm đồng bộ.
- Tính và hiển thị riêng:
  - CPA đạt/chưa đạt mục tiêu.
  - ROAS đạt/chưa đạt mục tiêu.
  - Chi phí, doanh thu và số đơn theo nguồn.
- Không tự kết luận scale chỉ dựa vào một chỉ số.
- Không cộng trùng số đơn từ Shopify và nền tảng ads.
- Nếu dữ liệu demo, gắn nhãn demo tại chính experiment và report.

D6. DASHBOARD ƯU TIÊN CÔNG VIỆC NGƯỜI DÙNG

Yêu cầu cải thiện bố cục:

- Ưu tiên thông tin thực sự hữu ích cho researcher:
  - Sản phẩm mới.
  - Sản phẩm chờ nghiên cứu hoặc quyết định.
  - Dữ liệu thiếu.
  - Thay đổi giá có thể xác minh.
  - Quảng cáo mới được team lưu.
  - Nhiệm vụ phụ trách.
  - Cảnh báo nguồn bị lỗi/chặn.
- Đưa chi tiết kỹ thuật về circuit breaker, SSRF, queue sang khu vực
  Nguồn & Hệ thống; dashboard chỉ hiện cảnh báo/tóm tắt khi cần.
- Không tạo thêm các chỉ số giả nếu chưa có dữ liệu.
- Cung cấp CTA rõ:
  “Thêm store”, “Thêm sản phẩm”, “Lưu quảng cáo” và
  “Hướng dẫn extension”, tùy chức năng thực tế.

============================================================
PHẦN E — UI/UX, ACCESSIBILITY VÀ RESPONSIVE
============================================================

E1. ĐIỀU HƯỚNG

Lỗi quan sát:

- Menu ngang có nhiều mục và các mục cuối bị khuất tại kích thước cửa sổ
  đang sử dụng.

Yêu cầu:

- Thiết kế lại navigation phù hợp desktop và tablet:
  sidebar, menu nhóm, overflow menu hoặc giải pháp hợp lý.
- Người dùng phải dễ nhận ra các mục còn lại.
- Không ẩn mất chức năng khi viewport nhỏ.
- Thể hiện trang đang chọn.
- Hỗ trợ keyboard và có accessible labels.
- Giữ điều hướng nhất quán giữa workspace và trang.

E2. NGÔN NGỮ

- Ưu tiên tiếng Việt dễ hiểu.
- Thuật ngữ tiếng Anh có thể đặt trong tooltip hoặc phần mô tả.
- Thống nhất cách gọi giữa màn hình và form.
- Không hiển thị trực tiếp enum như discovered/researching/proposed
  nếu có thể hiển thị nhãn tiếng Việt.
- Xóa các mô tả kỹ thuật không giúp người dùng ra quyết định.
- Thông tin Node.js/Next.js/kiến trúc máy không cần đặt ở footer nghiệp vụ;
  chuyển sang trang System Info nếu hữu ích.

E3. ACCESSIBILITY

Lỗi quan sát:

- Popup chi tiết sản phẩm có nút đóng dạng icon nhưng không có tên trong
  cây truy cập.

Yêu cầu:

- Thêm tên rõ ràng cho icon buttons.
- Kiểm tra modal/dialog role, tên dialog, focus ban đầu, focus trap,
  Escape và trả focus về vị trí mở khi đóng.
- Tất cả input có label thực sự liên kết, không chỉ placeholder.
- Kiểm tra keyboard navigation, focus visible và color contrast.
- Không dùng màu sắc làm dấu hiệu duy nhất của trạng thái.

E4. RESPONSIVE

- Kiểm tra desktop, laptop, tablet và mobile với breakpoint thực tế.
- Bảng rộng phải có cách cuộn hoặc trình bày phù hợp.
- Form/dialog không bị cắt hoặc nằm ngoài màn hình.
- Menu, workspace selector và các CTA dùng được bằng chuột và bàn phím.
- Ghi rõ kích thước và trình duyệt đã kiểm tra; không nói “đã responsive”
  nếu chưa test.

============================================================
PHẦN F — KIỂM THỬ VÀ CHỐNG REGRESSION
============================================================

F1. TẠO TEST TÁI HIỆN LỖI

Trước hoặc trong quá trình sửa, bổ sung các test có ý nghĩa cho:

1. Product card → đúng product trong Unit Economics và Scorecard.
2. Workspace US → UK → US, dashboard không lẫn dữ liệu.
3. Unit Economics không tự tạo doanh thu vượt gross khi không có khoản thu thêm.
4. Cost scenario gắn đúng product/market.
5. Ranking thống nhất với score và xử lý incomplete.
6. Nguồn manual/demo/real hiển thị đúng trạng thái.
7. Challenge/403/429 không ghi đè dữ liệu thành công trước đó.
8. Empty state, filter quốc gia và trạng thái không có dữ liệu.
9. Product snapshot hiển thị lịch sử hoặc empty state.
10. Form ads lưu đúng market, source, evidence và không mặc định active.
11. Experiment metric và status không mâu thuẫn.
12. Modal có tên nút đóng và hoạt động bằng keyboard.
13. Tenant isolation và các URL SSRF quan trọng.

F2. KIỂM THỬ LUỒNG ĐẦU CUỐI

Dùng dữ liệu test có thể xóa hoặc môi trường test:

- Tạo workspace test.
- Thêm store.
- Thêm hoặc import sản phẩm.
- Lưu quảng cáo thủ công và gắn với sản phẩm.
- Kiểm tra chi tiết, source và snapshot.
- Tạo scorecard.
- Tạo cost scenario.
- So sánh sản phẩm.
- Tạo experiment test nếu chức năng hỗ trợ.
- Kiểm tra dashboard/report.
- Kiểm tra chuyển workspace và quyền user.
- Export, sau đó kiểm tra nội dung file và ngăn CSV formula injection.
- Nếu có extension: kiểm tra luồng extension → dashboard.

Không dùng dữ liệu công ty thật để tạo hoặc xóa dữ liệu thử nghiệm nếu
chưa xác định môi trường test phù hợp.

F3. CHECKS BẮT BUỘC

Chạy các kiểm tra phù hợp với repository:

- Dependency install theo lockfile nếu cần.
- Lint.
- Typecheck.
- Unit tests.
- Integration tests.
- E2E tests khả dụng.
- Build dashboard, worker và extension.
- Migration test.
- Kiểm thử giao diện ở nhiều viewport.
- Kiểm tra console errors liên quan ứng dụng.

Nếu có warning do extension trình duyệt bên thứ ba gây ra, tách biệt với lỗi app.
Không quy lỗi của browser extension khác cho source Commerce Research Hub
khi chưa có bằng chứng.

Nếu test không chạy được, ghi rõ:
- Lệnh.
- Lỗi.
- Nguyên nhân.
- Điều kiện cần để chạy lại.
- Tác động đến độ tin cậy.

============================================================
PHẦN G — BÀN GIAO
============================================================

Sau khi hoàn thành, trả về báo cáo có cấu trúc:

1. TÓM TẮT
   - Những vấn đề đã sửa.
   - Những phần được cải tiến.
   - Đánh giá khả năng sử dụng sau sửa.

2. BẢNG ĐỐI CHIẾU TỪNG HẠNG MỤC
   - ID: A1, A2... E4.
   - Trạng thái: đã sửa / không tái hiện / bị chặn / chưa thực hiện.
   - Nguyên nhân.
   - Giải pháp.
   - Test xác minh.
   - Nếu chưa hoàn thành: lý do và bước tiếp theo.

3. CÁC FILE QUAN TRỌNG ĐÃ THAY ĐỔI
   - Nêu file và mục đích, không cần liệt kê file routine không cần thiết.

4. KẾT QUẢ KIỂM THỬ
   - Lệnh và kết quả thực tế.
   - Các trường hợp đã test bằng mock/fixture.
   - Các trường hợp đã test trên tích hợp thực.
   - Các trường hợp chưa test.

5. INTEGRATION STATUS
   - Connector nào thực sự hoạt động.
   - Connector nào mới có manual fallback hoặc mock.
   - Credential, quyền hoặc approval còn thiếu.
   - Thị trường và loại dữ liệu đã được xác minh.

6. CÁCH CHẠY
   - Local setup.
   - Migration/seed nếu cần.
   - Chạy dashboard và worker.
   - Build/cài extension.
   - Cách kiểm tra lại các lỗi đã sửa.

7. RỦI RO VÀ GIỚI HẠN
   - Security, data quality, crawl limitations, provider access và deploy.
   - Không tuyên bố production-ready nếu còn blocker hoặc chưa kiểm thử đủ.

QUY TẮC LÀM VIỆC CUỐI CÙNG

- Không dừng lại sau khi lập kế hoạch; hãy thực hiện sửa, chạy kiểm thử
  và hoàn thành những phần có thể làm trong môi trường hiện tại.
- Không chỉ sửa giao diện để che lỗi dữ liệu hoặc logic.
- Không sửa test để che giấu lỗi.
- Không dùng số liệu giả mà không đánh dấu.
- Không phá dữ liệu hoặc thay đổi không liên quan của người dùng.
- Nếu một mục đã hoạt động đúng, cung cấp bằng chứng kiểm tra thay vì
  sửa không cần thiết.
- Nếu bị chặn bởi quyền truy cập hoặc credential, tiếp tục hoàn thành các
  phần độc lập và báo chính xác phần còn lại; không tự tuyên bố đã xong.