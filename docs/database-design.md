# Thiết kế MySQL và ERD — WONDERLAB V1

Trạng thái: Đã triển khai trên MySQL 8.4/InnoDB và TiDB Cloud bằng 14 file migration trong
`server/db/migrations/` (001–012; số 011 gồm ba file: `011_password_reset`,
`011_shared_gift_vouchers`, `011_uploaded_media`; `012_blog` thêm hai bảng blog).

ERD xuất từ database bằng `npm run db:erd` và `npm run db:erd:drawio`: [draw.io](database-erd.drawio)
([ảnh](database-erd-drawio-preview.png)), [SVG](database-erd.svg), [PNG](database-erd.png).
Sơ đồ phản ánh toàn bộ migration 001–012 với 29 bảng, 36 khóa ngoại. Bảng `schema_migrations`
chỉ quản lý phiên bản nên không hiển thị trong ERD. Bản vẽ tay dùng trong báo cáo:
[wonderlab-erd.png](wonderlab-erd.png) (nguồn [drawio](wonderlab-erd.drawio)) và sơ đồ kiến trúc
[wonderlab-architecture.png](wonderlab-architecture.png) (nguồn [drawio](wonderlab-architecture.drawio));
hai bản này không tự sinh nên cần chỉnh tay khi schema hoặc kiến trúc đổi.
Phạm vi: `spec/capability-map.md`; hợp đồng chung: `spec/common.md`.

## Quy ước

ID UUID lưu bằng CHAR(36), ascii_bin; helper tạo UUID bằng crypto.randomUUID,
SQL insert trực tiếp có DEFAULT UUID(). Thời gian dùng DATETIME(3), session UTC +00:00;
API trả ISO UTC với độ chính xác mili giây. BOOLEAN là TINYINT(1) có CHECK 0/1,
driver trả boolean. Chuỗi nội dung utf8mb4_0900_ai_ci; tìm kiếm LIKE không phân biệt hoa/dấu.
Opaque key/hash/mã đơn/thanh toán dùng binary collation để giữ phân biệt hoa/thường.
updated_at dùng ON UPDATE CURRENT_TIMESTAMP(3). Tiền dùng bigint nguyên VND,
CHECK trong khoảng 0 đến 9007199254740991 để API biểu diễn an toàn bằng JavaScript number.
Các phép nhân/tổng cũng phải kiểm tra không vượt khoảng này. Mọi FK có index nếu chưa
được bao phủ bởi PK/unique. Mỗi bảng nghiệp vụ có created_at, updated_at trừ bảng append-only.
Các trạng thái dùng VARCHAR + CHECK để dễ đọc trong báo cáo và quản lý bằng migration.

