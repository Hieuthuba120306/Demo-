# Rà soát lưu trữ dữ liệu — 2026-12-11

## Cập nhật sau khi xử lý (migration 010)

| Thành phần | Đã xử lý | Còn lại |
|---|---|---|
| Yêu thích | Bảng user_favorites + API /me/favorites. Khi đăng nhập, DB là nguồn chính; khách dùng khóa riêng và được nhập khi đăng nhập. Danh sách cũ dùng chung (wonderlab.favorites.v1) chỉ nhập khi người dùng bấm xác nhận ở trang Tài khoản | — |
| Lịch sử đã xem | Bảng user_recent_products + API /me/recent; dữ liệu cũ trong trình duyệt được nhập tự động cho đúng tài khoản | — |
| Quà/voucher đã nhận | Bảng gift_draws ghi hộp đã chọn, người nhận hoặc cookie nhận quà của khách. Đăng nhập trên cùng trình duyệt tự gắn quà; trang Tài khoản › Quà tặng hiển thị mã trên mọi thiết bị và cho nhận thủ công bằng mã. Mã đã gắn tài khoản không dùng được cho tài khoản khác | 3 voucher XMAS cũ được backfill nhưng không có người nhận (không suy ra được); có thể nhận lại bằng mã trên trình duyệt đã bốc |
| Đánh giá offline | Nhập thành bản nháp riêng tư (offline_review_drafts), sửa được, chỉ đăng công khai khi tài khoản có đơn đã giao chứa sản phẩm | — |
| Số đo vận chuyển | Tab Đóng gói trong admin.html và lệnh npm run db:packaging (xuất CSV, kiểm tra, --apply để lưu). Báo giá hãng vận chuyển vẫn bị chặn với PACKAGE_NOT_CONFIGURED khi thiếu; giao thủ công không bị ảnh hưởng | Cần nhập số đo thực tế của 72 sản phẩm |
| Quốc gia của địa chỉ | API thêm/sửa địa chỉ nhận countryCode (cùng danh sách với đăng ký); form tài khoản có ô Quốc gia; checkout gửi VN rõ ràng và vô hiệu hóa địa chỉ quốc tế; báo giá/đặt hàng trả DESTINATION_NOT_SUPPORTED cho địa chỉ ngoài VN | — |
| 100+ khách hàng | Giữ nguyên theo yêu cầu | — |

Phần dưới đây là báo cáo gốc trước khi xử lý.

Phạm vi: toàn bộ JavaScript giao diện, form HTML, mã Vue viewer, API Express, các migration
và schema MySQL đang chạy ở localhost. Chỉ đọc database; lượt rà soát này không sửa dữ liệu
nghiệp vụ hoặc tự bổ sung chức năng.

Đã đối chiếu 22 bảng ứng dụng và 9 migration hiện có trong mã nguồn. Không có migration
nào trong mã nguồn đang chờ áp dụng. Những thay đổi mã nguồn/schema từ công việc trước
vẫn chưa commit/push; báo cáo này mô tả bản local hiện tại.

## Những điểm còn thiếu hoặc chưa nối đầy đủ

