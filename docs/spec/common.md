# Quy ước chung — WONDERLAB backend V1

Trạng thái: Đã triển khai trong mã nguồn, kiểm thử local; nhà cung cấp ngoài chưa được nghiệm thu. Phạm vi đã được duyệt ở `capability-map.md`.

## Mục tiêu và công nghệ

Express + MySQL theo lựa chọn của người dùng. Express 5, Node.js 24,
JavaScript ESM và `mysql2/promise` cho truy vấn tham số hóa; SQL migration lưu trong Git.
Phiên bản package cụ thể được khóa trong lockfile lúc cài đặt.
Phục vụ frontend cùng origin với API để đơn giản hóa cookie và triển khai.
Tài nguyên công khai được phục vụ từ danh sách thư mục/file cho phép, không expose
toàn bộ repo, `.env`, source backend hay tài liệu nội bộ.

## Cấu trúc

```text
server/src/*.js         # phẳng theo miền: app, server, config, db, database-config, http, security,
                        # auth, google, catalogue, cart, commerce, orders, payments, vouchers, shipping,
                        # carriers, customer-data, admin-*.js ...
api/index.js            # điểm vào Vercel Function (Express app dùng chung)
server/db/migrations/   # SQL schema có phiên bản (001–011)
server/scripts/         # migration, seed, tạo Admin, build Vercel, ERD
server/test/            # unit/, integration/, browser/
docs/                   # ERD, API, hướng dẫn tích hợp SePay/GHN, Vercel + TiDB
js/                     # frontend và API client
```

## Lệnh

Chạy tại root (xem `package.json`):

```bash
docker compose up -d db
npm ci
npm run db:migrate
npm run db:seed
npm run admin:create
npm run dev
npm test
npm run test:integration
npm run test:browser
npm run check
```

Integration test dùng TEST_DATABASE_URL riêng, không dùng DB phát triển hoặc production.
Lệnh tạo Admin hỏi mật khẩu qua input ẩn, không ghi vào mã nguồn, log hay shell history.

## Quy ước API

- Prefix `/api/v1`, JSON, trường camelCase; dữ liệu DB snake_case.
- UUID cho ID nội bộ; mã đơn/mã thanh toán là giá trị riêng, không phải quyền truy cập.
- Giá và tổng tiền là số nguyên VND, trong miền số nguyên an toàn của JavaScript.
- Thành công `{ "data": ... }`; danh sách có `meta: { page, pageSize, total }`.
- Lỗi `{ "error": { "code": "...", "message": "...", "details": [...] }, "requestId": "..." }`.
- 400: JSON hỏng; 401: thiếu/phiên hết hạn; 403: sai quyền/CSRF;
  404: không tìm thấy hoặc không thuộc người gọi; 409: xung đột nghiệp vụ;
  422: validation; 429: vượt giới hạn; 500/503: lỗi nội bộ/DB không sẵn sàng.
- Phân trang mặc định 20, tối đa 100; giới hạn độ dài chuỗi, số lượng giỏ và body.
- Webhook/IPN trả theo hợp đồng riêng của SePay; không ép dùng response envelope của frontend.

## Mẫu phong cách

```js
export async function findOrder(client, userId, orderId) {
  const { rows } = await client.query(
    'SELECT id, status FROM orders WHERE id = ? AND user_id = ?',
    [orderId, userId],
  );
  return rows[0] ?? null;
}
```

Validation ở biên HTTP; SQL tham số hóa. Transaction dùng InnoDB READ COMMITTED trên cùng một connection MySQL,
rollback khi lỗi, trả client về pool trong finally. Không nối chuỗi input vào SQL.

## Bảo mật và kiểm thử

- Password dùng scrypt với salt ngẫu nhiên, tham số và format lưu được để nâng cấp.
- Session opaque ngẫu nhiên, DB lưu hash token; cookie HttpOnly, SameSite=Lax,
  Secure trên HTTPS production, thời hạn tuyệt đối 7 ngày. Đổi token khi đăng nhập.
- Kiểm tra Origin và CSRF token gắn với phiên cho yêu cầu thay đổi dữ liệu từ browser;
  đăng nhập/đăng ký cũng kiểm tra origin. Webhook dùng xác thực nhà cung cấp riêng.
- Customer/Admin kiểm tra ở server; input đăng ký không có trường role.
- Rate limit auth có backing store MySQL để không mất hiệu lực khi chạy nhiều process;
  giới hạn cả IP và định danh tài khoản, không log email/password/token thô.
- Helmet, giới hạn body, xử lý lỗi tập trung; không lộ stack/SQL/bí mật.
- Tests dùng Node test runner và HTTP integration trên MySQL thật; viết test thất bại
  cho logic trước khi triển khai. Bao phủ quyền sở hữu, CSRF, session revoked, concurrency,
  rollback, idempotency và giao dịch sai. Không thay test DB bằng mock để chứng minh khóa hàng.
- Kiểm thử browser cho các luồng frontend có thay đổi; kiểm tra màn hình mobile và lỗi console.

## Ranh giới

Luôn giữ slug, ảnh/video/3D và giao diện sản phẩm hiện có; ghi khó khăn đúng thực tế.
Đã được phép thêm backend, schema, dependencies cần thiết, xác thực và SePay.
Hỏi khi cần chốt hình thức SePay, hãng vận chuyển hoặc phát sinh ngoài phạm vi.
Không commit bí mật, dùng dữ liệu khách hàng thật cho test, chạy thanh toán tiền thật
hay triển khai public khi chưa có cấu hình và chỉ dẫn tương ứng.

## Nguồn kỹ thuật đã kiểm tra

- Express: https://expressjs.com/en/guide/error-handling/
- mysql2: https://sidorares.github.io/node-mysql2/docs/documentation
- MySQL locking reads: https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html
- MySQL implicit commit: https://dev.mysql.com/doc/refman/8.4/en/implicit-commit.html
- SePay authentication: https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc
- SePay security: https://developer.sepay.vn/vi/sepay-webhooks/bao-mat

SePay VietQR đã chọn; các hợp đồng và nguồn chính thức đã ghi tại docs/sepay.md và docs/shipping.md.
