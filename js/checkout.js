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
  const payment = form.elements.paymentMethod;
  const voucherSelect = form.elements.voucherCode;
  const voucherInput = document.getElementById("checkout-voucher-input");
  const voucherApplyBtn = document.getElementById("checkout-voucher-apply");
  const voucherStatus = document.getElementById("checkout-voucher-status");
  const paymentNote = document.querySelector("[data-payment-note]");
  var summary = document.querySelector("[data-checkout-totals]"),
    summaryItems = document.querySelector("[data-checkout-items]"),
    addressId = null,
    savedSignature = null,
    quote = null,
    addresses = [],
    submitting = false,
    voucherRequest = 0,
    appliedVoucher = null,
    appliedVoucherLabel = null,
    checkingVoucher = false;
  var quoteRequest = 0,
    quoteTimer = null;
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

  const ghnConfig = (api.shop.shippingMethods || []).find((m) => m.code === "GHN");
  const ghnEnabled = Boolean(ghnConfig && ghnConfig.enabled);

  async function previewVoucher(code) {
    const result = await api.request("/vouchers/preview", "POST", { code });
    return result.data.discount;
  }

  function currentVoucherCode() {
    const typed = voucherInput ? voucherInput.value.trim().toUpperCase() : "";
    return voucherSelect.value.trim().toUpperCase() || typed;
  }

  function voucherLabel(gift) {
    return "Giảm " + (gift.discountType === "PERCENT"
      ? gift.discountValue + "%"
      : ui.money(gift.discountValue));
  }

  function refreshVoucherOptions() {
    const selected = voucherSelect.value;
    const gifts = (api.customer?.gifts || []).filter((gift) => gift.available);
    voucherSelect.replaceChildren(new Option(
      gifts.length ? "Không áp dụng mã" : "Bạn chưa có mã giảm giá khả dụng",
      "",
    ));
    for (const gift of gifts) {
      const option = new Option(voucherLabel(gift) + " · …" + gift.code.slice(-4), gift.code);
      option.dataset.label = voucherLabel(gift);
      voucherSelect.add(option);
    }
    if (gifts.some((gift) => gift.code === selected)) voucherSelect.value = selected;
    else if (selected && !pendingIntent && !submitting) updateDiscount();
    lockPendingIntent();
  }

  async function updateDiscount() {
    const request = ++voucherRequest;
    const code = currentVoucherCode();
    appliedVoucher = null;
    appliedVoucherLabel = null;
    discount = 0;
    checkingVoucher = Boolean(code && cart.items.length);
    voucherStatus.textContent = checkingVoucher ? "Đang kiểm tra ưu đãi…" : "";
    paintSummary();
    if (!checkingVoucher) return;
    try {
      const amount = await previewVoucher(code);
      if (request !== voucherRequest) return;
      appliedVoucher = code;
      discount = amount;
      const matchedOption = Array.from(voucherSelect.options).find(
        (opt) => opt.value.toUpperCase() === code,
      );
      appliedVoucherLabel = matchedOption?.dataset.label || ("Mã " + code);
      voucherStatus.textContent = voucherInput && voucherInput.value.trim()
        ? "Đã áp dụng mã " + code + " (−" + ui.money(amount) + ")."
        : "";
    } catch (error) {
      if (request === voucherRequest) voucherStatus.textContent = error.message;
    } finally {
      if (request === voucherRequest) {
        checkingVoucher = false;
        paintSummary();
      }
    }
  }

  function availablePayment() {
    return payment.value === "COD" || Boolean(api.shop.sepayEnabled);
  }

  function lockPendingIntent() {
    form.querySelector("[data-order-fields]").disabled =
      Boolean(pendingIntent) || submitting;
    const typedCode = voucherInput ? voucherInput.value.trim() : "";
    if (voucherInput) {
      voucherInput.disabled = submitting || Boolean(pendingIntent);
    }
    if (voucherApplyBtn) {
      voucherApplyBtn.disabled = submitting || Boolean(pendingIntent) || checkingVoucher;
    }
    voucherSelect.disabled = submitting || Boolean(pendingIntent) || voucherSelect.options.length <= 1;
    var button = form.querySelector("[type=submit]");
    button.disabled =
      submitting ||
      (!pendingIntent &&
        (checkingVoucher || ((typedCode || voucherSelect.value) && !appliedVoucher) || !availablePayment() || !cart.items.length ||
          cart.items.some(function (item) {
            return (
              item.isActive === false ||
              item.categoryActive === false ||
              item.stock < item.quantity
            );
          })));
    button.textContent = submitting ? "Đang đặt hàng…" : "Đặt hàng";
    paymentNote.hidden = availablePayment();
    paymentNote.textContent = payment.value === "COD"
      ? "Thanh toán khi nhận hàng (COD)."
      : "QR Banking chưa được cấu hình trên bản local. Bạn có thể chọn COD.";
  }

  function addressBody() {
    var coded = ghnEnabled && method.value === "GHN";
    var codes = {};
    if (coded)
      codes = {
        ghnProvinceId: Number(provinceSelect.value),
        ghnWardId: Number(wardSelect.value),
      };
    return {
      recipientName: form.elements.recipientName.value.trim(),
      phone: form.elements.phone.value.trim(),
      addressLine: form.elements.addressLine.value.trim(),
      province: coded
        ? provinceSelect.selectedOptions[0].textContent
        : form.elements.province.value.trim(),
      ward: coded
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
    var saved = addressId
      ? (await api.request("/addresses/" + addressId, "PATCH", body)).data
      : (await api.request("/addresses", "POST", body)).data;
    addressId = saved.id;
    savedSignature = signature;
    return addressId;
  }

  function paintSummary() {
    form.hidden = !cart.items.length && !pendingIntent;
    summary.textContent = "";
    summaryItems.textContent = "";
    if (!cart.items.length)
      summaryItems.appendChild(
        ui.el(
          "p",
          "Giỏ hàng đang trống. Hãy chọn sản phẩm trước khi đặt hàng.",
        ),
      );
    cart.items.forEach(function (item) {
      const row = ui.el("div", undefined, "checkout-product");
      const information = ui.el("div");
      information.append(
        ui.el("strong", item.name),
        ui.el("p", "Số lượng: " + item.quantity + " · " + ui.money(item.price * item.quantity)),
      );
      row.append(ui.orderImage(item.image), information);
      summaryItems.append(row);
      if (
        item.isActive === false ||
        item.categoryActive === false ||
        item.stock < item.quantity
      )
        summaryItems.appendChild(
          ui.el(
            "p",
            "Sản phẩm ngừng bán hoặc không đủ tồn kho. Vui lòng chỉnh sửa giỏ hàng.",
            "cart-page__availability",
          ),
        );
    });
    summary.appendChild(ui.el("p", "Tạm tính: " + ui.money(cart.subtotal)));
    const saved = ui.el("p", undefined, "checkout-savings");
    const discountLabel = appliedVoucher && (voucherSelect.selectedOptions[0]?.dataset.label || appliedVoucherLabel);
    saved.append(ui.el("strong", discountLabel || "Giảm giá"), ui.el("strong", discount ? "−" + ui.money(discount) : ui.money(0)));
    summary.appendChild(saved);
    var qualifiesForFreeShipping = cart.subtotal >= 500000;
    var fee = qualifiesForFreeShipping ? 0 : quote ? quote.fee : (ghnEnabled ? null : 30000);
    if (qualifiesForFreeShipping)
      summary.appendChild(ui.el("p", "Đơn từ 500.000₫ được miễn phí giao hàng."));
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
        "Tổng tiền: " + ui.money(cart.subtotal - discount + (fee || 0)),
        "checkout-total",
      ),
    );
    lockPendingIntent();
  }

  function invalidate() {
    quoteRequest += 1;
    if (quoteTimer) clearTimeout(quoteTimer);
    quoteTimer = null;
    quote = null;
    paintSummary();
  }

  function shippingAddressReady() {
    return Boolean(
      ghnEnabled &&
        cart.items.length &&
        method.value === "GHN" &&
        form.elements.recipientName.checkValidity() &&
        form.elements.phone.checkValidity() &&
        form.elements.addressLine.checkValidity() &&
        provinceSelect.value &&
        wardSelect.value,
    );
  }

  function queueShippingQuote(delay) {
    if (!ghnEnabled) return;
    if (quoteTimer) clearTimeout(quoteTimer);
    quoteTimer = setTimeout(function () {
      quoteTimer = null;
      updateShippingQuote();
    }, delay === undefined ? 350 : delay);
  }

  async function updateShippingQuote() {
    if (!shippingAddressReady()) return;
    var request = ++quoteRequest,
      signature = JSON.stringify(addressBody()),
      carrier = method.value,
      cartSignature = JSON.stringify(cart),
      status = document.querySelector("[data-shipping-quote-status]");
    status.textContent = "Đang tự động lấy phí GHN…";
    try {
      if (
        request !== quoteRequest ||
        signature !== JSON.stringify(addressBody()) ||
        carrier !== method.value ||
        cartSignature !== JSON.stringify(cart)
      )
        return;
      var addressPayload =
        addressId && signature === savedSignature
          ? { addressId: addressId }
          : { address: addressBody() };
      var result = (
        await api.request("/shipping/quotes", "POST", {
          ...addressPayload,
          carrier: carrier,
        })
      ).data;
      if (
        request !== quoteRequest ||
        signature !== JSON.stringify(addressBody()) ||
        carrier !== method.value ||
        cartSignature !== JSON.stringify(cart)
      )
        return;
      quote = result;
      status.textContent = "";
      paintSummary();
    } catch (error) {
      if (request === quoteRequest) {
        status.textContent = "Chưa lấy được phí GHN. " + error.message;
        ui.message(error.message, true);
      }
    }
  }

  function options(select, rows, placeholder) {
    select.textContent = "";
    select.appendChild(new Option(placeholder, ""));
    rows.forEach(function (row) {
      select.appendChild(new Option(row.name, String(row.id)));
    });
  }

  function normalizeLocation(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/^(thanh pho|tp|tinh|phuong|xa|thi tran|quan|huyen)\s+/, "")
      .replace(/[^a-z0-9]/g, "");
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
    if (selected) {
      var match = rows.find(function (row) {
        return String(row.id) === String(selected);
      }) || rows.find(function (row) {
        return normalizeLocation(row.name) === normalizeLocation(selected);
      });
      if (match) wardSelect.value = String(match.id);
    }
  }

  async function changeMethod() {
    invalidate();
    var coded = ghnEnabled && method.value === "GHN";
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
            provinceId = codes.ghnProvinceId;
          if (provinceId) {
            provinceSelect.value = String(provinceId);
          } else {
            var provinceMatch = rows.find(function (row) {
              return normalizeLocation(row.name) === normalizeLocation(saved.province);
            });
            if (provinceMatch) provinceSelect.value = String(provinceMatch.id);
          }
          await loadWards(codes.ghnWardId || saved.ward);
        }
      } catch (error) {
        ui.message(error.message, true);
      }
    } else {
      document.querySelector("[data-shipping-quote-status]").textContent = "";
    }
    queueShippingQuote();
  }

  api.shop.shippingMethods.forEach(function (m) {
    var option = new Option(ui.carrier(m.code), m.code);
    method.appendChild(option);
  });

  try {
    var seenAddressKeys = new Set();
    addresses = (await api.request("/addresses")).data.filter(function (address) {
      if (address.addressType !== "SHIPPING") return false;
      var key = JSON.stringify([
        address.recipientName,
        address.phone,
        address.addressLine,
        address.ward,
        address.province,
        address.countryCode || "VN",
      ].map(function (value) { return String(value || "").trim().toLowerCase(); }));
      if (seenAddressKeys.has(key)) return false;
      seenAddressKeys.add(key);
      return true;
    });
    addresses.forEach(function (a) {
      var domestic = !a.countryCode || a.countryCode === "VN";
      var locationParts = [a.addressLine, a.ward, a.province]
        .map(function (part) { return String(part || "").trim(); })
        .filter(Boolean);
      var option = new Option(
        a.recipientName + " — " +
          locationParts.join(", ") +
          (domestic ? "" : " (chưa hỗ trợ giao quốc tế)"),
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
  wardSelect.addEventListener("change", function () {
    invalidate();
    queueShippingQuote();
  });
  form.addEventListener("input", function (event) {
    if (["recipientName", "phone", "addressLine"].includes(event.target.name)) {
      invalidate();
      queueShippingQuote();
    }
  });
  voucherSelect.addEventListener("change", function () {
    if (voucherInput) voucherInput.value = "";
    updateDiscount();
  });
  if (voucherApplyBtn) {
    voucherApplyBtn.addEventListener("click", function () {
      if (voucherInput) {
        const code = voucherInput.value.trim().toUpperCase();
        voucherInput.value = code;
        const matched = Array.from(voucherSelect.options).find(
          (opt) => opt.value.toUpperCase() === code,
        );
        voucherSelect.value = matched ? matched.value : "";
      }
      updateDiscount();
    });
  }
  if (voucherInput) {
    voucherInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") {
        event.preventDefault();
        voucherApplyBtn?.click();
      }
    });
    voucherInput.addEventListener("input", function () {
      const code = voucherInput.value.trim().toUpperCase();
      if (appliedVoucher && code !== appliedVoucher) {
        appliedVoucher = null;
        appliedVoucherLabel = null;
        discount = 0;
        voucherStatus.textContent = code ? "Nhấn Áp dụng để kiểm tra mã." : "";
        paintSummary();
      } else if (!code && !voucherSelect.value) {
        voucherStatus.textContent = "";
        lockPendingIntent();
      } else {
        lockPendingIntent();
      }
    });
  }
  window.addEventListener("wonderlab:customer", refreshVoucherOptions);
  form.querySelector(".checkout-payment-options").addEventListener("change", lockPendingIntent);
  method.addEventListener("change", lockPendingIntent);

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (submitting || (!pendingIntent && !form.reportValidity())) return;
    const typedCode = voucherInput ? voucherInput.value.trim() : "";
    if (!pendingIntent && (!cart.items.length || !availablePayment() || checkingVoucher || ((typedCode || voucherSelect.value) && !appliedVoucher)))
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
        if (ghnEnabled && !quote)
          throw new Error("Vui lòng điền đầy đủ địa chỉ để hệ thống tự lấy phí GHN.");
        var id = await saveAddress();
        payload = {
          addressId: id,
          paymentMethod: payment.value,
          shippingMethod: method.value || "GHN",
        };
        if (appliedVoucher) payload.voucherCode = appliedVoucher;
        if (quote) payload.shippingQuoteId = quote.id;
        pendingIntent = { key: crypto.randomUUID(), payload: payload };
        sessionStorage.setItem(intentStorageKey, JSON.stringify(pendingIntent));
      }
      var order = (
        await api.request("/orders", "POST", payload, {
          "Idempotency-Key": pendingIntent.key,
        })
      ).data;
      try {
        await api.refreshCart(true);
      } catch (_) {}
      sessionStorage.removeItem(intentStorageKey);
      pendingIntent = null;
      location.href = "orders.html?id=" + encodeURIComponent(order.id) +
        (payload.paymentMethod === "SEPAY" ? "&payment=qr" : "");
    } catch (error) {
      if (error.status && error.status < 500) {
        sessionStorage.removeItem(intentStorageKey);
        pendingIntent = null;
        discount = 0;
        appliedVoucher = null;
        appliedVoucherLabel = null;
        voucherSelect.value = "";
        if (voucherInput) voucherInput.value = "";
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
        image: item.img,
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
    quote = null;
    updateDiscount();
    queueShippingQuote();
    ui.message(
      "Giỏ hàng đã thay đổi. Hệ thống sẽ tự cập nhật phí giao hàng.",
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
  refreshVoucherOptions();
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
