# WONDERLAB — đồ chơi giáo dục cho trẻ 4–12 tuổi

Website thương mại điện tử của dự án học tập **PTUD_N1**. Frontend HTML/CSS/JavaScript thuần
(trình xem 3D viết bằng Vue), backend Express 5 + MySQL 8.4 LTS. Có catalogue 72 sản phẩm,
giỏ hàng, đặt hàng, voucher, tài khoản khách (email hoặc Google), trang quản trị, thanh toán
SePay VietQR hoặc COD và vận chuyển qua Giao Hàng Nhanh (GHN).

## Tác nhân

| Tác nhân | Được làm |
|---|---|
| Khách vãng lai | Xem sản phẩm, giỏ hàng lưu trên trình duyệt, đăng ký/đăng nhập |
| Khách có tài khoản | Như trên, cộng giỏ hàng lưu ở MySQL, đặt hàng, theo dõi đơn, yêu thích, đánh giá sản phẩm đã nhận |
| Quản trị viên | Chỉ dùng `admin.html`: sản phẩm và danh mục, đơn hàng, voucher, khách hàng, số đo đóng gói. Admin không mua hàng: các trang cửa hàng tự chuyển về `admin.html`, server từ chối giỏ/đơn/dữ liệu mua sắm của tài khoản Admin |

## Các trang

| File | Trang |
|---|---|
| `index.html` | Trang chủ |
| `products.html` | Danh sách sản phẩm: lọc theo danh mục, tuổi, giá, kỹ năng; sắp xếp; trạng thái ghi vào URL |
| `product-detail.html` | Chi tiết sản phẩm (`?sp=<slug>`): ảnh, video, mô hình 3D, đánh giá |
| `hot-deal.html` | Sản phẩm đang giảm giá |
| `3d-experience.html` | Trải nghiệm các sản phẩm có mô hình 3D |
| `blog.html`, `about.html` | Bài viết và giới thiệu |
| `cart.html` | Giỏ hàng |
| `checkout.html` | Đặt hàng: địa chỉ, phí GHN, voucher, COD hoặc SePay |
| `orders.html` | Đơn của tôi, mã VietQR, trạng thái giao hàng |
| `account.html` | Đăng nhập, đăng ký, hồ sơ, địa chỉ, yêu thích, quà tặng |
| `admin.html` | Trang quản trị (chỉ Admin) |

## Chạy website đầy đủ

Cần Docker Desktop (Windows/macOS) hoặc Docker Engine kèm Compose ≥ 2.24 (Linux):

```bash
docker compose up --build -d
```

Mở **http://localhost:4180**. Không cần `.env`, Node.js hay MySQL trên máy: Docker tự tạo
mật khẩu ngẫu nhiên, tạo database, migrate và seed catalogue. Các lần chạy sau giữ nguyên
dữ liệu. Sau khi sửa code, chạy lại lệnh trên để build image mới.

```bash
docker compose ps
docker compose logs --tail=100 app
docker compose down        # giữ dữ liệu; thêm -v sẽ xóa cả database
```

Không có tài khoản Admin mặc định. Tạo bằng
`docker compose exec app node server/scripts/docker-start.js admin` trong terminal tương tác.

Cấu hình tùy chọn, chạy Node trực tiếp và đăng nhập Google: [backend-setup.md](docs/backend-setup.md).
Triển khai lên Vercel với TiDB Cloud: [vercel-tidb.md](docs/vercel-tidb.md).
SePay và GHN tắt theo mặc định; muốn có phí GHN thì mỗi máy tự cấu hình token/Shop ID trong
`.env` theo [shipping.md](docs/shipping.md). Xem thêm [sepay.md](docs/sepay.md) và [api.md](docs/api.md).
Không commit `.env`.

## Kiểm thử

```bash
npm run check              # cú pháp JavaScript
npm test                   # unit
npm run test:integration   # API + MySQL
npm run test:browser       # Chrome qua Playwright
```

Cần `TEST_DATABASE_URL` riêng có tên kết thúc bằng `_test` (xem backend-setup.md). Test nhà
cung cấp dùng dữ liệu mô phỏng, không phát sinh tiền hay vận đơn thật. CI chạy toàn bộ trên
mỗi PR: [ci.md](docs/ci.md). Kết quả gần nhất: [verification.md](docs/verification.md).

