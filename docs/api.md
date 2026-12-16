# WONDERLAB API v1

Base URL cùng origin website: `/api/v1`. Body JSON; ID là UUID, slug dùng cho URL sản phẩm.
Các API Admin yêu cầu phiên Admin thực, không chỉ ẩn nút ở frontend. Ngược lại, tài khoản
Admin không dùng được giỏ hàng, đơn hàng của khách và `/me/*`: các API này trả
403 `ADMIN_CANNOT_SHOP`.

## Request/response và phiên

```json
{"data":{"id":"<uuid>","name":"Nguyễn An","role":"CUSTOMER"}}
```

Danh sách có `meta: { page, pageSize, total }`, mặc định 20, tối đa 100. Các trường response
dùng camelCase, tiền là số nguyên VND. Lỗi:

```json
{"error":{"code":"VALIDATION_ERROR","message":"Dữ liệu không hợp lệ.","details":[{"field":"email","message":"..."}]},"requestId":"<uuid>"}
```

400 JSON sai, 401 chưa đăng nhập/phiên hết hạn, 403 sai quyền/Origin/CSRF hoặc Admin gọi API mua sắm,
404 không tìm thấy hoặc không sở hữu dữ liệu, 409 xung đột nghiệp vụ, 413 body quá lớn,
422 validation/ràng buộc DB, 429 rate limit, 500 lỗi nội bộ, 502 lỗi hãng, 503 thiếu cấu hình/DB.
Body giới hạn 64 KB. Không nhận role/userId/price/total tự khai khi đặt đơn.

Browser dùng cookie `wonderlab_session` HttpOnly; JavaScript không đọc cookie.
Đăng nhập hoặc `GET /auth/me` trả `{data:{user,csrfToken}}`; `GET /shop` trả trạng thái
cửa hàng và `user`/`csrfToken` nếu phiên hợp lệ, null nếu là khách.
Mọi POST/PATCH/PUT/DELETE từ browser gửi `Origin` đúng APP_ORIGIN; khi đã đăng nhập
thêm `X-CSRF-Token`. Với curl/Postman cũng phải gửi hai header tương ứng. Cookie có hạn
7 ngày tuyệt đối; logout xóa bản ghi phiên. Đăng ký không tự đăng nhập.

Webhook SePay dùng xác thực riêng và response riêng của nhà cung cấp.

## Catalogue và tài khoản

