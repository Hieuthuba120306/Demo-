# Kết quả kiểm tra — 2026-12-09

Môi trường: Node.js 24.19.0, MySQL 8.4.13/InnoDB trong Docker, Google Chrome headless qua
Playwright. Database test tách riêng, không dùng dữ liệu khách hàng thật.

| Kiểm tra | Lệnh | Kết quả |
|---|---|---|
| Cú pháp JavaScript | npm run check | Qua |
| Unit | npm test | 7/7 qua |
| HTTP + MySQL integration | npm run test:integration | 24/24 qua |
| Chrome browser | npm run test:browser | 6/6 qua, lượt cuối 15.6 giây |
| Dependencies backend production | npm audit --omit=dev | 0 lỗ hổng được npm audit báo |
| Khoảng trắng diff | git diff --check | Qua |
| Migration/seed/ERD | npm run db:migrate; npm run db:seed; npm run db:erd | DB chạy, seed lặp được, 26 bảng/34 FK (sau migration 010) |

Tổng cộng **37 bài kiểm thử**. Syntax check không phải kiểm tra TypeScript hay kiểm toán
bảo mật hoàn chỉnh. Không có build frontend mới vì HTML/JavaScript được phục vụ trực tiếp;
bundle Vue viewer có sẵn được giữ nguyên.

## Kiểm chứng riêng cho lần chuyển MySQL

- Driver trả JSON/boolean/tiền nguyên an toàn và Date UTC; không làm mất precision BIGINT.
- MySQL 8.4, InnoDB, utf8mb4; metadata xác nhận 21 bảng và 24 FK thật.
- CHECK/FK bị vi phạm trả lỗi; generated unique ngăn hai payment PENDING/PAID cùng đơn,
  vẫn giữ payment đã hủy/hết hạn để đối soát.
- Hai migration runner được tuần tự hóa, tiếp tục checkpoint, từ chối checksum bị đổi.
- Import từ chối snapshot thiếu/đích không rỗng, không xóa dữ liệu đích.
- Idempotency-Key khác hoa/thường độc lập; retry đúng key lấy kết quả đã lưu.
- Snapshot PostgreSQL cuối và MySQL được đối chiếu từng hàng trước COMMIT: 5 danh mục,
  60 sản phẩm, 66 ảnh; nguồn chưa có dữ liệu khách hàng/đơn/thanh toán.
- Readiness website local thành công với MySQL 8.4.13 sau khi container PostgreSQL cũ dừng;
  volume/bản sao nguồn vẫn được giữ. Xem [quy trình](mysql-migration.md).

## Những hành vi đã kiểm chứng

- Đăng ký không nhận quyền Admin; mật khẩu băm, email chuẩn hóa/unique.
- Đăng nhập với cookie HttpOnly; hết hạn/logout/khóa Customer làm phiên không dùng được;
  mở khóa không khôi phục phiên đã thu hồi. Customer gọi API Admin nhận 403.
- CSRF/Origin sai bị chặn; lỗi JSON có error envelope và requestId; không đọc được `.env`
  hay source backend qua HTTP. Rate limit login dùng bộ đếm MySQL.
- Catalogue thật từ DB, CRUD Admin và PATCH không ghi đè các trường bị bỏ qua.
- Kiểm tra quyền sở hữu địa chỉ/đơn/review; chỉ khách nhận hàng mới được đánh giá.
- Hai checkout tranh sản phẩm cuối/voucher cuối không vượt tồn/hạn mức. Retry cùng
  idempotency key không tạo lại đơn; dùng key với dữ liệu khác bị từ chối.
- Hủy/hết hạn trả kho và voucher một lần; trả kho vẫn chạy khi Admin vừa nhập lượng khả dụng cao.
- SePay HMAC dùng raw bytes, từ chối sửa payload/timestamp cũ; các giao dịch sai ngân hàng,
  tài khoản, số tiền, mã, chiều chuyển không được xác nhận. Webhook lặp cập nhật một lần;
  tiền đến sau hết hạn cần đối soát.
- Quote hãng gắn đúng giỏ/địa chỉ; tạo vận đơn được claim trước mạng. Hai request đồng thời
  chỉ gọi hãng một lần; timeout giữ UNKNOWN và không retry create mù.
- Viettel Post callback được xác thực, deduplicate, xử lý mã trạng thái và không hạ trạng thái
  đã giao bởi sự kiện cũ. Các adapter không gửi COD cho đơn đã thanh toán trước.
- Chrome: giỏ khách → đăng ký/đăng nhập → nhập giỏ → checkout → cố ý mất response tạo đơn →
  reload → kiểm tra lại cùng ý định → webhook được ký từ fixture → PAID → logout.
- Chrome: form bị khóa khi phiên chưa khởi tạo xong, form mật khẩu dùng POST; giỏ khách
  vượt số lượng tối đa không mất sản phẩm; trang tài khoản vừa màn hình 320/768/1440 px.
- Trang danh sách 3D vẫn tải mapping công khai; sản phẩm mới trong DB mở đúng chi tiết,
  không dùng nội dung Robot mẫu khi chưa có metadata/ảnh.

## Kiểm tra trực quan

Đã xem ảnh chụp màn hình account mobile và checkout desktop. Đã sửa vị trí liên kết tài
khoản để không tạo thêm một hàng lẻ trong header. ERD được xuất SVG/PNG; DOT source cũng
được lưu để chỉnh bố cục/xuất lại khi làm báo cáo. Bộ test 3D kiểm tra trang catalogue,
không phải kiểm định GPU/AR hoặc toàn bộ thao tác quay mô hình.

