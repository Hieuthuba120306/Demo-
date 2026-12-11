(async function () {
  "use strict";
  var api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  if (!ui.requireUser()) return;
  window.addEventListener("wonderlab:session", function () {
    if (!api.user) {
      document.querySelector("[data-checkout-form]").hidden = true;
      document.querySelector("[data-checkout-summary]").textContent = "";
      ui.requireUser();
    }
  });
  var form = document.querySelector("[data-checkout-form]"),
    method = form.elements.shippingMethod;
  var summary = document.querySelector("[data-checkout-summary]"),
    addressId = null,
    savedSignature = null,
    quote = null,
    addresses = [];
  var cart = (await api.request("/cart")).data,
    discount = 0;
  var addressSelect = form.elements.savedAddress,
    provinceSelect = form.elements.provinceSelect,
    wardSelect = form.elements.wardSelect;
  var intentStorageKey = "wonderlab_checkout_intent_" + api.user.id;
  var pendingIntent;
  try {
    pendingIntent = JSON.parse(
      sessionStorage.getItem(intentStorageKey) || "null",
    );
  } catch (_) {}

  async function previewVoucher(code) {
    const result = await api.request("/vouchers/preview", "POST", { code });
    return result.data.discount;
  }

  if (cart.items.length && !pendingIntent) {
    try {
      const voucherInput = form.elements.voucherCode;
      const giftCode = sessionStorage.getItem("wonderlab.christmas.voucher");
      if (!voucherInput.value && /^XMAS-[A-F0-9]{32}$/.test(giftCode || "")) {
        const giftDiscount = await previewVoucher(giftCode);
        if (!voucherInput.value) {
          voucherInput.value = giftCode;
          discount = giftDiscount;
        }
      }
    } catch {
      // Expired or reserved gifts must not block checkout.
    }
  }

  function lockPendingIntent() {
    form.querySelector("[data-order-fields]").disabled = Boolean(pendingIntent);
    form.querySelector("[type=submit]").textContent = pendingIntent
      ? "Kiểm tra đơn đã gửi"
      : api.shop.sepaySandboxEnabled
        ? "Đặt hàng và thanh toán Sandbox"
        : "Đặt hàng và thanh toán VietQR";
  }
  function addressBody() {
    var external = ["GHN", "VIETTEL_POST"].includes(method.value);
    var codes = {};
    if (method.value === "GHN")
      codes = {
        ghnProvinceId: Number(provinceSelect.value),
        ghnWardId: Number(wardSelect.value),
      };
    if (method.value === "VIETTEL_POST")
      codes = {
        vtpProvinceId: Number(provinceSelect.value),
        vtpWardId: Number(wardSelect.value),
      };
    return {
      recipientName: form.elements.recipientName.value.trim(),
      phone: form.elements.phone.value.trim(),
      addressLine: form.elements.addressLine.value.trim(),
      province: external
        ? provinceSelect.selectedOptions[0].textContent
        : form.elements.province.value.trim(),
      ward: external
        ? wardSelect.selectedOptions[0].textContent
        : form.elements.ward.value.trim(),
      carrierCodes: codes,
    };
  }
  async function saveAddress() {
    var body = addressBody(),
      signature = JSON.stringify(body);
    if (addressId && signature === savedSignature) return addressId;
    var created = (await api.request("/addresses", "POST", body)).data;
    addressId = created.id;
    savedSignature = signature;
    return addressId;
  }
  function paintSummary() {
    summary.textContent = "";
    cart.items.forEach(function (item) {
      summary.appendChild(
        ui.el(
          "p",
          item.name +
            " × " +
            item.quantity +
            " — " +
            ui.money(item.price * item.quantity),
        ),
      );
    });
    summary.appendChild(ui.el("p", "Tạm tính: " + ui.money(cart.subtotal)));
    summary.appendChild(ui.el("p", "Giảm giá: " + ui.money(discount)));
    var fee =
      method.value === "MANUAL"
        ? api.shop.manualShippingFee
        : quote && quote.fee;
    summary.appendChild(
      ui.el(
        "p",
        "Phí giao hàng: " +
          (fee === null || fee === undefined ? "Cần lấy phí" : ui.money(fee)),
      ),
    );
    summary.appendChild(
      ui.el(
        "strong",
        "Tổng dự kiến: " + ui.money(cart.subtotal - discount + (fee || 0)),
        "checkout-total",
      ),
    );
  }
  function invalidate() {
    quote = null;
    paintSummary();
  }
  function options(select, rows, placeholder) {
    select.textContent = "";
    select.appendChild(new Option(placeholder, ""));
    rows.forEach(function (row) {
      select.appendChild(new Option(row.name, String(row.id)));
    });
  }
  async function loadWards(selected) {
    options(wardSelect, [], "Chọn phường/xã");
    if (!provinceSelect.value) return;
    var carrier = method.value,
      province = provinceSelect.value;
    var rows = (
      await api.request(
        "/shipping/locations/" +
          carrier +
          "?provinceId=" +
          encodeURIComponent(province),
      )
    ).data;
    if (carrier !== method.value || province !== provinceSelect.value) return;
    options(wardSelect, rows, "Chọn phường/xã");
    if (selected) wardSelect.value = String(selected);
  }
  async function changeMethod() {
    invalidate();
    var coded = ["GHN", "VIETTEL_POST"].includes(method.value);
    document.querySelector("[data-text-address]").hidden = coded;
    document.querySelector("[data-coded-address]").hidden = !coded;
    ["province", "ward"].forEach(function (key) {
      form.elements[key].required = !coded;
      form.elements[key].disabled = coded;
    });
    provinceSelect.required = coded;
    wardSelect.required = coded;
    provinceSelect.disabled = !coded;
    wardSelect.disabled = !coded;
    document.querySelector("[data-shipping-quote]").hidden =
      method.value === "MANUAL";
    if (coded) {
      var carrier = method.value;
      options(provinceSelect, [], "Đang tải tỉnh/thành");
      options(wardSelect, [], "Chọn phường/xã");
      try {
        var rows = (await api.request("/shipping/locations/" + carrier)).data;
        if (carrier !== method.value) return;
        options(provinceSelect, rows, "Chọn tỉnh/thành");
        var saved = addresses.find(function (a) {
          return a.id === addressSelect.value;
        });
        if (saved) {
          var codes = saved.carrierCodes || {},
            prefix = carrier === "GHN" ? "ghn" : "vtp";
          provinceSelect.value = String(codes[prefix + "ProvinceId"] || "");
          await loadWards(codes[prefix + "WardId"]);
        }
      } catch (error) {
        ui.message(error.message, true);
      }
    }
  }
  api.shop.shippingMethods.forEach(function (m) {
    var option = new Option(
      ui.carrier(m.code) + (m.enabled ? "" : " — chưa mở"),
      m.code,
    );
    option.disabled = !m.enabled;
    method.appendChild(option);
  });
  try {
    addresses = (await api.request("/addresses")).data;
    addresses.forEach(function (a) {
      addressSelect.appendChild(
        new Option(a.recipientName + " — " + a.addressLine, a.id),
      );
    });
  } catch (error) {
    ui.message(error.message, true);
  }
  async function selectAddress() {
    var a = addresses.find(function (item) {
      return item.id === addressSelect.value;
    });
    ["recipientName", "phone", "addressLine", "province", "ward"].forEach(
      function (key) {
        form.elements[key].value = a ? a[key] : "";
      },
    );
    addressId = a ? a.id : null;
    savedSignature = a
      ? JSON.stringify({
          recipientName: a.recipientName,
          phone: a.phone,
          addressLine: a.addressLine,
          province: a.province,
          ward: a.ward,
          carrierCodes: a.carrierCodes || {},
        })
      : null;
    await changeMethod();
  }
  addressSelect.addEventListener("change", selectAddress);
  method.addEventListener("change", changeMethod);
  provinceSelect.addEventListener("change", function () {
    invalidate();
    loadWards().catch(function (error) {
      ui.message(error.message, true);
    });
  });
  form.addEventListener("input", invalidate);
  document
    .querySelector("[data-shipping-quote]")
    .addEventListener("click", async function (event) {
      if (!form.reportValidity()) return;
      var button = event.currentTarget;
      button.disabled = true;
      try {
        var id = await saveAddress();
        quote = (
          await api.request("/shipping/quotes", "POST", {
            addressId: id,
            carrier: method.value,
          })
        ).data;
        paintSummary();
        ui.message("Đã cập nhật phí giao hàng.");
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  document
    .querySelector("[data-preview-voucher]")
    .addEventListener("click", async function (event) {
      var button = event.currentTarget;
      button.disabled = true;
      discount = 0;
      try {
        discount = await previewVoucher(form.elements.voucherCode.value.trim());
        ui.message("Voucher hợp lệ.");
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        paintSummary();
        button.disabled = false;
      }
    });
  form.elements.voucherCode.addEventListener("input", function () {
    discount = 0;
    paintSummary();
  });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    var button = form.querySelector("[type=submit]");
    button.disabled = true;
    ui.message("");
    try {
      var payload;
      if (pendingIntent) payload = pendingIntent.payload;
      else {
        var id = await saveAddress();
        if (method.value !== "MANUAL" && !quote)
          throw new Error("Vui lòng lấy phí giao hàng trước khi đặt hàng.");
        payload = {
          addressId: id,
          paymentMethod: "SEPAY",
          shippingMethod: method.value,
        };
        if (form.elements.voucherCode.value.trim())
          payload.voucherCode = form.elements.voucherCode.value.trim();
        if (quote) payload.shippingQuoteId = quote.id;
        pendingIntent = { key: crypto.randomUUID(), payload: payload };
        sessionStorage.setItem(intentStorageKey, JSON.stringify(pendingIntent));
      }
      var order = (
        await api.request("/orders", "POST", payload, {
          "Idempotency-Key": pendingIntent.key,
        })
      ).data;
      sessionStorage.removeItem(intentStorageKey);
      pendingIntent = null;
      location.href = "orders.html?id=" + encodeURIComponent(order.id);
    } catch (error) {
      // A network/5xx failure has an unknown outcome; keep its intent for a safe retry.
      if (error.status && error.status < 500) {
        sessionStorage.removeItem(intentStorageKey);
        pendingIntent = null;
      }
      ui.message(
        error.message +
          (pendingIntent
            ? " Nhấn thử lại để kiểm tra cùng yêu cầu đặt hàng."
            : ""),
        true,
      );
    } finally {
      lockPendingIntent();
      button.disabled = false;
    }
  });
  const defaultAddress = addresses.find((address) => address.isDefault);
  if (defaultAddress) {
    addressSelect.value = defaultAddress.id;
    await selectAddress();
  } else {
    await changeMethod();
  }
  paintSummary();
  lockPendingIntent();
  if (!cart.items.length && !pendingIntent) {
    form.hidden = true;
    ui.message("Giỏ hàng đang trống. Hãy chọn sản phẩm trước khi đặt hàng.");
  }
  if (pendingIntent)
    ui.message(
      "Có yêu cầu đặt hàng chưa rõ kết quả. Nhấn đặt hàng để kiểm tra lại an toàn.",
    );
  form.querySelector("[type=submit]").disabled = !api.shop.sepayEnabled;
  if (!api.shop.sepayEnabled) {
    form.querySelector("[type=submit]").disabled = true;
    ui.message("Thanh toán đang được chuẩn bị. Vui lòng quay lại sau.");
  }
})();
