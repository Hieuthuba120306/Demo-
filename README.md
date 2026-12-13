# WONDERLAB — đồ chơi giáo dục cho trẻ 4–12 tuổi

Website TMĐT của dự án học tập **PTUD_N1**. Frontend HTML/CSS/JavaScript, trình xem 3D
Vue; backend Express 5 và MySQL 8.4 LTS. Có API sản phẩm, giỏ hàng, đơn hàng, voucher,
đăng nhập Customer/Admin, SePay VietQR và vận chuyển qua Giao Hàng Nhanh (GHN).

## Pages

| File | Page | Focal point |
|---|---|---|
| `index.html` | Trang chủ | Ảnh trẻ đang lắp ráp + câu định hướng theo độ tuổi |
| `products.html` | Danh sách sản phẩm (60 sản phẩm được nhóm theo danh mục) | Sản phẩm |
| `product-detail.html` | Chi tiết sản phẩm (`?sp=<slug>` cho 60 sản phẩm) | Thư viện ảnh |
| `about.html` | Giới thiệu cửa hàng | Ảnh lớp học + phần kể chuyện |

## Chạy website đầy đủ

Chỉ cần cài và mở Docker Desktop (Windows/macOS) hoặc Docker Engine kèm Compose
(Linux), Docker Compose từ 2.24 trở lên. Trong thư mục source chạy:

```bash
docker compose up --build -d
```

Mở **http://localhost:4180** sau khi khởi tạo xong. Không cần `.env`, Node.js hay MySQL
trên máy. Docker tự tạo mật khẩu ngẫu nhiên, tạo database, migrate và seed danh mục;
các lần chạy sau giữ nguyên dữ liệu và tồn kho.

```bash
docker compose ps
docker compose logs --tail=100 app
docker compose down
```

`down` giữ dữ liệu trong volume. Không thêm `-v` nếu muốn giữ database và mật khẩu.
Tạo Admin bằng `docker compose exec app node server/scripts/docker-start.js admin`
trong terminal tương tác; không có tài khoản Admin mặc định.

Xem [hướng dẫn Docker, cấu hình tùy chọn và chạy Node trực tiếp](docs/backend-setup.md).
`.env.example` mô tả cấu hình; không commit `.env`. Chạy local không cần `.env`, nhưng
muốn nhận phí GHN thì mỗi máy cần tự cấu hình token/Shop ID trong `.env` theo
[hướng dẫn vận chuyển](docs/shipping.md). SePay và GHN đều tắt theo mặc định. Xem thêm
[SePay](docs/sepay.md) và [API](docs/api.md).

## Tài liệu database và báo cáo

- [ERD dạng SVG](docs/database-erd.svg) · [PNG](docs/database-erd.png).
- [Thiết kế database, PK/FK/ràng buộc](docs/database-design.md).
- [Quyết định kiến trúc MySQL](docs/decisions/002-mysql.md).
- [Khó khăn và cách xử lý](docs/kho-khan.md).
- [Kết quả 37 bài kiểm thử và giới hạn nghiệm thu](docs/verification.md).
- [Phạm vi và đặc tả](docs/spec/capability-map.md) · [tiến độ](docs/tasks/todo.md).

ERD được xuất từ database đã migrate: **22 bảng, 25 khóa ngoại**, chưa tính bảng kỹ thuật
schema_migrations. `npm run db:erd` xuất lại ảnh nếu có Graphviz.

## Kiểm thử

```bash
npm test
npm run test:integration
npm run test:browser
npm run check
```

Cần TEST_DATABASE_URL riêng kết thúc `_test`; hướng dẫn tạo ở `docs/backend-setup.md`.
Kiểm thử nhà cung cấp trong suite dùng dữ liệu mô phỏng, không phát sinh tiền/vận đơn thật.

## Xem giao diện tĩnh

GitHub Pages dùng dữ liệu giao diện có sẵn; localhost chạy Express dùng API và MySQL.
Nhận xét sẵn có có thể được nhập vào bảng `catalogue_reviews` bằng
`npm run db:import:catalogue-reviews` sau khi migrate (cần Node và `.env`). API phân biệt
nguồn `CATALOGUE` với `CUSTOMER`; nhận xét mẫu không được gắn nhãn đã mua.
Xem [báo cáo đồng bộ dữ liệu](docs/database-sync.md).

`python3 -m http.server 4180` chỉ dùng để xem giao diện mẫu. Tính năng tài khoản,
đơn hàng và thanh toán cần chạy Express theo hướng dẫn trên.

## Cấu trúc