## Khó khăn trong lượt kiểm thử

Máy dùng chung có lúc còn khoảng 415 MiB RAM khả dụng và swap 4 GiB đã đầy. Một số lượt
Chrome timeout/đóng context. Trace cũng cho thấy việc chờ navigation của trang có video
logo có thể kéo dài; test hiện đồng bộ theo DOMContentLoaded, phản hồi API và trạng thái UI,
không chờ toàn bộ tài nguyên media để xác nhận điều hướng. Giữ nguyên các kiểm tra nghiệp vụ.
Luồng dài có timeout riêng 120 giây; các bài còn lại 45 giây. Lượt PostgreSQL trước chuyển có 6/6 qua trong 14 giây; lượt MySQL được chạy lại độc lập.

Việc chậm phiên còn làm lộ race khởi tạo form; đã sửa ở ứng dụng và có test chặn phản hồi
`/shop` để tái hiện. Xem đầy đủ lịch sử ở `kho-khan.md`.

## Chưa kiểm chứng ngoài hệ thống

Chưa có credential/URL public để chạy SePay Test mode/live, hoặc quote/create/status thật
trên sandbox của GHN/GHTK/Viettel Post. Các test nhà cung cấp hiện dùng response mô phỏng
và fixture đã ký, không chứng minh đã nhận tiền hay tạo vận đơn tại nhà cung cấp.

Trước khi dùng dịch vụ thật cần nhập credential, thông tin nhận tiền/kho gửi, mã dịch vụ,
thông số kiện thật và thực hiện các bước trong `sepay.md`/`shipping.md`. Tự động đối soát
SePay bù webhook thất lạc, hoàn tiền và xử lý hoàn hàng chưa nằm trong V1.

## Bổ sung Docker — 2026-12-11

- Kiểm tra trên Linux với Docker Compose, Node.js 24 và MySQL 8.4.
- Source `main` được xuất sang thư mục sạch, không có `.env`, `node_modules`, `.git`
  hay các thay đổi chưa commit có sẵn của workspace. Chỉ thêm các file đóng gói Docker.
- Chạy `docker compose up --build -d` bằng project test riêng; đổi hai cổng host sang
  54180/55306 để không đụng database đang chạy trên máy. Không cấp credential cho lần
  khởi tạo đầu: mật khẩu và AUTH_RATE_SECRET được tạo tự động trong volume.
- Xác nhận readiness, 72 sản phẩm từ MySQL, các trang chính, ảnh, bundle/mapping 3D,
  đăng ký, đăng nhập, thêm giỏ và tổng tiền. HTTP không đọc được `.env`, `.git` hay source backend.
- `npm test`: 12/12 qua, gồm ba bài mới về sinh/giữ credential, từ chối đổi mật khẩu
  âm thầm và URL database nội bộ có encode mật khẩu. `npm run check` qua.
- Tắt bằng `down`, khởi động lại bằng `up --build -d`: tài khoản, phiên cookie và giỏ
  hàng cũ còn nguyên. Tạo Admin bằng CLI tương tác trong container thành công.
- Kiểm tra image: app dùng UID 1000, không có `.env`, `.git`, `server/test` hay Playwright.
- Windows/macOS chưa được chạy trực tiếp trong lượt kiểm chứng này. Cấu hình dùng
  image Node/MySQL chính thức, không ép kiến trúc CPU và không cần shell script trên host.
- Các dịch vụ bên ngoài vẫn cần credential riêng; lượt Docker không tạo giao dịch ngân hàng
  hoặc vận đơn thật. Phần kiểm chứng MySQL trước đó ở trên giữ nguyên để đối chiếu lịch sử.


## Cập nhật đồng bộ catalogue — 2026-12-11

- Cú pháp JavaScript và 11 unit test: qua.
- 34 API/MySQL integration test: qua, gồm nhập nhận xét lặp không trùng và voucher hộp quà.
- 26 browser test: qua, gồm voucher sau khi tải lại/kết nối lại và áp dụng ở checkout.
- Schema mới: 22 bảng ứng dụng, 25 FK; ERD được xuất lại từ MySQL.
- Đối chiếu trước/sau nhập: giá, tồn kho, voucher hiện có, số tài khoản/đơn hàng và đánh giá khách hàng không đổi.
- Dữ liệu nghiệp vụ được kiểm thử trên database riêng `wonderlab_test`.

## Lưu dữ liệu khách theo tài khoản — 2026-12-11

- Migration 010: thêm user_favorites, user_recent_products, gift_draws, offline_review_drafts.
  Schema hiện có 26 bảng ứng dụng, 34 FK; ERD được xuất lại. 3 voucher XMAS cũ được backfill vào
  gift_draws (chưa có người nhận).
- Cú pháp JavaScript và 11 unit test: qua.
- 38 API/MySQL integration test: qua, gồm `customer-data.test.js` (yêu thích/đã xem tách theo
  tài khoản, nhập nhận xét offline thành bản nháp và chỉ đăng sau khi giao, quà theo cookie nhận
  quà và theo tài khoản trên thiết bị khác, quốc gia của địa chỉ và chặn giao quốc tế).
- 26 browser test: qua.
- Số đo đóng gói: 72/72 sản phẩm vẫn thiếu; nhập qua tab Đóng gói trong admin.html hoặc
  `npm run db:packaging -- --export file.csv`, rồi `--file file.csv` để kiểm tra và `--apply` để lưu.
