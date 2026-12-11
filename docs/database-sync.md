# Đối chiếu dữ liệu giao diện và MySQL — 2026-12-11

| Dữ liệu | Kết quả kiểm tra / xử lý |
|---|---|
| Sản phẩm | 72/72 sản phẩm đã có trong MySQL; không thiếu sản phẩm catalogue |
| Giá bán, giá gốc, tên và mô tả | Khớp catalogue hiện tại; không ghi đè giá hoặc tồn kho |
| Thuộc tính, hướng dẫn, thông số, video, liên kết sản phẩm liên quan | Đối chiếu toàn bộ trường catalogue: không có khác biệt |
| Ảnh sản phẩm | Đường dẫn và thứ tự ảnh của 72 sản phẩm khớp nguồn |
| Nhận xét có sẵn trong catalogue | Nhập 181 bản ghi cho 60 sản phẩm vào catalogue_reviews, giữ riêng nguồn CATALOGUE; 12 sản phẩm còn lại không có nhận xét trong nguồn |
| Đánh giá khách hàng | Giữ trong reviews, quyền mua hàng vẫn kiểm tra qua đơn đã giao |
| Voucher hộp quà | 3 mã XMAS đã có trong MySQL tại thời điểm kiểm tra; giữ nguyên phần trăm, giới hạn và ngày hết hạn |
| Mở hộp mới | Server cấp mã một lần/7 ngày; retry cùng playId không tạo thêm voucher hoặc đổi phần thưởng |
| Hộp từng mở khi chưa kết nối | Khi quay lại cùng origin và kết nối được, server cấp mã thật; không tin phần trăm lưu ở trình duyệt |
| Giỏ tài khoản, địa chỉ, đơn hàng, thanh toán | Được lưu trong MySQL qua API hiện có |
| Giỏ khách | Lưu ở trình duyệt; nhập vào giỏ MySQL sau khi đăng nhập |
| Sản phẩm yêu thích | Vẫn lưu ở localStorage, chưa đồng bộ theo tài khoản trong MySQL |
| Sản phẩm đã xem | Vẫn lưu theo người dùng trong localStorage, chưa đồng bộ giữa thiết bị |
| Trạng thái đóng hộp quà, mã đang chọn, yêu cầu checkout chưa rõ kết quả | Trạng thái giao diện trong sessionStorage; bản voucher/đơn gốc ở MySQL |
| Bài giới thiệu, blog, ảnh, video, model 3D, danh mục địa giới | Tài nguyên tĩnh; không phải dữ liệu giao dịch cần tự động nhập vào MySQL |

Nhận xét catalogue không phải lời chứng thực của khách đã mua: API trả source=CATALOGUE,
verified=false và giao diện ghi rõ nguồn mẫu. Không tạo tài khoản hay đơn hàng giả để nhập
nhận xét. Tổng số đánh giá lấy từ số bản ghi có nội dung, không tạo thêm nhận xét theo các
con số tổng hợp cũ trong giao diện.

Lệnh nhập trên môi trường Node đã có .env:

```bash
npm run db:migrate
npm run db:import:catalogue-reviews
```

Lệnh nhập dùng transaction và khóa nguồn ổn định để không nhân đôi khi chạy lại. Các bản
nhận xét khách hàng, voucher, giá và tồn kho không bị ghi đè. Schema mới là migration 009.
Dữ liệu trong browser ở GitHub Pages không tự chuyển sang localhost vì khác origin.

Bản rà soát đầy đủ tiếp theo: [database-persistence-audit.md](database-persistence-audit.md).
Báo cáo bổ sung quyền nhận voucher theo tài khoản, đánh giá offline, số đo vận chuyển,
luồng quốc gia trên địa chỉ và thống kê khách hàng viết cứng.
