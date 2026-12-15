# Spec: api-core — V1

Trạng thái: Đã triển khai trong mã nguồn. Module `api-core` phụ thuộc `data-model`, kế thừa `common.md`.

## Mục tiêu và hợp đồng

Express app tách khỏi process listener để integration test được. MySQL pool,
cấu hình validate khi khởi động, request ID, structured logging không chứa bí mật,
validation và middleware lỗi thống nhất theo `common.md`.

- `GET /api/v1/health`: trạng thái process, không lộ cấu hình.
- `GET /api/v1/ready`: kiểm tra DB; 200 khi sẵn sàng, 503 khi mất kết nối.
- Frontend cùng origin; chỉ bật CORS credentials cho origin cụ thể được cấu hình khi cần.
- Unknown `/api/*` trả JSON 404; tài nguyên tĩnh chỉ lấy từ allowlist.

## Cấu trúc và lệnh

`server/src/app.js`, `server.js`, `config.js`, `db.js`, `database-config.js`, `http.js`, `security.js` và
`server/test/{unit,integration}/`; điểm vào Vercel ở `api/index.js`. Lệnh `npm run dev`, `npm run check`,
`npm run test:integration`. Shutdown đóng listener và pool an toàn.

## Nghiệm thu và kiểm thử

- Request JSON hỏng/quá lớn, validation sai và lỗi async trả đúng status/envelope.
- Không trả stack/SQL/connection string; request ID cho phép tìm lỗi trong log.
- Endpoint ready phản ánh được DB không sẵn sàng; thiếu env bắt buộc làm startup thất bại.
- Không truy cập được `.env`, `.git`, `server/` qua HTTP.
- Test rate limit, body limit, header và origin policy; kiểm tra frontend hiện có vẫn tải được.

## Ranh giới

Hosting và CI nằm ngoài spec này: xem `docs/ci.md` và `docs/vercel-tidb.md`. Cấu hình production phải có HTTPS và trusted proxy rõ ràng;
không mặc định tin toàn bộ X-Forwarded-For.
