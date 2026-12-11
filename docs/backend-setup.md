# Chạy Express + MySQL

## Môi trường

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

Seed nhập 60 sản phẩm nguồn; stock mặc định 20 là số lượng demo. Seed chạy lại không sửa
giá/tồn kho sản phẩm đã có. Cân nặng/kích thước để null đến khi Admin nhập thông số thật.
Không seed khách hàng giả hay gán đánh giá mẫu thành đánh giá đã mua.

SePay và từng hãng vận chuyển **tắt theo mặc định**. Đặt hàng bị chặn rõ ràng nếu SePay
chưa cấu hình, thay vì tạo thanh toán giả. Bật dịch vụ theo [SePay](sepay.md) và
[vận chuyển](shipping.md). Các chức năng đăng ký/đăng nhập/catalogue/giỏ hàng vẫn dùng được.

## Các trang mới

- `/account.html`: đăng ký, đăng nhập, đăng xuất, liên kết đơn hàng.
- `/checkout.html`: địa chỉ, voucher, phí vận chuyển và tạo đơn.
- `/orders.html`: lịch sử đơn; `?id=<uuid>` xem đơn và QR thanh toán còn hiệu lực.

Khách chưa đăng nhập có giỏ cục bộ. Khi đăng nhập, giỏ được nhập bằng yêu cầu idempotent;
chỉ xóa bản cục bộ sau khi server xác nhận. Nếu không đủ tồn kho, thông báo lỗi và giữ bản cũ.
Admin dùng API được mô tả trong [api.md](api.md); chưa có dashboard Admin đầy đủ.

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
Lỗi tải checkout có nút thử tải lại. Đặt hàng vẫn cần bật SePay theo cấu hình ở trên.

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
npm run db:erd
```

Lệnh xuất ERD cần Graphviz (`dot`), đọc metadata database đã migrate, xuất
`docs/database-erd.dot`, `.svg`, `.png`. Có thể xem ảnh đã cung cấp mà không cài Graphviz.
[Thiết kế và ràng buộc](database-design.md) giải thích PK/FK, unique và chính sách xóa.
Migration lấy named lock GET_LOCK trên một connection, kiểm tra SHA-256 và ghi tiến độ
từng statement. DDL MySQL implicit commit nên không hứa rollback toàn bộ migration;
CREATE TABLE IF NOT EXISTS cho phép tiếp tục khi tiến trình dừng giữa chừng.
Các migration hiện tại là DDL thuần, không chứa stored routine/dấu chấm phẩy trong literal.
Không sửa migration đã áp dụng; thêm file có số phiên bản tiếp theo.

## Vận hành

- `npm start`: chạy process; worker trong process giải phóng đơn quá hạn mỗi 15 giây,
  dọn phiên/rate limit/quote hết hạn. Mỗi đợt tối đa 50 đơn, mỗi đơn một transaction.
- `/api/v1/health` kiểm tra process; `/api/v1/ready` kiểm tra kết nối DB.
- Production: NODE_ENV=production, APP_ORIGIN=https://ten-mien-cua-ban, reverse proxy
  HTTPS chuyển tiếp tới Express. Cookie Secure chỉ hoạt động qua HTTPS.
- Server không tin X-Forwarded-For mặc định. Nếu đặt nhiều client sau reverse proxy,
  cần cấu hình trust proxy theo đúng topology trước khi vận hành để rate limit nhận đúng IP;
  hiện các client sau cùng proxy sẽ chung hạn mức IP. Không bật tin mọi proxy một cách tùy ý.
- Frontend/API chạy cùng origin. V1 không bật CORS cho website khác; nếu tách frontend
  cần bổ sung allowlist origin và kiểm thử cookie/CSRF tương ứng.
- SQL tham số hóa, password scrypt, session token hash tại DB, CSRF token gắn phiên,
  HttpOnly/SameSite cookies, Helmet, giới hạn body, rate limit tại MySQL.
- Log lỗi trả requestId và mã lỗi; không in password/token/body webhook. Raw webhook đã
  xác thực nằm trong DB để đối soát, vì vậy bản sao lưu DB cũng cần kiểm soát truy cập.
- Sao lưu trước migration production. Thử thay đổi trên DB staging và khôi phục từ bản
  backup đã kiểm tra khi cần rollback schema; script không tự chạy DROP hoặc reset dữ liệu.

Các giới hạn/tình huống chưa kiểm chứng với nhà cung cấp được ghi ở [kho-khan.md](../kho-khan.md).

## Chuyển từ PostgreSQL

Xem [quy trình chuyển dữ liệu](mysql-migration.md). MySQL dùng compose project và volume
riêng; không dùng volume PostgreSQL cho MySQL. Không chạy seed trước khi import dữ liệu cũ.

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
