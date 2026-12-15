# Spec: commerce — V1

Trạng thái: Đã triển khai trong mã nguồn; kiểm thử nhà cung cấp thật còn chờ credential.
Module `commerce` phụ thuộc `catalogue`, kế thừa `common.md`.

## Mục tiêu và API

- Customer: GET `/api/v1/cart`, PUT/DELETE `/api/v1/cart/items/:productId`.
  PUT đặt số lượng tuyệt đối 1–99 để retry không tự cộng nhiều lần.
- POST `/api/v1/cart/merge`: danh sách productId/quantity; có idempotency key,
  một lần merge cho một ý định nhập giỏ khách. Server tính giá lại.
- GET/POST `/api/v1/addresses`, PATCH/DELETE `/api/v1/addresses/:id`: giới hạn chủ sở hữu.
- POST `/api/v1/vouchers/preview`: server tính khả năng áp dụng, không giữ lượt sử dụng.
- POST `/api/v1/orders`: addressId, voucherCode tùy chọn, paymentMethod COD hoặc SEPAY,
  shippingMethod GHN, shippingQuoteId, header Idempotency-Key bắt buộc. Không nhận total, price, userId hoặc trạng thái từ client.
- GET `/api/v1/orders`, GET `/api/v1/orders/:id`,
  POST `/api/v1/orders/:id/cancel`, GET `/api/v1/orders/:id/payment`: chỉ chủ sở hữu.
- Admin: GET `/api/v1/admin/orders`, PATCH `/api/v1/admin/orders/:id/status`,
  quản lý voucher và vận chuyển theo lựa chọn đã chốt.
- Endpoint callback/webhook SePay riêng; không cần session browser, bắt buộc xác thực
  thông báo theo tài liệu của hình thức SePay được chọn.

## Quy tắc giao dịch

- Tạo đơn trong transaction: khóa giỏ, sản phẩm theo thứ tự ID, voucher; tính lại tổng,
  kiểm tra tồn kho và hạn mức voucher; tạo order/items/payment, trừ kho, giữ lượt voucher,
  xóa các dòng giỏ đã mua. Rollback toàn bộ khi một bước lỗi.
- Idempotency theo (userId, key), lưu hash payload; retry cùng payload trả đơn cũ,
  khác payload trả 409. Unique constraint đảm bảo hai request đồng thời không tạo hai đơn.
- Giữ kho 30 phút cho đơn chờ thanh toán; worker định kỳ hết hạn đơn và trả kho/lượt
  voucher đúng một lần dưới row lock. Giá trị timeout cấu hình được.
- Order: PENDING_PAYMENT → CONFIRMED → PROCESSING → SHIPPED → DELIVERED;
  PENDING_PAYMENT → CANCELLED/EXPIRED. Không cho hủy tự động đơn đã trả tiền.
- Chuyển sang CONFIRMED chỉ từ thanh toán được xác thực. Admin không được tự gán
  payment=PAID hoặc sửa total để vượt qua kiểm tra thanh toán.
- Voucher phần trăm hoặc số tiền, có thời hạn, minOrder, maxDiscount, giới hạn tổng
  và mỗi khách; chỉ một voucher/đơn. Dùng số nguyên và quy tắc làm tròn xuống.
- Phí vận chuyển do server tính theo cấu hình/hãng được chọn, không nhận số tiền client; bằng 0 khi tạm tính từ 500.000 đ.

## SePay: yêu cầu chung cho cả hai hình thức

- Đối chiếu merchant/tài khoản nhận, mã thanh toán, chiều tiền vào và số tiền chính xác.
- Verify thông báo trước khi dùng dữ liệu; lưu sự kiện vào DB và unique provider/eventId.
- Khóa payment/order khi xử lý để webhook lặp/đồng thời không ghi nhận hai lần.
- Đủ tiền nhưng mã sai, thiếu/thừa tiền, trả sau hết hạn hoặc khi đơn đã hủy:
  lưu NEEDS_REVIEW, không tự phục hồi đơn/kho hoặc giao hàng; thông báo Admin đối soát.
- Lỗi DB trả mã lỗi để SePay retry; sự kiện đã xử lý thành công trả acknowledgement đúng
  giao thức. Không dùng trang redirect về frontend làm bằng chứng đã thanh toán.
- Hoàn tiền thực hiện ngoài ứng dụng; API hoàn tiền và đánh dấu hoàn tiền chưa có ở V1.
- Bổ sung hướng dẫn Test mode, cấu hình webhook/IPN, secret env và URL HTTPS public.
- Chưa có thông tin tài khoản để chứng minh nhận tiền thật; phải phân biệt kiểm thử nội bộ,
  sandbox của nhà cung cấp và giao dịch thật trong báo cáo nghiệm thu.

## Cấu trúc và lệnh

`server/src/{commerce,cart,orders,vouchers,payments,shipping,carriers}.js`, adapter SePay,
worker hết hạn trong `server.js` và `server/test/integration/commerce.test.js`; `npm run test:integration`.
Style/SQL theo `common.md`. Adapter SePay VietQR đã được triển khai; không bao gồm Payment Gateway.

## Nghiệm thu và kiểm thử

Giỏ hàng: thêm từ danh sách/chi tiết/gợi ý, tăng giảm hoặc nhập số lượng nguyên 1–99,
xóa, trạng thái rỗng, cập nhật tổng tiền và badge; kiểm tra tồn kho khi thêm hàng online.
Sản phẩm liên quan dùng carousel của main, có nút trượt và thanh cuộn; loại sản phẩm
đã có trong giỏ, ưu tiên liên quan và cùng danh mục.
Checkout cập nhật khi giỏ tài khoản thay đổi ở tab khác, loại kết quả voucher/phí giao
hàng cũ, bỏ qua phản hồi voucher không còn khớp mã đang nhập. Khóa gửi đơn đồng thời,
bảo toàn idempotency khi mất phản hồi và hiển thị nút thử tải lại nếu khởi tạo thất bại.
Kiểm thử trình duyệt: `server/test/browser/cart-checkout.spec.js` và `customer.spec.js`.
Kiểm thử MySQL xác nhận order/items, bản chụp giá/địa chỉ, rollback và giỏ sau checkout.

Tests giá giả, không đủ tồn kho, voucher sai/hết hạn/giới hạn, hai checkout tranh sản phẩm
cuối, hai đơn tranh voucher cuối, retry idempotency, rollback, hủy/hết hạn chạy lặp,
webhook giả, sai tài khoản/tiền/mã, thông báo lặp và thông báo sau hết hạn.
Kiểm tra quyền sở hữu ở tất cả endpoint Customer, kể cả payment và địa chỉ.

## Ranh giới và câu hỏi

Đã chốt SePay VietQR và GHN là đơn vị vận chuyển duy nhất. Cần credential GHN để kiểm thử
với nhà cung cấp. Chi tiết API/config hiện hành ở docs/api.md, sepay.md, shipping.md.
