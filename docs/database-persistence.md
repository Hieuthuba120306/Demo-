# Dữ liệu được lưu ở đâu — cập nhật 2026-12-15

Tài liệu này mô tả nơi lưu từng loại dữ liệu ở bản hiện tại (migration 001–012, 29 bảng).
Trên Vercel, ảnh Admin upload lưu trong bảng `uploaded_media` của TiDB (tối đa 4 MiB/ảnh);
bản Docker tiếp tục lưu ảnh trong volume. Xem [triển khai Vercel + TiDB](vercel-tidb.md).
Chi tiết cột và ràng buộc: [database-design.md](database-design.md).

## Lưu trong MySQL

| Nghiệp vụ | Bảng | Ghi chú |
|---|---|---|
| Tài khoản, họ tên, email, điện thoại, chấp nhận điều khoản | users | Mật khẩu chỉ lưu hash scrypt; mã OTP quên mật khẩu chỉ lưu dạng HMAC (`reset_hash`, hạn 10 phút), email chứa mã không được lưu |
| Phiên đăng nhập, liên kết Google | sessions, user_identities | Cookie trình duyệt chỉ giữ token phiên; DB lưu hash |
| Địa chỉ thanh toán/giao hàng, địa chỉ mặc định, quốc gia | addresses | Checkout chỉ giao trong Việt Nam (`DESTINATION_NOT_SUPPORTED` cho địa chỉ khác) |
| Danh mục, sản phẩm, giá, giá gốc, tồn kho, nhóm, thuộc tính | categories, products | Thuộc tính mở rộng (tuổi, chất liệu, video, nhóm…) trong JSON `details` |
| Số đo đóng gói | products.weight/length/width/height | Bắt buộc khi tạo sản phẩm; nhập ở tab Đóng gói của admin hoặc `npm run db:packaging` |
| Ảnh sản phẩm | product_images | DB lưu đường dẫn và thứ tự; file ảnh nằm trong `assets/img/` (ảnh Admin tải lên ở `assets/img/uploads/` trên bản Docker) |
| Ảnh Admin tải lên trên Vercel | uploaded_media | Nội dung nhị phân (tối đa 4 MiB), phục vụ qua `/assets/img/uploads/:name` vì Function không có ổ đĩa riêng |
| Đánh giá của khách đã mua | reviews | Chỉ khách có đơn DELIVERED chứa sản phẩm |
| Nhận xét mẫu có sẵn trong catalogue | catalogue_reviews | 181 nhận xét cho 60 sản phẩm, nguồn `CATALOGUE`, không gắn nhãn đã mua; nhập bằng `npm run db:import:catalogue-reviews` |
| Giỏ hàng của tài khoản | carts, cart_items | Giỏ khách được nhập vào đây khi đăng nhập |
| Đơn hàng và bản chụp giá/địa chỉ/phí giao hàng | orders, order_items | |
| Thanh toán SePay và webhook | payments, payment_events | |
| Voucher và lượt giữ/dùng | vouchers, voucher_redemptions | |
| Bài viết và chủ đề Blog | blog_posts, blog_topics | Nội dung bài là JSON `sections` (tiêu đề + đoạn văn thuần, không HTML); trạng thái DRAFT/PUBLISHED; ảnh bìa là đường dẫn như ảnh sản phẩm. 6 bài mẫu ban đầu nằm trong `server/db/blog-seed.json`, chỉ được nạp khi bảng còn trống |
| Hộp quà Noel | gift_draws | Hộp đã chọn, người nhận hoặc hash cookie nhận quà của khách; ba voucher XMAS-HOP-DO/XANH/BIEN dùng chung cho mọi lượt |
| Yêu thích | user_favorites | |
| Sản phẩm đã xem | user_recent_products | Giữ 50 bản ghi mới nhất, API trả 12 |
| Đánh giá viết lúc offline | offline_review_drafts | Bản nháp riêng tư; chỉ đăng khi đủ điều kiện như reviews |
| Báo giá, vận đơn, sự kiện giao hàng GHN | shipping_quotes, shipments, shipping_events | |
| Chống gửi trùng | idempotency_keys | |
| Giới hạn tần suất | auth_rate_limits | |

## Lưu trên trình duyệt theo thiết kế

- Giỏ của khách chưa đăng nhập (`wonderlab_cart_v1`); được nhập vào MySQL khi đăng nhập và
  chỉ xóa bản cục bộ sau khi server xác nhận.
- Yêu thích, lịch sử xem, đánh giá của khách chưa đăng nhập; được nhập vào tài khoản khi đăng
  nhập (đánh giá thành bản nháp). Danh sách yêu thích cũ dùng chung `wonderlab.favorites.v1`
  chỉ nhập khi người dùng bấm xác nhận ở trang Tài khoản.
- Từ khóa tìm kiếm, bộ lọc, sắp xếp, trang đang xem: trong URL.
- Tab, popup, trạng thái hộp quà, mã yêu cầu checkout đang chờ: sessionStorage. Bản gốc của
  voucher/đơn vẫn ở MySQL; idempotency_keys đảm bảo gửi lại không tạo đơn thứ hai.
- Tài khoản Admin không có giỏ, yêu thích hay lịch sử: server từ chối và trình duyệt không lưu.

## Không phải dữ liệu giao dịch

Bài blog, nội dung giới thiệu, banner, video, mô hình 3D và danh sách địa giới
(`assets/data/vn-locations.json`) là tài nguyên tĩnh, không có CMS lưu vào MySQL. Con số
"100+ khách hàng" ở trang Giới thiệu được viết sẵn trong `about.html`, không đọc từ database.

## Còn cần làm trước khi bán thật

- Số đo đóng gói của 72 sản phẩm hiện là số ước tính từ `server/db/packaging-estimates.json`;
  cần cân/đo kiện thật và cập nhật trong tab Đóng gói.
- 3 voucher XMAS tạo trước migration 010 không xác định được người nhận; có thể nhận lại bằng
  mã trên trình duyệt đã mở hộp.
- Nhận xét catalogue không phải lời chứng thực của khách đã mua: API trả `source=CATALOGUE`,
  `verified=false` và giao diện ghi rõ là nội dung mẫu.
- Dữ liệu trình duyệt trên GitHub Pages không tự chuyển sang localhost vì khác origin.
