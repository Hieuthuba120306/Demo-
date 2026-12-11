(async function () {
  "use strict";

  const api = window.WonderlabAPI;
  const ui = window.WonderlabUI;
  const personal = document.querySelector("[data-personal-form]");
  const addresses = document.querySelector("[data-address-list]");
  const addressForm = document.querySelector("[data-address-form]");
  const addAddress = document.querySelector("[data-address-add]");
  const addAddressHome = document.querySelector("[data-address-add-home]");
  const orders = document.querySelector("[data-account-orders]");
  const tabs = [...document.querySelectorAll("[data-account-tab]")];
  const panels = [...document.querySelectorAll("[data-account-panel]")];
  const favoriteKey = "wonderlab.favorites.v1";
  const personalFields = ["lastName", "firstName", "phone"];
  const addressFields = ["recipientName", "phone", "addressLine", "ward", "province"];
  let activeUser = null;
  let editing = null;
  let busy = false;
  let orderRequest = 0;

  async function loadOrders() {
    const request = ++orderRequest;
    orders.replaceChildren(ui.el("p", "Đang tải đơn hàng…"));
    try {
      const result = await api.request("/orders?pageSize=5");
      if (request !== orderRequest) return;
      if (!result.data.length) {
        orders.replaceChildren(ui.el("p", "Bạn chưa có đơn hàng."));
        return;
      }
      orders.replaceChildren(...result.data.map((order) => ui.orderCard(order, loadOrders)));
      if (result.meta.total > result.data.length) {
        const more = ui.el("a", "Xem tất cả đơn hàng", "c-btn c-btn--ghost");
        more.href = "orders.html";
        orders.append(more);
      }
    } catch (error) {
      if (request !== orderRequest) return;
      orders.replaceChildren(ui.el("p", error.message), button("Thử lại", loadOrders));
    }
  }

  function showPanel() {
    if (!activeUser) return;
    const hash = location.hash.slice(1);
    const selected = tabs.some((tab) => tab.dataset.accountTab === hash) ? hash : "personal";
    tabs.forEach((tab) => {
      if (tab.dataset.accountTab === selected) tab.setAttribute("aria-current", "page");
      else tab.removeAttribute("aria-current");
    });
    panels.forEach((panel) => {
      panel.hidden = panel.dataset.accountPanel !== selected;
    });
    if (selected === "orders") loadOrders();
  }

  function fill(form, fields, record) {
    fields.forEach((key) => {
      form.elements[key].value = record?.[key] || "";
    });
  }

  function values(form, fields) {
    return Object.fromEntries(fields.map((key) => [key, form.elements[key].value.trim()]));
  }

  function button(text, action) {
    const element = ui.el("button", text, "c-btn c-btn--ghost");
    element.type = "button";
    element.addEventListener("click", action);
    return element;
  }

  function editAddress(record) {
    editing = record;
    fill(addressForm, addressFields, record || {
      recipientName: api.user?.name,
      phone: api.user?.phone,
    });
    addressForm.hidden = false;
    addressForm.elements.recipientName.focus();
  }

  function closeAddress() {
    editing = null;
    addressForm.reset();
    addressForm.hidden = true;
  }

  async function loadAddresses(userId) {
    try {
      const result = await api.request("/addresses");
      if (api.user?.id !== userId) return;
      addAddressHome.append(addAddress);
      const shipping = result.data.filter((address) => address.addressType === "SHIPPING");
      const list = ui.el("ul", undefined, "account-list");
      shipping.forEach((address, index) => {
        const row = ui.el("li");
        const actions = ui.el("div", undefined, "commerce-actions");
        const heading = ui.el("div", undefined, "account-address-heading");
        heading.append(ui.el("strong", address.recipientName));
        if (address.isDefault)
          heading.append(ui.el("span", "Mặc định", "order-status"));
        actions.append(
          button("Sửa", () => {
            if (!busy) editAddress(address);
          }),
          button("Xóa", () => {
            if (!busy && window.confirm("Xóa địa chỉ giao hàng này?"))
              saveAddress("DELETE", address.id);
          }),
        );
        if (index === 0) actions.append(addAddress);
        if (!address.isDefault)
          actions.append(button("Đặt làm mặc định", () => saveAddress("PUT", address.id)));
        row.append(
          heading,
          ui.el("p", address.phone, "account-address-phone"),
          ui.el("p", [address.addressLine, address.ward, address.province].join(", "), "account-address-line"),
          actions,
        );
        list.append(row);
      });
      addresses.replaceChildren(shipping.length ? list : ui.el("p", "Bạn chưa lưu địa chỉ giao hàng."));
    } catch (error) {
      if (api.user?.id !== userId) return;
      addAddressHome.append(addAddress);
      addresses.replaceChildren(
        ui.el("p", error.message),
        button("Tải lại địa chỉ", () => loadAddresses(userId)),
      );
    }
  }

  async function saveAddress(method, id, body) {
    const userId = api.user?.id;
    if (busy || !userId) return;
    busy = true;
    const submit = addressForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const path = id ? "/addresses/" + encodeURIComponent(id) : "/addresses";
      await api.request(method === "PUT" ? path + "/default" : path, method, body);
      if (api.user?.id !== userId) return;
      if (method === "POST" || method === "PATCH" || (method === "DELETE" && editing?.id === id))
        closeAddress();
      ui.message({
        DELETE: "Đã xóa địa chỉ.",
        PUT: "Đã đặt địa chỉ giao hàng mặc định.",
        POST: "Đã lưu địa chỉ giao hàng.",
        PATCH: "Đã lưu địa chỉ giao hàng.",
      }[method]);
      await loadAddresses(userId);
      if (addressForm.hidden) addAddress.focus();
    } catch (error) {
      ui.message(error.message, true);
    } finally {
      busy = false;
      submit.disabled = false;
    }
  }

  addAddress.addEventListener("click", () => {
    if (!busy) editAddress(null);
  });
  document.querySelector("[data-address-cancel]").addEventListener("click", () => {
    if (busy) return;
    closeAddress();
    addAddress.focus();
  });
  addressForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const body = values(addressForm, addressFields);
    if (editing && (editing.province !== body.province || editing.ward !== body.ward))
      body.carrierCodes = {};
    saveAddress(editing ? "PATCH" : "POST", editing?.id, body);
  });
  personal.addEventListener("submit", async (event) => {
    event.preventDefault();
    const userId = api.user?.id;
    if (!userId) return;
    const submit = personal.querySelector("button");
    submit.disabled = true;
    try {
      const result = await api.request("/auth/profile", "PATCH", values(personal, personalFields));
      if (api.user?.id !== userId) return;
      api.user = result.data;
      fill(personal, personalFields, api.user);
      window.dispatchEvent(new Event("wonderlab:session"));
      ui.message("Đã lưu thông tin cá nhân.");
    } catch (error) {
      ui.message(error.message, true);
    } finally {
      submit.disabled = false;
    }
  });

  function savedItems(key) {
    try {
      const items = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(items) ? items.filter((item) => typeof item === "string") : [];
    } catch {
      return [];
    }
  }

  function renderProducts(selector, entries, emptyMessage, remove) {
    const list = ui.el("ul", undefined, "account-list");
    const catalogue = window.WONDERLAB_PRODUCTS || {};
    entries.forEach(({ slug, key }) => {
      if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug)) return;
      const row = ui.el("li", undefined, "account-product-row");
      const link = ui.el("a", catalogue[slug]?.name || slug, "account-product-link");
      link.href = "product-detail.html?sp=" + encodeURIComponent(slug);
      link.prepend(ui.orderImage(catalogue[slug]?.images?.[0]));
      row.append(link);
      if (remove) {
        const actions = ui.el("div", undefined, "commerce-actions");
        const view = ui.el("a", "Xem sản phẩm", "c-btn c-btn--ghost");
        view.href = link.href;
        const addToCart = button("Thêm vào giỏ hàng", async () => {
          addToCart.disabled = true;
          try {
            await api.add(slug, 1);
            ui.message("Đã thêm sản phẩm vào giỏ hàng.");
          } catch (error) {
            ui.message(error.message, true);
          } finally {
            addToCart.disabled = false;
          }
        });
        addToCart.className = "c-btn c-btn--primary";
        const favorite = favoriteButton(link.textContent, true, () => remove(key));
        actions.append(view, addToCart, favorite);
        row.append(actions);
      } else {
        const url = new URL(link.href);
        const favoriteId = url.pathname + url.search;
        row.classList.add("account-recent-row");
        const favorite = favoriteButton(
          link.textContent,
          savedItems(favoriteKey).includes(favoriteId),
          () => {
            try {
              const saved = new Set(savedItems(favoriteKey));
              const wasSaved = saved.delete(favoriteId);
              if (!wasSaved) saved.add(favoriteId);
              localStorage.setItem(favoriteKey, JSON.stringify([...saved]));
              updateFavoriteButton(favorite, link.textContent, !wasSaved);
              renderWishlist();
              ui.message(wasSaved ? "Đã bỏ yêu thích." : "Đã thêm vào danh sách yêu thích.");
            } catch {
              ui.message("Không thể cập nhật sản phẩm yêu thích trên trình duyệt này.", true);
            }
          },
        );
        row.append(favorite);
      }
      list.append(row);
    });
    document.querySelector(selector).replaceChildren(
      list.childElementCount ? list : ui.el("p", emptyMessage),
    );
  }

  function updateFavoriteButton(element, productName, selected) {
    const label = selected ? "Bỏ yêu thích" : "Thêm vào yêu thích";
    element.textContent = selected ? "♥" : "♡";
    element.title = label;
    element.setAttribute("aria-label", label + " " + productName);
    element.setAttribute("aria-pressed", String(selected));
  }

  function favoriteButton(productName, selected, action) {
    const element = button("", action);
    element.className = "wishlist-heart";
    updateFavoriteButton(element, productName, selected);
    return element;
  }

  function renderWishlist() {
    const pathname = new URL("product-detail.html", document.baseURI).pathname;
    const entries = savedItems(favoriteKey).flatMap((key) => {
      try {
        const url = new URL(key, location.origin);
        return url.origin === location.origin && url.pathname === pathname
          ? [{ key, slug: url.searchParams.get("sp") || "robot-stem" }]
          : [];
      } catch {
        return [];
      }
    });
    renderProducts("[data-wishlist]", entries, "Bạn chưa lưu sản phẩm yêu thích.", (key) => {
      try {
        localStorage.setItem(favoriteKey, JSON.stringify(savedItems(favoriteKey).filter((item) => item !== key)));
        renderWishlist();
        renderRecent();
      } catch {
        ui.message("Không thể cập nhật sản phẩm yêu thích trên trình duyệt này.", true);
      }
    });
  }

  function renderRecent() {
    renderProducts(
      "[data-recent-products]",
      savedItems("wonderlab.recent.v1." + activeUser).map((slug) => ({ slug })),
      "Bạn chưa xem sản phẩm nào khi đăng nhập trên trình duyệt này.",
    );
  }

  function syncUser() {
    const user = api.user?.profileComplete ? api.user : null;
    const userId = user?.id || null;
    if (userId === activeUser) return;
    activeUser = userId;
    orderRequest += 1;
    orders.replaceChildren();
    fill(personal, personalFields, user);
    closeAddress();
    addAddressHome.append(addAddress);
    addresses.replaceChildren();
    if (!user) {
      document.querySelector("[data-recent-products]").replaceChildren();
      document.querySelector("[data-wishlist]").replaceChildren();
      return;
    }
    addresses.append(ui.el("p", "Đang tải địa chỉ…"));
    loadAddresses(userId);
    renderRecent();
    renderWishlist();
    showPanel();
  }

  await api.ready;
  syncUser();
  window.addEventListener("wonderlab:session", syncUser);
  window.addEventListener("hashchange", showPanel);
  window.addEventListener("storage", (event) => {
    if (activeUser && event.key === favoriteKey) {
      renderWishlist();
      renderRecent();
    }
  });
})();
