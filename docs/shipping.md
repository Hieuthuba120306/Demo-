# Vận chuyển thủ công, GHN, GHTK, Viettel Post

Người dùng đã chọn cả ba hãng bên cạnh giao thủ công. Mỗi hãng có cờ bật và credential
riêng. Mặc định sandbox và tắt hãng chưa cấu hình; không tự fallback từ lỗi hãng sang
phí thủ công trong đơn đã xác nhận.

## Luồng chung

Customer chọn địa chỉ và hãng → server lấy quote từ hãng → lưu quote 10 phút gắn cart/address →
checkout kiểm tra lại fingerprint và chụp phí/kiện hàng vào order → thanh toán SePay →
Admin tạo vận đơn → cập nhật trạng thái. Các đơn đều đã trả tiền qua SePay nên API hãng
gửi COD=0, phía shop thanh toán cước cho hãng; không thu lại phí/tiền hàng từ khách.

Admin cần nhập weight (gram), length/width/height (cm) thật cho sản phẩm. Seed không
đoán trọng lượng. App ước tính một kiện: cộng trọng lượng và padding, lấy dài/rộng lớn
nhất và cộng chiều cao theo số lượng. Giới hạn 50 kg/200 cm; kiện lớn hoặc chưa có thông
số phải giao thủ công. Đây là phép ước tính đóng gói, phí hãng có thể điều chỉnh sau khi
cân/đo thực tế; V1 không tự thu thêm tiền của khách hoặc tự hoàn chênh lệch.

## Thủ công

MANUAL_SHIPPING_FEE là phí niêm yết cố định, mặc định 30000 VND. Sau khi đơn đã PAID:

1. POST `/admin/orders/:id/shipment` với `{carrier:"MANUAL",trackingNumber:"..."}`.
2. PATCH cùng URL `{status:"SHIPPED"}` khi đã gửi.
3. PATCH `{status:"DELIVERED"}` khi đã xác nhận khách nhận.

Không đổi ngược trạng thái hoặc gửi đơn chưa trả tiền. trackingNumber tùy chọn cho
giao nội bộ. Có thể giao thủ công thay cho hãng khi cần, giữ nguyên phí khách đã trả.

## Cấu hình chung

```dotenv
CARRIER_ENVIRONMENT=sandbox
SENDER_NAME=ten_nguoi_gui
SENDER_PHONE=so_dien_thoai
SENDER_ADDRESS=so_nha_duong
SENDER_PROVINCE=ten_tinh_thanh
SENDER_WARD=ten_phuong_xa
PACKAGE_PADDING_GRAMS=200
```

Không nhập token vào JavaScript frontend. Adapter chỉ gửi request tới host chính thức
được cố định theo môi trường; không nhận URL API tùy ý từ HTTP. Có timeout 12 giây,
cấm redirect, giới hạn response 1 MB và validate dữ liệu nhận từ hãng.

## GHN

```dotenv
GHN_ENABLED=true
GHN_TOKEN=token_cua_ban
GHN_SHOP_ID=shop_id_cua_ban
```

- Sandbox: https://dev-online-gateway.ghn.vn ; live: https://online-gateway.ghn.vn.
- Header Token/ShopId; API `/shiip/public-api/v2/shipping-order/fee`, `/create`, `/detail`.
- Địa chỉ nhận dùng mô hình 2 cấp; dropdown lấy từ `/shiip/public-api/v3/master-data/province/all`
  và `/ward/all-by-province-id`. API quote dùng to_ward_id_v2/to_address_v2,
  create dùng tên tỉnh/phường và is_new_to_address=true.
- Điểm lấy hàng theo hồ sơ ShopId cho cả quote/create để không lệch tuyến tính cước.
  Cập nhật đúng hồ sơ kho trên GHN trước khi dùng; SENDER_NAME/PHONE là liên hệ.
- client_order_code dùng mã đơn của app; không tạo mã mới khi đối soát.
- Admin POST shipment/sync lấy trạng thái từ API hãng bằng mã vận đơn và đối chiếu mã shop.
  V1 không nhận callback GHN chưa xác thực từ Internet.