## Tài liệu

- [Thiết kế database](docs/database-design.md) và ERD: [draw.io](docs/database-erd.drawio)
  ([ảnh xem trước](docs/database-erd-drawio-preview.png)), [SVG](docs/database-erd.svg),
  [PNG](docs/database-erd.png). Hiện có **27 bảng, 34 khóa ngoại** (không tính `schema_migrations`).
  Sơ đồ đã xuất trước migration 011, chưa thể hiện bảng `uploaded_media` cho serverless.
  Xuất lại bằng `npm run db:erd:drawio` và `npm run db:erd` (cần Graphviz).
- [Dữ liệu được lưu ở đâu](docs/database-persistence.md): MySQL hay trình duyệt.
- [API](docs/api.md) · [SePay](docs/sepay.md) · [GHN](docs/shipping.md) · [CI](docs/ci.md).
- Quyết định kiến trúc: [ADR-001](docs/decisions/001-ecommerce-foundation.md),
  [ADR-002 MySQL](docs/decisions/002-mysql.md).
- Lịch sử dự án: [khó khăn và cách xử lý](docs/kho-khan.md), [đặc tả ban đầu](docs/spec/capability-map.md),
  [kế hoạch](docs/tasks/plan.md) · [tiến độ](docs/tasks/todo.md).

## Cấu trúc thư mục

```
*.html                 các trang (phục vụ trực tiếp, không có bước build)
css/style.css          giao diện cửa hàng; css/commerce.css tài khoản/giỏ/checkout; css/admin.css trang quản trị
js/api.js              client API: phiên, giỏ khách/giỏ MySQL, CSRF
js/main.js, js/ui.js   header, drawer giỏ, thông báo, kiểm tra quyền trang
js/product-data.js     dữ liệu catalogue (72 sản phẩm) dùng cho seed và chế độ xem tĩnh
js/catalogue-meta.js   danh mục, nhóm tuổi, kỹ năng cho bộ lọc
js/admin*.js           trang quản trị
assets/                ảnh, video, font tự host, mô hình 3D (assets/models), trình xem 3D đã build (assets/vue-viewer)
vue-demo/              mã nguồn Vue của trình xem 3D (xem vue-demo/README.md)
server/src/            Express API
server/db/migrations/  schema MySQL/TiDB (011 migration)
server/scripts/        migrate, seed, tạo Admin, số đo đóng gói, xuất ERD, khởi động Docker
server/test/           unit, integration, browser
docs/                  tài liệu
```

## Xem giao diện tĩnh

GitHub Pages phục vụ phần tĩnh từ nhánh `main` và dùng dữ liệu trong `js/product-data.js`.
Tài khoản, giỏ hàng MySQL, đặt hàng và thanh toán cần chạy Express như trên.

## Design system

- Màu: `#2457A7` (chính), `#FFC857` (nhấn), `#45B8AC` (phụ), `#FFFDF7` (nền),
  `#263238` / `#5F6B76` (chữ), `#DCE3EA` (viền).
- Font Be Vietnam Pro tự host (subset latin + vietnamese), không phụ thuộc Google Fonts.
- Bo góc 16px cho thẻ, 10px cho nút và ô nhập; khoảng cách theo bước 8px.
- Teal chỉ làm nền/khối màu (tương phản 2.2:1 trên trắng). Vàng chỉ đi với chữ `#263238`
  (8.5:1). Xanh dương chỉ đi với chữ trắng (7.0:1).
- Logo "Bé Khám Phá WONDERLAB" ở `assets/img/logo-wonderlab.png`; favicon `assets/img/favicon.png`.

## Ảnh và video

- Ảnh sản phẩm studio cùng bố cục (nền kem, góc 3/4) trong `assets/img/products/`; ảnh do Admin
  tải lên nằm ở `assets/img/uploads/` (volume Docker riêng).
- Ảnh đời sống từ Pexels (kaboompics.com, Ksenia Chernaya); credit nằm trong `alt`.
- 60 video sản phẩm trong `assets/videos/trang-1/` … `trang-5/`, tên file là slug sản phẩm;
  chỉ tải khi người xem mở video.
- Thông tin liên hệ trong footer/about là thông tin mẫu của bài tập.
