# WONDERLAB — Phạm vi bổ sung nền tảng TMĐT

Trạng thái: Người dùng đã duyệt phạm vi và thứ tự module ngày 2026-12-09.

Công nghệ đã chốt: Express, MySQL. Tích hợp SePay VietQR; vận chuyển MANUAL + GHN + GHTK + VIETTEL_POST.
Mã nguồn đã triển khai; chưa nghiệm thu trên tài khoản nhà cung cấp thật.
Đặc tả module: `SPEC-data-model.md`, `SPEC-api-core.md`, `SPEC-identity.md`,
`SPEC-catalogue.md`, `SPEC-commerce.md`, `SPEC-frontend-integration.md`.
Quy ước chung: `common.md`. Thiết kế dữ liệu: `../docs/database-design.md`.

## Hiện trạng trước khi bổ sung

- Website chính dùng HTML/CSS/JavaScript; `vue-demo` phục vụ trình xem sản phẩm 3D.
- Chưa có backend, cấu hình kết nối database, migration hay xác thực người dùng.
- Giỏ hàng dùng `wonderlab_cart_v1` trong localStorage ở `js/main.js` và `js/cart-page.js`.
- Đánh giá bổ sung lưu theo trình duyệt; dữ liệu sản phẩm và đánh giá mẫu nằm trong JavaScript.

## Các module đã triển khai

| Module id | Trách nhiệm và đầu ra | Phụ thuộc |
|---|---|---|
| data-model | Schema, migration, seed danh mục/sản phẩm hiện có, ERD và từ điển dữ liệu với PK/FK, unique, check, index và quy tắc xóa | — |
| api-core | Cấu trúc backend, kết nối DB, cấu hình môi trường, validation, response/lỗi thống nhất, phân trang, chính sách origin và tài liệu API | data-model |
| identity | Đăng ký/đăng nhập/đăng xuất, mật khẩu băm, phiên có hạn và thu hồi được, Customer/Admin, kiểm tra quyền tại server, tạo Admin an toàn | api-core |
| catalogue | API danh mục/sản phẩm, lọc và phân trang; Customer đọc, Admin quản lý; đánh giá gắn với tài khoản | identity |
| commerce | Giỏ hàng, địa chỉ, đặt đơn, voucher, thanh toán, vận chuyển; kiểm tra tồn kho/giá/quyền sở hữu và giao dịch nhất quán | catalogue |
| frontend-integration | Kết nối frontend hiện có với API; giao diện tài khoản, giỏ hàng/đặt đơn và quản lý phiên; hướng dẫn chạy và kiểm thử tích hợp | commerce |

Thứ tự xây dựng: data-model → api-core → identity → catalogue → commerce → frontend-integration.

## Phạm vi dữ liệu cần thiết

- Tài khoản, phiên đăng nhập, địa chỉ khách hàng.
- Danh mục, sản phẩm, ảnh sản phẩm; giữ slug và đường dẫn tài nguyên hiện có.
- Giỏ hàng, chi tiết giỏ hàng.
- Đơn hàng, chi tiết đơn hàng; lưu bản chụp tên/giá/địa chỉ lúc đặt.
- Thanh toán và bản ghi vận chuyển; trạng thái được kiểm soát tại backend.
- Đánh giá, voucher, lượt sử dụng voucher.
- Tiền VND được lưu và tính bằng số nguyên; tổng tiền do backend tính.

## Điều kiện nghiệm thu đề xuất

- Khởi tạo được database từ migration và seed, ERD khớp schema thực tế.
- Có hướng dẫn môi trường, lệnh chạy, cấu hình mẫu không chứa bí mật và hợp đồng API.
- Customer không đọc/sửa đơn, địa chỉ, giỏ hàng của người khác; không gọi được API Admin.
- Đăng ký không cho tự chọn quyền Admin; không trả mật khẩu băm hoặc token phiên trong dữ liệu tài khoản.
- Đăng xuất vô hiệu hóa phiên phía server; các yêu cầu sửa dữ liệu bằng cookie có bảo vệ CSRF phù hợp.
- Kiểm thử tích hợp bao phủ đăng ký/đăng nhập/đăng xuất, 401/403, quyền sở hữu, dữ liệu sai, voucher và đặt đơn với tồn kho giới hạn.
- Frontend sử dụng được API; giá, tồn kho, voucher và thanh toán không dựa vào dữ liệu do trình duyệt tự khai báo.
- Ghi khó khăn thực tế và cách xử lý vào `kho-khan.md` trong suốt triển khai.

## Các quyết định đã chốt

1. Express + MySQL; `mysql2/promise` và SQL migration. Node.js 24, MySQL 8.4 LTS trong Docker.
2. SePay VietQR; webhook HMAC-SHA256 hoặc API key có cấu hình. Chưa có credential/URL live.
3. Giao hàng thủ công và ba adapter GHN/GHTK/Viettel Post; tắt riêng từng hãng đến khi cấu hình.
4. Bao gồm UI Customer tối thiểu và API Admin; dashboard Admin đầy đủ chưa nằm trong V1.

## Đầu ra

- `server/`: backend, migrations, CLI, integration/unit/browser tests.
- `docs/database-design.md`, `docs/database-erd.svg`, `docs/database-erd.png`: schema và ERD.
- `docs/api.md`, `docs/backend-setup.md`, `docs/sepay.md`, `docs/shipping.md`: hợp đồng và hướng dẫn.
- `account.html`, `checkout.html`, `orders.html`: luồng Customer; frontend cũ đã nối API.
- `kho-khan.md`: khó khăn, lỗi đã sửa và phần cần credential để nghiệm thu ngoài hệ thống.
