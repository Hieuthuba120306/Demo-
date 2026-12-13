# Kết quả kiểm tra — 2026-12-13

Môi trường: Node.js 24.19.0, MySQL 8.4 trong Docker, Google Chrome headless qua Playwright,
và CI trên GitHub Actions (Ubuntu, MySQL 8.4 trong Compose). Test chạy trên database riêng
`wonderlab_test`, không dùng dữ liệu thật.

| Kiểm tra | Lệnh | Kết quả |
|---|---|---|
| Cú pháp JavaScript | `npm run check` | Qua |
| Unit | `npm test` | 13/13 qua |
| HTTP + MySQL integration | `npm run test:integration` | 38/38 qua |
| Chrome | `npm run test:browser` | 38/38 qua |
| CI (job "Syntax, unit, MySQL integration and browser") | GitHub Actions | Qua trên `main` (PR #12) |

`npm run check` chỉ kiểm tra cú pháp, không phải kiểm tra kiểu TypeScript hay kiểm toán bảo mật.

## Hành vi đã có test

**Tài khoản và phân quyền**
- Đăng ký không nhận quyền Admin; mật khẩu băm scrypt, email chuẩn hóa và duy nhất.
- Cookie phiên HttpOnly; hết hạn, đăng xuất, bị khóa đều làm phiên mất hiệu lực. CSRF/Origin sai bị chặn.
- Đăng nhập Google: kiểm tra state/nonce/PKCE, chỉ tự liên kết với Gmail/Workspace.
- Customer gọi API Admin nhận 403. Admin gọi giỏ hàng, đơn hàng, `/me` nhận 403 `ADMIN_CANNOT_SHOP`;
  Admin mở trang cửa hàng được chuyển về `admin.html`.
- Rate limit đăng nhập/đăng ký dùng bộ đếm trong MySQL.

**Catalogue và quản trị**
- Catalogue đọc từ DB; Admin tạo/sửa/ẩn sản phẩm, PATCH không ghi đè trường bị bỏ qua.
- Sản phẩm bắt buộc có cân nặng và kích thước đóng gói; tab Đóng gói nhập/xuất CSV.
- Xóa sản phẩm chưa bán được; sản phẩm đã có đơn/đánh giá bị từ chối (409) và gợi ý ẩn.
- Chọn ảnh từ thư viện hoặc tải ảnh lên; SVG và file không phải ảnh bị từ chối.
- Trang Khách hàng: SĐT, số đơn, tổng chi; hộp thoại chi tiết có địa chỉ và lịch sử đơn.

**Mua hàng**
- Giỏ khách → đăng ký/đăng nhập → nhập giỏ → checkout → mất phản hồi tạo đơn → tải lại →
  gửi lại cùng ý định → webhook SePay có chữ ký → PAID → đăng xuất.
- Hai checkout tranh sản phẩm cuối/voucher cuối không vượt tồn kho/hạn mức; cùng
  Idempotency-Key không tạo đơn thứ hai, khác dữ liệu thì bị từ chối.
- Hủy/hết hạn trả kho và lượt voucher đúng một lần. Giá khuyến mãi thay giá cũ trong giỏ khách.
- SePay: HMAC trên raw body; sai ngân hàng/tài khoản/số tiền/mã không được xác nhận; webhook lặp chỉ ghi một lần.
- GHN: báo giá gắn đúng giỏ/địa chỉ; tạo vận đơn ghi intent trước khi gọi hãng, timeout giữ
  UNKNOWN và không gửi lại lệnh tạo; hãng khác GHN bị từ chối.
- Voucher hộp quà Noel cấp một lần cho mỗi lượt, nhận lại được sau khi kết nối lại và dùng ở checkout.
- Yêu thích, sản phẩm đã xem, quà và bản nháp đánh giá lưu theo tài khoản.

**Giao diện**
- 6 mô hình 3D đang gắn với sản phẩm đều tải được texture dưới CSP của ứng dụng.
- Trang tài khoản vừa màn hình 320/768/1440 px; form bị khóa khi phiên chưa khởi tạo xong.

## Chưa kiểm chứng ngoài hệ thống

Chưa có credential và URL public để chạy SePay Test mode/live hay báo giá/tạo/tra cứu vận đơn
thật trên sandbox GHN. Test nhà cung cấp dùng response mô phỏng và fixture đã ký, không chứng
minh đã nhận tiền hay tạo vận đơn thật. Trước khi dùng thật cần làm theo [sepay.md](sepay.md)
và [shipping.md](shipping.md).

Số đo đóng gói của 72 sản phẩm hiện là số ước tính (`server/db/packaging-estimates.json`),
chưa phải số đo thực tế; cần cân/đo lại trong tab Đóng gói trước khi dùng cước GHN thật.

Docker được kiểm tra trên Linux; Windows/macOS chưa được chạy trực tiếp (cấu hình dùng image
Node/MySQL chính thức, không cần shell script trên máy chủ).

Lịch sử các lượt kiểm tra trước (chuyển MySQL, Docker, đồng bộ catalogue) nằm trong
[kho-khan.md](kho-khan.md) và lịch sử Git của file này.
