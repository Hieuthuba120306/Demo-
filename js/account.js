(async function () {
  "use strict";
  var api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  // Tabs work immediately, before the session has loaded, so early clicks are not lost.
  var completing = false;
  // Tabs: Đăng nhập / Đăng ký, synced with #login / #register in the URL.
  var tabs = Array.prototype.slice.call(
    document.querySelectorAll("[data-auth-tab]"),
  );
  function showTab(name, focus) {
    if (completing) name = "register";
    tabs.forEach(function (tab) {
      var active = tab.dataset.authTab === name;
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
      document.querySelector(
        '[data-auth-panel="' + tab.dataset.authTab + '"]',
      ).hidden = !active;
      if (active && focus) tab.focus();
    });
  }
  function tabFromHash() {
    return location.hash === "#register" ? "register" : "login";
  }
  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      history.replaceState(null, "", "#" + tab.dataset.authTab);
      showTab(tab.dataset.authTab);
    });
    tab.addEventListener("keydown", function (event) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      var next =
        tabs[
          (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) %
            tabs.length
        ];
      history.replaceState(null, "", "#" + next.dataset.authTab);
      showTab(next.dataset.authTab, true);
    });
  });
  document.querySelectorAll("[data-auth-switch]").forEach(function (link) {
    link.addEventListener("click", function (event) {
      event.preventDefault();
      history.replaceState(null, "", "#" + link.dataset.authSwitch);
      showTab(link.dataset.authSwitch, true);
      window.scrollTo({ top: 0 });
    });
  });
  window.addEventListener("hashchange", function () {
    showTab(tabFromHash());
  });
  showTab(tabFromHash());
  await api.ready;
  var forms = document.querySelector("[data-auth-forms]"),
    profile = document.querySelector("[data-profile]");
  function render() {
    var incomplete = Boolean(api.user && api.user.role !== "ADMIN" && !api.user.profileComplete);
    forms.hidden = Boolean(api.user) && !incomplete;
    profile.hidden = !api.user || incomplete;
    setCompleting(incomplete);
    if (api.user) {
      document.querySelector("[data-account-name]").textContent = api.user.name;
      document.querySelector("[data-account-email]").textContent =
        api.user.email;
      if (api.mergeError)
        ui.message(
          "Đã đăng nhập nhưng chưa chuyển được giỏ hàng trước đó vào tài khoản (" +
            api.mergeError +
            "). Giỏ hàng vẫn được giữ và sẽ tự thử lại khi bạn tải lại trang.",
          true,
        );
    }
  }
  if (!api.online)
    ui.message(
      "Không kết nối được cửa hàng. Vui lòng tải lại trang sau.",
      true,
    );
  function returnPath() {
    if (api.user?.role === "ADMIN") return "/admin.html";
    var value = new URLSearchParams(location.search).get("returnTo");
    if (!value) return "account.html";
    var target = new URL(value, location.origin);
    return target.origin === location.origin &&
      [
        "/checkout.html",
        "/orders.html",
        "/cart.html",
        "/product-detail.html",
      ].includes(target.pathname)
      ? target.pathname + target.search
      : "account.html";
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
        if (api.user.role === "ADMIN" || (!api.mergeError && api.user.profileComplete))
          location.href = returnPath();
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  var registerForm = document.querySelector("[data-register-form]"),
    loginForm = document.querySelector("[data-login-form]");

  // Sign in with Google: the server runs the OAuth redirect flow.
  document.querySelectorAll("[data-google-auth]").forEach(function (button) {
    button.addEventListener("click", function () {
      var target = new URLSearchParams(location.search).get("returnTo");
      location.href =
        "/api/v1/auth/google/start" +
        (target ? "?returnTo=" + encodeURIComponent(target) : "");
    });
  });

  const dialog = document.getElementById("recovery");
  const recovery = dialog.querySelector("form");
  const fields = recovery.elements;
  const extra = recovery.querySelector("fieldset");
  const passwords = recovery.querySelector("[data-new-password]");
  let resetToken = "";
  const submit = recovery.querySelector("[type=submit]");
  const back = recovery.querySelector("[data-back]");
  const notice = recovery.querySelector("[role=status]");
  const initialNotice = notice.textContent;
  const alert = recovery.querySelector("[role=alert]");
  let generation = 0;
  function recoveryStep(sent, token = "") {
    resetToken = token;
    extra.hidden = extra.disabled = !sent || Boolean(token);
    passwords.hidden = passwords.disabled = !token;
    back.hidden = !sent;
    fields.email.readOnly = sent;
    alert.hidden = true;
    notice.textContent = sent
      ? "Nếu email có tài khoản dùng mật khẩu, bạn sẽ nhận mã 8 chữ số có hiệu lực 10 phút. Hãy kiểm tra cả thư rác."
      : initialNotice;
    submit.textContent = sent ? "Đặt lại mật khẩu" : "Gửi mã xác thực";
    if (token) {
      notice.textContent = "Email đã được xác thực. Hãy đặt mật khẩu mới trong 10 phút.";
      fields.code.value = "";
      submit.textContent = "Lưu mật khẩu mới";
    } else if (sent) {
      submit.textContent = "Xác nhận mã";
    }
    (token ? fields.password : sent ? fields.code : fields.email).focus();
  }
  recovery.querySelector("[data-create-account]").onclick = function () {
    registerForm.elements.email.value = fields.email.value;
    dialog.close();
  };
  dialog.onclose = function () {
    resetToken = "";
    recovery.reset();
  };
  document.querySelectorAll("[data-recover]").forEach(function (button) {
    button.onclick = function () {
      generation++;
      recovery.reset();
      fields.email.value = (button.closest("#panel-login") ? loginForm : registerForm).elements.email.value;
      submit.disabled = back.disabled = false;
      recoveryStep(false);
      dialog.showModal();
      fields.email.focus();
    };
  });
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  back.onclick = function () {
    const email = fields.email.value;
    recovery.reset();
    fields.email.value = email;
    recoveryStep(false);
  };
  recovery.onsubmit = async function (event) {
    event.preventDefault();
    const current = generation;
    const body = { email: fields.email.value };
    const verifying = !extra.disabled;
    const resetting = !passwords.disabled;
    alert.hidden = true;
    try {
      if (verifying) body.code = fields.code.value;
      if (resetting) {
        body.token = resetToken;
        body.password = fields.password.value;
        if (body.password !== fields.repeat.value)
          throw new Error("Mật khẩu nhập lại không khớp.");
      }
      submit.disabled = back.disabled = fields.email.readOnly = true;
      const path = resetting ? "reset-password" : verifying ? "verify-reset-code" : "forgot-password";
      const result = await api.request("/auth/" + path, "POST", body);
      if (generation !== current || !dialog.open) return;
      if (!resetting) return recoveryStep(true, verifying ? result.data.token : "");
      recovery.reset();
      dialog.close();
      history.replaceState(null, "", "#login");
      showTab("login");
      loginForm.reset();
      loginForm.elements.email.value = body.email;
      loginForm.elements.password.focus();
      ui.message("Đã đổi mật khẩu. Hãy đăng nhập bằng mật khẩu mới.");
    } catch (error) {
      if (generation !== current) return;
      fields.email.readOnly = resetting || verifying;
      alert.textContent = error.message;
      alert.hidden = false;
    } finally {
      if (generation === current) submit.disabled = back.disabled = false;
    }
  };

  // Accounts created through Google finish their profile in the register form.
  function setCompleting(on) {
    var was = completing,
      fields = registerForm.elements;
    completing = on;
    document.querySelector(".auth-tabs").hidden = on;
    document.querySelector("[data-register-title]").textContent = on
      ? "Hoàn tất hồ sơ"
      : "Tạo tài khoản mới";
    document.querySelector("[data-complete-intro]").hidden = !on;
    document.querySelectorAll("[data-register-social]").forEach(function (el) {
      el.hidden = on;
    });
    document.querySelector("[data-register-switch]").hidden = on;
    var section = document.querySelector("[data-password-section]");
    section.hidden = on;
    section.querySelectorAll("input").forEach(function (input) {
      input.disabled = on;
    });
    fields.email.readOnly = on;
    document.querySelector("[data-register-submit]").textContent = on
      ? "Lưu và tiếp tục"
      : "Tạo tài khoản";
    if (on) {
      fields.email.value = api.user.email;
      if (!fields.lastName.value)
        fields.lastName.value = api.user.lastName || "";
      if (!fields.firstName.value)
        fields.firstName.value = api.user.firstName || "";
      if (!fields.phone.value) fields.phone.value = api.user.phone || "";
      showTab("register");
    } else if (was) {
      fields.email.value = "";
      showTab(tabFromHash());
    }
  }

  // Billing address: Vietnam uses searchable province → ward pickers, other countries free text.
  var countrySelect = registerForm.elements.country,
    provinces = [];
  function normalize(value) {
    return value
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "d")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }
  // Accessible searchable combobox (WAI-ARIA combobox + listbox pattern).
  function combobox(root, options) {
    var input = root.querySelector("input"),
      list = root.querySelector("[role=listbox]"),
      items = [],
      shown = [],
      active = -1,
      selected = null;
    function validity() {
      input.setCustomValidity(
        !input.value.trim() || selected ? "" : options.invalidMessage,
      );
    }
    function close() {
      list.hidden = true;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      active = -1;
    }
    function highlight(index) {
      var nodes = list.querySelectorAll("[role=option]");
      if (!nodes.length) return;
      active = (index + nodes.length) % nodes.length;
      nodes.forEach(function (node, i) {
        node.setAttribute("aria-selected", String(i === active));
      });
      input.setAttribute("aria-activedescendant", nodes[active].id);
      nodes[active].scrollIntoView({ block: "nearest" });
    }
    function open() {
      var query = normalize(input.value);
      if (selected && input.value === selected.name) query = "";
      shown = items.filter(function (item) {
        return !query || item.search.indexOf(query) !== -1;
      });
      list.textContent = "";
      if (!shown.length) {
        list.appendChild(
          ui.el("li", "Không tìm thấy kết quả phù hợp", "combo__empty"),
        );
      }
      shown.forEach(function (item, index) {
        var li = ui.el("li", item.name, "combo__option");
        li.id = input.id + "-opt-" + index;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", "false");
        if (selected && selected.code === item.code)
          li.classList.add("is-current");
        li.addEventListener("mousedown", function (event) {
          event.preventDefault();
          choose(item);
        });
        list.appendChild(li);
      });
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      active = -1;
      if (shown.length && query) highlight(0);
    }
    function choose(item) {
      var changed = !selected || selected.code !== item.code;
      selected = item;
      input.value = item.name;
      validity();
      close();
      if (changed && options.onChange) options.onChange(item);
    }
    input.addEventListener("input", function () {
      if (selected && input.value !== selected.name) {
        selected = null;
        if (options.onChange) options.onChange(null);
      }
      validity();
      open();
    });
    input.addEventListener("focus", open);
    input.addEventListener("click", function () {
      if (list.hidden) open();
    });
    input.addEventListener("blur", function () {
      // An exact (accent-insensitive) match typed without picking still counts.
      if (!selected && input.value.trim()) {
        var typed = normalize(input.value),
          match = items.find(function (item) {
            return item.search === typed;
          });
        if (match) choose(match);
      }
      validity();
      close();
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (list.hidden) open();
        highlight(active + (event.key === "ArrowDown" ? 1 : -1));
      } else if (event.key === "Enter" && !list.hidden && active >= 0) {
        event.preventDefault();
        choose(shown[active]);
      } else if (event.key === "Escape" && !list.hidden) {
        event.preventDefault();
        close();
      }
    });
    return {
      input: input,
      setItems: function (rows, placeholder) {
        items = rows.map(function (row) {
          return {
            code: row.code,
            name: row.name,
            search: normalize(row.name),
          };
        });
        input.placeholder = placeholder;
      },
      clear: function () {
        selected = null;
        input.value = "";
        validity();
        close();
      },
      value: function () {
        return selected;
      },
    };
  }
  var wardPicker = combobox(document.querySelector('[data-combo="ward"]'), {
    invalidMessage: "Vui lòng chọn phường/xã trong danh sách.",
  });
  var provincePicker = combobox(
    document.querySelector('[data-combo="province"]'),
    {
      invalidMessage: "Vui lòng chọn tỉnh/thành phố trong danh sách.",
      onChange: function (item) {
        var province =
          item &&
          provinces.find(function (row) {
            return row.code === item.code;
          });
        wardPicker.clear();
        wardPicker.setItems(
          province
            ? province.wards.map(function (ward) {
                return { code: ward[0], name: ward[1] };
              })
            : [],
          province ? "Gõ để tìm phường/xã" : "Chọn tỉnh/thành trước",
        );
        wardPicker.input.disabled = !province;
      },
    },
  );
  fetch("assets/data/vn-locations.json")
    .then(function (response) {
      if (!response.ok) throw new Error(response.statusText);
      return response.json();
    })
    .then(function (rows) {
      provinces = rows;
      provincePicker.setItems(rows, "Gõ để tìm tỉnh/thành phố");
    })
    .catch(function () {
      provincePicker.setItems([], "Không tải được danh sách");
    });
  function applyCountry() {
    var vn = countrySelect.value === "VN";
    document.querySelector("[data-vn-address]").hidden = !vn;
    document.querySelector("[data-intl-address]").hidden = vn;
    provincePicker.input.disabled = !vn;
    wardPicker.input.disabled = !vn || !provincePicker.value();
    ["wardText", "provinceText"].forEach(function (name) {
      registerForm.elements[name].disabled = vn;
      registerForm.elements[name].required = !vn;
    });
  }
  countrySelect.addEventListener("change", applyCountry);
  applyCountry();

  // Terms dialog.
  var termsDialog = document.querySelector("[data-terms-dialog]"),
    termsOpener = null;
  document.querySelectorAll("[data-open-terms]").forEach(function (button) {
    button.addEventListener("click", function (event) {
      event.preventDefault();
      termsOpener = button;
      termsDialog.showModal();
      termsDialog.querySelector(".terms-dialog__body").scrollTop = 0;
    });
  });
  termsDialog.querySelectorAll("[data-close-terms]").forEach(function (button) {
    button.addEventListener("click", function () {
      termsDialog.close();
    });
  });
  termsDialog
    .querySelector("[data-accept-terms]")
    .addEventListener("click", function () {
      registerForm.elements.acceptTerms.checked = true;
      termsDialog.close();
    });
  termsDialog.addEventListener("click", function (event) {
    if (event.target === termsDialog) termsDialog.close();
  });
  termsDialog.addEventListener("close", function () {
    if (termsOpener) termsOpener.focus();
  });

  // Password strength, suggestion and confirmation.
  var password = registerForm.elements.password,
    confirmPassword = registerForm.elements.passwordConfirm,
    meter = document.querySelector(".password-meter"),
    strengthText = document.querySelector("[data-strength-text]"),
    confirmHint = document.querySelector("[data-confirm-hint]"),
    suggestion = document.querySelector("[data-password-suggestion]");
  var rules = {
    length: function (v) {
      return v.length >= 12;
    },
    case: function (v) {
      return /[a-z]/.test(v) && /[A-Z]/.test(v);
    },
    digit: function (v) {
      return /[0-9]/.test(v);
    },
    symbol: function (v) {
      return /[^A-Za-z0-9]/.test(v);
    },
  };
  var labels = ["chưa nhập", "yếu", "trung bình", "khá", "mạnh"];
  function checkStrength() {
    var value = password.value,
      score = 0;
    Object.keys(rules).forEach(function (key) {
      var met = rules[key](value);
      if (met) score++;
      document
        .querySelector('[data-rule="' + key + '"]')
        .classList.toggle("is-met", met);
    });
    if (value && score === 0) score = 1;
    if (!rules.length(value)) score = Math.min(score, 2);
    meter.dataset.strength = String(value ? score : 0);
    strengthText.textContent = "Độ mạnh: " + labels[value ? score : 0];
  }
  function checkConfirm() {
    var mismatch =
      confirmPassword.value && confirmPassword.value !== password.value;
    confirmPassword.setCustomValidity(
      mismatch ? "Mật khẩu nhập lại không khớp." : "",
    );
    confirmHint.textContent = !confirmPassword.value
      ? ""
      : mismatch
        ? "Mật khẩu nhập lại không khớp."
        : "Mật khẩu khớp.";
    confirmHint.className =
      "auth-hint" +
      (confirmPassword.value
        ? mismatch
          ? " auth-hint--error"
          : " auth-hint--ok"
        : "");
  }
  function strongPassword() {
    var sets = [
        "ABCDEFGHJKLMNPQRSTUVWXYZ",
        "abcdefghijkmnopqrstuvwxyz",
        "23456789",
        "!@#$%^&*-_=+?",
      ],
      all = sets.join(""),
      random = new Uint32Array(16),
      chars = [];
    crypto.getRandomValues(random);
    for (var i = 0; i < random.length; i++) {
      var pool = i < sets.length ? sets[i] : all;
      chars.push(pool[random[i] % pool.length]);
    }
    // Fisher–Yates so the guaranteed character classes are not always first.
    var order = new Uint32Array(chars.length);
    crypto.getRandomValues(order);
    for (var j = chars.length - 1; j > 0; j--) {
      var k = order[j] % (j + 1),
        tmp = chars[j];
      chars[j] = chars[k];
      chars[k] = tmp;
    }
    return chars.join("");
  }
  function setPasswordVisible(visible) {
    var toggle = document.querySelector("[data-toggle-password]");
    password.type = confirmPassword.type = visible ? "text" : "password";
    toggle.textContent = visible ? "Ẩn" : "Hiện";
    toggle.setAttribute("aria-pressed", String(visible));
  }
  password.addEventListener("input", function () {
    suggestion.hidden = true;
    checkStrength();
    checkConfirm();
  });
  confirmPassword.addEventListener("input", checkConfirm);
  document
    .querySelector("[data-toggle-password]")
    .addEventListener("click", function () {
      setPasswordVisible(password.type === "password");
    });
  document
    .querySelector("[data-suggest-password]")
    .addEventListener("click", function () {
      var value = strongPassword();
      password.value = confirmPassword.value = value;
      setPasswordVisible(true);
      checkStrength();
      checkConfirm();
      suggestion.querySelector("[data-suggested-value]").textContent = value;
      suggestion.hidden = false;
    });
  checkStrength();

  function registrationBody(form) {
    var vn = form.elements.country.value === "VN";
    return {
      lastName: form.elements.lastName.value.trim(),
      firstName: form.elements.firstName.value.trim(),
      email: form.elements.email.value.trim(),
      phone: form.elements.phone.value.replace(/[\s.-]/g, ""),
      password: form.elements.password.value,
      billingAddress: {
        addressLine: form.elements.addressLine.value.trim(),
        ward: vn
          ? wardPicker.value().name
          : form.elements.wardText.value.trim(),
        province: vn
          ? provincePicker.value().name
          : form.elements.provinceText.value.trim(),
        country: form.elements.country.value,
      },
      acceptTerms: form.elements.acceptTerms.checked,
    };
  }
  registerForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget,
      button = form.querySelector("[type=submit]");
    checkConfirm();
    if (!form.reportValidity()) return;
    button.disabled = true;
    ui.message("");
    try {
      if (completing) {
        var profileBody = registrationBody(form);
        delete profileBody.email;
        delete profileBody.password;
        await api.request("/auth/profile", "PUT", profileBody);
        await api.loadSession();
        location.href = returnPath();
        return;
      }
      await api.request("/auth/register", "POST", registrationBody(form));
      var email = form.elements.email.value.trim();
      form.reset();
      setPasswordVisible(false);
      suggestion.hidden = true;
      provincePicker.clear();
      wardPicker.clear();
      wardPicker.setItems([], "Chọn tỉnh/thành trước");
      applyCountry();
      checkStrength();
      checkConfirm();
      loginForm.elements.email.value = email;
      history.replaceState(null, "", "#login");
      showTab("login");
      ui.message("Tạo tài khoản thành công. Hãy đăng nhập để tiếp tục.");
      document.getElementById("login-password").focus();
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
  render();
  var googleMessages = {
    cancelled: "Bạn đã hủy đăng nhập với Google.",
    expired: "Phiên đăng nhập Google đã hết hạn. Vui lòng thử lại.",
    failed: "Không đăng nhập được với Google. Vui lòng thử lại sau.",
    unverified: "Email Google của bạn chưa được xác minh.",
    link_required:
      "Email này đã có tài khoản WonderLab. Vui lòng đăng nhập bằng mật khẩu.",
    link_conflict: "Tài khoản này đã liên kết với một tài khoản Google khác.",
    disabled: "Tài khoản đã bị khóa. Vui lòng liên hệ WonderLab.",
    unavailable: "Đăng nhập với Google hiện chưa được bật.",
  };
  var googleStatus = new URLSearchParams(location.search).get("google");
  if (googleMessages[googleStatus]) {
    ui.message(googleMessages[googleStatus], true);
    var cleaned = new URLSearchParams(location.search);
    cleaned.delete("google");
    history.replaceState(
      null,
      "",
      location.pathname +
        (cleaned.toString() ? "?" + cleaned : "") +
        location.hash,
    );
  }
})();
