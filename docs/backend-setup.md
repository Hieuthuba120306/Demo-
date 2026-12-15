# Chạy Express + MySQL

## Chạy toàn bộ bằng Docker — khuyến nghị

Cài Docker Desktop trên Windows/macOS hoặc Docker Engine kèm Compose trên Linux.
Yêu cầu Compose từ 2.24 để hỗ trợ `.env` tùy chọn. Bật Docker, mở terminal trong thư
mục dự án và chạy cùng một lệnh trên cả ba hệ điều hành:

```bash
docker compose up --build -d
```

Mở **http://localhost:4180**. Lần đầu cần tải image và khởi tạo MySQL; kiểm tra bằng
`docker compose ps`: `init` kết thúc với mã 0 là bình thường, `db` và `app` chuyển sang
`healthy` khi sẵn sàng. Không cần cài Node.js/MySQL riêng, tạo `.env` hay chạy npm.

Luồng khởi động: `init` tạo mật khẩu MySQL, mật khẩu root và AUTH_RATE_SECRET ngẫu
nhiên trong volume → MySQL kiểm tra healthy → app migrate, seed rồi phục vụ HTML,
API và các tài nguyên 3D trên cùng origin. Backend kết nối `db:3306` trong mạng Docker.
App chạy bằng user `node`; mật khẩu root nằm ở volume riêng, không mount vào app.
Build chỉ sao chép source/tài nguyên cần thiết, không đưa `.env`, `node_modules` của
máy chủ hay `.git` vào image.

```bash
docker compose logs --tail=100 app
docker compose logs --tail=100 db
docker compose logs --tail=100 init
docker compose down
docker compose up --build -d
```

`down` giữ nguyên database và các khóa đã tạo. Các lần chạy sau không ghi đè giá,
tồn kho hoặc tài khoản. Không xóa volume mật khẩu riêng khỏi volume database; MySQL
không tự đổi mật khẩu của database cũ khi đổi biến môi trường. Nếu có `.env` từ cách
chạy cũ, giữ nguyên MYSQL_PASSWORD/MYSQL_ROOT_PASSWORD để tiếp tục dùng database cũ.
Nếu giá trị đã lưu và cấu hình mới khác nhau, `init` dừng với thông báo thay vì đổi
mật khẩu âm thầm. Không chạy `docker compose down -v` trừ khi chủ động muốn xóa toàn
bộ database và cấu hình local.

Tạo Admin trong terminal tương tác:

```bash
docker compose exec app node server/scripts/docker-start.js admin
```

Không có Admin mặc định. Khách có thể tự đăng ký trên website.

### Cấu hình tùy chọn

Máy mới nên chạy trực tiếp, không cần copy `.env.example`. Có thể tạo `.env` để đổi
cấu hình, rồi chạy lại `docker compose up --build -d`. Ví dụ đổi cổng web:

```dotenv
PORT=4280
APP_ORIGIN=http://localhost:4280
```

MYSQL_PORT mặc định 53306, chỉ bind loopback để dùng các công cụ phát triển trên máy.
PORT chỉ đổi cổng host; app luôn nghe cổng 4180 trong container. Docker tự đặt
DATABASE_URL/TEST_DATABASE_URL theo service `db`, bỏ qua URL localhost của cách chạy
Node trực tiếp. Truy cập đúng APP_ORIGIN để cookie và kiểm tra CSRF hoạt động.

SePay, Google OAuth, GHN và SMTP (quên mật khẩu) giữ cấu hình tắt khi chưa có credential. Để chạy báo giá GHN
trên Docker local, tạo `.env` chỉ với các biến GHN ở [hướng dẫn vận chuyển](shipping.md);
Docker tự sinh credential DB nếu chưa được khai báo.
Không tự bật thanh toán giả: xem [SePay](sepay.md), [vận chuyển](shipping.md) và phần
Google bên dưới để bật dịch vụ thật. Chế độ Docker mặc định phục vụ HTTP local;
triển khai production vẫn cần HTTPS và cấu hình tương ứng.

