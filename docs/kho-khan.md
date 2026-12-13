# Khó khăn trong quá trình bổ sung nền tảng TMĐT WONDERLAB

> Nhật ký theo ngày, giữ nguyên để làm báo cáo quá trình. Một số mục đã được thay thế:
> dự án chuyển từ PostgreSQL sang MySQL (công cụ chuyển dữ liệu đã gỡ sau khi hoàn tất),
> chỉ còn giao hàng qua GHN (bỏ GHTK, Viettel Post và giao thủ công). Trạng thái hiện tại:
> [verification.md](verification.md), [database-persistence.md](database-persistence.md).

## 2026-12-09 — Khảo sát ban đầu

### 1. Website chưa có backend hoặc database

- Bằng chứng: mã nguồn hiện có là các trang HTML/JavaScript; README mô tả giỏ hàng demo bằng localStorage; chưa có cấu hình server/database/migration.
- Ảnh hưởng: cần xây dựng nền tảng mới và xác nhận công nghệ phù hợp yêu cầu môn học/môi trường chạy.
- Xử lý hiện tại: đã lập bản đồ module ở `docs/spec/capability-map.md` và hỏi người dùng về công nghệ. Chưa triển khai backend.
- Cập nhật: người dùng đã chọn Express + PostgreSQL ngày 2026-12-09; đồng ý phạm vi module.
- Trạng thái: đã chốt công nghệ, đang hoàn thiện đặc tả trước triển khai.

### 2. Giỏ hàng và đánh giá chưa dùng dữ liệu tập trung

- Bằng chứng: `js/main.js`, `js/cart-page.js` lưu giỏ hàng ở localStorage; `js/product-detail.js` lưu đánh giá theo sản phẩm trong localStorage.
- Ảnh hưởng: dữ liệu không đồng bộ giữa thiết bị; dữ liệu giá/tổng tiền ở trình duyệt không thể làm căn cứ tạo đơn hay xác nhận thanh toán.
- Hướng xử lý đề xuất: lưu dữ liệu nghiệp vụ tại server; tính lại giá và kiểm tra tồn kho từ DB khi đặt hàng; thiết kế rõ cách tiếp nhận giỏ khách khi đăng nhập. Đánh giá mẫu cần phân biệt với đánh giá thật, không tự gán cho khách hàng.
- Trạng thái: đã xác định, chưa triển khai.

### 3. Chưa xác định dịch vụ thanh toán và vận chuyển

- Ảnh hưởng: chưa thể chốt hợp đồng tích hợp, quy trình xác nhận giao dịch và cập nhật giao hàng từ nhà cung cấp.
- Xử lý hiện tại: đã hỏi người dùng lựa chọn xử lý thủ công hoặc tích hợp dịch vụ thật. Nếu tích hợp thật cần môi trường sandbox và tài khoản nhà cung cấp.
- Cập nhật: đã chốt SePay cho thanh toán thật; đang hỏi dùng VietQR/webhook hay Payment Gateway.
  Vận chuyển vẫn chờ lựa chọn quản lý thủ công hoặc hãng cụ thể.
- Trạng thái: chốt nhà cung cấp thanh toán, chờ hình thức tích hợp và vận chuyển.

### 4. Máy chưa có PostgreSQL CLI

- Bằng chứng: `node --version` trả v24.19.0, Docker đã cài; `psql --version` trả command not found.
- Ảnh hưởng: không dùng trực tiếp psql trên host để kiểm tra migration.
- Hướng xử lý: dự kiến dùng container PostgreSQL và CLI trong container hoặc driver pg.
  Chưa khởi tạo container/DB nên chưa xác nhận kết nối thành công.
- Trạng thái: có phương án, chưa triển khai.

### 5. Chưa có cấu hình SePay và URL nhận thông báo công khai

- Bằng chứng: chưa được cung cấp hình thức SePay, tài khoản nhận/merchant và địa chỉ triển khai.
- Ảnh hưởng: chưa thể kiểm thử thông báo do SePay gửi hoặc kết luận nhận thanh toán thật thành công.
- Hướng xử lý: tách kiểm thử integration nội bộ khỏi Test mode SePay và giao dịch thật;
  cung cấp cấu hình env mẫu và hướng dẫn thiết lập sau khi chốt hình thức. Không đưa secret vào Git.
- Trạng thái: chờ thông tin; không cản thiết kế database/xác thực.

## 2026-12-09 — Kết quả triển khai và các vấn đề đã xử lý

### 6. Tách môi trường PostgreSQL khỏi các dự án đang chạy

- Bằng chứng: máy đã có PostgreSQL của các dự án khác dùng 5432, 5433 và 5544; host không có psql.
- Xử lý: container `wonderlab-db-1`, cổng 55432, volume riêng; dùng driver pg và CLI trong container.
  Đã chạy migration/seed thành công; DB `wonderlab_test` riêng dùng cho test.