```
index.html  products.html  product-detail.html  about.html
css/style.css        # 00 fonts → 21 motion, toàn bộ token nằm ở :root
js/main.js           # nav mobile, giỏ khách/giỏ API, drawer, toast
js/products.js       # lọc, sắp xếp, trạng thái URL, drawer bộ lọc trên mobile
js/product-detail.js # gallery, tabs, số lượng, thêm vào giỏ
js/product-data.js   # dữ liệu 60 sản phẩm cho trang chi tiết (?sp=)
assets/fonts/        # Be Vietnam Pro (woff2, tự host, 3 subset)
assets/img/          # logo-wonderlab.png + ảnh sản phẩm
assets/favicon.png   # favicon cắt từ logo
```

## Design system

- Bảng màu: `#2457A7` (chính), `#FFC857` (nhấn), `#45B8AC` (phụ), `#FFFDF7` (nền),
  `#263238` / `#5F6B76` (chữ), `#DCE3EA` (viền). Không gradient, không tím.
- Font: Be Vietnam Pro, tự host — không phụ thuộc Google Fonts khi demo offline.
- Bo góc: 16px cho thẻ, 10px cho nút và ô nhập. Khoảng cách theo bước 8px.
- Teal chỉ dùng làm **nền/khối màu**, không dùng làm màu chữ (tương phản 2.2:1 trên trắng).
  Vàng chỉ đi với chữ `#263238` (8.5:1). Xanh dương chỉ đi với chữ trắng (7.0:1).
- Logo: logo chính thức "Bé Khám Phá WONDERLAB" (nhân vật + wordmark nhiều màu).
  File gốc đã được cắt sát viền và tách nền trắng → `assets/img/logo-wonderlab.png`.
  Vì logo nhiều màu nên ở footer (nền xanh) logo đặt trên một tấm nền trắng bo góc;
  favicon là phần đầu nhân vật + kính lúp trên nền kem (`assets/favicon.png`).

## Giỏ hàng

Khách chưa đăng nhập lưu giỏ bằng `localStorage` (`wonderlab_cart_v1`). Sau đăng nhập,
giỏ được nhập và lưu ở MySQL qua API; giá/kho/tổng tiền được kiểm tra tại server.
Trang `cart.html` và drawer dùng chung dữ liệu. Đặt đơn ở `checkout.html`, xem VietQR và
trạng thái ở `orders.html`. Nếu nhập giỏ gặp lỗi, giỏ cũ được giữ để thử lại.

## Bộ lọc

Bộ lọc chạy trên chính markup của danh sách (`data-*`), nên khi tắt JavaScript trang vẫn
hiển thị đủ 60 sản phẩm. Trạng thái lọc được ghi vào URL:
`products.html?danh-muc=stem,logic&tuoi=6-8&gia=duoi-300&ky-nang=tu-duy&sort=price-asc&q=robot`

## Ảnh

- Ảnh sản phẩm: ảnh studio tự tạo theo cùng một bố cục (nền kem, góc 3/4), dùng cho 60 sản phẩm.
- Ảnh đời sống: Pexels — `kaboompics.com` (trang chủ) và `Ksenia Chernaya` (trang giới thiệu);
  phần credit nằm trong `alt` của ảnh.
- Thông tin liên hệ trong footer/about là **thông tin mẫu** của bài tập, không phải địa chỉ thật.

## Video sản phẩm

- 60 video nằm trong `assets/videos/trang-1/` đến `trang-5/`, giữ nhóm thư mục từ nguồn.
- Tên file dùng mã sản phẩm (`<slug>.mp4`); trường `video` trong `product-data.js` và
  `js/product-data.js` ghép video với đúng sản phẩm, kể cả khi đổi thứ tự danh sách.
- Video Domino được chuyển từ MOV/HEVC sang MP4/H.264; các MP4 khác giữ nguyên nội dung.
- Trang danh sách dùng `catalogue-meta.js`, `product-data.js` và `products.js` ở thư mục gốc.
  Trang chi tiết phát video trong thư viện ảnh hoặc tab Video thực tế.
- Video sản phẩm chỉ tải khi người xem mở video; có điều khiển phát, âm lượng và toàn màn hình.

## Chức năng giỏ hàng

Website đã bổ sung trang giỏ hàng với các chức năng:

- Thêm sản phẩm từ trang danh sách và trang chi tiết.
- Tăng số lượng nếu sản phẩm đã tồn tại.
- Hiển thị tên, hình ảnh, đơn giá và số lượng.
- Tăng, giảm và xóa sản phẩm.
- Tính thành tiền từng sản phẩm.
- Tính tổng số lượng và tổng tiền.
- Đồng bộ số lượng sản phẩm trên biểu tượng giỏ hàng.
- Hiển thị thông báo khi giỏ hàng trống.

### Cấu trúc dữ liệu

Giỏ khách dùng khóa localStorage `wonderlab_cart_v1`; giỏ tài khoản dùng bảng
`carts`/`cart_items`. Không lưu auth token trong localStorage.

### Trang giỏ hàng

cart.html

### Công nghệ

HTML5, CSS3, JavaScript, Express 5 và MySQL; localStorage chỉ cho giỏ khách.