| Method | Path | Quyền | Input/hành vi |
|---|---|---|---|
| GET | /health | Public | process còn chạy |
| GET | /ready | Public | DB sẵn sàng |
| GET | /shop | Public | phiên hiện tại, SePay enabled, hãng GHN và trạng thái cấu hình |
| POST | /christmas-draw | Public + Origin | `{playId, box: 0–2}`; trả một trong ba voucher XMAS dùng chung theo hộp (10%, 20%, 30%), lưu lượt bốc theo playId và gắn với tài khoản hoặc cookie nhận quà của khách |
| POST | /auth/register | Public + Origin | lastName, firstName, email, phone (0/+84 + 9–10 số), password (12–128 ký tự), billingAddress {addressLine, ward, province, country (VN, US, GB, JP, KR, SG, TH, AU, FR, DE, CN, CA)}, acceptTerms: true; tạo user + địa chỉ BILLING trong một transaction; 201, chỉ CUSTOMER; 409 nếu email đã đăng ký |
| POST | /auth/login | Public + Origin | email, password; 200, đặt cookie |
| POST | /auth/forgot-password | Public + Origin | `{email}`; trả `{requested:true}` dù email có đăng ký hay không (không lộ email đã đăng ký); nếu tài khoản có mật khẩu thì gửi mã OTP 8 số qua SMTP, hiệu lực 10 phút, gửi lỗi thì mã bị hủy và chỉ ghi log. 503 `SMTP_UNAVAILABLE` nếu chưa cấu hình SMTP. Giới hạn 3 lần/email và 20 lần/IP |
| POST | /auth/verify-reset-code | Public + Origin | `{email, code}` (8 chữ số); đúng thì đổi mã thành `{token}` dùng một lần (64 hex, 10 phút); sai/hết hạn → 400 `INVALID_RESET_CODE`. Giới hạn 5 lần/email và 30 lần/IP |
| POST | /auth/reset-password | Public + Origin | `{email, token, password}` (12–128 ký tự); đặt mật khẩu mới, xóa mã và **vô hiệu mọi phiên đăng nhập cũ**; token sai/hết hạn → 400 `INVALID_RESET_TOKEN` |
| GET | /auth/me | Đã đăng nhập | user công khai và csrfToken |
| GET | /auth/google/start | Public | returnTo (tùy chọn, chỉ trang nội bộ); 303 sang Google, đặt cookie luồng ký HMAC 10 phút (state, nonce, PKCE) |
| GET | /auth/google/callback | Public (Google chuyển về) | code, state; đổi code lấy ID token, kiểm tra iss/aud/exp/nonce/email_verified; tạo hoặc liên kết tài khoản (tự liên kết chỉ với Gmail/Workspace), đặt cookie phiên; 303 về returnTo hoặc /account.html#complete-profile; lỗi → /account.html?google=<lý do> |
| PUT | /auth/profile | Đã đăng nhập + CSRF | lastName, firstName, phone, billingAddress, acceptTerms: true; hoàn tất hồ sơ (tài khoản Google), cập nhật địa chỉ BILLING; user có profileComplete |
| PATCH | /auth/profile | Đã đăng nhập + CSRF | lastName, firstName, phone; cập nhật thông tin cá nhân, không đụng tới địa chỉ; trả user công khai |
| POST | /auth/logout | Đã đăng nhập + CSRF | `{}`; 204, vô hiệu hóa cookie cũ tại server |
| GET | /categories | Public | danh mục đang hoạt động |
| GET | /products | Public | q, category (slug), minPrice, maxPrice, sort, page, pageSize |
| GET | /products/:slug | Public | sản phẩm còn bán, giá/kho/ảnh/video/details/rating từ DB |
| GET | /products/:slug/reviews | Public | page, pageSize; chỉ đánh giá thật trong DB |
| POST | /products/:slug/reviews | Customer + CSRF | rating 1–5, title, comment; phải có đơn DELIVERED chứa sản phẩm |
| PATCH | /reviews/:id | Chủ đánh giá + CSRF | một hoặc nhiều rating, title, comment |
| DELETE | /reviews/:id | Chủ đánh giá hoặc Admin + CSRF | 204 |
| GET | /stats/about | Public | số liệu trang Giới thiệu, đếm trực tiếp trong DB: `products` (sản phẩm đang bán), `categories` (danh mục đang hiện có sản phẩm), `models` (sản phẩm đang bán có `details.model`), `customers` (tài khoản CUSTOMER đang hoạt động) |
| GET | /blog/topics | Public | chủ đề blog theo `sortOrder`, kèm `postCount` (chỉ đếm bài đã xuất bản) |
| GET | /blog/posts | Public | q (≤100 ký tự, tìm trong tiêu đề/mở đầu/tên chủ đề, không phân biệt dấu), topic (slug), limit 1–100; chỉ bài PUBLISHED, mới nhất trước; không trả `sections` |
| GET | /blog/posts/:slug | Public | bài PUBLISHED đầy đủ (`sections`, nút CTA); bản nháp → 404 |

`sort`: price-asc, price-desc, newest. Không cho truyền tên cột tùy ý.
Một khách có tối đa một đánh giá/sản phẩm. `verified` do server xác minh, không nhận từ client.
Login giới hạn 10 lần/email/15 phút và 50 lần/IP/15 phút; đăng ký 50 lần/IP/15 phút.
Hạn mức API chung 3000 lần/IP/15 phút. Bộ đếm chia sẻ qua MySQL.

## Giỏ hàng, địa chỉ, voucher, đơn hàng

Các API dưới đây cần Customer đã đăng nhập. `/cart*`, `/orders*` và `/me/*` từ chối tài khoản Admin.

