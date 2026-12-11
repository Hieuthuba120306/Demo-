(async function () {
  "use strict";
  var api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  if (!ui.requireUser()) return;
  var root = document.querySelector("[data-orders-content]"),
    id = new URLSearchParams(location.search).get("id"),
    timer,
    checks = 0;
  var page = 1,
    lastSnapshot = null;
  async function list() {
    var result = await api.request("/orders?page=" + page);
    root.textContent = "";
    if (!result.data.length)
      root.appendChild(ui.el("p", "Bạn chưa có đơn hàng."));
    result.data.forEach(function (order) {
      root.appendChild(ui.orderCard(order, list));
    });
    var nav = ui.el("nav");
    nav.setAttribute("aria-label", "Trang đơn hàng");
    [-1, 1].forEach(function (delta) {
      var button = ui.el(
        "button",
        delta < 0 ? "Trang trước" : "Trang sau",
        "c-btn c-btn--ghost",
      );
      button.type = "button";
      button.disabled =
        delta < 0
          ? page <= 1
          : page * result.meta.pageSize >= result.meta.total;
      button.addEventListener("click", function () {
        page += delta;
        list().catch(showError);
      });
      nav.appendChild(button);
    });
    root.appendChild(nav);
  }
  function showError(error) {
    clearTimeout(timer);
    ui.message(error.message, true);
  }
  function poll(order) {
    clearTimeout(timer);
    if (
      order.status === "PENDING_PAYMENT" &&
      checks++ < 360 &&
      Date.now() < Date.parse(order.expiresAt) + 60000
    ) {
      timer = setTimeout(function () {
        if (!document.hidden) detail().catch(showError);
      }, 5000);
    }
  }
  function field(label, value) {
    const line = ui.el("p");
    line.append(ui.el("strong", label + ":"), " ", value);
    return line;
  }
  function reviewLink(item) {
    const link = ui.el("a", "Đánh giá", "c-btn c-btn--ghost");
    link.href = item
      ? "product-detail.html?sp=" + encodeURIComponent(item.productSlug) + "#review-form-card"
      : "#order-review";
    if (item) link.setAttribute("aria-label", "Đánh giá " + item.productName);
    return link;
  }
  async function detail() {
    var order = (await api.request("/orders/" + encodeURIComponent(id))).data;
    var snapshot = JSON.stringify(order);
    if (snapshot === lastSnapshot) {
      poll(order);
      return;
    }
    lastSnapshot = snapshot;
    root.textContent = "";
    const qrPage = new URLSearchParams(location.search).get("payment") === "qr" && order.payment.method !== "COD";
    document.querySelector("h1").textContent = qrPage ? "Thanh toán QR Banking" : "Chi tiết đơn hàng";
    var panel = ui.el("section", undefined, "commerce-card");
    const canReview = order.status === "DELIVERED" && order.items.length > 0;
    const singleReview = canReview && order.items.length === 1;
    const header = ui.el("div", undefined, "order-detail-header");
    header.append(ui.el("h2", order.orderCode));
    if (order.canCancel) header.append(ui.cancelOrderButton(order, detail));
    if (canReview) header.append(reviewLink(singleReview ? order.items[0] : null));
    panel.append(header);
    panel.append(
      field("Trạng thái đơn hàng", ui.orderStatus(order.status)),
      field("Thanh toán", order.payment.method === "COD" && order.payment.status === "PENDING"
        ? "Thanh toán khi nhận hàng (COD)" : ui.status(order.payment.status)),
      field("Giao hàng", ui.carrier(order.shippingMethod)),
    );
    var address = order.shippingAddress;
    panel.appendChild(
      field(
        "Giao đến",
        [
            address.recipientName,
            address.phone,
            address.addressLine,
            address.ward,
            address.province,
          ].join(", "),
      ),
    );
    const orderProducts = ui.el("section");
    if (order.status === "DELIVERED") {
      orderProducts.id = "order-review";
      orderProducts.tabIndex = -1;
      orderProducts.append(ui.el("h3", "Đánh giá sản phẩm đã mua"));
    }
    order.items.forEach(function (item) {
      const row = ui.el("div", undefined, "order-item");
      const description = ui.el("p");
      description.append(
        ui.el("strong", item.productName),
        " × " + item.quantity + " — " + ui.money(item.lineTotal),
      );
      row.append(ui.orderImage(item.image), description);
      if (canReview && !singleReview) row.append(reviewLink(item));
      orderProducts.appendChild(row);
    });
    if (qrPage && !canReview) orderProducts.prepend(ui.el("h3", "Sản phẩm trong đơn"));
    panel.appendChild(orderProducts);
    panel.append(
      field("Giảm giá", ui.money(order.discountAmount)),
      field("Phí giao hàng", ui.money(order.shippingFee)),
      ui.el("strong", "Tổng cộng: " + ui.money(order.total), "checkout-total"),
    );
    if (order.shipment)
      panel.appendChild(
        field(
          "Vận chuyển",
          ui.status(order.shipment.status) +
            (order.shipment.trackingNumber
              ? " · Mã vận đơn: " + order.shipment.trackingNumber
              : ""),
        ),
      );
    const content = qrPage && order.payment.qrUrl
      ? ui.el("div", undefined, "commerce-grid qr-payment-layout")
      : root;
    if (content !== root) root.append(content);
    content.append(panel);
    if (order.payment.qrUrl) {
      var payment = ui.el("section", undefined, "commerce-card payment-panel");
      payment.appendChild(ui.el("h2", "Quét VietQR để thanh toán"));
      var image = ui.el("img");
      image.src = order.payment.qrUrl;
      image.alt = "VietQR thanh toán đơn " + order.orderCode;
      image.width = 280;
      image.height = 340;
      payment.append(
        image,
        field("Ngân hàng", order.payment.bank),
        field("Số tài khoản", order.payment.accountNumber),
        field("Chủ tài khoản", order.payment.accountName),
        field("Số tiền", ui.money(order.payment.amount)),
        field("Nội dung", order.payment.transferContent),
        field("Hạn thanh toán", new Date(order.expiresAt).toLocaleString("vi-VN")),
        ui.el(
          "p",
          "Vui lòng chuyển đúng số tiền và nội dung. Trạng thái tự cập nhật sau khi ngân hàng xác nhận.",
        ),
      );
      content.append(payment);
    }
    if (orderProducts.id && location.hash === "#order-review") {
      orderProducts.focus();
      orderProducts.scrollIntoView();
    }
    poll(order);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) clearTimeout(timer);
    else if (id) detail().catch(showError);
  });
  window.addEventListener("pagehide", function () {
    clearTimeout(timer);
  });
  window.addEventListener("wonderlab:session", function () {
    if (!api.user) {
      clearTimeout(timer);
      root.textContent = "";
      ui.requireUser();
    }
  });
  try {
    if (id) await detail();
    else await list();
  } catch (error) {
    showError(error);
  }
})();
