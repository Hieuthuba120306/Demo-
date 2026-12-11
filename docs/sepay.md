# SePay VietQR và xác nhận thanh toán

## Chạy Cổng thanh toán SePay Sandbox trên máy local

Sandbox sử dụng trang thanh toán của SePay và bộ khóa Test Mode riêng. MySQL và
Node.js vẫn chạy trên máy local. Dùng tunnel HTTPS trỏ đến cổng `4180` để SePay
gọi được IPN và đưa trình duyệt về đúng website.

1. Vào Cổng thanh toán trên **my.sepay.vn**, bật **Test Mode** rồi lấy Merchant ID
   và Secret Key Sandbox (`spsk_test_…`).
2. Trong cấu hình IPN của Test Mode, chọn xác thực **Secret Key**, tự đặt một khóa
   khác khóa merchant, rồi đặt URL
   `https://TEN-MIEN-TUNNEL/api/v1/webhooks/sepay-sandbox`.
3. Trong `.env` của dự án, điền cấu hình sau. Giữ MySQL và các biến sẵn có.

   ```dotenv
   APP_ORIGIN=https://TEN-MIEN-TUNNEL
   SEPAY_ENABLED=false
   SEPAY_SANDBOX_ENABLED=true
   SEPAY_SANDBOX_MERCHANT=MERCHANT_ID_TEST
   SEPAY_SANDBOX_SECRET=spsk_test_...
   SEPAY_SANDBOX_IPN_SECRET=KHOA_IPN_DA_DAT
   ```

4. Chạy migration, seed và khởi động Node. Mở website qua chính URL tunnel rồi
   đăng nhập, thêm sản phẩm vào giỏ, đặt hàng và bấm **Thanh toán trên SePay Sandbox**.

| Kịch bản | Cách xác nhận |
|---|---|
| Thành công | Hoàn tất thanh toán thử. Khi IPN hợp lệ tới backend, đơn chuyển sang đã xác nhận và thanh toán chuyển sang đã thanh toán. |
| Thất bại | Thử nhánh thanh toán lỗi trong Sandbox. Website hiển thị thông báo và đơn vẫn chờ thanh toán. Để thử lại, hủy đơn và tạo đơn mới để có mã hóa đơn mới. |
| Hủy | Bấm hủy ở SePay, sau đó bấm **Hủy đơn** trên website để đóng đơn và giải phóng tồn kho. |

Các URL quay về chỉ hiển thị thông báo. Backend xác nhận thành công dựa trên IPN
đã xác thực, đối chiếu mã thanh toán, số tiền, đơn vị tiền và trạng thái giao dịch.
Biến Sandbox dùng riêng cho Test Mode. Giữ khóa trong `.env`.