- Kết quả: 20 bảng nghiệp vụ/kỹ thuật, 23 FK; ERD SVG/PNG xuất từ metadata PostgreSQL.
- Trạng thái: đã xử lý; không sử dụng DB của dự án khác.

### 7. Thư viện cookie thay đổi API ở phiên bản mới

- Hiện tượng: integration test GET /auth/me trả 500 thay vì 401.
- Nguyên nhân: cookie 2 dùng parseCookie/stringifySetCookie, không còn tên parse/serialize cũ.
- Xử lý: đối chiếu README của đúng package đã cài và đổi lời gọi hàm.
- Kết quả: kiểm thử đăng nhập/cookie/CSRF/đăng xuất và phiên hết hạn đã qua.
- Trạng thái: đã xử lý.

### 8. Giá trị mặc định làm PATCH ghi đè dữ liệu không gửi lên

- Hiện tượng: test sửa riêng price khiến summary thành chuỗi rỗng, details bị thay mặc định.
- Nguyên nhân: Zod 4 áp default bên trong trường optional của schema partial.
- Xử lý: parse/validate rồi chỉ giữ các trường thực sự có trong request PATCH.
- Kết quả: test xác nhận mô tả, details và isActive=false được giữ khi chỉ cập nhật giá;
  PATCH rỗng bị từ chối. Cách xử lý áp dụng cả địa chỉ và danh mục.
- Trạng thái: đã xử lý.

### 9. Tranh chấp tồn kho, voucher và thông báo thanh toán lặp

- Khó khăn: hai khách có thể cùng mua sản phẩm cuối; hai đơn có thể dùng lượt voucher cuối;
  retry HTTP/webhook có thể tạo lại tác động tài chính.
- Xử lý: transaction pg dùng cùng client, row lock theo thứ tự sản phẩm, khóa voucher;
  unique idempotency key và unique sự kiện nhà cung cấp, khóa đơn khi hủy/paid/hết hạn.
- Kết quả: test cạnh tranh không bán vượt tồn kho/không dùng quá voucher; tạo đơn và webhook
  lặp chỉ tác động một lần; hủy/hết hạn trả kho/lượt voucher đúng một lần.
- Rà soát bổ sung: worker xử lý một đơn mỗi transaction để không giữ khóa nhiều đơn chồng nhau.
  DB bỏ trần 1000000 của trường stock (vẫn giữ >=0); API giới hạn nhập 1000000, nhưng trả hàng
  đang giữ không được lỗi khi Admin đã nhập lượng kho khả dụng tới trần. Có regression test.
- Trạng thái: đã xử lý trong kiểm thử PostgreSQL thật.

### 10. Mất phản hồi sau khi server đã tạo đơn

- Hiện tượng tái hiện trên Chrome: request tạo đơn đã commit nhưng response bị chặn;
  tải lại checkout thấy giỏ trống, các trường required cản retry.
- Xử lý: sessionStorage giữ key/payload của ý định đang chờ (không chứa auth token),
  giao diện khóa phần nhập và cho kiểm tra lại cùng yêu cầu. Chỉ bỏ key khi có kết quả xác định.
- Kết quả: browser test mất response → reload → retry vẫn về đúng một đơn, tiếp tục nhận
  webhook đã ký và hiển thị PAID. Đây là webhook kiểm thử nội bộ.
- Trạng thái: đã xử lý.

### 11. API hãng và địa chỉ hành chính mới không đồng nhất

- Bằng chứng: GHN có API danh mục mô hình 2 cấp; GHTK dùng địa chỉ dạng chữ;
  Viettel Post dùng ID tỉnh/phường và bộ mã trạng thái riêng. Tài liệu cũ GHN chuyển sang
  developer.ghn.vn; trang Viettel Post cần JavaScript để tải nội dung.
- Xử lý: đọc tài liệu chính thức hiện hành; với Viettel Post đọc module tài liệu do trang
  chính thức tải. Tách adapter, biến môi trường sandbox/live và validation response.
- Kết quả: hỗ trợ quote/create cho ba hãng; sync GHN/GHTK và callback có xác thực cho
  Viettel Post. Không thu lại COD đối với đơn đã thanh toán SePay.
- Lỗi đã bắt: mã Viettel Post 201 là hủy phiếu, không phải đang giao; 501 mới là giao xong.
  Đã sửa bảng ánh xạ và kiểm thử callback trùng/cũ; dùng thời gian sự kiện chống cập nhật lùi.
- Trạng thái: mã tích hợp đã có; sandbox/live chưa kiểm chứng vì chưa có tài khoản.

### 12. Kết quả tạo vận đơn có thể chưa rõ khi timeout