| Method | Path | Input/hành vi |
|---|---|---|
| GET | /cart | `{data:{items,subtotal}}`; mỗi item có productId, slug, name, price, quantity, stock, image, isActive, categoryActive |
| PUT | /cart/items/:productId | `{quantity:1..99}` đặt số lượng tuyệt đối; trả giỏ mới |
| DELETE | /cart/items/:productId | xóa dòng giỏ của phiên hiện tại; trả giỏ mới |
| POST | /cart/merge | `{items:[{slug,quantity}]}` + Idempotency-Key; nhập giỏ khách một lần |
| GET | /addresses | địa chỉ của người gọi |
| POST | /addresses | recipientName, phone, addressLine, ward, province, countryCode (mặc định VN), carrierCodes tùy chọn |
| PATCH | /addresses/:id | chỉ trường cung cấp; không cho đổi userId |
| PUT | /addresses/:id/default | đặt địa chỉ giao hàng mặc định |
| DELETE | /addresses/:id | 204; đơn cũ giữ bản chụp địa chỉ |
| POST | /vouchers/preview | `{code}`; discount/subtotal hiện tại, chưa giữ lượt voucher |
| GET | /shipping/locations/GHN | Danh mục tỉnh; thêm ?provinceId=... để lấy phường/xã |
| POST | /shipping/quotes | `{addressId,carrier:"GHN"}`; quote có hạn 10 phút |
| POST | /orders | tạo đơn theo hợp đồng bên dưới; 201 lần đầu, 200 khi replay |
| GET | /orders | page, pageSize; lịch sử của người gọi |
| GET | /orders/:id | dòng hàng, snapshot địa chỉ, payment, shipment |
| GET | /orders/:id/payment | dữ liệu thanh toán và qrUrl còn hiệu lực |
| POST | /orders/:id/cancel | `{}`; chỉ đơn PENDING_PAYMENT; trả kho/lượt voucher một lần |

Input tạo đơn:

```json
{
  "addressId":"<uuid-cua-khach>",
  "paymentMethod":"SEPAY hoặc COD",
  "shippingMethod":"GHN",
  "voucherCode":"SALE10"
}
```

voucherCode tùy chọn. GHN là hãng vận chuyển duy nhất; shippingQuoteId bắt buộc.
Quote gắn người mua, địa chỉ, giá/số lượng/thông số kiện hàng; thay đổi dữ liệu liên quan
thì lấy quote mới. `carrierCodes` dùng `{ghnProvinceId,ghnWardId}` từ API danh mục GHN.

`POST /orders` và `/cart/merge` bắt buộc header **Idempotency-Key** 16–120 ký tự ASCII
chữ/số/gạch ngang/gạch dưới. Client tạo UUID một lần cho mỗi ý định, giữ lại khi timeout.
Gửi lại cùng key/body trả kết quả cũ; cùng key/body khác trả 409. Không tạo key mới mỗi lần retry.
Tối đa 100 loại sản phẩm/giỏ, số lượng mỗi loại 1–99. Giá/tổng tiền/kho/voucher đều tính
tại server trong transaction. Phí vận chuyển lấy từ báo giá GHN.

## Dữ liệu cá nhân của khách (`/me`)

| Method | Path | Input/hành vi |
|---|---|---|
| GET | /me/state | yêu thích, 12 sản phẩm xem gần đây, quà/voucher đã nhận, bản nháp đánh giá |
| PUT / DELETE | /me/favorites/:slug | thêm/bỏ yêu thích |
| POST | /me/recent/:slug | `{}`; ghi lượt xem |
| POST | /me/import | `{favorites, recent, reviews}` từ trình duyệt; đánh giá thành bản nháp riêng tư |
| POST | /me/gifts/claim | `{code?}`; gắn quà đã mở trên trình duyệt này (hoặc mã XMAS cụ thể) vào tài khoản |
| PATCH | /me/review-drafts/:id | sửa bản nháp đánh giá |
| POST | /me/review-drafts/:id/publish | `{}`; chỉ khi tài khoản có đơn đã giao chứa sản phẩm |

