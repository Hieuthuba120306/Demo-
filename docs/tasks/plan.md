# WONDERLAB — Kế hoạch triển khai

Phạm vi/công nghệ đã được người dùng duyệt. Cập nhật: SePay VietQR; vận chuyển có cả
thủ công và cả GHN/GHTK/Viettel Post. Đã đổi database sang MySQL theo yêu cầu mới.

1. Nền dữ liệu + API: MySQL riêng, migrations, seed 60 sản phẩm hiện có, kiểm tra ràng buộc.
2. Xác thực: scrypt, session MySQL, CSRF, rate limit, CLI Admin và integration tests.
3. Catalogue: đọc/quản lý sản phẩm, danh mục và đánh giá đã mua.
4. Commerce: giỏ hàng/địa chỉ/voucher, checkout transaction, idempotency, worker hết hạn.
5. SePay VietQR: cấu hình bắt buộc, QR và webhook raw-body xác thực; kiểm tra tranh chấp.
6. Vận chuyển: quản lý thủ công; adapter GHN/GHTK/Viettel Post theo tài liệu chính thức, bật khi có cấu hình.
7. Frontend: tài khoản, giỏ server, checkout, VietQR, đơn hàng và đánh giá; giữ gallery/3D.
8. Kiểm thử xuyên suốt, rà soát code, cập nhật ERD/API/hướng dẫn/kho-khan.md.

Checkpoint: tests logic trước implementation; integration trên MySQL thật cho transaction,
quyền truy cập và cạnh tranh; browser cho luồng Customer; không tuyên bố live provider khi chưa test.

Chuyển MySQL: schema/driver/query → kiểm thử cạnh tranh → export/import đối chiếu
→ ERD/docs → khởi động lại server. Chi tiết: docs/spec/SPEC-mysql-migration.md.