- Khó khăn: hãng có thể tạo xong vận đơn rồi website mới timeout, retry mù tạo ra hai đơn.
- Xử lý: lưu intent trước khi gọi hãng; unique theo đơn; lỗi để UNKNOWN/CREATING để đối soát,
  không tạo lại tự động. GHN/GHTK nhận lại tracking qua API có kiểm tra mã đơn; Viettel Post
  dùng callback ORDER_REFERENCE để ghép lại intent.
- Kết quả: test hai request tạo đồng thời chỉ gọi hãng một lần; timeout không được gửi lại create.
- Trạng thái: đã xử lý tại ứng dụng; cần thực hành đối soát trên tài khoản hãng thật.

### 13. Kết nối backend làm lộ phụ thuộc vào frontend tĩnh

- Lỗi tái hiện: trang 3D không hiển thị do module import `vue-demo/src/model-map.js`
  bị chặn bởi allowlist static mới. Đồng thời sản phẩm mới trong DB mở chi tiết lại hiện Robot mẫu.
- Xử lý: chỉ cho phép đúng file map công khai, không mở cả repo; lấy catalogue/chi tiết theo
  slug từ API, bổ sung trạng thái ảnh trống và xóa nội dung mẫu khi sản phẩm mới thiếu chi tiết.
- Kết quả: có browser regression test cho trang 3D và sản phẩm mới không nằm trong JS nguồn.
- Trạng thái: đã xử lý và đang kiểm tra lại cùng toàn bộ suite.

### 14. Credential, thông số hàng và nghiệm thu nhà cung cấp còn thiếu

- Đã chốt: Express + PostgreSQL, SePay VietQR, thủ công + GHN + GHTK + Viettel Post.
- Chưa nhận: tài khoản nhận SePay/VA, secret webhook, URL HTTPS public, token từng hãng,
  kho gửi, mã dịch vụ được cấp; cân nặng/kích thước thật của sản phẩm.
- Ảnh hưởng: không thể xác nhận đã nhận tiền thật, chạy Test mode SePay hoặc tạo vận đơn sandbox/live.
- Xử lý: `.env.example`, docs/sepay.md và docs/shipping.md hướng dẫn cấu hình; từng tích hợp
  tắt mặc định. Đã hỏi tình trạng tài khoản người dùng, không yêu cầu gửi secret qua chat.
- Trạng thái: chờ cấu hình/nghiệm thu bên ngoài. Test nội bộ dùng fixture/stub không thay thế nghiệm thu này.

### 15. Các giới hạn V1 để đưa vào báo cáo

- Chưa có tác vụ tự truy vấn API SePay để bù webhook bị mất sau khi nhà cung cấp ngừng retry;
  Admin có danh sách payment_events cần đối soát, không tự giả lập thanh toán hay hoàn tiền.
- Kiện hãng ước tính từ kích thước từng sản phẩm, có thể chênh lệch phí sau cân/đo thực tế;
  V1 không tự thu/hoàn phần chênh lệch hoặc tự nhập kho khi hãng báo hoàn hàng.
- GHN/GHTK dùng thao tác sync Admin; Viettel Post dùng webhook. Chưa có worker đồng bộ hãng định kỳ.
- Có API Admin và CLI tạo Admin an toàn; dashboard Admin đầy đủ chưa thuộc phạm vi đã duyệt.
- Chưa có OAuth/MFA/quên mật khẩu qua email vì chưa có dịch vụ email trong phạm vi.

## Cập nhật trạng thái các mục khảo sát

### 16. Kiểm thử Chrome trên máy dùng chung và khởi tạo form bất đồng bộ

- Hiện tượng: có lượt Chrome timeout/đóng context; `free -m` ghi nhận RAM khả dụng có lúc
  khoảng 415 MiB và swap 4 GiB đã đầy. Không có bằng chứng kernel để khẳng định mọi lỗi là OOM.
- Trace cho thấy click có điều hướng chờ tài nguyên media/logo lâu; bài test hiện chờ
  DOMContentLoaded, phản hồi API và trạng thái UI đúng mục tiêu. Không xóa assertion nghiệp vụ.
  Chrome QA chạy một worker, hạn chế renderer/GPU; luồng mua hàng dài có timeout riêng 120 giây.
- Rà soát đồng thời phát hiện form có thể tương tác trước khi mã xử lý đăng nhập khởi tạo;
  đã khóa fieldset đến khi sẵn sàng, dùng POST cho form mật khẩu và chặn checkout chưa sẵn sàng.
- Kết quả: thêm test cố tình giữ phản hồi /shop; lượt cuối 6/6 browser tests qua trong 14 giây.
  Backend có 5/5 unit và 18/18 integration tests qua. Kết quả chi tiết ở docs/verification.md.