Thiết kế dựa trên tài liệu chính thức về [thứ tự khởi động Compose](https://docs.docker.com/compose/how-tos/startup-order/),
[mật khẩu MySQL qua file](https://hub.docker.com/_/mysql) và
[env_file tùy chọn](https://docs.docker.com/compose/how-tos/environment-variables/set-environment-variables/).

## Chạy Node.js trực tiếp để phát triển

Node.js 24+, npm, Docker Compose. Database phát triển riêng tên `wonderlab`, port
host mặc định 53306 để không đụng MySQL khác trên máy. MySQL 8.4 LTS trong container.
Frontend được phục vụ cùng origin với API, không cần build lại HTML hoặc Vue viewer.

```bash
npm ci
cp .env.example .env
```

Nếu `.env` đã tồn tại thì giữ lại, không chạy lệnh copy đè. Chọn mật khẩu DB ngẫu nhiên,
đặt MYSQL_PASSWORD đồng nhất với DATABASE_URL và TEST_DATABASE_URL, đặt riêng
MYSQL_ROOT_PASSWORD cho container; dùng chuỗi hex
để tránh cần URL-encode. AUTH_RATE_SECRET cần ít nhất 32 ký tự ngẫu nhiên. Không commit `.env`.

```bash
docker compose up -d db
npm run db:migrate
npm run db:seed
npm run admin:create
npm run dev
```

Mở **http://localhost:4180**. Dùng đúng APP_ORIGIN; `localhost` và `127.0.0.1` là hai
origin khác nhau. Nếu đổi port/host thì đổi APP_ORIGIN tương ứng và khởi động lại server.
CLI Admin yêu cầu terminal tương tác, hỏi mật khẩu ẩn; không có tài khoản/mật khẩu Admin mặc định.

Seed nhập danh mục sản phẩm từ source; stock mặc định 20 là số lượng demo. Seed chạy lại không sửa
giá/tồn kho sản phẩm đã có. Seed điền số cân nặng/kích thước đóng gói ước tính cho GHN vào các ô
trống; admin cần cập nhật số đo thực tế trước khi dùng cước live.
Không seed khách hàng giả hay gán đánh giá mẫu thành đánh giá đã mua.

SePay và GHN **tắt theo mặc định**. Khi SePay chưa cấu hình, khách vẫn đặt được đơn COD;
chọn SePay sẽ bị từ chối rõ ràng thay vì tạo thanh toán giả. Đặt hàng cần báo giá GHN, nên
phải cấu hình GHN theo [vận chuyển](shipping.md); SePay theo [SePay](sepay.md). Đăng ký,
đăng nhập, catalogue và giỏ hàng dùng được khi chưa cấu hình hai dịch vụ này.

## Các trang dùng API

- `/account.html`: đăng ký, đăng nhập (email hoặc Google), quên mật khẩu (OTP qua email), hồ sơ, địa chỉ, yêu thích, quà tặng.
- `/checkout.html`: địa chỉ, voucher, phí GHN (miễn phí khi tạm tính từ 500.000 đ), COD hoặc SePay và tạo đơn.
- `/orders.html`: lịch sử đơn; `?id=<uuid>` xem đơn và QR thanh toán còn hiệu lực.
- `/admin.html`: trang quản trị, chỉ cho Admin (tổng quan, đơn hàng, sản phẩm & nhóm, danh mục,
  voucher, khách hàng, đóng gói). Admin đăng nhập mà mở trang cửa hàng sẽ được chuyển về đây.

Khách chưa đăng nhập có giỏ cục bộ. Khi đăng nhập, giỏ được nhập bằng yêu cầu idempotent;
chỉ xóa bản cục bộ sau khi server xác nhận. Nếu không đủ tồn kho, thông báo lỗi và giữ bản cũ.
Admin quản trị qua `admin.html`; API tương ứng ở [api.md](api.md).

Trang giỏ hàng hỗ trợ nút tăng/giảm, nhập trực tiếp số lượng nguyên 1–99 và xóa sản phẩm.
Khi API khả dụng, thêm hàng kiểm tra tồn kho và lấy giá hiện tại từ server; trang giỏ
đồng bộ giá của giỏ khách khi tải. Tổng tiền và số lượng trên biểu tượng giỏ cập nhật
sau mỗi thay đổi. Khu vực Sản phẩm liên quan dùng carousel của main, ưu tiên sản phẩm
liên quan và cùng danh mục, loại sản phẩm đã có trong giỏ. Sản phẩm ngừng bán hoặc vượt tồn kho được báo ngay trên giỏ.

Checkout kiểm tra thông tin người nhận, số điện thoại, địa chỉ, voucher và phí giao hàng.
Khi giỏ tài khoản thay đổi ở tab khác, tóm tắt tự cập nhật và xóa kết quả voucher/phí
giao hàng cũ để người mua kiểm tra lại. Tạo đơn khóa thao tác gửi lặp; khi mất phản hồi,
giữ mã yêu cầu để thử lại an toàn. Đơn và chi tiết được lưu trong một transaction MySQL,
giữ bản chụp giá/địa chỉ, trừ tồn kho và xóa giỏ sau khi tạo đơn thành công.
Lỗi tải checkout có nút thử tải lại.

## Kiểm thử

Container khởi tạo tự động cả `wonderlab` và `wonderlab_test` trên volume mới.
Tài khoản ứng dụng được cấp quyền trên hai DB này; không dùng root để chạy Express.
Chạy kiểm thử:

```bash
npm test
npm run test:integration
npm run test:browser
npm run check
```

TEST_DATABASE_URL phải trỏ tới database riêng kết thúc bằng `_test`. Integration tests
chạy migration/seed rồi tạo dữ liệu thử, có dọn bảng rate limit của **DB test**. Không
được trỏ cấu hình test sang DB thật. Test browser chạy web server riêng port 4181,
SePay có dữ liệu `TEST_ONLY_NOT_A_BANK_ACCOUNT`, không tạo giao dịch ngân hàng hay vận đơn.
Test browser dùng Chrome ở `/opt/google/chrome/chrome`; hệ điều hành khác đặt CHROME_PATH
thành đường dẫn Chrome/Chromium đã cài trên máy.

`npm run check` kiểm tra cú pháp JavaScript; không được mô tả là kiểm tra kiểu TypeScript.
Ảnh/trace browser được lưu trong `test-results/` (gitignored).

## Database và ERD

```bash
npm run db:erd          # docs/database-erd.dot, .svg, .png (cần Graphviz `dot`)
npm run db:erd:drawio   # docs/database-erd.drawio, mở và chỉnh bằng draw.io
```

Cả hai lệnh đọc metadata của database đã migrate. ERD Graphviz gom bảng theo nhóm nghiệp vụ;
bản draw.io có đủ cột và đường nối vuông góc. Có thể xem ảnh đã cung cấp mà không cài Graphviz.
Cần chạy lại hai lệnh này sau mỗi migration mới để ảnh khớp schema; `wonderlab-erd.*` và
`wonderlab-architecture.*` là bản vẽ tay cho báo cáo, cập nhật thủ công.
[Thiết kế và ràng buộc](database-design.md) giải thích PK/FK, unique và chính sách xóa.
Migration lấy named lock GET_LOCK trên một connection, kiểm tra SHA-256 và ghi tiến độ
từng statement. DDL MySQL implicit commit nên không hứa rollback toàn bộ migration;
CREATE TABLE IF NOT EXISTS cho phép tiếp tục khi tiến trình dừng giữa chừng.
Các migration hiện tại là DDL thuần, không chứa stored routine/dấu chấm phẩy trong literal.
Không sửa migration đã áp dụng; thêm file có số phiên bản tiếp theo.

## Vận hành

- `npm start`: chạy process; worker trong process (bản Docker/máy chủ riêng) giải phóng đơn quá hạn mỗi 15 giây,
  dọn phiên/rate limit/quote hết hạn. Mỗi đợt tối đa 50 đơn, mỗi đơn một transaction.
- `/api/v1/health` kiểm tra process; `/api/v1/ready` kiểm tra kết nối DB.
- Production: NODE_ENV=production, APP_ORIGIN=https://ten-mien-cua-ban, reverse proxy
  HTTPS chuyển tiếp tới Express. Cookie Secure chỉ hoạt động qua HTTPS.
- Server không tin X-Forwarded-For mặc định. Nếu đặt nhiều client sau reverse proxy,
  đặt TRUST_PROXY_HOPS=1 chỉ khi có đúng một proxy ghi đè header từ client và app không
  mở trực tiếp ra Internet. Triển khai [Vercel + TiDB](vercel-tidb.md) dùng cấu hình này.
  Giữ mặc định 0 khi chạy trực tiếp; không bật tin mọi proxy một cách tùy ý.
- Frontend/API chạy cùng origin. V1 không bật CORS cho website khác; nếu tách frontend
  cần bổ sung allowlist origin và kiểm thử cookie/CSRF tương ứng.
- SQL tham số hóa, password scrypt, session token hash tại DB, CSRF token gắn phiên,
  HttpOnly/SameSite cookies, Helmet, giới hạn body, rate limit tại MySQL.
- Log lỗi trả requestId và mã lỗi; không in password/token/body webhook. Raw webhook đã
  xác thực nằm trong DB để đối soát, vì vậy bản sao lưu DB cũng cần kiểm soát truy cập.
- Sao lưu trước migration production. Thử thay đổi trên DB staging và khôi phục từ bản
  backup đã kiểm tra khi cần rollback schema; script không tự chạy DROP hoặc reset dữ liệu.

Trên Vercel không có worker nền: xem [Vercel + TiDB](vercel-tidb.md). Các giới hạn/tình huống chưa kiểm chứng
với nhà cung cấp được ghi ở [sepay.md](sepay.md), [shipping.md](shipping.md) và [verification.md](verification.md).

## Đăng nhập với Google

1. Google Cloud Console → Google Auth Platform: Audience External, scope `openid`,
   `userinfo.email`, `userinfo.profile`; thêm Gmail test vào Test users khi app còn Testing.
2. Clients → Web application. Authorized JavaScript origin: `APP_ORIGIN` (vd. `http://localhost:4180`).
   Authorized redirect URI: `APP_ORIGIN` + `/api/v1/auth/google/callback`. Phải khớp từng ký tự
   (`localhost` khác `127.0.0.1`).
3. Điền `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` trong `.env` (để trống cả hai thì tắt tính năng),
   chạy `npm run db:migrate` (migration 004) và khởi động lại server.

Tài khoản tạo lần đầu qua Google chưa có số điện thoại/địa chỉ: trang tài khoản chuyển sang
"Hoàn tất hồ sơ" và chặn đặt hàng cho tới khi lưu xong. Email đã có tài khoản mật khẩu chỉ tự liên
kết khi là Gmail hoặc Google Workspace (`hd`); còn lại phải đăng nhập bằng mật khẩu.

## Quên mật khẩu (OTP qua email)

Cấu hình SMTP trong `.env` (mẫu ở `.env.example`); để trống thì tắt tính năng:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=tai_khoan_gui_mail
SMTP_PASS=mat_khau_ung_dung
SMTP_FROM=tai_khoan_gui_mail
```

Với Gmail dùng **mật khẩu ứng dụng** (App Password), không dùng mật khẩu đăng nhập; thu hồi và tạo lại nếu
bị lộ. Kết nối dùng STARTTLS (cổng 465 dùng TLS ngầm).

Luồng: `POST /auth/forgot-password` tạo mã 8 chữ số, chỉ lưu HMAC trong `users.reset_hash` (hạn 10 phút) rồi gửi
email → `verify-reset-code` đổi mã đúng thành token dùng một lần → `reset-password` đặt mật khẩu mới (12–128 ký tự)
và xóa mọi phiên đăng nhập cũ. API trả `{requested:true}` dù email có đăng ký hay không để không lộ danh sách tài
khoản; nếu gửi mail lỗi thì mã vừa tạo bị hủy và lỗi chỉ ghi log. Chưa cấu hình SMTP thì
`forgot-password` trả 503 `SMTP_UNAVAILABLE`. Tài khoản chỉ đăng nhập bằng Google (không có mật khẩu) không nhận mã.
Giới hạn 3 yêu cầu/email và 20 yêu cầu/IP cho bước gửi mã. Danh sách endpoint ở [api.md](api.md).
