(async function () {
  "use strict";
  var api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  var forms = document.querySelector("[data-auth-forms]"),
    profile = document.querySelector("[data-profile]");
  function render() {
    forms.hidden = Boolean(api.user);
    profile.hidden = !api.user;
    if (api.user) {
      document.querySelector("[data-account-name]").textContent = api.user.name;
      document.querySelector("[data-account-email]").textContent =
        api.user.email;
      if (api.mergeError)
        ui.message(
          "Đã đăng nhập. Chưa nhập được giỏ mua trước: " + api.mergeError,
          true,
        );
    }
  }
  if (!api.online)
    ui.message(
      "Không kết nối được cửa hàng. Vui lòng tải lại trang sau.",
      true,
    );
  render();
  function returnPath() {
    var value = new URLSearchParams(location.search).get("returnTo");
    if (!value) return "orders.html";
    var target = new URL(value, location.origin);
    return target.origin === location.origin &&
      [
        "/checkout.html",
        "/orders.html",
        "/cart.html",
        "/product-detail.html",
      ].includes(target.pathname)
      ? target.pathname + target.search
      : "orders.html";
  }
  document
    .querySelector("[data-login-form]")
    .addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.currentTarget,
        button = form.querySelector("button");
      button.disabled = true;
      ui.message("");
      try {
        await api.login(
          form.elements.email.value,
          form.elements.password.value,
        );
        form.reset();
        render();
        if (!api.mergeError) location.href = returnPath();
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  document
    .querySelector("[data-register-form]")
    .addEventListener("submit", async function (event) {
      event.preventDefault();
      var form = event.currentTarget,
        button = form.querySelector("button");
      button.disabled = true;
      try {
        await api.request("/auth/register", "POST", {
          name: form.elements.name.value,
          email: form.elements.email.value,
          password: form.elements.password.value,
        });
        var email = form.elements.email.value;
        form.reset();
        document.querySelector("[data-login-form]").elements.email.value =
          email;
        ui.message("Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.");
        document.getElementById("login-password").focus();
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  document
    .querySelector("[data-logout]")
    .addEventListener("click", async function (event) {
      var button = event.currentTarget;
      button.disabled = true;
      try {
        await api.logout();
        render();
        ui.message("Bạn đã đăng xuất.");
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  document
    .querySelector("[data-retry-merge]")
    .addEventListener("click", async function (event) {
      var button = event.currentTarget;
      button.disabled = true;
      try {
        await api.importGuestCart();
        await api.refreshCart();
        ui.message("Đã nhập giỏ mua trước vào tài khoản.");
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  window.addEventListener("wonderlab:session", render);
  forms.querySelectorAll("[data-auth-fields]").forEach(function (fieldset) {
    fieldset.disabled = !api.online;
  });
})();
