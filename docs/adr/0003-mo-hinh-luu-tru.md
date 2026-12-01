# ADR 0003: Mô hình lưu trữ hiện tại và giới hạn

Trạng thái: Đã áp dụng, cần xem lại khi dữ liệu tăng · Ngày: 16/11/2026

## Bối cảnh

Repository nghiệp vụ (`packages/db/src/repository.ts`) viết theo kiểu thao tác trên mảng trong bộ nhớ. Để chạy trên PostgreSQL mà không viết lại toàn bộ, `withPostgresPersistence` (`packages/db/src/postgres.ts`) bọc từng phương thức: mỗi thao tác ghi khóa toàn cục (`pg_advisory_xact_lock`), nạp mọi bản ghi, chạy phương thức, rồi ghi lại các bản ghi thay đổi và xóa các bản ghi bị loại bỏ, tất cả trong một transaction.

## Quyết định

Giữ mô hình này ở giai đoạn hiện tại. Đo ngày 16/11/2026 với 496 sản phẩm, khoảng 1.000 job, 800 sự kiện audit (khoảng 2,3 MB JSON) và worker đang crawl: ghi trung vị 90 ms, đọc dưới 100 ms.

## Hệ quả

- Độ trễ mỗi thao tác ghi tăng tuyến tính theo tổng dữ liệu, và các thao tác ghi xếp hàng qua một khóa duy nhất. Ước lượng thành vấn đề ở khoảng vài chục store × nghìn sản phẩm có lịch sử giá.
- Dấu hiệu cần chuyển: ghi trung vị trên 500 ms, hoặc worker chờ khóa lâu hơn thời gian giãn cách crawl. Khi đó chuyển sản phẩm, lịch sử giá và job sang bảng SQL riêng có chỉ mục, giữ nguyên chữ ký các phương thức repository.
- Phương thức repository loại bỏ phần tử khỏi mảng sẽ xóa bản ghi thật trong database (hiện chỉ `deleteProduct`). Phương thức mới không được cắt bớt mảng chỉ để hiển thị.
