# Tiến độ

- [x] Database, ERD, migration và seed.
- [x] API core và cấu hình an toàn.
- [x] Identity và kiểm thử phân quyền/CSRF/session.
- [x] Catalogue, Admin API và review.
- [x] Giỏ, địa chỉ, voucher và checkout có concurrency tests.
- [x] SePay VietQR, webhook và kiểm thử tiền sai/gửi lặp/đến muộn.
- [x] Vận chuyển qua GHN.
- [x] Trang quản trị: sản phẩm & nhóm, danh mục, đơn hàng, voucher, khách hàng, đóng gói.
- [x] Lưu yêu thích, lịch sử xem, quà tặng, bản nháp đánh giá theo tài khoản (migration 010).
- [x] Frontend và kiểm thử browser.
- [x] Tài liệu, khó khăn, rà soát và báo cáo giới hạn thực tế.
- [x] Đăng nhập Google, quên mật khẩu bằng OTP qua SMTP, thanh toán COD.
- [x] Miễn phí vận chuyển từ 500.000 đ và voucher quà Noel dùng chung (migration 011).
- [x] Triển khai Vercel + TiDB Cloud, ảnh upload lưu trong DB, admin chỉ vào trang quản trị.

## Việc kỹ thuật còn tồn

- [ ] Cập nhật 2 test integration và 2 test browser về quà Noel cho khớp voucher dùng chung; làm ổn định
  `customer.spec.js` (CI trên `main` đang đỏ, xem [verification.md](../verification.md)).
- [ ] Cài Vercel GitHub App trên tài khoản chủ repo để tự deploy khi push `main`.
- [ ] Gửi thử email quên mật khẩu bằng một tài khoản thật sau khi cấu hình SMTP trên Vercel.

## Nghiệm thu ngoài hệ thống — cần thông tin người dùng

- [ ] Nhập cấu hình SePay/ngân hàng và URL HTTPS public; chạy Test mode nhà cung cấp.
- [ ] Nhập credential, thông tin kho và dịch vụ GHN; kiểm thử sandbox.
- [ ] Nhập cân nặng/kích thước thực tế sản phẩm trước khi mở phí tự động.
- [ ] Kiểm chứng giao dịch/vận đơn live theo môi trường và tài khoản người dùng chọn.

Các ô trên là việc cấu hình/nghiệm thu thật, không được thay bằng kết quả mock trong test suite.
