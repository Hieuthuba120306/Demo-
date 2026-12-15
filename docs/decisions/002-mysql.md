# ADR-002: Chuyển database sang MySQL 8.4 LTS

Ngày: 2026-12-09. Trạng thái: Đã triển khai theo yêu cầu thay đổi tech stack của người dùng.
Thay thế phần PostgreSQL/pg của ADR-001. Express và hợp đồng HTTP hiện có giữ nguyên.

- MySQL 8.4, InnoDB, utf8mb4_0900_ai_ci; mysql2/promise, SQL tham số hóa `?`.
- ID CHAR(36) ascii_bin; JSON native; DATETIME(3) UTC; tiền BIGINT được kiểm tra miền
  safe integer trước khi trả number. BOOLEAN được chuyển về boolean tại driver.
- Transaction READ COMMITTED, cùng một connection và row lock cho kho/voucher/đơn.
  READ COMMITTED giúp lần đọc hạn mức voucher sau khi chờ khóa thấy transaction vừa commit.
- MySQL không có RETURNING: helper ghi rồi đọc trên cùng transaction; không thêm bộ
  dịch cú pháp PostgreSQL khi chạy. Ảnh sản phẩm được lấy theo batch có ORDER BY position.
- Cập nhật 2026-12-14: bản triển khai Vercel dùng TiDB Cloud (tương thích MySQL) qua cùng driver mysql2;
  khác biệt xử lý trong `database-config.js`/`db.js` và migration, xem [vercel-tidb.md](../vercel-tidb.md).
- Unique payment đang hoạt động dùng generated column + UNIQUE; FK là constraint cấp bảng,
  CHECK được MySQL thực thi. Không dùng inline REFERENCES hoặc INSERT IGNORE che lỗi dữ liệu.
- MySQL DDL implicit commit: GET_LOCK, checksum và checkpoint theo statement thay cho
  transaction DDL toàn file. Không sửa migration đã áp dụng; thêm file phiên bản mới.
- Database/volume/project mới, export nhất quán từ PostgreSQL rồi import trong transaction,
  đối chiếu từng hàng trước COMMIT; giữ DB nguồn để khôi phục. Giờ chuẩn hóa mili giây.

Đổi collation làm tìm kiếm LIKE không phân biệt hoa/dấu. Unique email/slug cũng dùng
collation này; opaque key/hash/mã dùng binary collation. Import dừng và rollback nếu nguồn có xung đột không tương thích.

Nguồn: [mysql2](https://sidorares.github.io/node-mysql2/docs/documentation),
[InnoDB locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html),
[CHECK constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html),
[implicit commit](https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html).