| Thành phần | Hiện trạng | Ảnh hưởng / việc cần bổ sung |
|---|---|---|
| Sản phẩm yêu thích | Chỉ có localStorage, chưa có bảng/API. Khóa wonderlab.favorites.v1 dùng chung, không gắn user_id | Không đồng bộ thiết bị; đổi tài khoản trên cùng trình duyệt vẫn có thể thấy chung danh sách. Cần lưu theo tài khoản và quy tắc nhập giỏ yêu thích của khách |
| Lịch sử sản phẩm đã xem | localStorage theo user_id, tối đa 12 sản phẩm; chưa có bảng/API | Phân biệt người dùng trên cùng trình duyệt nhưng không đồng bộ thiết bị; xóa bộ nhớ trình duyệt sẽ mất |
| Voucher quà tặng đã nhận theo tài khoản | Bản voucher đã có trong MySQL, nhưng người nhận và lượt chọn hộp chưa được ghi. Mã đang nhận chỉ nằm trong sessionStorage | Chưa có tủ voucher theo tài khoản hoặc cách lấy lại quà trên thiết bị khác. voucher_redemptions chỉ ghi việc giữ/sử dụng mã khi đặt đơn, không ghi việc nhận quà. Không thể suy ra chính xác người nhận của các mã cũ từ dữ liệu hiện có |
| Đánh giá từng gửi khi chạy tĩnh/offline | Lưu trong localStorage theo sản phẩm. Khi API hoạt động, giao diện ưu tiên phản hồi API và không tự nhập những bản ghi này | Những đánh giá offline cũ chưa được chuyển sang MySQL. Muốn chuyển phải xác định nguồn, tài khoản và quyền đánh giá; không tự coi nội dung trình duyệt là đánh giá đơn hàng đã xác minh |
| Cân nặng và kích thước kiện hàng | Database có weight/length/width/height, nhưng 72/72 sản phẩm đang thiếu cân nặng và bộ kích thước | Khi bật hãng vận chuyển, server sẽ từ chối báo giá với PACKAGE_NOT_CONFIGURED. Cần nhập số đo thực tế; không tự đoán từ ảnh hoặc model 3D |
| Quốc gia khi thêm địa chỉ ở tài khoản/checkout | Đăng ký đã lưu country_code. Tuy nhiên form/API thêm và sửa địa chỉ chỉ nhận người nhận, điện thoại, đường, phường, tỉnh và carrier_codes; countryCode bị schema từ chối | Địa chỉ tạo mới qua các luồng này mặc định VN; không có luồng chọn/lưu quốc gia khác. Chọn nguyên địa chỉ đăng ký đã lưu vẫn có thể giữ mã quốc gia; nếu chỉnh và tạo bản mới thì có nguy cơ về VN. Hiện 6 địa chỉ trong DB đều là VN, chưa phát hiện địa chỉ nước ngoài bị ảnh hưởng |
| Chỉ số 100+ khách hàng ở trang Giới thiệu | Số viết trực tiếp trong about.html; JavaScript đọc số từ HTML để chạy hiệu ứng | Đây là phần chưa nối đọc thống kê từ database, không phải bản ghi khách hàng chưa lưu. Muốn số thực tế cần API thống kê và định nghĩa rõ đếm tài khoản khách hay khách đã mua |

## Bằng chứng mã nguồn

- Yêu thích: [favorites.js](../js/favorites.js), khóa wonderlab.favorites.v1 và các lệnh localStorage.setItem; [account-details.js](../js/account-details.js) dùng lại cùng khóa, không thêm user_id.
- Đã xem: [product-detail.js](../js/product-detail.js) lưu wonderlab.recent.v1.<user_id>, giới hạn 12; account-details.js chỉ đọc localStorage.
- Nhận quà: [gift-draw.js](../js/gift-draw.js) lưu trạng thái và mã trong sessionStorage; [vouchers.js](../server/src/vouchers.js) chỉ tạo voucher theo playId, không nhận user_id. Schema vouchers không có người nhận.
- Đánh giá offline: product-detail.js dùng wonderlab_reviews_<slug>; nhánh online gửi POST /products/:slug/reviews, không có luồng nhập lại danh sách offline.
- Đo kiện hàng: [shipping.js](../server/src/shipping.js), hàm parcelFor kiểm tra bốn thông số trước khi gọi hãng vận chuyển.
- Quốc gia: [commerce.js](../server/src/commerce.js), addressSchema và mapping POST/PATCH không có countryCode; [checkout.js](../js/checkout.js), addressBody cũng không truyền quốc gia.
- Thống kê khách: [about.html](../about.html), data-stat-customers=100+; [about-stats.js](../js/about-stats.js) đọc textContent thay vì API đếm khách.

## Những luồng đã có nơi lưu trong MySQL

