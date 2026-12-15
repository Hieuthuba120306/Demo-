# WONDERLAB — Kế hoạch triển khai

Phạm vi/công nghệ đã được người dùng duyệt. Cập nhật: SePay VietQR hoặc COD; vận chuyển chỉ
qua GHN (kế hoạch ban đầu có giao thủ công, GHTK, Viettel Post, sau đó đã bỏ). Đã đổi database
sang MySQL theo yêu cầu mới. Toàn bộ các bước dưới đây đã hoàn thành.

1. Nền dữ liệu + API: MySQL riêng, migrations, seed catalogue (60 sản phẩm lúc đó, nay 72), kiểm tra ràng buộc.
2. Xác thực: scrypt, session MySQL, CSRF, rate limit, CLI Admin và integration tests.
3. Catalogue: đọc/quản lý sản phẩm, danh mục và đánh giá đã mua.
4. Commerce: giỏ hàng/địa chỉ/voucher, checkout transaction, idempotency, worker hết hạn.
5. SePay VietQR: cấu hình bắt buộc, QR và webhook raw-body xác thực; kiểm tra tranh chấp.
6. Vận chuyển: adapter GHN theo tài liệu chính thức, bật khi có cấu hình.
7. Frontend: tài khoản, giỏ server, checkout, VietQR, đơn hàng và đánh giá; giữ gallery/3D.
8. Kiểm thử xuyên suốt, rà soát code, cập nhật ERD/API/hướng dẫn/verification.md.
9. Sau V1: Google login, quên mật khẩu OTP, COD, miễn phí vận chuyển, voucher quà dùng chung, trang quản trị và triển khai Vercel + TiDB Cloud (migration 011).

Checkpoint: tests logic trước implementation; integration trên MySQL thật cho transaction,
quyền truy cập và cạnh tranh; browser cho luồng Customer; không tuyên bố live provider khi chưa test.

Chuyển MySQL: schema/driver/query → kiểm thử cạnh tranh → export/import đối chiếu
→ ERD/docs → khởi động lại server. Đã hoàn tất ngày 2026-12-09.
