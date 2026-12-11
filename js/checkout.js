(async function () {
  "use strict";
  var api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  if (!api.online)
    throw new Error(api.connectionError || "Không kết nối được cửa hàng.");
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
    addresses = [],
    submitting = false,
    voucherRequest = 0;
  var cart = await api.refreshCart(),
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
      // Ưu tiên mã người dùng chọn trong tài khoản, rồi mã vừa bốc, rồi mã còn hạn mới nhất.
      const giftCode = api.customer?.selectedGift() ||
        sessionStorage.getItem("wonderlab.christmas.voucher") ||
        api.customer?.gifts.find((gift) => gift.available)?.code;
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
    form.querySelector("[data-order-fields]").disabled =
      Boolean(pendingIntent) || submitting;
    var button = form.querySelector("[type=submit]");
    button.disabled =
      submitting ||
      !api.shop.sepayEnabled ||
      (!pendingIntent &&
        (!cart.items.length ||
          cart.items.some(function (item) {
            return (
              item.isActive === false ||
              item.categoryActive === false ||
              item.stock < item.quantity
            );
          })));
    button.textContent = pendingIntent
      ? "Kiểm tra đơn đã gửi"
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
      countryCode: "VN",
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
    form.hidden = !cart.items.length && !pendingIntent;
    summary.textContent = "";
    if (!cart.items.length)
      summary.appendChild(
        ui.el(
          "p",
          "Giỏ hàng đang trống. Hãy chọn sản phẩm trước khi đặt hàng.",
        ),
      );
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
      if (
        item.isActive === false ||
        item.categoryActive === false ||
        item.stock < item.quantity
      )
        summary.appendChild(
          ui.el(
            "p",
            "Sản phẩm ngừng bán hoặc không đủ tồn kho. Vui lòng chỉnh sửa giỏ hàng.",
            "cart-page__availability",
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
    lockPendingIntent();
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
    addresses = (await api.request("/addresses")).data.filter(function (address) {
      return address.addressType === "SHIPPING";
    });
    addresses.forEach(function (a) {
      var domestic = !a.countryCode || a.countryCode === "VN";
      var option = new Option(
        a.recipientName + " — " + a.addressLine + (domestic ? "" : " (chưa hỗ trợ giao quốc tế)"),
        a.id,
      );
      option.disabled = !domestic;
      addressSelect.appendChild(option);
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
          countryCode: a.countryCode || "VN",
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
        var signature = JSON.stringify(addressBody()),
          carrier = method.value,
          cartSignature = JSON.stringify(cart);
        var id = await saveAddress();
        if (
          signature !== JSON.stringify(addressBody()) ||
          carrier !== method.value ||
          cartSignature !== JSON.stringify(cart)
        )
          return;
        var result = (
          await api.request("/shipping/quotes", "POST", {
            addressId: id,
            carrier: carrier,
          })
        ).data;
        if (
          signature !== JSON.stringify(addressBody()) ||
          carrier !== method.value ||
          cartSignature !== JSON.stringify(cart)
        )
          return;
        quote = result;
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
      var requestId = ++voucherRequest;
      var code = form.elements.voucherCode.value.trim();
      button.disabled = true;
      discount = 0;
      try {
        var amount = await previewVoucher(code);
        if (
          requestId !== voucherRequest ||
          code !== form.elements.voucherCode.value.trim()
        )
          return;
        discount = amount;
        ui.message("Voucher hợp lệ.");
      } catch (error) {
        if (requestId === voucherRequest) ui.message(error.message, true);
      } finally {
        paintSummary();
        button.disabled = false;
      }
    });
  form.elements.voucherCode.addEventListener("input", function () {
    voucherRequest++;
    discount = 0;
    paintSummary();
  });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (submitting || (!pendingIntent && !form.reportValidity())) return;
    if (!pendingIntent && (!cart.items.length || !api.shop.sepayEnabled))
      return;
    submitting = true;
    lockPendingIntent();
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
      // The order already committed; a cart refresh failure must not hide it.
      try {
        await api.refreshCart(true);
      } catch (_) {}
      sessionStorage.removeItem(intentStorageKey);
      pendingIntent = null;
      location.href = "orders.html?id=" + encodeURIComponent(order.id);
    } catch (error) {
      // A network/5xx failure has an unknown outcome; keep its intent for a safe retry.
      if (error.status && error.status < 500) {
        sessionStorage.removeItem(intentStorageKey);
        pendingIntent = null;
        discount = 0;
        quote = null;
        try {
          cart = await api.refreshCart();
        } catch (_) {}
        paintSummary();
      }
      ui.message(
        error.message +
          (pendingIntent
            ? " Nhấn thử lại để kiểm tra cùng yêu cầu đặt hàng."
            : ""),
        true,
      );
    } finally {
      submitting = false;
      lockPendingIntent();
    }
  });
  window.addEventListener("wonderlab:cart", function () {
    if (!api.user || pendingIntent || submitting) return;
    var items = api.cartItems().map(function (item) {
      return {
        name: item.name,
        quantity: item.qty,
        price: item.price,
        stock: item.stock,
        isActive: item.isActive,
        categoryActive: item.categoryActive,
      };
    });
    cart = {
      items: items,
      subtotal: items.reduce(function (sum, item) {
        return sum + item.price * item.quantity;
      }, 0),
    };
    discount = 0;
    voucherRequest++;
    quote = null;
    paintSummary();
    ui.message(
      "Giỏ hàng đã thay đổi. Vui lòng kiểm tra lại tổng tiền, mã giảm giá và phí giao hàng.",
    );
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
  if (!api.shop.sepayEnabled) {
    form.querySelector("[type=submit]").disabled = true;
    ui.message("Thanh toán đang được chuẩn bị. Vui lòng quay lại sau.");
  }
})().catch(function (error) {
  const ui = window.WonderlabUI;
  ui.message("Không thể tải thông tin đặt hàng: " + error.message, true);
  const form = document.querySelector("[data-checkout-form]");
  form.querySelector("[data-order-fields]").disabled = true;
  form.querySelector("[type=submit]").disabled = true;
  const retry = ui.el("button", "Thử tải lại", "c-btn c-btn--ghost");
  retry.type = "button";
  retry.addEventListener("click", function () {
    location.reload();
  });
  document.querySelector("[data-page-message]").appendChild(retry);
});
