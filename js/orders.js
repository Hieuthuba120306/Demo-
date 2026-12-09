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
      var row = ui.el("article", undefined, "commerce-card order-row");
      var link = ui.el("a", order.orderCode);
      link.href = "orders.html?id=" + encodeURIComponent(order.id);
      row.append(
        link,
        ui.el("p", ui.status(order.status)),
        ui.el("strong", ui.money(order.total)),
        ui.el("p", new Date(order.createdAt).toLocaleString("vi-VN")),
      );
      root.appendChild(row);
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
  async function detail() {
    var order = (await api.request("/orders/" + encodeURIComponent(id))).data;
    var snapshot = JSON.stringify(order);
    if (snapshot === lastSnapshot) {
      poll(order);
      return;
    }
    lastSnapshot = snapshot;
    root.textContent = "";
    document.querySelector("h1").textContent = "Chi tiết đơn hàng";
    var panel = ui.el("section", undefined, "commerce-card");
    panel.appendChild(ui.el("h2", order.orderCode));
    panel.append(
      ui.el("p", "Đơn hàng: " + ui.status(order.status)),
      ui.el("p", "Thanh toán: " + ui.status(order.payment.status)),
      ui.el("p", "Giao hàng: " + ui.carrier(order.shippingMethod)),
    );
    var address = order.shippingAddress;
    panel.appendChild(
      ui.el(
        "p",
        "Giao đến: " +
          [
            address.recipientName,
            address.phone,
            address.addressLine,
            address.ward,
            address.province,
          ].join(", "),
      ),
    );
    order.items.forEach(function (item) {
      panel.appendChild(
        ui.el(
          "p",
          item.productName +
            " × " +
            item.quantity +
            " — " +
            ui.money(item.lineTotal),
        ),
      );
    });
    panel.append(
      ui.el("p", "Giảm giá: " + ui.money(order.discountAmount)),
      ui.el("p", "Phí giao hàng: " + ui.money(order.shippingFee)),
      ui.el("strong", "Tổng cộng: " + ui.money(order.total), "checkout-total"),
    );
    if (order.shipment)
      panel.appendChild(
        ui.el(
          "p",
          "Vận chuyển: " +
            ui.status(order.shipment.status) +
            (order.shipment.trackingNumber
              ? " · Mã vận đơn: " + order.shipment.trackingNumber
              : ""),
        ),
      );
    root.appendChild(panel);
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
        ui.el("p", "Ngân hàng: " + order.payment.bank),
        ui.el("p", "Số tài khoản: " + order.payment.accountNumber),
        ui.el("p", "Chủ tài khoản: " + order.payment.accountName),
        ui.el("p", "Số tiền: " + ui.money(order.payment.amount)),
        ui.el("p", "Nội dung: " + order.payment.transferContent),
        ui.el(
          "p",
          "Hạn thanh toán: " +
            new Date(order.expiresAt).toLocaleString("vi-VN"),
        ),
        ui.el(
          "p",
          "Vui lòng chuyển đúng số tiền và nội dung. Trạng thái tự cập nhật sau khi ngân hàng xác nhận.",
        ),
      );
      root.appendChild(payment);
    }
    if (order.status === "PENDING_PAYMENT") {
      var cancel = ui.el(
        "button",
        "Hủy đơn chưa thanh toán",
        "c-btn c-btn--ghost",
      );
      cancel.type = "button";
      cancel.addEventListener("click", async function () {
        cancel.disabled = true;
        try {
          await api.request("/orders/" + id + "/cancel", "POST", {});
          await detail();
        } catch (error) {
          showError(error);
          cancel.disabled = false;
        }
      });
      panel.appendChild(cancel);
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
