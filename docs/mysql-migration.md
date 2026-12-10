# Chuyển PostgreSQL sang MySQL

Ứng dụng hiện dùng MySQL 8.4 LTS + mysql2; Express/API giữ nguyên. Chỉ công cụ export
một lần gọi `psql` trong Docker; runtime và dependencies không còn `pg`.

## Cài mới

Làm theo [backend-setup.md](backend-setup.md), không cần chạy các công cụ chuyển dữ liệu.
Compose project `wonderlab-mysql`, port 53306, volume `wonderlab-mysql-data` riêng.

## Có dữ liệu PostgreSQL cũ

1. Sao lưu code/cấu hình PostgreSQL và volume/DB nguồn. Dừng toàn bộ process ghi vào
   cả nguồn và đích (Express/worker/replica). Giữ bảo trì trong suốt export/import/đối chiếu.
2. Cấu hình `.env` cho MySQL: MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, DATABASE_URL,
   TEST_DATABASE_URL. Mật khẩu trong URL cần URL-encode nếu có ký tự đặc biệt.
3. Khởi tạo MySQL và schema; **chưa seed**. Đích phải chưa có bản ghi ở cả 20 bảng.
4. Export rồi import bằng các lệnh dưới. File snapshot chứa hash mật khẩu/session/payload
   nếu nguồn có dữ liệu, được tạo quyền 0600; lưu ngoài Git và hạn chế quyền thư mục.
5. Sau khi import đối chiếu thành công, chạy seed lặp an toàn, tests, ERD rồi bật server.
   Không bật ghi đồng thời vào PostgreSQL. Giữ volume cũ cho tới khi hết thời gian lưu backup.

```bash
docker compose up -d db
npm run db:migrate
npm run db:export:postgres -- --container wonderlab-db-1 --output /private/path/export.json
npm run db:import:postgres -- /private/path/export.json
npm run db:seed
npm run db:erd
npm start
```

Exporter mặc định database/user `wonderlab`; có `--database` và `--user` khi khác tên.
Một SELECT lấy snapshot nhất quán trên 20 bảng. Import giữ nguyên ID, hash, JSON, số tiền,
trạng thái; thời gian chuẩn hóa UTC mili giây để khớp DATETIME(3). Khóa ngoại luôn bật.
Mỗi hàng được đọc lại/đối chiếu trước COMMIT; lỗi insert, thiếu cột, sai dữ liệu hoặc đích
không rỗng làm dừng import. Không tự xóa hay merge dữ liệu đích. Không nhập schema_migrations
PostgreSQL vào MySQL; schema hai engine được quản lý riêng.

Các lựa chọn chuyển kiểu/khóa/giao dịch: [ADR-002](decisions/002-mysql.md).

## Lượt chuyển local ngày 2026-12-09

Đã dừng server PostgreSQL trước snapshot cuối, nhập và đối chiếu thành công 5 danh mục,
60 sản phẩm, 66 ảnh, giữ nguyên ID/nội dung; nguồn chưa có khách hàng/đơn/thanh toán.
Seed lại không sửa dữ liệu đã có. Website local chạy MySQL tại http://localhost:4180.

Volume nguồn `wonderlab_wonderlab-data` được giữ nguyên. Bản sao local trong
`.local-backups/postgresql-before-mysql/` (gitignored, thư mục 0700) gồm source backend cũ,
compose, cấu hình riêng và snapshot cuối. Không đưa thư mục này vào báo cáo/commit.

Nếu phải quay lại: dừng server MySQL, đánh giá dữ liệu phát sinh sau thời điểm chuyển,
sao lưu MySQL trước, khôi phục đúng code/config PostgreSQL tương ứng và khởi động nguồn.
Không tự đảo kết nối khi MySQL đã có giao dịch mới: PostgreSQL cũ không chứa các giao dịch đó.
