# Spec: frontend-integration — V1

Trạng thái: Đã triển khai trong mã nguồn. Module `frontend-integration` phụ thuộc `commerce`, kế thừa `common.md`.

## Mục tiêu và hành vi

- API client dùng fetch cùng origin, credentials và CSRF; lỗi 401 đưa về đăng nhập
  với return URL nội bộ đã kiểm tra. Không lưu auth token trong localStorage.
- Thêm trang đăng nhập/đăng ký, thông tin tài khoản và đăng xuất; nav phản ánh phiên thật.
- Trang sản phẩm dùng giá/rating và tình trạng khả dụng từ API khi chạy backend;
  giữ ảnh/video/trình xem 3D, slug và bố cục hiện có.
- Giỏ khách giữ cục bộ trước đăng nhập; khi đăng nhập nhập vào server bằng merge
  idempotent, chỉ xóa giỏ khách sau khi server xác nhận. API lỗi không âm thầm coi là thành công.
- Giỏ đã đăng nhập đồng bộ server giữa drawer/trang giỏ; hiển thị loading/lỗi và xử lý
  thao tác liên tiếp để tránh phản hồi cũ ghi đè mới.
- Checkout lấy địa chỉ, voucher, phí ship; tạo đơn bằng idempotency key ổn định cho một ý định.
- Trang thanh toán dùng dữ liệu backend trả về theo hình thức SePay được chọn.
  Trạng thái thanh toán đọc lại từ backend; polling có giới hạn và dừng khi rời trang/hết hạn.
- Trang đơn hàng của tôi hiển thị trạng thái mua hàng và thanh toán thật.
- Biểu mẫu đánh giá gửi API, không tự gán verified hoặc giữ rating mẫu khi hiện dữ liệu thật.

## Cấu trúc và lệnh

`js/api.js`, các trang tài khoản/checkout/đơn hàng, chỉnh `js/main.js`,
`js/cart-page.js`, `js/product-detail.js` và stylesheet theo thiết kế sẵn có.
`npm run dev`, `npm run test:integration`, kiểm tra browser desktop/mobile.

## Nghiệm thu và kiểm thử

Chạy xuyên suốt đăng ký → đăng nhập → nhập giỏ khách → cập nhật giỏ → đặt đơn →
thanh toán thử theo SePay → xem đơn → đăng xuất. Kiểm tra tải lại trang, hai tab,
phiên hết hạn, lỗi mạng, lỗi validation và người dùng nhấn đặt hàng nhiều lần.
Các form có label, focus/error rõ ràng, dùng được bàn phím; không lộ dữ liệu riêng sau logout.
Kiểm tra gallery, video và viewer 3D không bị header/CSP hay script mới làm hỏng.

## Ranh giới

V1 chỉ có UI Customer tối thiểu để chứng minh kết nối. Sau V1 đã có trang quản trị `admin.html` (tổng quan, đơn hàng,
sản phẩm & nhóm, danh mục, voucher, khách hàng, đóng gói) chỉ dành cho Admin; Admin mở trang cửa hàng bị chuyển về đó. Không làm mới giao diện ngoài nhu cầu tích hợp.