Tài liệu: [create](https://developer.ghn.vn/vi/docs/order/create),
[fee](https://developer.ghn.vn/vi/docs/order/calculate-fee),
[detail](https://developer.ghn.vn/vi/docs/order/info),
[new provinces](https://developer.ghn.vn/vi/docs/master-data/get-province-new),
[new wards](https://developer.ghn.vn/vi/docs/master-data/get-ward-new).

## GHTK

```dotenv
GHTK_ENABLED=true
GHTK_TOKEN=token_cua_ban
GHTK_PARTNER_CODE=ma_doi_tac_cua_ban
```

- Sandbox: https://services-staging.ghtklab.com ; live: https://services.giaohangtietkiem.vn.
- Header Token/X-Client-Source; GET `/services/shipment/fee`, POST `/services/shipment/order`,
  GET `/services/shipment/v2/:tracking`.
- Dùng tên tỉnh/phường và địa chỉ dạng chữ. Không yêu cầu người mua nhập mã nội bộ.
- Quote tính bằng gram; products.weight khi tạo vận đơn là kg. Adapter chuyển đơn vị.
- Quote cộng cước, insurance_fee và extFees; từ chối địa chỉ delivery=false.
- order.id là order_code; is_freeship=1 (shop trả phí), pick_money=0.
- Admin POST shipment/sync đối chiếu label_id và partner_id. Không bật callback công khai
  chưa xác thực ở V1.

Tài liệu: [environment/auth](https://api.ghtk.vn/docs/submit-order/logistic-overview/),
[quote](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/),
[create](https://api.ghtk.vn/docs/submit-order/submit-order-express/),
[track](https://api.ghtk.vn/docs/submit-order/tracking-status/).

## Viettel Post

```dotenv
VIETTEL_POST_ENABLED=true
VIETTEL_POST_TOKEN=token_tich_hop_cua_ban
VIETTEL_POST_SERVICE=VHT
VIETTEL_POST_WEBHOOK_AUTHORIZATION=gia_tri_authorization_da_thoa_thuan
SENDER_PROVINCE_ID=ma_tinh_moi_cua_kho
SENDER_WARD_ID=ma_phuong_moi_cua_kho
```

- Sandbox: https://partnerdev.viettelpost.vn ; live: https://partner.viettelpost.vn.
- Token header. POST `/v2/order/getPrice`, `/v2/order/createOrder`.
- Danh mục mới `/v3/categories/listProvinceNew`, `/v3/categories/listWardsNew?provinceId=...`;
  adapter dùng ID tỉnh/phường mới, district=null. Không trộn ID cũ với ID mới.
- ORDER_SERVICE cấu hình theo hợp đồng/tuyến hãng hỗ trợ; VHT chỉ là mặc định mẫu,
  cần xác nhận dịch vụ được cấp cho tài khoản của bạn.
- ORDER_PAYMENT=1 (không thu hộ), MONEY_COLLECTION=0, CHECK_UNIQUE=true và mã đơn ổn định.
- Đăng ký URL `https://ten-mien/api/v1/webhooks/viettel-post` với hãng. Header Authorization
  phải trùng chính xác giá trị đã cấu hình tại đối tác; không suy ra đây là token session
  người mua hoặc bỏ xác thực khi chưa thống nhất cách cấp header với hãng.
- Callback DATA gồm ORDER_NUMBER, ORDER_REFERENCE, ORDER_STATUS, ORDER_STATUSDATE.
  Khớp mã vận đơn hoặc mã tham chiếu đã ghi trước khi gọi hãng; trạng thái deduplicate tại DB.
  Mã 501 là đã giao, 201 là hủy phiếu, 105 là đã nhận hàng; các mã được ánh xạ theo
  bảng trạng thái hãng. Thời gian sự kiện theo định dạng dd/MM/yyyy HH:mm:ss (+07:00)
  dùng chống áp dụng sự kiện cũ; trạng thái đã giao không bị hạ ngược.

Tài liệu: [environment](https://partner2.viettelpost.vn/document/environment-parameter),
[quote](https://partner2.viettelpost.vn/document/charges-id-address),
[create](https://partner2.viettelpost.vn/document/create-order-id-address),
[webhook](https://partner2.viettelpost.vn/document/webhook),
[status codes](https://partner2.viettelpost.vn/document/follow-change-status-order).
Trang tài liệu Viettel Post chạy JavaScript; thông tin đã được đối chiếu từ module
tài liệu do chính trang tải, không dùng schema phỏng đoán từ thư viện không chính thức.

## Timeout, đối soát và giới hạn nghiệm thu

Intent tạo vận đơn được commit trước khi gọi hãng. Hai request tạo cùng đơn không cùng
được gọi ra hãng. Khi timeout, lưu UNKNOWN; process chết sau khi gửi thì có thể còn CREATING.
Không tự tạo lần nữa vì hãng có thể đã tạo thành công.

GHN/GHTK: tìm mã vận đơn trong trang quản trị hãng theo order_code rồi gọi endpoint sync
với trackingNumber; backend kiểm tra mã thuộc đơn trước khi nhận lại. Viettel Post: callback
ORDER_REFERENCE có thể gắn lại mã vận đơn vào intent chưa có phản hồi; nếu callback chưa đến,
đối soát với đối tác, không gửi lại create bằng mã mới. Các trường hợp FAILED/hoàn hàng
cần người xử lý; ứng dụng không tự nhập kho hay hoàn tiền từ trạng thái giao thất bại.

Mã tích hợp ba hãng và unit tests dùng response mô phỏng đã có. Chưa có credential nên
chưa thể xác nhận sandbox hoặc vận đơn thật. Trước khi bật live cần thử quote/create/status
trên từng tài khoản hãng và đối chiếu tổng phí, địa chỉ mới, mã dịch vụ và header callback.
