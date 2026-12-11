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
  const countryNames = { VN: "Việt Nam", US: "Hoa Kỳ", GB: "Vương quốc Anh", JP: "Nhật Bản", KR: "Hàn Quốc", SG: "Singapore", TH: "Thái Lan", AU: "Úc", FR: "Pháp", DE: "Đức", CN: "Trung Quốc", CA: "Canada" };
  const personalFields = ["lastName", "firstName", "phone"];
  const addressFields = ["recipientName", "phone", "addressLine", "ward", "province", "countryCode"];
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
      countryCode: "VN",
    });
    addressForm.elements.countryCode.value ||= "VN";
    updateCountryNote();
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
          ui.el("p", [address.addressLine, address.ward, address.province,
            address.countryCode && address.countryCode !== "VN" ? countryNames[address.countryCode] || address.countryCode : ""]
            .filter(Boolean).join(", "), "account-address-line"),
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

  function updateCountryNote() {
    addressForm.querySelector("[data-address-country-note]").hidden = addressForm.elements.countryCode.value === "VN";
  }
  addressForm.elements.countryCode.addEventListener("change", updateCountryNote);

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
    if (editing && (editing.province !== body.province || editing.ward !== body.ward || editing.countryCode !== body.countryCode))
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

  function renderProducts(selector, entries, emptyMessage, wishlist) {
    const list = ui.el("ul", undefined, "account-list");
    const catalogue = window.WONDERLAB_PRODUCTS || {};
    entries.forEach((product) => {
      const slug = product.slug;
      if (typeof slug !== "string" || !/^[a-z0-9-]{1,120}$/.test(slug)) return;
      const name = product.name || catalogue[slug]?.name || slug;
      const row = ui.el("li", undefined, "account-product-row");
      const link = ui.el("a", name, "account-product-link");
      link.href = "product-detail.html?sp=" + encodeURIComponent(slug);
      link.prepend(ui.orderImage(product.image || catalogue[slug]?.images?.[0]));
      row.append(link);
      const favorite = favoriteButton(name, store().isFavorite(slug), () => toggleFavorite(slug, name));
      if (wishlist) {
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
        actions.append(view, addToCart, favorite);
        row.append(actions);
      } else {
        row.classList.add("account-recent-row");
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

  const store = () => api.customer;

  async function toggleFavorite(slug, name) {
    try {
      const wasSaved = store().isFavorite(slug);
      await store().toggleFavorite(slug);
      ui.message((wasSaved ? "Đã bỏ yêu thích: " : "Đã thêm vào danh sách yêu thích: ") + name + ".");
    } catch (error) {
      ui.message(error.message || "Không thể cập nhật sản phẩm yêu thích.", true);
    }
  }

  function renderWishlist() {
    renderProducts("[data-wishlist]", store()?.favorites || [], "Bạn chưa lưu sản phẩm yêu thích.", true);
  }

  function renderRecent() {
    renderProducts("[data-recent-products]", store()?.recent || [], "Bạn chưa xem sản phẩm nào.", false);
  }

  function importBox(selector, count, text, kind, done) {
    const box = document.querySelector(selector);
    if (!count) {
      box.hidden = true;
      box.replaceChildren();
      return;
    }
    const accept = button("Nhập vào tài khoản", async () => {
      accept.disabled = true;
      try {
        const accepted = await store().importLegacy(kind);
        ui.message(done(accepted));
      } catch (error) {
        ui.message(error.message, true);
      } finally {
        accept.disabled = false;
        renderCustomer();
      }
    });
    accept.className = "c-btn c-btn--primary";
    box.replaceChildren(ui.el("p", text.replace("{n}", count)), accept);
    box.hidden = false;
  }

  function renderGifts() {
    const gifts = store()?.gifts || [];
    const selected = store()?.selectedGift();
    const list = ui.el("ul", undefined, "account-list");
    gifts.forEach((gift) => {
      const row = ui.el("li", undefined, "account-gift-row");
      const percent = Number(gift.discountValue);
      row.append(
        ui.el("strong", "Giảm " + percent + (gift.discountType === "PERCENT" ? "%" : "đ")),
        ui.el("code", gift.code),
        ui.el("p", gift.available
          ? "Hạn dùng: " + new Date(gift.endsAt).toLocaleString("vi-VN")
          : "Đã dùng hoặc hết hạn", "account-gift-meta"),
      );
      if (gift.available) {
        const use = button(selected === gift.code ? "Đang áp dụng khi thanh toán" : "Dùng khi thanh toán", () => {
          store().selectGift(gift.code);
          ui.message("Mã sẽ được tự điền ở bước thanh toán.");
          renderGifts();
        });
        use.disabled = selected === gift.code;
        row.append(use);
      } else row.classList.add("is-used");
      list.append(row);
    });
    document.querySelector("[data-gift-list]").replaceChildren(
      gifts.length ? list : ui.el("p", "Bạn chưa có mã quà tặng nào trong tài khoản."),
    );
  }

  function renderDrafts() {
    const drafts = store()?.drafts || [];
    const list = ui.el("ul", undefined, "account-list");
    drafts.forEach((draft) => {
      const row = ui.el("li", undefined, "account-draft-row");
      const link = ui.el("a", draft.name, "account-product-link");
      link.href = "product-detail.html?sp=" + encodeURIComponent(draft.slug);
      const form = ui.el("form", undefined, "account-draft-form");
      form.innerHTML = `
        <label class="commerce-field">Số sao<select name="rating">${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} sao</option>`).join("")}</select></label>
        <label class="commerce-field">Tiêu đề<input name="title" maxlength="200" required></label>
        <label class="commerce-field">Nhận xét<textarea name="comment" maxlength="3000" rows="3" required></textarea></label>
        <div class="commerce-actions"><button class="c-btn c-btn--ghost" type="submit">Lưu bản nháp</button></div>`;
      form.elements.rating.value = String(draft.rating);
      form.elements.title.value = draft.title;
      form.elements.comment.value = draft.comment;
      const body = () => ({
        rating: Number(form.elements.rating.value),
        title: form.elements.title.value.trim(),
        comment: form.elements.comment.value.trim(),
      });
      const changed = () => {
        const b = body();
        return b.rating !== draft.rating || b.title !== draft.title || b.comment !== draft.comment;
      };
      const run = async (action, text) => {
        form.querySelectorAll("button").forEach((item) => { item.disabled = true; });
        try {
          await action();
          ui.message(text);
        } catch (error) {
          ui.message(error.message, true);
        } finally {
          form.querySelectorAll("button").forEach((item) => { item.disabled = false; });
        }
      };
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (form.reportValidity()) run(() => store().saveDraft(draft.id, body()), "Đã lưu bản nháp.");
      });
      const publish = button("Đăng đánh giá", () => {
        if (!form.reportValidity()) return;
        run(async () => {
          if (changed()) await store().saveDraft(draft.id, body());
          await store().publishDraft(draft.id);
        }, "Đã đăng đánh giá.");
      });
      publish.className = "c-btn c-btn--primary";
      publish.disabled = !draft.canPublish;
      form.querySelector(".commerce-actions").append(publish);
      row.append(
        link,
        ui.el("p", draft.canPublish
          ? "Bạn đã nhận sản phẩm này, có thể đăng đánh giá."
          : "Chỉ đăng được sau khi đơn hàng chứa sản phẩm này được giao.", "account-gift-meta"),
        form,
      );
      list.append(row);
    });
    document.querySelector("[data-review-drafts]").replaceChildren(
      drafts.length ? list : ui.el("p", "Không có nhận xét nào chờ đăng."),
    );
  }

  function renderCustomer() {
    if (!activeUser || !store()) return;
    renderWishlist();
    renderRecent();
    renderGifts();
    renderDrafts();
    const legacy = store().legacyInfo();
    importBox("[data-legacy-favorites]", legacy.favorites,
      "Trình duyệt này còn {n} sản phẩm yêu thích từ phiên bản trước (dùng chung cho mọi người trên máy). Nhập vào tài khoản của bạn?",
      "favorites", (accepted) => "Đã nhập " + accepted.favorites.length + " sản phẩm yêu thích.");
    importBox("[data-legacy-reviews]", legacy.reviews,
      "Trình duyệt này còn {n} nhận xét viết khi chưa kết nối cửa hàng. Lưu thành bản nháp trong tài khoản? Bản nháp chỉ được đăng công khai khi bạn đã nhận sản phẩm.",
      "reviews", (accepted) => "Đã lưu " + accepted.reviews.length + " nhận xét thành bản nháp.");
    if (store().error) ui.message(store().error, true);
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
      ["[data-recent-products]", "[data-wishlist]", "[data-gift-list]", "[data-review-drafts]"]
        .forEach((selector) => document.querySelector(selector).replaceChildren());
      ["[data-legacy-favorites]", "[data-legacy-reviews]"]
        .forEach((selector) => { document.querySelector(selector).hidden = true; });
      return;
    }
    addresses.append(ui.el("p", "Đang tải địa chỉ…"));
    loadAddresses(userId);
    renderCustomer();
    showPanel();
  }

  await api.ready;
  syncUser();
  window.addEventListener("wonderlab:session", syncUser);
  window.addEventListener("hashchange", showPanel);
  // Dữ liệu yêu thích, đã xem, quà và bản nháp đến từ DB qua api.customer.
  window.addEventListener("wonderlab:customer", renderCustomer);
  document.querySelector("[data-gift-claim]").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
      await store().claimGift(form.elements.code.value);
      form.reset();
      ui.message("Đã lưu mã quà tặng vào tài khoản.");
    } catch (error) {
      ui.message(error.message, true);
    } finally {
      submit.disabled = false;
    }
  });
})();
