# ADR-001: Express, PostgreSQL và xác nhận giao dịch tại server

Ngày: 2026-12-09. Trạng thái: Quyết định PostgreSQL đã được thay thế bởi [ADR-002](002-mysql.md).
Vận chuyển sau đó thu gọn còn GHN (bỏ giao thủ công, GHTK, Viettel Post); trang quản trị
`admin.html` đã được xây dựng. Các quyết định Express/auth/xác nhận giao dịch vẫn áp dụng.
Tài liệu này giữ lịch sử lựa chọn ban đầu.

## Bối cảnh

Website dùng HTML/JavaScript và trình xem 3D có sẵn. Người dùng chọn Express,
PostgreSQL, SePay VietQR, giao thủ công cùng GHN/GHTK/Viettel Post. Dữ liệu giỏ/review
trước đây nằm trong trình duyệt nên không thể dùng làm căn cứ xác nhận đơn hay phân quyền.

## Quyết định

- Giữ frontend hiện có, phục vụ cùng origin với Express và API REST v1. Không chuyển
  cả website sang framework mới chỉ để thêm backend.
- `pg` + SQL migration thể hiện rõ PK/FK/ràng buộc cho báo cáo, dùng transaction và row
  lock cho kho/voucher/thanh toán. Không thêm ORM vì schema hiện tại cần SQL minh bạch.
- Cookie phiên opaque có DB lưu hash, scrypt bảo vệ password. Chọn phiên có thể thu hồi
  tức thì thay cho JWT dài hạn trong localStorage. CSRF/Origin bảo vệ yêu cầu browser.
- Idempotency được giữ tại DB bằng unique constraint cho checkout/merge/webhook.
  Cập nhật giá và snapshot đơn do server tính; dữ liệu frontend chỉ là yêu cầu mua.
- SePay raw-body webhook xác thực và đối chiếu đúng tài khoản/tiền/mã/hạn dùng mới ghi PAID.
  Giữ sự kiện không khớp để đối soát; không sử dụng trang redirect làm bằng chứng thanh toán.
- Tạo vận đơn có intent lưu trước khi gọi hãng. Timeout là kết quả chưa rõ, giữ UNKNOWN
  thay vì thử lại không kiểm tra. Adapter có host cố định và timeout, validate response.

## Hệ quả

Cần PostgreSQL và HTTPS khi triển khai; frontend tĩnh đơn thuần chỉ còn phù hợp xem mẫu.
Cần nhập credential/tài khoản nhận/kho gửi và đo thông số sản phẩm trước tích hợp live.
Worker hết hạn chạy cùng process Express; tải lớn hơn cần tách worker và giám sát backlog.
V1 chưa có tác vụ tự truy vấn SePay bù webhook thất lạc, tự hoàn tiền, dashboard Admin
đầy đủ hay tự động xử lý hoàn hàng. Các giới hạn được nêu trong hướng dẫn và [verification.md](../verification.md).
