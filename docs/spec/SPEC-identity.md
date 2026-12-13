# Spec: identity — V1

Trạng thái: Đã triển khai trong mã nguồn. Module `identity` phụ thuộc `api-core`, kế thừa `common.md`.

## Mục tiêu và API cung cấp cho module khác

Đăng ký/đăng nhập/đăng xuất thật, lưu phiên tại MySQL và bảo vệ Customer/Admin.
Middleware cung cấp `req.user = { id, role }` từ DB, không nhận role/userId từ browser.

| Endpoint | Hành vi |
|---|---|
| POST /api/v1/auth/register | name, email, password; tạo CUSTOMER; 201 |
| POST /api/v1/auth/login | email, password; tạo session mới; trả user và csrfToken |
| GET /api/v1/auth/me | trả user công khai và csrfToken hoặc 401 |
| POST /api/v1/auth/logout | thu hồi phiên DB, xóa cookie; 204 |

Email trim/lowercase, unique tại DB; mật khẩu tối thiểu 12 ký tự, tối đa 128,
không tự trim mật khẩu. Lỗi đăng nhập chung không phân biệt email sai/password sai.
Đăng ký không tự đăng nhập; chuyển người dùng sang đăng nhập.
Admin được tạo qua CLI riêng với mật khẩu tự chọn, không có tài khoản mặc định.

## Cấu trúc và lệnh

`routes/auth.js`, `services/auth.js`, `middleware/auth.js`, `server/scripts/create-admin.js`,
`server/test/identity.test.js`. `npm run admin:create`, `npm run test:integration`.
Style, cookie, CSRF, scrypt và rate limit theo `common.md`.

## Nghiệm thu và kiểm thử

- Đăng ký trùng email, password yếu, JSON sai và cố gán role đều bị xử lý đúng.
- Password không lưu plaintext; cùng password sinh salt/hash khác nhau.
- Token ngẫu nhiên không nằm trong localStorage/response/log; DB chỉ lưu token hash.
- Đăng xuất/hết hạn/khóa tài khoản khiến cookie cũ không dùng được.
- Test CSRF, session fixation, rate limit; Customer gọi API Admin nhận 403.
- Không có mass assignment role, passwordHash hay isActive từ endpoint hồ sơ.

## Ranh giới

Chưa bao gồm OAuth, MFA, email verification và quên mật khẩu qua email. Cần bổ sung
dịch vụ email và đặc tả riêng khi có yêu cầu, không hiển thị nút giả hoạt động.