Nguồn: [Sandbox SePay](https://developer.sepay.vn/vi/cong-thanh-toan/sandbox) và
[cấu hình IPN](https://developer.sepay.vn/vi/cong-thanh-toan/IPN).

## Luồng đã triển khai

1. Backend khóa giỏ/sản phẩm/voucher và tạo order/payment trong transaction.
2. Mỗi payment có mã `WL` + 24 ký tự hex ngẫu nhiên; tiền và tài khoản nhận được chụp
   vào payment để thay đổi cấu hình sau này không làm sai đơn cũ.
3. Trang đơn hàng hiển thị QR do `https://vietqr.app/img` cung cấp, dùng acc/bank/amount/des.
   Đây là endpoint công khai được tài liệu SePay hiện hành hướng dẫn, không phải mock thanh toán.
4. SePay gửi webhook giao dịch; server xác thực rồi đối chiếu mã, chiều tiền, gateway,
   tài khoản và số tiền. Chỉ khớp đầy đủ, đúng hạn mới PAID và CONFIRMED.
5. Frontend đọc trạng thái từ API, không ghi trạng thái trả tiền bằng localStorage/redirect.

## Cấu hình tài khoản

Tạo tài khoản tại my.sepay.vn, liên kết tài khoản ngân hàng và lấy các thông tin:

```dotenv
SEPAY_ENABLED=true
SEPAY_BANK=Vietcombank
SEPAY_GATEWAY=Vietcombank
SEPAY_ACCOUNT_NUMBER=so_tai_khoan_hoac_VA_thuc_te
SEPAY_ACCOUNT_NAME=TEN_CHU_TAI_KHOAN
SEPAY_CODE_PREFIX=WL
SEPAY_MEMO_PREFIX=
SEPAY_AUTH_MODE=hmac
SEPAY_WEBHOOK_SECRET=secret_ngau_nhien_cua_ban
```

Giá trị trên là mẫu, không phải tài khoản thanh toán hợp lệ. GATEWAY phải khớp trường
gateway mà SePay gửi; BANK là short name/code mà dịch vụ QR hiểu. Nếu dùng VA, đối chiếu
accountNumber thực tế của webhook với tài khoản/VA đã cấu hình trước khi bật live.
Không đoán hai trường luôn giống nhau cho mọi ngân hàng.

Trong cấu hình mã thanh toán của SePay, đặt tiền tố WL (hoặc tiền tố đã cấu hình), nhận
24 ký tự chữ/số sau tiền tố. Cần thử tính năng bóc mã với payment_code do app sinh;
không để regex chỉ nhận chữ số. Nếu `code` không có, backend thử tìm mã chính xác trong content.

Một số ngân hàng/VA yêu cầu memo bổ sung: ví dụ SEVQR, hoặc TKP + mã VA. Điền
SEPAY_MEMO_PREFIX theo hướng dẫn của ngân hàng; app ghép thêm payment_code phía sau.
Hãy kiểm tra [quy tắc QR chính thức](https://developer.sepay.vn/vi/tien-ich-khac/tao-qr-code).

## Webhook

URL nhận: `https://ten-mien-cua-ban/api/v1/webhooks/sepay`. Chọn giao dịch tiền vào,
JSON (`application/json`), đúng tài khoản ngân hàng. Domain phải gọi được từ Internet;
localhost không phải URL live. Khi test có thể dùng Test mode SePay và môi trường HTTPS thử.

Khuyến nghị HMAC-SHA256: SePay gửi X-SePay-Timestamp (Unix giây), X-SePay-Signature
`sha256=<hex>`. Ký HMAC trên chuỗi `{timestamp}.{raw_body}`; lệch quá 5 phút bị từ chối.
Route dùng express.raw trước express.json, không stringify JSON đã parse để kiểm tra chữ ký.

Nếu tài khoản dùng API key: đặt SEPAY_AUTH_MODE=apikey, SEPAY_WEBHOOK_API_KEY trùng key
đã nhập trong SePay; header bắt buộc `Authorization: Apikey <key>`. Không hỗ trợ chế độ không xác thực.
Secret chỉ nằm trong `.env`/secret manager, không nằm trong frontend hoặc Git.

Payload ví dụ theo hợp đồng nhà cung cấp (không phải giao dịch thật):

```json
{"id":92704,"gateway":"Vietcombank","accountNumber":"<account>","code":"<payment_code>","content":"<payment_code>","transferType":"in","transferAmount":459000}
```

## Idempotency, lệch tiền và đối soát

- Unique (provider, provider_event_id); hai thông báo đồng thời chỉ một transaction cập nhật.
- Cùng order được khóa khi xác nhận thanh toán, hủy hoặc hết hạn. Worker thắng khóa và
  hết hạn trước thì tiền đến sau chuyển NEEDS_REVIEW, không lấy lại hàng đã nhả kho.
- Sai tài khoản/ngân hàng/số tiền/mã: lưu sự kiện NEEDS_REVIEW; đơn không được xác nhận.
  Tiền ra được IGNORED. Thanh toán thêm cho đơn PAID được ghi nhận để Admin kiểm tra.
- Không cộng dồn nhiều khoản thiếu tiền; không tự dùng khoản thừa cho đơn khác.
- Đã lưu và xử lý, kể cả cần đối soát: trả 200 `{success:true}`. Sai chữ ký trả 401;
  lỗi DB trả lỗi để nhà cung cấp gửi lại.
- Admin đọc `/admin/payment-events`. Raw payload đã xác thực giữ trong DB cho điều tra;
  không đưa raw payload vào log công khai hay response Customer.
- V1 chưa có tác vụ tự truy vấn API ngân hàng để bù webhook bị mất sau khi nhà cung cấp
  ngừng retry. Trước vận hành thật cần quy trình đối soát giao dịch SePay và người phụ trách
  xử lý NEEDS_REVIEW. Hoàn tiền thực hiện ngoài ứng dụng; V1 không có API chuyển tiền hoàn.

## Kiểm chứng

Kiểm thử local đã bao phủ chữ ký/bytes Unicode, timestamp cũ, giao dịch sai, webhook lặp,
concurrency và đến muộn. Browser test gửi webhook được ký từ fixture kiểm thử; đó là
integration test nội bộ, **không phải xác nhận đã chạy Test mode hoặc nhận tiền live**.

Khi có tài khoản: thử giao dịch Test mode với URL nhận thật, kiểm tra log phía SePay và
DB/app; thử gửi lặp, sai tiền và đơn hết hạn trước khi chuyển cấu hình sang live.
Không dùng các giá trị `TEST_ONLY` trong test suite cho live.

## Nguồn

- https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc
- https://developer.sepay.vn/vi/sepay-webhooks/bao-mat
- https://developer.sepay.vn/vi/tien-ich-khac/tao-qr-code
- https://developer.sepay.vn/en/sepay-webhooks/tao-qr-va-form-thanh-toan
