# Vercel + TiDB Cloud Starter

Frontend chạy qua CDN của Vercel, Express chạy trong một Node.js Function,
TiDB lưu database và ảnh Admin upload. Website hoạt động khi máy cá nhân
tắt. Không cần VPS hay dịch vụ ảnh riêng cho bản demo.

## Tạo và kết nối TiDB

Trong TiDB Cloud, tạo **Starter / MySQL Compatible**, ưu tiên AWS Singapore
để gần Function vùng `sin1`. Đặt monthly spending limit **0** để chỉ dùng
quota miễn phí. Xem [quota và giới hạn chính thức](https://docs.pingcap.com/tidbcloud/serverless-limitations/).

Mở instance → Connect → Generate Password. Tạo `.env.deploy` ở gốc repo:

```dotenv
TIDB_HOST=hostname_tu_tiDB_console
TIDB_PORT=4000
TIDB_USER=username_tu_tiDB_console
TIDB_PASSWORD="mat_khau_cua_database"
TIDB_DATABASE=wonderlab
DATABASE_DIALECT=tidb
DATABASE_SSL=true
NODE_ENV=production
APP_ORIGIN=https://ten-project.vercel.app
TRUST_PROXY_HOPS=1
AUTH_RATE_SECRET=chuoi_ngau_nhien_it_nhat_32_ky_tu
CRON_SECRET=mot_chuoi_ngau_nhien_khac_it_nhat_32_ky_tu
GHN_ENABLED=false
SEPAY_ENABLED=false
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=tai_khoan_gui_mail
SMTP_PASS="mat_khau_ung_dung"
SMTP_FROM=tai_khoan_gui_mail
```

Các biến `SMTP_*` dùng cho quên mật khẩu ([hướng dẫn](backend-setup.md#quên-mật-khẩu-otp-qua-email)); thiếu một
biến thì `forgot-password` trả 503. Với Gmail dùng mật khẩu ứng dụng. Trên Vercel nhập các biến này dạng
**Sensitive** và không dán mật khẩu vào chat hay ticket.

File này được Git và Vercel CLI bỏ qua. Không commit hoặc upload file thành
tài nguyên công khai. Không dùng `sys` làm database ứng dụng. Script setup
tạo database `wonderlab` riêng nếu chưa có; URL-encode username/password
được xử lý tự động. Có thể thay bộ TIDB_* bằng DATABASE_URL dạng mysql://.

Kết nối hostname TiDB Cloud luôn dùng TLS và xác minh chứng chỉ, không cần
CA riêng cho Starter. Nếu IP allowlist chỉ có IP máy cá nhân, cần cho phép
kết nối từ Vercel theo cấu hình mạng TiDB. Với Hobby không có IP outbound
cố định, public endpoint có thể cần allowlist công khai; database vẫn yêu
cầu TLS và mật khẩu. Không tắt TLS hoặc dùng `rejectUnauthorized=false`.

```bash
npm ci
npm run db:setup:cloud
```

Setup là lệnh riêng, không chạy migration/seed trong HTTP handler hoặc build.
Nó giữ catalogue/stock đã có, không tự chuyển khách hàng hay đơn hàng local.
Không nhập `schema_migrations` từ MySQL sang TiDB: migration TiDB có một số
statement khác để giữ cùng ràng buộc. Sao lưu dữ liệu trước migration trên
database đã có người dùng.

## Deploy

Đăng nhập CLI, tạo/link project, rồi đồng bộ các biến trong `.env.deploy`
vào **Environment Variables** của project cho Production/Preview. NODE_ENV
do Vercel đặt, không cần thêm thủ công. APP_ORIGIN phải là hostname Vercel
production thực tế, không dùng tên mẫu. Preview có hostname khác sẽ từ chối
request thay đổi dữ liệu trừ khi có cấu hình APP_ORIGIN riêng đúng hostname
đó; không mở CORS/CSRF cho mọi preview.

```bash
vercel login
vercel link
npm run build:vercel
vercel deploy --environment production
```

Vercel chỉ tự deploy khi push lên `main` nếu Vercel GitHub App được cài trên tài khoản chủ repo; nếu chưa cài, cần chạy
lệnh deploy trên sau mỗi lần cập nhật. Có thể kiểm tra bản đang chạy bằng `vercel ls`.

`vercel.json` chọn Node Function cho `/api/*`, chuyển ảnh upload về Function,
phục vụ tài nguyên cho phép từ `public/`, đặt header bảo mật và lịch cleanup
hằng ngày. Build chèn CSP có hash script vào từng HTML; không đưa server,
source Vue ngoài model-map, `.env`, backup hay ảnh upload local vào CDN.
Ảnh/video/model lớn chỉ nằm trên CDN, không đi vào Function bundle.

CLI không upload `assets/models` và `assets/videos` vì tổng dung lượng vượt
giới hạn upload source của Hobby. Build tải lại hai thư mục từ commit
GitHub cố định trong `deploy/media-source.json`, rồi đưa vào CDN như các
tài nguyên còn lại. Khi cập nhật media, đổi revision sang commit chứa
media mới; không dùng URL nhánh thay đổi theo thời gian. Local build dùng
media đã có trong checkout.

TiDB được cấu hình giao dịch pessimistic, kiểm tra unique ngay khi ghi và
bật CHECK trước migration. TiDB tạo các cột mã phân biệt hoa thường từ đầu,
tách ALTER nhiều thao tác, dùng FOR UPDATE thay shared lock và bỏ SKIP LOCKED.
Driver dùng text protocol với placeholder được mysql2 escape cho truy vấn
LIMIT có tham số, do binary protocol của mysql2 truyền số JavaScript dạng
DOUBLE mà TiDB không nhận ở LIMIT. File migration MySQL cũ giữ nguyên checksum.

## Kiểm tra sau deploy

```bash
curl --fail https://ten-project.vercel.app/api/v1/health
curl --fail https://ten-project.vercel.app/api/v1/ready
curl --fail 'https://ten-project.vercel.app/api/v1/products?pageSize=2'
```

Thử đăng ký, đăng nhập, quên mật khẩu (kiểm tra email thật nhận được mã), giỏ hàng và tải ảnh Admin.
Tài khoản Admin chỉ vào được `admin.html`; mở trang cửa hàng sẽ bị chuyển về đó. Tạo Admin bằng script
tương tác trên máy cá nhân nhưng trỏ TiDB Cloud:

```bash
node --env-file=.env.deploy server/scripts/create-admin.js
```

GHN và SePay vẫn cần credential riêng. Checkout cần báo giá GHN nên chưa
đặt hàng được nếu GHN chưa cấu hình. Google OAuth cần client/secret và
callback HTTPS đúng domain Vercel, theo [backend setup](backend-setup.md).
Không mang credential Google local lên khi callback chưa cấu hình.

## Giới hạn của bản demo miễn phí

- Ảnh upload lưu trong TiDB, tối đa 4 MiB/ảnh để dưới giới hạn body của
  Vercel Function. Dữ liệu ảnh tính vào quota database và request. Catalogue
  ảnh/video/3D có sẵn vẫn phục vụ trực tiếp từ CDN.
- Cron Hobby chạy mỗi ngày. Khi có request API, Function cũng dọn đơn hết
  hạn tối đa mỗi phút trên từng instance. Khi không có traffic, tồn kho của
  đơn quá hạn có thể được giải phóng muộn tới lần cron/request tiếp theo.
  Webhook không thể xác nhận đơn đã hết hạn. Cần lịch thường xuyên hơn nếu
  đưa vào vận hành thực tế.
- Pool được gắn với vòng đời Function; mỗi instance tối đa 3 connection.
  Không giữ timer nền hay coi filesystem của Function là nơi lưu dữ liệu.
- Hết quota TiDB/Vercel có thể làm website bị giới hạn; spending limit 0
  không đảm bảo uptime. Theo dõi mức sử dụng trong hai dashboard.

Rollback code qua deployment Vercel trước. Rollback deployment không hoàn
tác schema: sao lưu và kiểm chứng phương án phục hồi trước migration có
thay đổi dữ liệu. Không chạy integration/browser test lên database thật;
chúng cần database riêng có tên kết thúc bằng `_test`.