Trạng thái đơn: PENDING_PAYMENT → CONFIRMED → PROCESSING → SHIPPED → DELIVERED.
Đơn chưa thanh toán có thể CANCELLED hoặc EXPIRED. QR không còn trả sau khi đơn hết hạn/đã
thanh toán. Kho giữ mặc định 30 phút. Sau khi đã trả tiền, không tự hủy/hoàn tiền qua API Customer.

## API Admin

| Method | Path | Input/hành vi |
|---|---|---|
| GET | /admin/dashboard | số liệu tổng quan: đơn theo trạng thái, khách, sản phẩm, doanh thu (cả theo ngày), vận đơn, sản phẩm bán chạy |
| GET | /admin/customers | page, pageSize; mỗi khách kèm phone, orderCount, totalSpent, lastOrderAt; không trả passwordHash |
| GET | /admin/customers/:id | hồ sơ, cách đăng nhập, địa chỉ, 50 đơn gần nhất; 404 nếu không phải CUSTOMER |
| PATCH | /admin/customers/:id | `{isActive}`; chỉ CUSTOMER, khóa thì xóa phiên, không tự thay role |
| GET | /admin/categories | gồm cả danh mục đã ẩn |
| POST | /admin/categories | slug, name, isActive tùy chọn |
| PATCH | /admin/categories/:id | chỉ trường cung cấp |
| GET | /admin/products | page, pageSize, q; gồm sản phẩm đã ẩn |
| GET | /admin/products/:id | lấy sản phẩm theo UUID, gồm đã ẩn |
| POST | /admin/products | slug, name, categoryId, price > 0, stock, weight, length, width, height; các trường dưới đây |
| PATCH | /admin/products/:id | cập nhật trường cung cấp; isActive=false để ẩn |
| DELETE | /admin/products/:id | 204; 409 `PRODUCT_IN_USE` nếu sản phẩm đã có trong đơn hoặc đánh giá (khi đó dùng isActive=false) |
| GET | /admin/media | ảnh có sẵn trong `assets/img` và `img` để chọn cho sản phẩm |
| POST | /admin/media | body là bytes ảnh PNG/JPEG/GIF/WebP (tối đa 5 MB), header `X-File-Name`; lưu vào `assets/img/uploads/`, trả đường dẫn. SVG/loại khác → 415 |
| GET | /admin/blog/posts | mọi bài, gồm bản nháp |
| GET | /admin/blog/posts/:id | một bài theo UUID |
| POST | /admin/blog/posts | slug, topicId, title, intro, coverImage, sections `[{heading, body}]` (1–30), ctaLabel + ctaHref (cùng có hoặc cùng null), status DRAFT/PUBLISHED (mặc định DRAFT); 409 nếu trùng slug |
| PATCH | /admin/blog/posts/:id | chỉ trường cung cấp; lần đầu chuyển sang PUBLISHED thì ghi `publishedAt`, các lần sau giữ ngày cũ |
| DELETE | /admin/blog/posts/:id | 204 |
| GET | /admin/blog/topics | chủ đề kèm số bài (cả bản nháp) |
| POST | /admin/blog/topics | slug, name, sortOrder tùy chọn |
| PATCH | /admin/blog/topics/:id | chỉ trường cung cấp |
| DELETE | /admin/blog/topics/:id | 204; 409 `TOPIC_IN_USE` nếu còn bài viết |
| GET | /admin/packaging | số đo đóng gói của mọi sản phẩm, đánh dấu sản phẩm còn thiếu |
| POST | /admin/packaging | `{rows, apply}` từ CSV; `apply:false` chỉ kiểm tra, `true` lưu |
| GET | /admin/orders | page, pageSize; toàn bộ đơn |
| GET | /admin/orders/:id | chi tiết đơn bất kỳ |
| PATCH | /admin/orders/:id/status | `{status:"PROCESSING"}` từ CONFIRMED; không tự gán PAID |
| GET | /admin/vouchers | page, pageSize |
| POST | /admin/vouchers | hợp đồng voucher dưới đây |
| PATCH | /admin/vouchers/:id | `{isActive}` để bật/tắt; các tham số giảm giá của voucher đã tạo là bất biến qua API V1 |
| GET | /admin/payment-events | page, pageSize; trạng thái/reason/số tiền phục vụ đối soát, không trả raw payload |
| POST | /admin/orders/:id/shipment | `{carrier,trackingNumber?}`; chỉ đơn đã trả tiền, chưa gửi |
| PATCH | /admin/orders/:id/shipment | `{status:"SHIPPED"\|"DELIVERED", codCollected?}`; cập nhật trạng thái vận đơn thủ công |
| POST | /admin/orders/:id/shipment/sync | Đồng bộ GHN; cần đối soát UNKNOWN thì `{trackingNumber}` thật của hãng |

