# Spec: catalogue — V1

Trạng thái: Đã triển khai trong mã nguồn. Module `catalogue` phụ thuộc `identity`, kế thừa `common.md`.

## Mục tiêu và API

- Public: `GET /api/v1/categories`, `GET /api/v1/products`,
  `GET /api/v1/products/:slug`, `GET /api/v1/products/:slug/reviews`.
- Products query: q, category, minPrice, maxPrice, page, pageSize, sort
  với allowlist price-asc/price-desc/newest; không nhận tên cột SQL tùy ý.
- Admin: POST/PATCH `/api/v1/admin/categories`, `/api/v1/admin/products` và
  `/:id` cho PATCH. Xóa mềm sản phẩm bằng isActive=false.
- Customer: POST `/api/v1/products/:slug/reviews`; PATCH/DELETE
  `/api/v1/reviews/:id` chỉ chủ sở hữu; Admin có quyền kiểm duyệt xóa.
- Chỉ khách có dòng mua sản phẩm trong đơn DELIVERED được đánh giá;
  một khách một đánh giá/sản phẩm, điểm 1–5. Verified do server xác định.
- Rating/reviewCount tổng hợp từ đánh giá thật; không trộn rating demo vào API.

## Cấu trúc và lệnh

`server/src/catalogue.js`, `server/test/integration/catalogue.test.js`.
`npm run db:seed`, `npm run test:integration`; conventions ở `common.md`.

## Nghiệm thu và kiểm thử

API đọc dùng DB; tìm slug cũ vẫn trả đúng ảnh/video/3D. Inactive product không mua được.
Test bộ lọc/phân trang/SQL injection, CRUD Admin, Customer bị cấm CRUD quản trị,
đánh giá chưa mua/trùng/sửa của người khác, và dữ liệu chuỗi được hiển thị an toàn.

## Ranh giới

Admin tải ảnh sản phẩm lên được (lưu volume trên Docker, bảng `uploaded_media` trên Vercel); chưa có biến thể sản phẩm. Đường dẫn tài nguyên là đường dẫn nội bộ hợp lệ;
không cho lưu JavaScript URL hoặc HTML có thể thực thi từ dữ liệu sản phẩm/đánh giá.
