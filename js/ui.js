(function () {
  "use strict";
  window.WonderlabUI = {
    money: function (amount) {
      return new Intl.NumberFormat("vi-VN").format(amount) + "đ";
    },
    el: function (tag, text, className) {
      var element = document.createElement(tag);
      if (text !== undefined) element.textContent = text;
      if (className) element.className = className;
      return element;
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
          MANUAL: "Cửa hàng giao hàng",
          GHN: "Giao Hàng Nhanh",
          GHTK: "Giao Hàng Tiết Kiệm",
          VIETTEL_POST: "Viettel Post",
        }[code] || code
      );
    },
  };
})();