Sản phẩm bắt buộc có số đo đóng gói weight (gram), length/width/height (cm) để báo giá GHN;
PATCH không xóa được các số đo này. Tùy chọn: summary, details, images (đường dẫn nội bộ), isActive. `details` hỗ trợ age, material, parts, partsLabel,
brand, video, model, specs (cặp label/value), body (chuỗi hoặc `{h}`/`{ul}`), guide.
Không nhận URL ảnh bên ngoài, URL thực thi hay HTML. Ảnh mới chỉ vào qua `POST /admin/media`,
server kiểm tra chữ ký file và tự đặt tên.

Bài blog không nhận HTML: `sections` là cặp tiêu đề/đoạn văn thuần (dòng trống tách đoạn),
trang Blog hiển thị bằng `textContent`. `coverImage` là đường dẫn nội bộ như ảnh sản phẩm
(ảnh bìa mới tải lên qua `POST /admin/media`); `ctaHref` chỉ nhận trang của cửa hàng dạng
`products.html?danh-muc=stem`, không nhận URL ngoài hay `javascript:`.

Voucher: code, discountType PERCENT/FIXED, discountValue, startsAt/endsAt (ISO có offset),
minOrderAmount mặc định 0; maxDiscountAmount, usageLimit, perUserLimit có thể null,
isActive mặc định true. Percent tối đa 100, làm tròn xuống rồi áp trần. Một voucher/đơn;
đếm cả lượt RESERVED và CONSUMED, trả lượt khi hủy/hết hạn. Order snapshot giữ discount cũ.

Tạo vận đơn chỉ dùng GHN, theo quote đã chọn lúc mua. Tạo đơn vận chuyển
được ghi intent trước khi gọi API. Lỗi mạng giữ UNKNOWN, không gửi lại lệnh tạo mù.
Trạng thái được đồng bộ từ GHN; đơn COD được ghi nhận đã thanh toán khi GHN xác nhận giao
thành công. GHN không thay đổi tổng tiền đơn hàng.

## Endpoint hạ tầng

- `GET /api/v1/internal/expire-orders`: chỉ tồn tại khi cấu hình `CRON_SECRET`; header `Authorization: Bearer <secret>`; hủy đơn quá hạn, trả kho và lượt voucher, trả `{expired: n}`. Trên Vercel, Cron gọi mỗi ngày (`vercel.json`) và hàm serverless còn chạy tác vụ này nền sau yêu cầu API (tối đa 1 lần/phút mỗi instance); khi chạy Docker thì `server.js` dùng `setInterval`.
- `GET /assets/img/uploads/:name`: phục vụ ảnh sản phẩm tải lên từ bảng `uploaded_media` khi triển khai serverless (Vercel + TiDB, không có ổ đĩa riêng); `Cache-Control: immutable`. Docker dùng thư mục `assets/img/uploads/`.

## Endpoint nhà cung cấp

- `POST /api/v1/webhooks/sepay`: JSON raw body, HMAC hoặc Apikey; response `{success:true}`
  sau khi transaction đã commit. Xem [sepay.md](sepay.md).

Các trang callback/URL query phía browser không được quyền xác nhận thanh toán hay giao hàng.