| Nghiệp vụ | Bảng / cơ chế lưu |
|---|---|
| Tài khoản, họ tên, email, điện thoại, chấp nhận điều khoản | users |
| Đăng nhập và liên kết Google | sessions, user_identities; cookie giữ thông tin phiên phía trình duyệt |
| Địa chỉ đăng ký, địa chỉ giao hàng, mặc định | addresses |
| Danh mục, sản phẩm, giá, tồn kho, thuộc tính | categories, products; thuộc tính mở rộng lưu trong JSON details |
| Ảnh sản phẩm | product_images lưu đường dẫn/thứ tự; file ảnh là tài nguyên tĩnh |
| Đánh giá khách hàng và nội dung catalogue nhập | reviews, catalogue_reviews; nguồn catalogue không được gắn nhãn khách đã mua |
| Giỏ tài khoản | carts, cart_items; giỏ khách được nhập sau khi đăng nhập |
| Đơn hàng và bản chụp sản phẩm/giá/địa chỉ/phí giao hàng | orders, order_items |
| Thanh toán và webhook | payments, payment_events |
| Voucher và lượt giữ/sử dụng | vouchers, voucher_redemptions |
| Báo giá, vận đơn, sự kiện giao hàng | shipping_quotes, shipments, shipping_events |
| Chống gửi đơn trùng | idempotency_keys |
| Giới hạn tần suất thao tác | auth_rate_limits |

Có bảng hoặc API không có nghĩa đã phát sinh giao dịch thật. Tại thời điểm đọc, SePay,
GHN, GHTK và Viettel Post đều đang tắt; giao thủ công được bật. Các bảng webhook hoặc
vận chuyển đang rỗng không tự chứng minh dữ liệu bị thất lạc.

## Đối chiếu dữ liệu thực tế

- 72 sản phẩm, 6 danh mục, 87 đường dẫn ảnh trong database.
- Giá/tên/mô tả, toàn bộ thuộc tính catalogue và thứ tự ảnh đã khớp nguồn ở lần đối chiếu trước.
- 181 nhận xét catalogue đã lưu cho 60 sản phẩm; 12 sản phẩm còn lại không có nhận xét trong nguồn để nhập.
- 0 đánh giá khách hàng trong reviews: không có bằng chứng có đánh giá online nào bị mất; đánh giá offline là trường hợp riêng ở trên.
- 3 voucher XMAS đã lưu, cả 3 còn hiệu lực tại thời điểm kiểm tra.
- 3 tài khoản, 6 địa chỉ, 3 giỏ tài khoản, 1 đơn hàng và 1 bản ghi thanh toán.
- 72 sản phẩm thiếu cân nặng và kích thước vận chuyển.

Không đọc hồ sơ trình duyệt thật của người dùng, vì vậy không xác định được số lượng
mục yêu thích, lượt xem hoặc nhận xét offline đang nằm trong trình duyệt của bạn.

## Trạng thái giao diện được giữ ở trình duyệt theo thiết kế

- Giỏ khách trước khi đăng nhập; đã có luồng nhập giỏ vào tài khoản.
- Từ khóa tìm kiếm, bộ lọc, sắp xếp, trang đang xem trong URL.
- Tab, trạng thái popup, lựa chọn tạm và hiệu ứng carousel/3D.
- Mã yêu cầu checkout đang chờ phản hồi: sessionStorage hỗ trợ thử lại, trong khi kết quả chống trùng được giữ bằng idempotency_keys.
- Bài blog, nội dung giới thiệu, banner, model 3D và danh mục địa giới là tài nguyên tĩnh. Hiện không có chức năng CMS hoặc form lưu nội dung này vào MySQL.

Ưu tiên đề xuất: tách/lưu yêu thích theo tài khoản, lịch sử xem và quyền nhận quà; hoàn
thiện trường quốc gia; nhập số đo thật trước khi bật hãng vận chuyển. Việc chuyển đánh
giá offline cần luồng xác nhận nguồn, còn thống kê Giới thiệu cần nối API đọc số thực tế.
