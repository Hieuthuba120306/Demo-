# Chuyển Express từ PostgreSQL sang MySQL

Trạng thái: Được người dùng yêu cầu, đã triển khai và kiểm thử local. Express, HTTP API và frontend giữ hợp đồng hiện có.

## Phạm vi

- MySQL 8.4 LTS, InnoDB, utf8mb4; mysql2/promise cho driver.
- SQL MySQL thật: khóa hàng, CHECK/FK, JSON, unique chống thanh toán/đơn trùng, giờ UTC.
- Migration có named lock và lưu tiến độ vì DDL MySQL có implicit commit.
- Dữ liệu PostgreSQL hiện tại được export nhất quán, nhập và đối chiếu trước khi chuyển server.
  Không xóa volume PostgreSQL cũ. MySQL dùng volume và cổng riêng, không đụng MySQL 3306 đã có trên máy.
- Chuyển các bài test hiện có sang MySQL thật; thêm test định dạng driver/schema/migration/data transfer.
- Cập nhật ERD, README/API/setup/ADR, kết quả kiểm thử và kho-khan.md.

## Nghiệm thu

- Không còn pg/PostgreSQL trong runtime hoặc truy vấn đang dùng; API request/response không đổi.
- Tồn kho/voucher, idempotency, session/CSRF, SePay và vận chuyển vẫn qua kiểm thử.
- Xác minh PK/FK/CHECK, unique payment đang hoạt động, UTC và JSON/boolean/tiền đúng kiểu.
- Migration và seed chạy lặp an toàn; dữ liệu nhập khớp nguồn, không ghi đè DB đích đã có dữ liệu.
- Website khởi động lại trên MySQL, readiness và luồng Customer qua browser.

## Trình tự

Driver + schema → migration/seed → identity/catalogue → commerce/payment/shipping →
data transfer → toàn bộ tests + ERD/docs → đổi server local.

Lệnh: npm run db:migrate, npm run db:seed, npm test, npm run test:integration,
npm run test:browser, npm run db:erd, npm run check.