## ERD

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ user_identities : signs_in_with
    users ||--o{ addresses : owns
    users ||--o| carts : owns
    users ||--o{ orders : places
    users ||--o{ reviews : writes
    users ||--o{ voucher_redemptions : uses
    users ||--o{ idempotency_keys : submits
    users ||--o{ shipping_quotes : requests
    shipments o|--o{ shipping_events : receives
    categories ||--o{ products : contains
    products ||--o{ product_images : has
    products ||--o{ cart_items : added_to
    products ||--o{ order_items : purchased_as
    products ||--o{ reviews : receives
    products ||--o{ catalogue_reviews : includes_imported_content
    carts ||--o{ cart_items : contains
    vouchers o|--o{ orders : discounts
    vouchers ||--o{ voucher_redemptions : reserves
    orders ||--|{ order_items : contains
    orders ||--o{ payments : has
    orders ||--o| shipments : ships
    orders ||--o| voucher_redemptions : consumes
    payments o|--o{ payment_events : receives
    orders o|--o{ idempotency_keys : result
    users ||--o{ user_favorites : likes
    products ||--o{ user_favorites : liked_in
    users ||--o{ user_recent_products : viewed
    products ||--o{ user_recent_products : viewed_in
    vouchers ||--o{ gift_draws : awarded_by
    users o|--o{ gift_draws : claims
    users ||--o{ offline_review_drafts : drafts
    products ||--o{ offline_review_drafts : drafted_for
    reviews o|--o{ offline_review_drafts : published_as

    users {
        char36 id PK
        varchar email UK
        varchar phone
        varchar password_hash "NULL nếu chỉ dùng Google"
        varchar name
        varchar last_name
        varchar first_name
        varchar role
        boolean is_active
        datetime terms_accepted_at
        char64 reset_hash "HMAC của OTP quên mật khẩu, NULL khi không có yêu cầu"
        datetime reset_expires_at "hạn 10 phút, NULL khi không có yêu cầu"
    }
    user_identities {
        char36 id PK
        char36 user_id FK
        varchar provider
        varchar provider_subject
        varchar email
    }
    sessions {
        char36 id PK
        char36 user_id FK
        varchar token_hash UK
        varchar csrf_token
        datetime expires_at
    }
    addresses {
        char36 id PK
        char36 user_id FK
        varchar address_type
        varchar recipient_name
        varchar phone
        varchar address_line
        varchar ward
        varchar province
        char2 country_code
        json carrier_codes
        boolean is_default
        char36 default_shipping_owner UK "cột sinh từ is_default, tối đa một mặc định/người"
    }
    categories {
        char36 id PK
        varchar slug UK
        varchar name
        boolean is_active
    }
    products {
        char36 id PK
        char36 category_id FK
        varchar slug UK
        varchar name
        bigint price
        integer stock
        integer weight
        integer length
        integer width
        integer height
        json details
        boolean is_active
    }
    product_images {
        char36 id PK
        char36 product_id FK
        varchar path
        integer position
    }
    carts {
        char36 id PK
        char36 user_id FK,UK
    }
    cart_items {
        char36 cart_id PK,FK
        char36 product_id PK,FK
        integer quantity
    }
    orders {
        char36 id PK
        char36 user_id FK
        char36 voucher_id FK
        varchar order_code UK
        varchar status
        json shipping_address
        bigint subtotal
        bigint discount_amount
        bigint shipping_fee
        bigint total
        varchar shipping_method
        json shipping_quote
        datetime expires_at
    }
    order_items {
        char36 id PK
        char36 order_id FK
        char36 product_id FK
        varchar product_name
        varchar product_slug
        bigint unit_price
        integer quantity
        bigint line_total
    }
    payments {
        char36 id PK
        char36 order_id FK
        varchar provider
        varchar payment_code UK
        varchar provider_reference
        bigint amount
        varchar status
        varchar bank
        varchar gateway
        varchar account_number
        varchar account_name
        varchar transfer_content
        char36 active_order_id UK
        datetime paid_at
    }
    payment_events {
        char36 id PK
        char36 payment_id FK
        varchar provider
        varchar provider_event_id
        varchar processing_status
        bigint received_amount
        json payload
    }
    shipments {
        char36 id PK
        char36 order_id FK,UK
        varchar carrier
        varchar tracking_number
        varchar status
        varchar provider_status
        varchar provider_reference
        varchar request_key UK
        datetime provider_updated_at
        datetime shipped_at
        datetime delivered_at
    }
    reviews {
        char36 id PK
        char36 user_id FK
        char36 product_id FK
        integer rating
        varchar title
        text comment
    }
    catalogue_reviews {
        char36 id PK
        char36 product_id FK
        char64 source_key UK
        varchar author
        integer rating
        varchar title
        text comment
        varchar date_label
        datetime imported_at
    }
    user_favorites {
        char36 user_id PK,FK
        char36 product_id PK,FK
        datetime created_at
    }
    user_recent_products {
        char36 user_id PK,FK
        char36 product_id PK,FK
        datetime viewed_at
    }
    gift_draws {
        char32 play_id PK
        char36 voucher_id FK
        char36 user_id FK "NULL khi khách chưa đăng nhập"
        char64 guest_token_hash
        tinyint selected_box
        datetime claimed_at
    }
    offline_review_drafts {
        char36 id PK
        char36 user_id FK
        char36 product_id FK
        char64 source_key
        integer rating
        varchar title
        text comment
        varchar status
        char36 review_id FK
    }
    vouchers {
        char36 id PK
        varchar code UK
        varchar discount_type
        bigint discount_value
        bigint min_order_amount
        bigint max_discount_amount
        integer usage_limit
        integer per_user_limit
        datetime starts_at
        datetime ends_at
        boolean is_active
    }
    voucher_redemptions {
        char36 id PK
        char36 voucher_id FK
        char36 user_id FK
        char36 order_id FK,UK
        varchar status
        bigint discount_amount
    }
    idempotency_keys {
        char36 id PK
        char36 user_id FK
        varchar scope
        varchar key
        varchar request_hash
        char36 order_id FK
        json result
    }
    shipping_quotes {
        char36 id PK
        char36 user_id FK
        varchar carrier
        varchar fingerprint
        bigint fee
        json parcel
        datetime expires_at
    }
    shipping_events {
        char36 id PK
        char36 shipment_id FK
        varchar carrier
        varchar event_key
        json payload
        datetime received_at
    }
    auth_rate_limits {
        varchar bucket_key PK
        datetime window_start
        integer attempts
        datetime expires_at
    }
    uploaded_media {
        varchar path PK
        varchar name
        varchar mime_type
        integer size
        mediumblob content
        datetime created_at
    }
```

ERD thể hiện quan hệ tối đa: một đơn hợp lệ phải có ít nhất một order_item,
được đảm bảo bởi transaction tạo đơn (FK đơn thuần không đảm bảo số dòng con tối thiểu).
Địa chỉ giao hàng là bản chụp độc lập trong orders; không FK ngược tới addresses để
khách sửa/xóa địa chỉ không làm thay đổi đơn đã tạo. auth_rate_limits là bảng kỹ thuật
độc lập, khóa bucket là HMAC định danh/IP thay vì email/IP thô. uploaded_media cũng độc lập (không FK):
lưu nội dung ảnh Admin tải lên (tối đa 4 MiB) khi chạy serverless trên Vercel/TiDB, nơi không có ổ đĩa riêng;
bản Docker lưu file trong volume.

## Từ điển dữ liệu và ràng buộc

| Bảng | Khóa/ràng buộc ngoài PK | Vai trò và dữ liệu bổ sung |
|---|---|---|
| users | UNIQUE(email); role IN CUSTOMER, ADMIN | email chuẩn hóa lowercase, password_hash có salt/params, name (= last_name + first_name), last_name (họ và tên lót), first_name, phone, terms_accepted_at (thời điểm đồng ý Điều khoản), is_active; khóa mềm tài khoản. Các cột hồ sơ NULL được cho tài khoản cũ/Admin (migration 003). reset_hash (char(64), HMAC-SHA256 của mã OTP quên mật khẩu) và reset_expires_at (hạn 10 phút) cùng NULL khi không có yêu cầu đặt lại (migration 011_password_reset) |
| sessions | FK user_id; UNIQUE(token_hash) | SHA-256 token phiên ngẫu nhiên; CSRF token ngẫu nhiên, expires_at; xóa bản ghi khi logout; đặt lại mật khẩu xóa mọi phiên của người dùng |
| user_identities | UNIQUE(provider, provider_subject); UNIQUE(user_id, provider); provider IN GOOGLE; FK user_id CASCADE | Đăng nhập ngoài (Google). provider_subject là `sub` của Google; tài khoản tạo qua Google có users.password_hash NULL (migration 004) |
| addresses | FK user_id | address_type IN SHIPPING, BILLING (đăng ký tạo một địa chỉ BILLING); country_code ISO 3166-1 alpha-2, mặc định VN; recipient_name, phone, address_line, ward, province không rỗng; không dùng district bắt buộc; giới hạn độ dài; carrier_codes JSON (mã tỉnh/phường của hãng); is_default và cột sinh default_shipping_owner UNIQUE bảo đảm mỗi người có tối đa một địa chỉ SHIPPING mặc định (migration 005) |
| categories | UNIQUE(slug) | tên, is_active; danh mục phẳng theo nguồn hiện có |
| products | FK category_id; UNIQUE(slug); price > 0; stock >= 0 | name, summary; details JSON cho age/material/specs/body/guide/video/model; không nhét giá/kho vào JSON |
| product_images | FK product_id; UNIQUE(product_id, position); position >= 0 | path và alt; đường dẫn nội bộ hợp lệ |
| carts | FK user_id; UNIQUE(user_id) | một giỏ cho mỗi tài khoản, tạo lazily |
| cart_items | PK(cart_id, product_id); FK cả hai; quantity BETWEEN 1 AND 99 | không lưu giá client; giá giỏ đọc từ products |
| orders | FK user_id, voucher_id nullable; UNIQUE(order_code) | status, shipping_address JSON có shape validate; snapshot voucher_code; expires_at, cancelled_at; subtotal/discount/shipping/total |
| order_items | FK order_id, product_id; UNIQUE(order_id, product_id) | snapshot tên, slug, ảnh, unit_price; quantity > 0; line_total = unit_price * quantity |
| payments | FK order_id; UNIQUE(payment_code); UNIQUE(provider, provider_reference) khi reference không null | provider SEPAY (đơn COD ghi gateway = COD); amount > 0; trạng thái; thông tin checkout không chứa secret; paid_at |
| payment_events | FK payment_id nullable; UNIQUE(provider, provider_event_id) | lưu cả giao dịch chưa khớp đơn; received_amount; payload đã xác thực, lý do không khớp; received_at/processed_at |
| shipments | FK order_id; UNIQUE(order_id) | V1 một kiện/đơn; carrier, tracking_number có thể null khi chưa gửi; trạng thái giao hàng |
| reviews | FK user_id, product_id; UNIQUE(user_id, product_id); rating BETWEEN 1 AND 5 | title/comment plain text; quyền mua hàng kiểm tra từ order_items/orders; verified không nhận từ client |
| catalogue_reviews | FK product_id; UNIQUE(source_key); rating BETWEEN 1 AND 5 | nội dung mẫu nhập từ catalogue; không tạo tài khoản giả; API source=CATALOGUE và verified=false |
| vouchers | UNIQUE(code); code chuẩn hóa uppercase | PERCENT/FIXED, discount_value > 0; percent <= 100; giới hạn/hạn dùng, is_active |
| voucher_redemptions | FK voucher_id, user_id, order_id; UNIQUE(order_id) | RESERVED/CONSUMED/RELEASED; lưu discount_amount; đếm RESERVED + CONSUMED khi kiểm tra hạn mức |
| idempotency_keys | FK user_id, order_id nullable; UNIQUE(user_id, scope, key) | request_hash, result; scope CHECKOUT hoặc CART_MERGE; không hết hạn sớm làm tạo lại đơn |
| shipping_quotes | FK user_id; carrier GHN; fee 0–10000000 | fingerprint giỏ/địa chỉ, parcel snapshot và expires_at; không cần FK từ orders vì đơn đã chụp quote |
| shipping_events | FK shipment_id nullable; UNIQUE(carrier, event_key) | lưu sự kiện giao hàng đã xác thực, chống callback lặp |
| auth_rate_limits | PK(bucket_key); attempts >= 0 | upsert nguyên tử theo cửa sổ, TTL dọn dữ liệu; không liên hệ user_id để chống dò tài khoản chưa tồn tại |
| uploaded_media | PK(path); CHECK size BETWEEN 1 AND 4194304; không có FK | ảnh Admin tải lên khi chạy serverless: name, mime_type, size, content (MEDIUMBLOB), created_at; phục vụ qua `/assets/img/uploads/:name`; migration 011_uploaded_media |
| user_favorites | PK(user_id, product_id); FK cả hai CASCADE | yêu thích theo tài khoản, tối đa 200/người (kiểm tra trong transaction có khóa users). Khách chưa đăng nhập lưu ở localStorage riêng và được nhập khi đăng nhập; danh sách cũ dùng chung chỉ nhập khi người dùng xác nhận (migration 010) |
| user_recent_products | PK(user_id, product_id); FK cả hai CASCADE; INDEX(user_id, viewed_at) | lịch sử xem theo tài khoản, giữ 50 bản ghi mới nhất, API trả 12; đồng bộ giữa thiết bị |
| gift_draws | PK(play_id); INDEX idx_gift_voucher(voucher_id), không còn UNIQUE vì ba voucher XMAS-HOP-DO/XANH/BIEN dùng chung cho nhiều lượt (migration 011_shared_gift_vouchers); FK voucher_id RESTRICT, user_id RESTRICT nullable | lượt bốc quà: hộp đã chọn (selected_box 0–2), người nhận (user_id) hoặc SHA-256 cookie nhận quà của khách (guest_token_hash), claimed_at. Đăng nhập trên cùng trình duyệt tự gắn quà. Ba voucher quà dùng chung (usage_limit không giới hạn, per_user_limit = 1, hạn đến 2100) nên mã dùng được ở mọi tài khoản, mỗi tài khoản một lần. Voucher XMAS-<32 hex> cũ được backfill nhưng không có người nhận vì không suy ra được |
| offline_review_drafts | FK user_id, product_id CASCADE; FK review_id SET NULL; UNIQUE(user_id, source_key) | nhận xét viết khi chạy tĩnh/offline, nhập như bản nháp riêng tư (source_key = SHA-256 nội dung để nhập lại không trùng). Chỉ đăng thành reviews khi tài khoản có đơn DELIVERED chứa sản phẩm; status DRAFT/PUBLISHED |

### Ràng buộc tổng tiền và voucher

- orders: subtotal >= 0, shipping_fee >= 0, 0 <= discount_amount <= subtotal,
  total = subtotal - discount_amount + shipping_fee, total > 0 trong luồng SePay V1.
- Tổng subtotal bằng tổng order_items.line_total được tính trong transaction; không dùng
  CHECK truy cập bảng khác. Payment amount bằng total cũng kiểm tra dưới row lock tại service.
- vouchers: starts_at < ends_at; usage_limit/per_user_limit > 0 khi có giới hạn;
  min_order_amount >= 0, max_discount_amount > 0 khi có; FIXED giới hạn theo subtotal;
  PERCENT làm tròn xuống rồi áp dụng max_discount_amount.
- Mã thanh toán độc lập mã đơn, đủ entropy, unique và tuân thủ định dạng SePay đã chọn.
  Chỉ một payment PENDING/PAID cho một đơn bằng cột generated active_order_id + UNIQUE (NULL khi payment đã đóng) để tránh nhiều
  yêu cầu đang hoạt động; thanh toán bị hủy/hết hạn vẫn giữ lịch sử đối soát.

### Trạng thái

- orders: PENDING_PAYMENT, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, CANCELLED, EXPIRED.
- payments: PENDING, PAID, EXPIRED, CANCELLED, NEEDS_REVIEW, REFUNDED.
- shipments: PENDING, CREATING, UNKNOWN, SHIPPED, DELIVERED, FAILED. Nghiệp vụ giao thất bại/hoàn hàng cần đặc tả
  bổ sung trước khi tự động thay đổi kho hoặc tiền; không suy ra hoàn tiền từ giao hàng lỗi.
- payment_events: RECEIVED, PROCESSED, IGNORED, NEEDS_REVIEW. Trạng thái RECEIVED
  không được mất khi process crash; xử lý lại từ bản ghi chưa hoàn tất.
- DB CHECK giới hạn tập giá trị; service kiểm tra từng chuyển trạng thái hợp lệ.

## Chính sách xóa và index

- users không hard-delete qua API V1; is_active=false thu hồi quyền. FK orders/reviews
  RESTRICT giữ lịch sử; sessions/addresses/carts phụ thuộc tài khoản dùng CASCADE.
- products/categories xóa mềm; FK order_items/reviews RESTRICT; ảnh và dòng giỏ CASCADE
  nếu thực hiện xóa vật lý có kiểm soát ngoài API.
- orders/payments/vouchers không xóa qua API. Các bản ghi tài chính và sự kiện webhook
  dùng RESTRICT; không cho mất dấu vết thanh toán khi xóa một bản ghi cha.
- order_items, shipments, voucher_redemptions FK order_id RESTRICT.
- sessions index expires_at; orders index (user_id, created_at DESC) và
  (status, expires_at) cho worker hết hạn.
- products index (category_id, is_active, price); reviews (product_id, created_at DESC).
- voucher_redemptions (voucher_id, user_id, status); payment_events (processing_status,
  received_at); auth_rate_limits (expires_at).

## Kiểm soát đồng thời

Checkout và hủy/hết hạn/webhook đều khóa dòng đơn tương ứng. Checkout khóa giỏ và
các sản phẩm theo thứ tự cố định trước khi trừ kho, khóa voucher trước đếm lượt.
Không dùng check-then-update không khóa vì hai khách có thể cùng mua sản phẩm cuối.
Transaction InnoDB READ COMMITTED dùng cùng một connection MySQL. Worker hết hạn sử dụng FOR UPDATE SKIP LOCKED cho một đơn mỗi transaction,
chuyển trạng thái có điều kiện và trả kho/lượt voucher một lần trong cùng transaction.
Trên TiDB Cloud (Vercel), giao dịch dùng chế độ pessimistic, FOR UPDATE thay khóa chia sẻ và bỏ SKIP LOCKED;
chi tiết ở [vercel-tidb.md](vercel-tidb.md). Ngoài worker 15 giây của bản Docker, `expireOrders` còn chạy
sau yêu cầu API (tối đa một lần mỗi phút trên mỗi instance) và qua Cron hằng ngày trên Vercel.

Khi webhook và worker hết hạn đến cùng lúc, khóa order quyết định thứ tự: nếu webhook
ghi PAID trước, worker không trả kho; nếu worker hết hạn trước, webhook lưu NEEDS_REVIEW.
Thông báo gửi lại dùng provider_event_id unique và kiểm tra trạng thái xử lý; không coi
mọi conflict là thành công nếu sự kiện trước vẫn chưa xử lý xong.

## Tích hợp đã chốt và snapshot dữ liệu

SePay VietQR: provider_reference là ID giao dịch SePay đã đối chiếu; payload lưu ở
payment_events. payments chụp ngân hàng, gateway, tài khoản nhận, tên chủ tài khoản và
nội dung chuyển khoản. orders chụp shipping_method và shipping_quote gồm phí/parcel. Phí vận chuyển bằng 0 khi tạm tính của giỏ đạt
500.000 đồng (`FREE_SHIPPING_THRESHOLD`); đơn COD cũng tạo một dòng payments với gateway `COD` để lưu số tiền cần thu.

Vận chuyển GHN; shipments có request_key unique để ghi ý định
trước khi gọi hãng, provider_reference/tracking_number để đối soát, provider_updated_at
để bỏ qua trạng thái cũ. shipping_quotes
là dữ liệu tạm có TTL 10 phút, FK user_id CASCADE; shipping_events giữ lịch sử bằng RESTRICT.

products có cân nặng gram và dài/rộng/cao cm; trường này null khi nguồn catalogue chưa có
thông số thực tế. API yêu cầu bổ sung trước khi lấy phí hãng. Giá phải >0 ở V1, kho >=0;
giới hạn nhập kho qua API là 1000000 nhưng DB cho trả thêm phần hàng đã giữ khi hủy đơn.

Cần tài khoản/credential để nghiệm thu trên sandbox/live, xem sepay.md và shipping.md.

## Ghi chú về cột thời gian

ERD Mermaid trình bày các cột nghiệp vụ chính; SVG/DOT xuất từ DB trình bày toàn bộ cột
trừ created_at/updated_at để dễ đọc. product_images và các bảng kỹ thuật/append-only không
có đủ hai cột created_at/updated_at; danh sách chính xác nằm trong migration.
