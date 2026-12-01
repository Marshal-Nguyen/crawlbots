# ADR 0002: File Excel phân tích đối thủ

Trạng thái: Đã áp dụng · Ngày: 16/11/2026

## Bối cảnh

Nhân viên phân tích cần lọc, pivot và so sánh dữ liệu nhiều store trong Excel hoặc Google Sheets. Số tổng hợp phải kiểm tra được và tự tính lại khi người dùng lọc hoặc sửa dữ liệu.

## Quyết định

- Một file `.xlsx` (thư viện `exceljs`), dữ liệu gốc dạng bảng phẳng (Sản phẩm, Biến thể, Lịch sử giá), số tổng hợp (Tổng quan store, Theo nhóm sản phẩm) là công thức `COUNTIFS/SUMIFS/MINIFS/MAXIFS` trỏ về bảng gốc.
- Mỗi ô công thức ghi kèm giá trị đã tính sẵn. Lý do: Excel mở file tải về ở Protected View, bản xem trước của Google Drive, Quick Look và ứng dụng điện thoại chỉ hiển thị giá trị lưu sẵn, không tính lại. Thiếu giá trị này, mọi ô giá tổng hợp hiện trống (lỗi đã gặp ngày 16/11/2026).
- Giá trị ghi sẵn được tính trong TypeScript theo đúng quy tắc của công thức. Test `tests/analysis-workbook.test.ts` đọc XML của file và so từng giá trị ghi sẵn với công thức được tính lại bằng HyperFormula, nên hai bên không thể lệch nhau mà không bị phát hiện.
- Nhóm sản phẩm dùng một bảng phân loại theo từ khóa chung cho mọi store (`packages/analysis/src/product-group.ts`); cột "Loại (theo store)" giữ cách store tự phân loại.
- Store được đánh dấu "store của công ty" là mốc so sánh; có thể có nhiều store công ty.

## Hệ quả

- `MINIFS/MAXIFS` cần Excel 2019/365 hoặc Google Sheets. Excel 2016 vẫn xem được số ghi sẵn nhưng báo `#NAME?` nếu tính lại.
- Thêm cột hay đổi vị trí cột ở trang Sản phẩm phải sửa các tham chiếu cột (A, C, G, I, L, T, V) trong `analysis-workbook.ts`; test sẽ báo nếu công thức và giá trị ghi sẵn lệch nhau.
