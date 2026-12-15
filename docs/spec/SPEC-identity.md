# Spec: identity — V1

Trạng thái: Đã triển khai trong mã nguồn. Module `identity` phụ thuộc `api-core`, kế thừa `common.md`.

## Mục tiêu và API cung cấp cho module khác

Đăng ký/đăng nhập/đăng xuất thật, lưu phiên tại MySQL và bảo vệ Customer/Admin.
Middleware cung cấp `req.user = { id, role }` từ DB, không nhận role/userId từ browser.

| Endpoint | Hành vi |
|---|---|
| POST /api/v1/auth/register | họ, tên, email, số điện thoại, mật khẩu, địa chỉ thanh toán, đồng ý điều khoản (chi tiết ở `docs/api.md`); tạo CUSTOMER; 201 |
| POST /api/v1/auth/login | email, password; tạo session mới; trả user và csrfToken |
| GET /api/v1/auth/me | trả user công khai và csrfToken hoặc 401 |
| POST /api/v1/auth/logout | thu hồi phiên DB, xóa cookie; 204 |
| GET /api/v1/auth/google/start, /google/callback | đăng nhập Google (state, nonce, PKCE); thêm sau V1 |
| POST /api/v1/auth/forgot-password, /verify-reset-code, /reset-password | quên mật khẩu bằng OTP qua SMTP, thu hồi mọi phiên khi đặt lại; thêm sau V1 |
| PUT/PATCH /api/v1/auth/profile | hoàn tất hoặc cập nhật hồ sơ; thêm sau V1 |

Email trim/lowercase, unique tại DB; mật khẩu tối thiểu 12 ký tự, tối đa 128,
không tự trim mật khẩu. Lỗi đăng nhập chung không phân biệt email sai/password sai.
Đăng ký không tự đăng nhập; chuyển người dùng sang đăng nhập.
Admin được tạo qua CLI riêng với mật khẩu tự chọn, không có tài khoản mặc định.

## Cấu trúc và lệnh

`server/src/auth.js`, `server/src/google.js`, `server/scripts/create-admin.js`,
`server/test/integration/identity.test.js`, `server/test/unit/password-reset.test.js`. `npm run admin:create`, `npm run test:integration`.
Style, cookie, CSRF, scrypt và rate limit theo `common.md`.

## Nghiệm thu và kiểm thử

- Đăng ký trùng email, password yếu, JSON sai và cố gán role đều bị xử lý đúng.
- Password không lưu plaintext; cùng password sinh salt/hash khác nhau.
- Token ngẫu nhiên không nằm trong localStorage/response/log; DB chỉ lưu token hash.
- Đăng xuất/hết hạn/khóa tài khoản khiến cookie cũ không dùng được.
- Test CSRF, session fixation, rate limit; Customer gọi API Admin nhận 403.
- Không có mass assignment role, passwordHash hay isActive từ endpoint hồ sơ.

## Ranh giới

Sau V1 đã bổ sung đăng nhập Google và quên mật khẩu qua email (xem `docs/backend-setup.md`). Vẫn chưa bao gồm
MFA và xác minh email khi đăng ký; không hiển thị nút giả hoạt động cho tính năng chưa có.