- Trạng thái: đã xử lý các lỗi tái hiện trong ứng dụng và bộ test; vẫn cần lưu ý tài nguyên máy
  nếu chạy đồng thời nhiều dự án khi tái kiểm thử.

Mục 1–4 đã được giải quyết ở mức mã nguồn/môi trường local. Mục 2 hiện dùng DB cho
người đăng nhập; giỏ khách vẫn cục bộ trước khi nhập. Mục 5 được cụ thể hóa ở mục 14,
chưa thể nghiệm thu nhà cung cấp thật. Các nhận định “chưa triển khai” ở mục khảo sát
là lịch sử trước khi viết code, không phải trạng thái cuối.

## Quy tắc cập nhật

Mỗi khó khăn ghi hiện tượng/bằng chứng, ảnh hưởng, cách đã thử, kết quả và trạng thái.
Không coi mã tích hợp hoặc response mô phỏng là bằng chứng đã nhận tiền/vận đơn thật.

## Chuyển tech stack sang MySQL — 2026-12-09

### 17. Khác biệt SQL, khóa giao dịch và DDL giữa hai engine

- Yêu cầu mới của người dùng: giữ Express, chuyển PostgreSQL sang MySQL. Các ghi chú
  PostgreSQL phía trên là lịch sử; stack hiện tại là MySQL 8.4 LTS + mysql2/promise.
- Khó khăn: PostgreSQL RETURNING, ON CONFLICT, JSONB aggregation, partial unique index,
  placeholder $n và advisory lock không dùng nguyên trạng trong MySQL.
- Xử lý: SQL MySQL tham số hóa `?`, upsert native; helper ghi/đọc cùng transaction;
  ảnh lấy theo batch có thứ tự; generated column + unique cho payment hoạt động;
  InnoDB READ COMMITTED và khóa hàng để giữ kho/voucher nhất quán.
- MySQL DDL implicit commit: migration dùng GET_LOCK, checksum và checkpoint từng statement;
  không tuyên bố rollback toàn bộ DDL. Một CHECK tham chiếu subtotal phải chuyển từ
  constraint cấp cột sang cấp bảng theo quy tắc MySQL; đã sửa trước khi nhập dữ liệu.
- Trạng thái: đã xử lý; kiểm thử cạnh tranh, idempotency, constraint và migration qua.

### 18. Kiểu dữ liệu/driver và collation có thể thay đổi hành vi API

- Lỗi thực tế: START TRANSACTION không chạy qua prepared-statement protocol của driver;
  ISO datetime string khi tạo voucher bị ER_TRUNCATED_WRONG_VALUE. Cách đọc BIGINT bằng
  field.string trong binary protocol ban đầu cũng không đúng.
- Xử lý: lệnh không có parameter dùng text protocol; dữ liệu luôn bind qua execute;
  datetime chuyển Date UTC trước bind; BIGINT nhận dạng qua metadata rồi kiểm tra safe integer;
  JSON và BOOLEAN được trả đúng kiểu hiện có của API.
- Regression tái hiện: hai Idempotency-Key chỉ khác hoa/thường bị collation mặc định coi
  là một key. Đã bổ sung migration riêng cho mã/hash/key với binary collation và test
  xác nhận key khác case độc lập, retry đúng key vẫn trả kết quả cũ.
- Trạng thái: đã xử lý. Timestamp nguồn chuẩn hóa đến mili giây theo DATETIME(3);
  tìm kiếm catalogue dùng collation không phân biệt hoa/dấu, các opaque key giữ phân biệt.

### 19. Bảo toàn dữ liệu và tránh đụng dịch vụ MySQL đang có

- Máy đã có MySQL port 3306; dùng project/volume mới và port local 53306, không sửa DB đó.
- Đã dừng Express/worker PostgreSQL trước snapshot cuối, export nhất quán và import có
  transaction, FK luôn bật, đối chiếu từng hàng trước commit. Đích không rỗng bị từ chối.
- Kết quả nguồn và đích khớp: 5 danh mục, 60 sản phẩm, 66 ảnh; nguồn chưa có tài khoản,
  giỏ, đơn hoặc thanh toán. Seed lặp giữ nguyên ID/giá/kho/nội dung đã nhập.
- Giữ volume PostgreSQL cũ, chỉ dừng container sau khi website đã chạy MySQL. Source/config
  và snapshot cũ lưu riêng trong .local-backups/postgresql-before-mysql, gitignored;
  không đưa dữ liệu/bí mật này vào báo cáo. (Hướng dẫn và công cụ chuyển dữ liệu đã gỡ khỏi repo sau khi hoàn tất.)
- Trạng thái: đã chuyển local thành công; nghiệm thu SePay/hãng thật vẫn chờ credential như mục 14.
