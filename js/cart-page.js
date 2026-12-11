/* Full cart page; signed-in carts are authoritative on the server. */
(async function () {
  "use strict";
  const api = window.WonderlabAPI;
  await api.ready;
  const root = document.getElementById("cartPageContent");
  const message = document.querySelector("[data-cart-message]");
  const recommendations = document.querySelector("[data-cart-recommendations]");
  const nf = new Intl.NumberFormat("vi-VN");
  let catalogue = [],
    catalogueLoaded = false,
    busy = false;
  const money = (n) => nf.format(Number(n) || 0) + "đ";
  const read = () =>
    api.online && api.user ? api.cartItems() : api.guestItems();
  const escape = (value) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
  function notify(text, error = false) {
    message.textContent = text;
    message.hidden = !text;
    message.classList.toggle("is-error", error);
  }
  function productFor(item) {
    return catalogue.find((p) => p.slug === item.id);
  }
  function available(item) {
    const p = productFor(item);
    if (api.user)
      return (
        item.isActive !== false &&
        item.categoryActive !== false &&
        item.stock >= item.qty
      );
    return !api.online || !catalogueLoaded || Boolean(p && p.stock >= item.qty);
  }
  function limit(item) {
    const stock = api.user ? item.stock : productFor(item)?.stock;
    return Math.min(99, stock ?? 99);
  }
  function saveGuest(items) {
    localStorage.setItem("wonderlab_cart_v1", JSON.stringify(items));
    localStorage.removeItem("wonderlab_cart_merge_intent");
    window.dispatchEvent(new Event("wonderlab:cart"));
  }
  function render() {
    const items = read();
    const focused = root.contains(document.activeElement)
      ? document.activeElement
      : null;
    const focusId = focused?.dataset.id;
    const focusAction = focused?.dataset.cartAction;
    const focusQuantity = focused?.hasAttribute("data-cart-quantity");
    if (!items.length) {
      root.innerHTML =
        '<section class="cart-empty"><h2>Giỏ hàng đang trống</h2><p>Hãy khám phá những món đồ chơi thú vị dành cho bé nhé!</p><a class="c-btn c-btn--primary" href="products.html">Khám phá sản phẩm</a></section>';
    } else {
      const blocked = items.some((item) => !available(item));
      const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
      const total = items.reduce((sum, item) => sum + item.qty * item.price, 0);
      const rows = items
        .map(
          (item) => `<article class="cart-page__row">
        <img class="cart-page__img" src="${escape(item.img || "assets/img/logo-wonderlab.png")}" alt="">
        <div><a class="cart-page__name" href="${escape(item.url)}">${escape(item.name)}</a>
        <p class="cart-page__price">Đơn giá: ${money(item.price)}</p>
        ${available(item) ? "" : '<p class="cart-page__availability">Sản phẩm ngừng bán hoặc vượt tồn kho. Vui lòng giảm số lượng hoặc xóa.</p>'}
        <div class="cart-page__actions"><div class="cart-page__qty">
        <button type="button" data-cart-action="minus" data-id="${escape(item.id)}" aria-label="Giảm số lượng ${escape(item.name)}" ${item.qty <= 1 ? "disabled" : ""}>−</button>
        <input type="number" min="1" max="${Math.max(1, limit(item))}" step="1" inputmode="numeric" data-cart-quantity data-id="${escape(item.id)}" aria-label="Số lượng ${escape(item.name)}" value="${item.qty}">
        <button type="button" data-cart-action="plus" data-id="${escape(item.id)}" aria-label="Tăng số lượng ${escape(item.name)}" ${item.qty >= limit(item) ? "disabled" : ""}>+</button></div>
        <button type="button" class="cart-page__remove" data-cart-action="remove" data-id="${escape(item.id)}" aria-label="Xóa ${escape(item.name)} khỏi giỏ hàng">Xóa</button></div></div>
        <div class="cart-page__line-total">${money(item.qty * item.price)}</div></article>`,
        )
        .join("");
      root.innerHTML = `<div class="cart-page__layout"><section class="cart-page__list" aria-label="Sản phẩm trong giỏ">${rows}</section>
        <aside class="cart-summary"><h2>Tóm tắt đơn hàng</h2>
        <div class="cart-summary__line"><span>Tổng số lượng</span><strong>${totalQty} sản phẩm</strong></div>
        <div class="cart-summary__line"><span>Tạm tính</span><strong>${money(total)}</strong></div>
        <div class="cart-summary__line cart-summary__total"><span>Tổng tiền</span><strong>${money(total)}</strong></div>
        ${blocked ? '<p role="status">Vui lòng kiểm tra sản phẩm không còn đủ hàng trước khi đặt hàng.</p>' : '<a class="c-btn c-btn--primary" href="checkout.html">Tiến hành đặt hàng</a>'}
        <p class="cart-summary__note">Phí vận chuyển và voucher được tính ở bước đặt hàng. Đăng nhập để lưu giỏ hàng vào tài khoản.</p></aside></div>`;
    }
    root.querySelectorAll("button, input").forEach((el) => {
      if (busy) el.disabled = true;
    });
    if (focusId && !busy) {
      const target = Array.from(root.querySelectorAll("[data-id]")).find(
        (el) =>
          el.dataset.id === focusId &&
          (focusQuantity
            ? el.hasAttribute("data-cart-quantity")
            : el.dataset.cartAction === focusAction),
      );
      if (target && !target.disabled) target.focus();
    }
    renderRecommendations(items);
  }
  function renderRecommendations(items) {
    const slugs = new Set(items.map((item) => item.id));
    const categories = new Set(
      catalogue.filter((p) => slugs.has(p.slug)).map((p) => p.categoryId),
    );
    const suggestions = catalogue
      .filter((p) => p.stock > 0 && !slugs.has(p.slug))
      .sort(
        (a, b) =>
          Number(categories.has(b.categoryId)) -
          Number(categories.has(a.categoryId)),
      )
      .slice(0, 4);
    const signature = suggestions.map((p) => p.slug).join(",");
    if (recommendations.dataset.products === signature) return;
    recommendations.dataset.products = signature;
    recommendations.hidden = !suggestions.length;
    recommendations.innerHTML =
      '<h2>Có thể bạn muốn mua thêm</h2><div class="cart-recommendations__grid">' +
      suggestions
        .map(
          (p) => `<article class="cart-recommendation">
      <a href="product-detail.html?sp=${encodeURIComponent(p.slug)}" tabindex="-1" aria-hidden="true"><img src="${escape(p.image)}" alt="" loading="lazy" width="160" height="160"></a>
      <a href="product-detail.html?sp=${encodeURIComponent(p.slug)}">${escape(p.name)}</a><strong>${money(p.price)}</strong>
      <button type="button" class="c-btn c-btn--ghost" data-recommend-slug="${escape(p.slug)}" aria-label="Thêm vào giỏ: ${escape(p.name)}">Thêm vào giỏ</button></article>`,
        )
        .join("") +
      "</div>";
  }
  async function update(id, quantity) {
    if (busy) return;
    const item = read().find((entry) => entry.id === id);
    if (!item) return;
    if (
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > 99 ||
      (quantity !== 0 && quantity > limit(item))
    ) {
      notify(
        "Số lượng phải là số nguyên từ 1 đến " +
          Math.max(1, limit(item)) +
          " và không vượt tồn kho.",
        true,
      );
      render();
      return;
    }
    busy = true;
    root.setAttribute("aria-busy", "true");
    root.querySelectorAll("button, input").forEach((el) => {
      el.disabled = true;
    });
    try {
      if (api.online && api.user) {
        await api.setQuantity(id, quantity);
      } else {
        saveGuest(
          read().flatMap((entry) =>
            entry.id !== id
              ? [entry]
              : quantity
                ? [{ ...entry, qty: quantity }]
                : [],
          ),
        );
      }
      notify(
        quantity
          ? "Đã cập nhật số lượng và tổng tiền."
          : "Đã xóa sản phẩm khỏi giỏ hàng.",
      );
    } catch (error) {
      notify(error.message, true);
    } finally {
      busy = false;
      root.setAttribute("aria-busy", "false");
      render();
      const next = Array.from(
        root.querySelectorAll("[data-cart-quantity]"),
      ).find((el) => el.dataset.id === id);
      if (next) next.focus();
    }
  }
  root.addEventListener("click", (event) => {
    const button = event.target.closest("[data-cart-action]");
    if (!button) return;
    const item = read().find((entry) => entry.id === button.dataset.id);
    if (item)
      update(
        item.id,
        button.dataset.cartAction === "remove"
          ? 0
          : item.qty + (button.dataset.cartAction === "plus" ? 1 : -1),
      );
  });
  root.addEventListener("change", (event) => {
    if (!event.target.matches("[data-cart-quantity]")) return;
    const quantity = Number(event.target.value);
    if (!event.target.value || quantity === 0) {
      notify("Số lượng phải lớn hơn 0. Chọn Xóa để bỏ sản phẩm.", true);
      render();
    } else update(event.target.dataset.id, quantity);
  });
  recommendations.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-recommend-slug]");
    if (!button) return;
    const p = catalogue.find(
      (product) => product.slug === button.dataset.recommendSlug,
    );
    if (!p) return;
    button.disabled = true;
    try {
      const added = await window.WonderlabCart.add({
        id: p.slug,
        name: p.name,
        price: p.price,
        img: p.image,
        url: "product-detail.html?sp=" + encodeURIComponent(p.slug),
        qty: 1,
      });
      if (added) notify("Đã thêm sản phẩm và cập nhật tổng tiền.");
    } finally {
      button.disabled = false;
    }
  });
  window.addEventListener("wonderlab:cart", render);
  window.addEventListener("storage", (event) => {
    if (event.key === "wonderlab_cart_v1" || event.key === null) render();
  });
  render();
  if (api.connectionError)
    notify("Không thể kết nối cửa hàng: " + api.connectionError, true);
  if (api.mergeError)
    notify(
      "Chưa nhập được giỏ khách: " +
        api.mergeError +
        " Giỏ khách vẫn được giữ trên thiết bị.",
      true,
    );
  if (api.online) {
    try {
      catalogue = await api.catalogue();
      catalogueLoaded = true;
      if (!api.user) {
        const items = read().map((item) => {
          const p = productFor(item);
          return p
            ? { ...item, name: p.name, price: p.price, img: p.image }
            : item;
        });
        saveGuest(items);
      }
      render();
    } catch (_) {
      notify(
        "Chưa tải được gợi ý mua thêm. Bạn vẫn có thể chỉnh sửa giỏ hàng.",
        true,
      );
    }
  }
})();
