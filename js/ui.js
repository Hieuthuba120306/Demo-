(function () {
  "use strict";
  window.WonderlabUI = {
    money: function (amount) {
      return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
    },
    date: function (value) {
      const date = new Date(value);
      return value && !Number.isNaN(date.getTime())
        ? date.toLocaleString("vi-VN")
        : "—";
    },
    el: function (tag, text, className) {
      var element = document.createElement(tag);
      if (text !== undefined) element.textContent = text;
      if (className) element.className = className;
      return element;
    },
    orderImage: function (path) {
      const image = this.el("img", undefined, "order-image");
      const fallback = "assets/img/logo-wonderlab.png";
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.src = fallback;
      }, { once: true });
      image.src = typeof path === "string" && /^(assets|img)\/[a-zA-Z0-9_./ -]+$/.test(path) && !path.includes("..")
        ? path
        : fallback;
      return image;
    },
    cancelOrderButton: function (order, refresh) {
      const button = this.el("button", "Hủy đơn", "c-btn c-btn--ghost");
      button.type = "button";
      button.addEventListener("click", async () => {
        const warning = order.status === "PENDING_PAYMENT"
          ? "Bạn muốn hủy đơn hàng này?"
          : "Bạn muốn hủy đơn hàng này? Cửa hàng sẽ cần đối soát khoản đã thanh toán.";
        if (!window.confirm(warning)) return;
        button.disabled = true;
        try {
          await window.WonderlabAPI.request(
            "/orders/" + encodeURIComponent(order.id) + "/cancel",
            "POST",
            {},
          );
          await refresh();
          this.message("Đã hủy đơn hàng.");
        } catch (error) {
          this.message(error.message, true);
        } finally {
          button.disabled = false;
        }
      });
      return button;
    },
    orderCard: function (order, refresh) {
      const row = this.el("article", undefined, "commerce-card order-row");
      row.appendChild(this.orderImage(order.image));
      const summary = this.el("div");
      const link = this.el("a", order.orderCode, "order-link");
      link.href = "orders.html?id=" + encodeURIComponent(order.id);
      summary.append(link);
      if (order.productName) summary.append(this.el("p", order.productName, "order-product-name"));
      summary.append(
        this.orderStatus(order.status),
        this.el("strong", this.money(order.total)),
        this.el("p", new Date(order.createdAt).toLocaleDateString("vi-VN")),
      );
      const actions = this.el("div", undefined, "commerce-actions order-actions");
      const view = this.el("a", "Xem đơn hàng", "c-btn c-btn--primary");
      view.href = link.href;
      actions.append(view);
      if (order.canCancel && refresh) actions.append(this.cancelOrderButton(order, refresh));
      if (order.status === "DELIVERED") {
        const review = this.el("a", "Đánh giá", "c-btn c-btn--ghost");
        review.href = link.href + "#order-review";
        actions.append(review);
      }
      summary.append(actions);
      row.append(summary);
      return row;
    },
    orderStatus: function (status) {
      const badge = this.el("span", this.status(status), "order-status");
      badge.dataset.status = status;
      return badge;
    },
    message: function (text, isError) {
      var box = document.querySelector("[data-page-message]");
      if (!box) return;
      box.textContent = text;
      box.setAttribute("role", isError ? "alert" : "status");
      box.setAttribute("aria-live", isError ? "assertive" : "polite");
      box.hidden = !text;
      box.className =
        "commerce-message" + (isError ? " commerce-message--error" : "");
      if (isError) {
        box.setAttribute("tabindex", "-1");
        box.focus();
      }
    },
    requireAdmin: function () {
      const api = window.WonderlabAPI;
      if (!api.online) {
        this.message("Không kết nối được cửa hàng. Vui lòng tải lại trang sau.", true);
        return false;
      }
      if (!api.user) {
        location.replace("account.html?returnTo=" + encodeURIComponent(location.pathname + location.search) + "#login");
        return false;
      }
      if (api.user.role !== "ADMIN") {
        this.message("Bạn không có quyền truy cập trang quản trị.", true);
        return false;
      }
      return true;
    },
    requireUser: function () {
      if (!window.WonderlabAPI.online) {
        this.message(
          "Không kết nối được cửa hàng. Vui lòng tải lại trang sau.",
          true,
        );
        return false;
      }
      if (!window.WonderlabAPI.user) {
        location.href =
          "account.html?returnTo=" +
          encodeURIComponent(location.pathname + location.search);
        return false;
      }
      if (!window.WonderlabAPI.user.profileComplete) {
        location.href =
          "account.html?returnTo=" +
          encodeURIComponent(location.pathname + location.search) +
          "#complete-profile";
        return false;
      }
      return true;
    },
    status: function (status) {
      return (
        {
          PENDING_PAYMENT: "Chờ thanh toán",
          CONFIRMED: "Đã xác nhận",
          PROCESSING: "Đang chuẩn bị hàng",
          SHIPPED: "Đang giao",
          DELIVERED: "Đã giao",
          CANCELLED: "Đã hủy",
          EXPIRED: "Đã hết hạn",
          PENDING: "Đang chờ",
          PAID: "Đã thanh toán",
          NEEDS_REVIEW: "Cần đối soát thanh toán",
          REFUNDED: "Đã ghi nhận hoàn tiền",
          CREATING: "Đang tạo vận đơn",
          UNKNOWN: "Đang kiểm tra vận đơn",
          FAILED: "Giao hàng cần hỗ trợ",
        }[status] || status
      );
    },
    carrier: function (code) {
      return (
        {
          GHN: "Giao Hàng Nhanh",
        }[code] || code
      );
    },
  };
})();
