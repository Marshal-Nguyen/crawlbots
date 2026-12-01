# Commerce Research Hub — Phạm vi sử dụng sau audit

Ngày cập nhật: 11/11/2026.

Các luồng nhập sản phẩm, tính lợi nhuận, nhập CSV và xuất CSV đã được sửa và kiểm tra trên môi trường local riêng. Công ty có thể dùng bản này để nghiệm thu quy trình nghiên cứu thủ công. Chưa đủ bằng chứng để mở truy cập công khai hoặc coi các nguồn bên ngoài là đã kết nối.

Chính kiến của tôi: chọn nghiệm thu nội bộ trước vì các luồng thủ công đã có kết quả đối chiếu, còn quyền truy cập nguồn và phân quyền người dùng chưa được xác nhận.

## Ai dùng và dùng như thế nào

Team nghiên cứu chọn workspace, nhập sản phẩm hoặc dán CSV/JSON, xem trước rồi xác nhận. Lỗi lưu giữ nguyên nội dung để sửa. Dữ liệu đã lưu có thể mở lại và xuất ra bảng tính. Sản phẩm nhập tay được ghi nhận là do người dùng nhập.

Team phân tích nhập giả định chi phí và CPA dự kiến. Hệ thống hiển thị riêng lợi nhuận sau CPA và phần đóng góp mục tiêu. Chi phí cố định của công ty chưa nằm trong phép tính này.

Team vận hành theo dõi hàng đợi. Nguồn chưa được cho phép, nguồn chặn truy cập hoặc dữ liệu thiếu phải hiện trạng thái tương ứng. Không coi tác vụ đang chờ là đã hoàn thành. Bản ghi mẫu và phần minh họa giám sát được ghi nhãn.

## Những thay đổi có thể kiểm tra

- Form tạo sản phẩm đã lưu được và còn dữ liệu sau tải lại trang. Lỗi server giữ nguyên form và hiện mã yêu cầu.
- Lợi nhuận sau quảng cáo sử dụng CPA đã nhập; mục tiêu lợi nhuận được trình bày riêng.
- Nhập CSV hỗ trợ dấu phẩy trong ngoặc kép, xuống dòng và tiếng Việt; có bước xem trước và thông báo dòng bị bỏ qua.
- Xuất CSV tải được file thật và đối chiếu được với bản ghi vừa nhập.
- Workspace chưa có sản phẩm hiển thị trạng thái trống, không báo đã hoàn thành đánh giá.
- Ma trận nguồn phân biệt luồng thủ công với kết nối chưa triển khai hoặc chưa nghiệm thu.

Chính kiến của tôi: dùng nhập tay/CSV làm luồng chính trong giai đoạn nghiệm thu vì đây là các luồng đã được kiểm tra đầy đủ hơn collector và extension.

## Rủi ro làm thay đổi quyết định triển khai

**Chưa có đăng nhập và phân quyền người dùng.** Việc lọc workspace hiện có không thay thế quyền truy cập. Chưa mở hệ thống cho người ngoài hoặc đưa dữ liệu nhạy cảm của công ty vào bản này.

**Chưa có kết nối tài khoản nền tảng được nghiệm thu.** Shopify, Meta và TikTok chưa cung cấp bằng chứng dữ liệu tài khoản thực. Cấu hình khóa không tự làm cho phần tích hợp còn thiếu trở thành hoạt động.

**Thu thập web chưa được xác nhận thành công với nguồn kinh doanh thực.** Một trang sandbox cho phép thu thập đã trả kết quả thiếu dữ liệu xác nhận. Extension đã build được nhưng chưa chạy xuyên suốt trong Chrome profile thử nghiệm.

Chính kiến của tôi: chưa triển khai public; chỉ chuyển giai đoạn sau khi Team kỹ thuật xác nhận quyền người dùng, lưu trữ vận hành và từng nguồn thực.

## Thứ tự giai đoạn tiếp theo

Giai đoạn 1: Team nghiên cứu nghiệm thu nhập sản phẩm, chi phí, chấm điểm và export bằng dữ liệu thử riêng.

Giai đoạn 2: Team kỹ thuật hoàn thiện đăng nhập/phân quyền, lưu trữ vận hành, sao lưu và Chrome Extension; Team vận hành xác nhận quyền sử dụng từng nguồn.

Giai đoạn 3: Team kỹ thuật và Team nghiên cứu đối chiếu dữ liệu tài khoản đã cấp quyền, sau đó mới đề xuất phạm vi triển khai.

Cơ cấu chi phí gồm hạ tầng lưu trữ/vận hành, quyền truy cập hoặc nhà cung cấp dữ liệu nếu cần, và bảo trì tích hợp. Phạm vi dịch vụ bên ngoài chưa được lựa chọn.

[Bằng chứng kiểm thử, giới hạn và hướng dẫn kỹ thuật](CRH_Audit_Implementation_Report.md).
