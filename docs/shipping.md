# Vận chuyển qua GHN

Dự án chỉ sử dụng Giao Hàng Nhanh (GHN). Cấu hình GHN_ENABLED, GHN_TOKEN và GHN_SHOP_ID; mặc định sandbox. Khi GHN chưa cấu hình, checkout không thể lấy báo giá và không thể đặt đơn.

## Luồng đặt hàng và tính phí

Customer chọn địa chỉ → server lấy quote GHN → lưu quote 10 phút gắn cart/address → checkout kiểm tra lại fingerprint và chụp phí/kiện hàng vào order → thanh toán COD hoặc SePay → Admin tạo vận đơn GHN → đồng bộ trạng thái. GHN thu COD theo tổng tiền đơn với đơn thanh toán khi nhận hàng; đơn SePay gửi cod_amount=0. Phí giao hàng được đặt về 0 khi tạm tính của giỏ đạt 500.000 đồng (`FREE_SHIPPING_THRESHOLD`), áp dụng cả lúc báo giá lẫn lúc kiểm tra lại khi tạo đơn.

Dữ liệu `server/db/packaging-estimates.json` điền số cân nặng/kích thước ước tính cho
các sản phẩm catalogue khi seed để checkout có thể lấy báo giá sau khi clone. Seed chỉ điền
ô trống, không ghi đè số đo đã nhập. Đây chưa phải số đo thực tế; admin cần kiểm tra và cập
nhật theo kiện đóng gói thật trước khi dùng cước live.
App ước tính một kiện: cộng trọng lượng và padding, lấy dài/rộng lớn nhất và cộng chiều cao
theo số lượng. Giới hạn 50 kg/200 cm; phí GHN có thể điều chỉnh sau khi cân/đo thực tế.
V1 không tự thu thêm tiền của khách hoặc tự hoàn chênh lệch.

## Cấu hình chung

```dotenv
CARRIER_ENVIRONMENT=sandbox
GHN_ENABLED=true
GHN_TOKEN=token_cua_ban
GHN_SHOP_ID=shop_id_cua_ban
SENDER_NAME=ten_nguoi_gui
SENDER_PHONE=so_dien_thoai
PACKAGE_PADDING_GRAMS=200
```

Để Docker local lấy được phí, mỗi máy cần tự cấu hình token GHN, Shop ID, tên và số điện
thoại người gửi trong `.env` ở thư mục gốc. Có thể tạo file chỉ với các biến bên dưới;
Docker vẫn tự sinh thông tin đăng nhập DB. Không commit `.env` và không đưa token vào
JavaScript frontend. Adapter chỉ gửi request tới host chính thức được cố định theo môi
trường; không nhận URL API tùy ý từ HTTP. Có timeout 12 giây, cấm redirect, giới hạn response
1 MB và validate dữ liệu nhận từ hãng.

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

## Timeout, đối soát và giới hạn nghiệm thu

Intent tạo vận đơn được commit trước khi gọi hãng. Hai request tạo cùng đơn không cùng
được gọi ra hãng. Khi timeout, lưu UNKNOWN; process chết sau khi gửi thì có thể còn CREATING.
Không tự tạo lần nữa vì hãng có thể đã tạo thành công.

Tìm mã vận đơn trong trang quản trị GHN theo order_code rồi gọi endpoint sync
với trackingNumber; backend kiểm tra mã thuộc đơn trước khi nhận lại. Các trường hợp FAILED/hoàn hàng
cần người xử lý; ứng dụng không tự nhập kho hay hoàn tiền từ trạng thái giao thất bại.

Tích hợp GHN dùng response mô phỏng trong unit tests. Chưa có credential nên
chưa thể xác nhận sandbox hoặc vận đơn thật. Trước khi bật live cần thử quote/create/status
trên tài khoản GHN và đối chiếu tổng phí, địa chỉ mới và mã dịch vụ.
