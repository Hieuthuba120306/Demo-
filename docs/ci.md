# CI và triển khai

Workflow `.github/workflows/ci.yml` chạy trên PR vào `main`, push lên `main`,
và khi được kích hoạt thủ công. Node.js 24 chạy syntax check, unit test,
audit dependency production (chặn mức high/critical), integration MySQL 8.4
và browser test bằng Playwright Chromium. Website phục vụ HTML/JavaScript
trực tiếp nên không có bước biên dịch backend/frontend mới trong workflow này.

Mỗi runner tạo `.env` với mật khẩu và secret ngẫu nhiên, khởi động database
riêng qua Compose, rồi xóa container/volume khi kết thúc. Test chỉ thao tác
trên database `wonderlab_test`, tách khỏi `wonderlab`; không dùng credential
production. Trace trình duyệt khi thất bại được giữ trong Actions 7 ngày.

GitHub Pages hiện triển khai phần tĩnh từ nhánh `main`. Pages không chạy
Node.js/MySQL; API, đăng nhập và checkout cần hosting chạy `npm start` với
MySQL và cấu hình theo [backend-setup.md](backend-setup.md). CI này không
triển khai backend hay chạy migration trên database production. Bản chạy thật (Vercel + TiDB Cloud) được
deploy riêng bằng Vercel CLI, xem [vercel-tidb.md](vercel-tidb.md). Kết quả CI và các test đang lỗi ở [verification.md](verification.md).

Trước khi merge, kiểm tra job **Syntax, unit, MySQL integration and browser**
đạt trên commit mới nhất. Repository hiện chưa bật branch protection;
workflow tự nó không ngăn thao tác merge thủ công khi kiểm tra thất bại.
