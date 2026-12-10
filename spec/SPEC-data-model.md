# Spec: data-model — V1

Trạng thái: Đã triển khai trong mã nguồn. Thuộc module `data-model`; kế thừa `common.md`.

## Mục tiêu

Thiết kế MySQL cho toàn bộ thực thể TMĐT, có PK/FK và quy tắc nhất quán.
Thiết kế chi tiết/ERD ở `../docs/database-design.md` là hợp đồng dữ liệu của module.

## Đầu ra, cấu trúc và lệnh

- Migration SQL và lịch sử migration ở `server/db/migrations/`.
- Seed ở `server/scripts/`, đọc dữ liệu sản phẩm hiện có, giữ slug và đường dẫn ảnh.
- `npm run db:migrate`, `npm run db:seed`; cấu trúc/style theo `common.md`.
- Không seed đánh giá mẫu thành giao dịch mua hàng/khách thật; tồn kho seed phải có giá trị
  cấu hình rõ là dữ liệu demo vì nguồn hiện tại chưa có số lượng kho.

## Nghiệm thu và kiểm thử

- Migration chạy được trên DB rỗng; chạy lại không áp dụng trùng; có lock khi migrate.
- Seed chạy lại không nhân bản dữ liệu và không ghi đè tồn kho/giá Admin đã chỉnh.
- FK, unique và check từ chối orphan, giỏ trùng dòng, tồn kho âm, rating ngoài 1–5.
- ERD/từ điển dữ liệu khớp migration; index cho FK và truy vấn nghiệp vụ phổ biến.
- Integration test kiểm tra các ràng buộc và rollback trên DB test riêng.

## Ranh giới và câu hỏi

Không thiết kế lưu thông tin thẻ ngân hàng. Danh mục phẳng, mỗi sản phẩm thuộc một danh mục
theo dữ liệu hiện có; chưa bao gồm biến thể SKU/multi-warehouse. Nếu phát sinh cần delta.
Tồn kho ban đầu là dữ liệu demo cấu hình, không được mô tả là tồn kho thực tế.
