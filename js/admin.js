(async function () {
  "use strict";
  const api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  if (!api.online)
    throw new Error(api.connectionError || "Không kết nối được cửa hàng.");
  if (!ui.requireAdmin()) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const FALLBACK_IMAGE = "assets/img/logo-wonderlab.png";
  const SAFE_IMAGE = /^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/;
  const MAX_IMAGES = 20;
  const MAX_UPLOAD = 5 * 1024 * 1024;

  let cachedProducts = [];
  let cachedCategories = [];
  let cachedVouchers = [];
  let cachedCustomers = [];

  /* ---------- small DOM helpers ---------- */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props || {})) {
      if (value === undefined || value === null || value === false) continue;
      if (key === "class") el.className = value;
      else if (key === "dataset") Object.assign(el.dataset, value);
      else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else if (key in el && typeof value !== "string") el[key] = value;
      else el.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) {
      if (child === undefined || child === null || child === false) continue;
      el.append(child instanceof Node ? child : String(child));
    }
    return el;
  }

  function icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    const use = document.createElementNS(svg.namespaceURI, "use");
    use.setAttribute("href", "#i-" + name);
    svg.append(use);
    return svg;
  }

  /** Button with an icon and a visible text label (the label is its accessible name). */
  function button(label, iconName, variant = "ghost", onClick) {
    const el = h(
      "button",
      { type: "button", class: `c-btn c-btn--${variant} c-btn--sm` },
      iconName ? icon(iconName) : null,
      label,
    );
    if (onClick) el.addEventListener("click", () => run(onClick, el));
    return el;
  }

  function badge(text, tone) {
    return h("span", { class: "admin-badge", dataset: tone ? { tone } : undefined }, text);
  }

  function emptyRow(tbody, colSpan, text) {
    tbody.replaceChildren(
      h("tr", {}, h("td", { colSpan, class: "admin-empty" }, text)),
    );
  }

  function thumb(src) {
    const img = h("img", {
      class: "admin-thumb",
      src: SAFE_IMAGE.test(src || "") ? src : FALLBACK_IMAGE,
      alt: "",
      loading: "lazy",
      decoding: "async",
    });
    img.addEventListener("error", () => { if (!img.src.endsWith(FALLBACK_IMAGE)) img.src = FALLBACK_IMAGE; }, { once: true });
    return img;
  }

  function slugify(text) {
    return String(text || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120);
  }

  function debounce(fn, wait = 300) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  let messageTimer;
  function notify(text, isError) {
    clearTimeout(messageTimer);
    ui.message(text, isError);
    if (!isError)
      messageTimer = setTimeout(() => {
        const box = $("[data-page-message]");
        if (box.textContent === text) box.hidden = true;
      }, 4000);
  }

  /** Runs an async action, disabling the trigger and reporting failures. */
  async function run(fn, trigger) {
    if (trigger) trigger.disabled = true;
    try {
      await fn();
    } catch (error) {
      notify(error.message, true);
    } finally {
      if (trigger && trigger.isConnected) trigger.disabled = false;
    }
  }

  function parseAddress(value) {
    if (!value) return {};
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return {};
    }
  }

  function toLocalInput(value) {
    if (!value) return "";
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  const shortDate = (value) => {
    const d = new Date(value);
    return value && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("vi-VN") : "—";
  };

  /* ---------- dialogs ---------- */
  function openEditor(kind) {
    const dialog = document.getElementById(kind + "-dialog");
    const message = dialog.querySelector("[data-form-message]");
    if (message) message.hidden = true;
    dialog.showModal();
  }

  $$("[data-close-dialog], [data-cancel-dialog]").forEach((el) =>
    el.addEventListener("click", () => el.closest("dialog").close()),
  );

  function editorSubmit(save) {
    return async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const submit = form.querySelector('[type="submit"]');
      const message = form.querySelector("[data-form-message]");
      submit.disabled = true;
      message.hidden = true;
      try {
        await save(form.elements);
      } catch (error) {
        if (form.closest("dialog").open) {
          message.textContent = error.message;
          message.hidden = false;
          message.focus();
        } else notify(error.message, true);
      } finally {
        submit.disabled = false;
      }
    };
  }

  const confirmDialog = $("#confirm-dialog");
  function confirmAction(title, text, okLabel = "Đồng ý", danger = false) {
    $("[data-confirm-title]", confirmDialog).textContent = title;
    $("[data-confirm-text]", confirmDialog).textContent = text;
    const ok = $("[data-confirm-ok]", confirmDialog);
    ok.textContent = okLabel;
    ok.className = "c-btn " + (danger ? "c-btn--danger" : "c-btn--primary");
    confirmDialog.returnValue = "";
    confirmDialog.showModal();
    return new Promise((resolve) =>
      confirmDialog.addEventListener("close", () => resolve(confirmDialog.returnValue === "ok"), { once: true }),
    );
  }

  /* ---------- tabs ---------- */
  const tabs = ["overview", "orders", "products", "categories", "vouchers", "customers", "packaging", "blog"];
  function showTab(name, focusPanel) {
    if (!tabs.includes(name)) name = "overview";
    $$("[data-admin-tabs] button").forEach((b) => {
      const active = b.dataset.tab === name;
      b.classList.toggle("is-active", active);
      if (active) {
        b.setAttribute("aria-current", "page");
        b.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      else b.removeAttribute("aria-current");
    });
    $$("[data-panel]").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === name));
    if (focusPanel) $(`[data-panel="${name}"] h1`).scrollIntoView({ block: "nearest" });
  }
  $("[data-admin-tabs]").addEventListener("click", (e) => {
    const tab = e.target.closest("button[data-tab]");
    if (!tab) return;
    showTab(tab.dataset.tab);
    history.replaceState(null, "", "#" + tab.dataset.tab);
  });
  if (location.hash) showTab(location.hash.slice(1));
  // Links such as admin.html#packaging also work while the admin page is already open.
  window.addEventListener("hashchange", () => showTab(location.hash.slice(1)));

  /* ---------- status vocab ---------- */
  const orderStatus = {
    PENDING_PAYMENT: ["Chờ thanh toán", "warn"],
    CONFIRMED: ["Đã xác nhận", "info"],
    PROCESSING: ["Đang chuẩn bị", "info"],
    SHIPPED: ["Đang giao", "info"],
    DELIVERED: ["Đã giao", "ok"],
    CANCELLED: ["Đã hủy", "danger"],
    EXPIRED: ["Hết hạn", "neutral"],
  };
  const paymentTone = { PAID: "ok", PENDING: "warn", NEEDS_REVIEW: "danger", REFUNDED: "neutral", FAILED: "danger", EXPIRED: "neutral" };
  const orderBadge = (status) => badge(orderStatus[status]?.[0] || status, orderStatus[status]?.[1]);

  /* ================= 1. DASHBOARD ================= */
  function bar(label, value, ratio, tone) {
    const fill = h("div", { class: "admin-bar__fill" });
    fill.style.width = Math.max(3, Math.round(ratio * 100)) + "%";
    return h(
      "div",
      { class: "admin-bar", dataset: tone ? { tone } : undefined },
      h("span", {}, label),
      h("div", { class: "admin-bar__track" }, fill),
      h("strong", {}, value),
    );
  }

  function listItems(box, items, emptyText) {
    box.replaceChildren(
      ...(items.length
        ? items.map(([name, meta]) => h("li", {}, h("span", {}, name), h("span", {}, meta)))
        : [h("li", { class: "admin-empty" }, emptyText)]),
    );
  }

  async function loadDashboard() {
    const d = (await api.request("/admin/dashboard")).data;
    const goto = (tab, setup) => () => {
      setup?.();
      showTab(tab, true);
      history.replaceState(null, "", "#" + tab);
    };
    const stats = [
      ["Doanh thu đã thanh toán", ui.money(d.revenue.total), "money", "ok"],
      ["Tổng đơn hàng", String(d.orders.total), "orders", "info", goto("orders", () => setOrderStatus(""))],
      [
        "Sản phẩm chờ giao",
        `${d.pendingDelivery?.totalItems ?? 0} sp · ${d.pendingDelivery?.totalOrders ?? 0} đơn`,
        "truck",
        "warn",
        goto("orders", () => setOrderStatus("PROCESSING")),
      ],
      ["Khách hàng", String(d.customers.total), "users", "info", goto("customers")],
      [
        "Sản phẩm hết hàng",
        String(d.products.outOfStock || 0),
        "alert",
        d.products.outOfStock ? "danger" : "ok",
        goto("products", () => {
          $("#product-state-filter").value = "out";
          renderProductsTable();
        }),
      ],
    ];
    $("[data-dashboard-stats]").replaceChildren(
      ...stats.map(([label, value, iconName, tone, onClick]) =>
        h(
          onClick ? "button" : "div",
          { class: "admin-stat", type: onClick ? "button" : undefined, dataset: { tone }, onclick: onClick },
          h("span", { class: "admin-stat__icon" }, icon(iconName)),
          h("span", {}, label),
          h("strong", {}, value),
        ),
      ),
    );

    const chart = $("[data-daily-chart]");
    const max = Math.max(1, ...d.dailyRevenue.map((r) => Number(r.revenue)));
    chart.replaceChildren(
      ...(d.dailyRevenue.length
        ? d.dailyRevenue.map((r) =>
            bar(r.day.slice(8, 10) + "/" + r.day.slice(5, 7), ui.money(r.revenue), Number(r.revenue) / max),
          )
        : [h("p", { class: "admin-empty" }, "Chưa có giao dịch đã thanh toán trong 7 ngày.")]),
    );

    const statusBox = $("[data-status-chart]");
    const maxCount = Math.max(1, ...d.orderStatuses.map((s) => Number(s.count)));
    statusBox.replaceChildren(
      ...(d.orderStatuses.length
        ? d.orderStatuses.map((s) =>
            bar(orderStatus[s.status]?.[0] || s.status, `${s.count} đơn`, Number(s.count) / maxCount, orderStatus[s.status]?.[1]),
          )
        : [h("p", { class: "admin-empty" }, "Chưa có đơn hàng nào.")]),
    );

    listItems(
      $("[data-pending-products]"),
      (d.pendingProducts || []).map((p) => [p.productName, `${p.quantity} sp · ${p.orderCount} đơn`]),
      "Không có sản phẩm nào đang chờ giao.",
    );
    listItems(
      $("[data-top-products]"),
      d.topProducts.map((p) => [p.productName, `${p.quantity} sp · ${ui.money(p.gross)}`]),
      "Chưa có sản phẩm bán chạy.",
    );

    const hour = new Date().getHours();
    const hello = hour < 11 ? "Chào buổi sáng" : hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";
    $("[data-greeting]").textContent = `${hello}${api.user?.name ? ", " + api.user.name : ""}! Đây là tình hình kinh doanh hôm nay, ${new Date().toLocaleDateString("vi-VN")}.`;
  }

  $("[data-refresh-dashboard]").addEventListener("click", (e) =>
    run(async () => {
      await loadDashboard();
      notify("Đã cập nhật số liệu.");
    }, e.currentTarget),
  );

  /* ================= 2. ĐƠN HÀNG ================= */
  let orderStatusFilter = "";
  function setOrderStatus(status) {
    orderStatusFilter = status;
    $$("[data-order-status-chips] button").forEach((b) => {
      const active = b.dataset.status === status;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-pressed", String(active));
    });
    return loadOrders().catch((err) => notify(err.message, true));
  }

  async function refreshAfterOrderChange() {
    await Promise.all([loadOrders(), loadDashboard()]);
  }

  async function changeOrderStatus(order, status) {
    if (status === "CANCELLED") {
      const yes = await confirmAction(
        `Hủy đơn ${order.orderCode}?`,
        "Đơn sẽ chuyển sang Đã hủy và tồn kho được hoàn lại. Không thể hoàn tác.",
        "Hủy đơn",
        true,
      );
      if (!yes) return false;
    }
    await api.request(`/admin/orders/${order.id}/status`, "PATCH", { status });
    notify(`Đơn ${order.orderCode}: ${orderStatus[status]?.[0] || status}.`);
    await refreshAfterOrderChange();
    return true;
  }

  /** The buttons that move an order to its next step. */
  function orderActions(order, afterChange) {
    const done = async (changed) => {
      if (changed !== false && afterChange) await afterChange();
    };
    const list = [];
    if (order.status === "PENDING_PAYMENT")
      list.push(button("Xác nhận", "check", "primary", async () => done(await changeOrderStatus(order, "CONFIRMED"))));
    if (order.status === "CONFIRMED")
      list.push(button("Chuẩn bị", "box", "primary", async () => done(await changeOrderStatus(order, "PROCESSING"))));
    if (["CONFIRMED", "PROCESSING"].includes(order.status))
      list.push(
        button("Tạo GHN", "truck", order.status === "PROCESSING" ? "primary" : "ghost", async () => {
          await api.request(`/admin/orders/${order.id}/shipment`, "POST", { carrier: "GHN" });
          notify(`Đã gửi yêu cầu tạo vận đơn GHN cho ${order.orderCode}.`);
          await refreshAfterOrderChange();
          await done();
        }),
      );
    if (order.status === "SHIPPED")
      list.push(button("Đã giao", "check", "primary", async () => done(await changeOrderStatus(order, "DELIVERED"))));
    if (["PENDING_PAYMENT", "CONFIRMED", "PROCESSING"].includes(order.status))
      list.push(button("Hủy đơn", "close", "danger", async () => done(await changeOrderStatus(order, "CANCELLED"))));
    return list;
  }

  async function loadOrders() {
    const q = $("#order-search").value.trim();
    const params = new URLSearchParams({ page: "1", pageSize: "100" });
    if (q) params.set("q", q);
    if (orderStatusFilter) params.set("status", orderStatusFilter);
    const rows = (await api.request("/admin/orders?" + params)).data;
    const tbody = $("[data-admin-orders]");
    if (!rows.length) return emptyRow(tbody, 7, "Không có đơn hàng phù hợp.");
    tbody.replaceChildren(
      ...rows.map((o) => {
        const addr = parseAddress(o.shippingAddress);
        return h(
          "tr",
          {},
          h("td", {}, h("button", { type: "button", class: "admin-link admin-code", onclick: () => run(() => inspectOrder(o.id)) }, o.orderCode)),
          h(
            "td",
            {},
            h("div", { class: "admin-cell-main" }, h("div", {}, h("strong", {}, addr.recipientName || "—"), h("span", { class: "admin-sub" }, addr.phone || ""))),
          ),
          h("td", {}, orderBadge(o.status)),
          h(
            "td",
            {},
            h("span", { class: "admin-sub" }, o.paymentGateway === "COD" ? "COD " : "QR "),
            o.paymentStatus ? badge(ui.status(o.paymentStatus), paymentTone[o.paymentStatus]) : null,
          ),
          h("td", { class: "is-num" }, h("strong", {}, ui.money(o.total))),
          h("td", {}, h("div", { class: "admin-cell-main" }, h("div", {}, h("span", {}, shortDate(o.createdAt)), h("span", { class: "admin-sub" }, new Date(o.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }))))),
          h(
            "td",
            {},
            h("div", { class: "admin-actions" }, button("Chi tiết", "info", "ghost", () => inspectOrder(o.id)), ...orderActions(o)),
          ),
        );
      }),
    );
  }

  async function inspectOrder(id) {
    const o = (await api.request("/admin/orders/" + id)).data;
    const box = $("[data-admin-order-detail]");
    const addr = parseAddress(o.shippingAddress);
    $("[data-order-title]").textContent = `Đơn ${o.orderCode}`;
    const refresh = () => inspectOrder(id);

    const shipment = o.shipment
      ? h(
          "section",
          {},
          h("h3", {}, "Vận chuyển"),
          h("p", {}, `${ui.carrier(o.shipment.carrier)}`),
          h("p", {}, "Mã vận đơn: ", h("strong", { class: "admin-code" }, o.shipment.trackingNumber || "Đang tạo")),
          h("p", {}, badge(ui.status(o.shipment.status), o.shipment.status === "FAILED" ? "danger" : "info")),
          button("Đồng bộ trạng thái GHN", "refresh", "ghost", async () => {
            await api.request(`/admin/orders/${o.id}/shipment/sync`, "POST", {});
            notify("Đã đồng bộ vận đơn.");
            await Promise.all([refresh(), loadOrders()]);
          }),
        )
      : h("section", {}, h("h3", {}, "Vận chuyển"), h("p", { class: "admin-sub" }, "Chưa tạo vận đơn."));

    const itemsTable = h(
      "div",
      { class: "admin-table-wrap" },
      h(
        "table",
        { class: "admin-table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Sản phẩm"), h("th", { class: "is-num" }, "SL"), h("th", { class: "is-num" }, "Thành tiền"))),
        h(
          "tbody",
          {},
          o.items.map((item) =>
            h(
              "tr",
              {},
              h("td", {}, item.productName),
              h("td", { class: "is-num" }, String(item.quantity)),
              h("td", { class: "is-num" }, ui.money(item.lineTotal)),
            ),
          ),
        ),
      ),
    );

    const totalRow = (label, value) => h("div", {}, h("dt", {}, label), h("dd", {}, value));
    const actions = orderActions(o, refresh);

    box.replaceChildren(
      h("div", { class: "admin-toolbar" }, orderBadge(o.status), h("span", { class: "admin-sub" }, "Đặt lúc " + ui.date(o.createdAt))),
      h(
        "div",
        { class: "admin-detail-grid" },
        h(
          "section",
          {},
          h("h3", {}, "Người nhận"),
          h("p", {}, h("strong", {}, addr.recipientName || "—")),
          h("p", {}, addr.phone || ""),
          h("p", { class: "admin-sub" }, [addr.addressLine, addr.ward, addr.district, addr.province].filter(Boolean).join(", ")),
        ),
        h(
          "section",
          {},
          h("h3", {}, "Thanh toán"),
          o.payment
            ? [h("p", {}, o.payment.method), h("p", {}, badge(ui.status(o.payment.status), paymentTone[o.payment.status]))]
            : h("p", { class: "admin-sub" }, "—"),
        ),
        shipment,
      ),
      itemsTable,
      h(
        "dl",
        { class: "admin-totals" },
        totalRow("Tạm tính", ui.money(o.subtotal)),
        totalRow("Giảm giá" + (o.voucherCode ? ` (${o.voucherCode})` : ""), "−" + ui.money(o.discountAmount || 0)),
        totalRow("Phí vận chuyển", ui.money(o.shippingFee || 0)),
        totalRow("Tổng cộng", ui.money(o.total)),
      ),
      ...(actions.length ? [h("div", { class: "admin-toolbar" }, h("span", { class: "admin-sub" }, "Bước tiếp theo:"), ...actions)] : []),
    );
    const dialog = $("#order-dialog");
    if (!dialog.open) dialog.showModal();
  }

  $("[data-order-status-chips]").addEventListener("click", (e) => {
    const chip = e.target.closest("button[data-status]");
    if (chip) setOrderStatus(chip.dataset.status);
  });
  $("#order-search").addEventListener(
    "input",
    debounce(() => loadOrders().catch((err) => notify(err.message, true))),
  );

  /* ================= 3. SẢN PHẨM ================= */
  const productGroup = (p) => p.group || p.details?.group || "";

  function renderProductsTable() {
    const category = $("#product-category-filter").value;
    const group = $("#product-group-filter").value;
    const state = $("#product-state-filter").value;
    const rows = cachedProducts.filter(
      (p) =>
        (!category || p.categoryId === category) &&
        (!group || productGroup(p) === group) &&
        (!state ||
          (state === "active" && p.isActive) ||
          (state === "hidden" && !p.isActive) ||
          (state === "low" && p.stock > 0 && p.stock <= 5) ||
          (state === "out" && p.stock === 0)),
    );

    const active = cachedProducts.filter((p) => p.isActive).length;
    const out = cachedProducts.filter((p) => p.stock === 0).length;
    $("[data-product-summary]").textContent =
      `${cachedProducts.length} sản phẩm · ${active} đang bán · ${out} hết hàng` +
      (rows.length !== cachedProducts.length ? ` · đang hiển thị ${rows.length}` : "");

    const tbody = $("[data-admin-products]");
    if (!rows.length) return emptyRow(tbody, 6, "Không có sản phẩm phù hợp với bộ lọc.");
    tbody.replaceChildren(
      ...rows.map((p) => {
        const onSale = p.originalPrice && p.originalPrice > p.price;
        const stockCell = p.stock === 0
          ? badge("Hết hàng", "danger")
          : p.stock <= 5
            ? badge(`Còn ${p.stock}`, "warn")
            : String(p.stock);
        const groupName = productGroup(p);
        return h(
          "tr",
          {},
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-cell-main" },
              thumb(p.images?.[0]),
              h("div", {}, h("strong", { title: p.name }, p.name), h("span", { class: "admin-sub" }, "/" + p.slug)),
            ),
          ),
          h("td", {}, h("div", { class: "admin-cell-main" }, h("div", {}, h("span", {}, p.category || "—"), groupName ? h("span", { class: "admin-sub" }, groupName) : null))),
          h(
            "td",
            { class: "is-num" },
            h("strong", {}, ui.money(p.price)),
            onSale ? h("span", { class: "admin-price-old" }, ui.money(p.originalPrice)) : null,
          ),
          h("td", { class: "is-num" }, stockCell),
          h("td", {}, p.isActive ? badge("Đang bán", "ok") : badge("Đã ẩn")),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-actions" },
              button("Sửa", "edit", "ghost", () => fillProductForm(p)),
              button(p.isActive ? "Ẩn" : "Hiện", p.isActive ? "eye-off" : "eye", "ghost", async () => {
                await api.request("/admin/products/" + p.id, "PATCH", { isActive: !p.isActive });
                notify(`${p.isActive ? "Đã ẩn" : "Đã hiện"} “${p.name}”.`);
                await loadCatalogue();
              }),
              button("Xóa", "trash", "danger", () => deleteProduct(p)),
            ),
          ),
        );
      }),
    );
  }

  async function fetchAllProducts(q) {
    const all = [];
    for (let page = 1; page <= 50; page++) {
      const params = new URLSearchParams({ page: String(page), pageSize: "100" });
      if (q) params.set("q", q);
      const result = await api.request("/admin/products?" + params);
      all.push(...result.data);
      if (result.data.length < 100 || all.length >= (result.meta?.total ?? 0)) break;
    }
    return all;
  }

  function fillSelect(select, firstLabel, options) {
    const current = select.value;
    select.replaceChildren(
      ...(firstLabel === null ? [] : [new Option(firstLabel, "")]),
      ...options.map(([value, label]) => new Option(label, value)),
    );
    if (options.some(([value]) => value === current)) select.value = current;
  }

  async function loadCatalogue() {
    const q = $("#product-search").value.trim();
    const [categories, products] = await Promise.all([
      api.request("/admin/categories"),
      fetchAllProducts(q),
    ]);
    cachedCategories = categories.data;
    cachedProducts = products;

    const categoryOptions = cachedCategories.map((c) => [c.id, c.isActive ? c.name : c.name + " (đã ẩn)"]);
    fillSelect($("#p-category"), null, categoryOptions);
    fillSelect($("#product-category-filter"), "Tất cả danh mục", categoryOptions);

    const groups = [...new Set(cachedProducts.map(productGroup).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
    fillSelect($("#product-group-filter"), "Tất cả nhóm", groups.map((g) => [g, g]));
    // The group filter only means something once at least one product has a group.
    $("#product-group-filter").closest("label").hidden = !groups.length;
    $("#product-group-list").replaceChildren(...groups.map((g) => new Option(g)));

    renderProductsTable();
    renderCategories();
    window.dispatchEvent(new Event("admin:catalogue-changed"));
  }

  $("#product-search").addEventListener("input", debounce(() => loadCatalogue().catch((err) => notify(err.message, true))));
  ["#product-category-filter", "#product-group-filter", "#product-state-filter"].forEach((s) =>
    $(s).addEventListener("change", renderProductsTable),
  );

  /* ---- product editor ---- */
  const productForm = $("[data-product-form]");
  let productImages = [];
  let originalImages = "[]";
  let productSlugTouched = false;

  function renderGallery() {
    const box = $("[data-product-gallery]");
    if (!productImages.length) {
      box.replaceChildren(
        h(
          "button",
          { type: "button", class: "admin-gallery__empty", onclick: pickProductImages },
          icon("image"),
          h("span", {}, "Chưa có ảnh. Bấm để chọn hoặc tải ảnh lên."),
        ),
      );
      return;
    }
    box.replaceChildren(
      ...productImages.map((src, index) => {
        const name = src.split("/").pop();
        const tools = h("div", { class: "admin-gallery__tools" });
        if (index > 0)
          tools.append(
            h(
              "button",
              {
                type: "button",
                title: "Đặt làm ảnh chính",
                "aria-label": `Đặt ${name} làm ảnh chính`,
                onclick: () => {
                  productImages.splice(index, 1);
                  productImages.unshift(src);
                  renderGallery();
                },
              },
              icon("star"),
            ),
          );
        tools.append(
          h(
            "button",
            {
              type: "button",
              title: "Bỏ ảnh này",
              "aria-label": `Bỏ ảnh ${name}`,
              dataset: { remove: "" },
              onclick: () => {
                productImages.splice(index, 1);
                renderGallery();
              },
            },
            icon("trash"),
          ),
        );
        return h(
          "figure",
          { class: "admin-gallery__item", title: src },
          h("img", { src, alt: index === 0 ? "Ảnh chính" : `Ảnh ${index + 1}`, loading: "lazy" }),
          index === 0 ? h("span", { class: "admin-gallery__badge" }, "Ảnh chính") : null,
          tools,
        );
      }),
    );
  }

  async function pickProductImages() {
    const picked = await openMediaPicker({ inUse: productImages, limit: MAX_IMAGES - productImages.length });
    if (!picked?.length) return;
    for (const src of picked) if (!productImages.includes(src)) productImages.push(src);
    productImages = productImages.slice(0, MAX_IMAGES);
    renderGallery();
  }
  $("[data-pick-images]").addEventListener("click", () => run(pickProductImages));

  function updatePriceHint() {
    const f = productForm.elements;
    const price = Number(f.price.value), original = Number(f.originalPrice.value);
    const hint = $("[data-price-hint]");
    if (price && original && original > price) {
      const pct = Math.round((1 - price / original) * 100);
      hint.textContent = `Đang giảm ${pct}% — khách tiết kiệm ${ui.money(original - price)}.`;
    } else if (price && original && original <= price) {
      hint.textContent = "Giá gốc phải lớn hơn giá bán thì mới hiển thị là đang giảm giá.";
    } else hint.textContent = price ? `Giá hiển thị: ${ui.money(price)}` : "";
  }

  function updateDimensionSummary() {
    const f = productForm.elements;
    $("[data-dimension-summary]").textContent =
      `— ${f.weight.value || "?"} g · ${f.namedItem("length").value || "?"}×${f.width.value || "?"}×${f.height.value || "?"} cm`;
  }

  productForm.addEventListener("input", (e) => {
    const f = productForm.elements;
    if (e.target === f.name && !productSlugTouched) f.slug.value = slugify(f.name.value);
    if (e.target === f.slug) productSlugTouched = true;
    if (e.target === f.price || e.target === f.originalPrice) updatePriceHint();
    if (["weight", "length", "width", "height"].includes(e.target.name)) updateDimensionSummary();
  });

  /** Permanently deletes a product after confirmation; the server refuses products that have orders or reviews. */
  async function deleteProduct(p) {
    const yes = await confirmAction(
      `Xóa vĩnh viễn “${p.name}”?`,
      "Sản phẩm, ảnh gắn kèm và sản phẩm này trong giỏ hàng của khách sẽ bị xóa. Không thể hoàn tác. Sản phẩm đã có đơn hàng thì chỉ có thể Ẩn.",
      "Xóa sản phẩm",
      true,
    );
    if (!yes) return false;
    await api.request("/admin/products/" + p.id, "DELETE");
    notify(`Đã xóa sản phẩm “${p.name}”.`);
    await Promise.all([loadCatalogue(), loadDashboard()]);
    return true;
  }

  let editingProduct = null;
  $("[data-delete-product]").addEventListener("click", async (e) => {
    const trigger = e.currentTarget;
    const message = $("[data-form-message]", productForm);
    trigger.disabled = true;
    message.hidden = true;
    try {
      if (editingProduct && (await deleteProduct(editingProduct))) $("#product-dialog").close();
    } catch (error) {
      message.textContent = error.message;
      message.hidden = false;
      message.focus();
    } finally {
      trigger.disabled = false;
    }
  });

  function resetProductForm() {
    editingProduct = null;
    // A new product starts with empty, required measurements, so keep them in view.
    $("[data-dimension-details]").open = true;
    $("[data-delete-product]").hidden = true;
    productForm.reset();
    productForm.elements.id.value = "";
    productImages = [];
    originalImages = "[]";
    productSlugTouched = false;
    $("[data-product-form-title]").textContent = "Thêm sản phẩm";
    renderGallery();
    updatePriceHint();
    updateDimensionSummary();
  }

  function fillProductForm(p) {
    resetProductForm();
    editingProduct = p;
    $("[data-delete-product]").hidden = false;
    const f = productForm.elements;
    $("[data-product-form-title]").textContent = "Sửa sản phẩm: " + p.name;
    f.id.value = p.id;
    f.name.value = p.name;
    f.slug.value = p.slug;
    productSlugTouched = true;
    f.categoryId.value = p.categoryId;
    f.group.value = productGroup(p);
    f.price.value = p.price;
    f.originalPrice.value = p.originalPrice || "";
    f.stock.value = p.stock;
    // Leave missing measurements empty instead of inventing them: shipping quotes depend on real numbers.
    f.weight.value = p.weight ?? "";
    f.namedItem("length").value = p.length ?? "";
    f.width.value = p.width ?? "";
    f.height.value = p.height ?? "";
    $("[data-dimension-details]").open = !(p.weight && p.length && p.width && p.height);
    f.summary.value = p.summary || "";
    f.isActive.checked = p.isActive !== false;
    productImages = [...(p.images || [])];
    originalImages = JSON.stringify(productImages);
    renderGallery();
    updatePriceHint();
    updateDimensionSummary();
    openEditor("product");
  }

  // The packaging panel asks to edit a product by slug.
  window.addEventListener("admin:edit-product", (e) => {
    const product = cachedProducts.find((p) => p.slug === e.detail);
    if (product) {
      fillProductForm(product);
      $("#p-weight").focus();
    } else notify("Không tìm thấy sản phẩm trong danh sách. Hãy tải lại trang.", true);
  });

  // Browsers cannot focus an invalid field hidden in a closed <details>: open it first.
  productForm.addEventListener(
    "invalid",
    (e) => {
      const details = e.target.closest("details");
      if (details) details.open = true;
    },
    true,
  );

  $("[data-create-product]").addEventListener("click", () => {
    resetProductForm();
    openEditor("product");
  });

  productForm.addEventListener(
    "submit",
    editorSubmit(async (f) => {
      const id = f.id.value;
      const body = {
        name: f.name.value.trim(),
        slug: f.slug.value.trim(),
        categoryId: f.categoryId.value,
        group: f.group.value.trim() || null,
        price: Number(f.price.value),
        originalPrice: f.originalPrice.value ? Number(f.originalPrice.value) : null,
        stock: Number(f.stock.value),
        weight: Number(f.weight.value),
        length: Number(f.namedItem("length").value),
        width: Number(f.width.value),
        height: Number(f.height.value),
        summary: f.summary.value.trim(),
        isActive: f.isActive.checked,
      };
      // Only send the gallery when it changed, so untouched legacy paths are kept as they are.
      if (!id || JSON.stringify(productImages) !== originalImages) body.images = productImages;
      if (id) await api.request("/admin/products/" + id, "PATCH", body);
      else await api.request("/admin/products", "POST", body);
      $("#product-dialog").close();
      notify(`Đã lưu sản phẩm “${body.name}”.`);
      await Promise.all([loadCatalogue(), loadDashboard()]);
    }),
  );

  /* ---------- media picker ---------- */
  const mediaDialog = $("#media-dialog");
  const mediaGrid = $("[data-media-grid]");
  const mediaStatus = $("[data-media-status]");
  const mediaConfirm = $("[data-media-confirm]");
  let mediaItems = null;
  let mediaSelection = [];
  let mediaInUse = new Set();
  let mediaLimit = MAX_IMAGES;
  let mediaResolve = null;

  async function loadMedia() {
    mediaStatus.textContent = "Đang tải thư viện ảnh…";
    mediaItems = (await api.request("/admin/media")).data;
    const folders = [...new Set(mediaItems.map((i) => i.folder))].sort();
    fillSelect($("[data-media-folder]"), "Tất cả thư mục", folders.map((f) => [f, f]));
    mediaStatus.textContent = "";
  }

  function updateMediaFooter() {
    const n = mediaSelection.length;
    $("[data-media-count]").textContent = n
      ? `Đã chọn ${n} ảnh${mediaLimit < MAX_IMAGES ? ` (còn chỗ cho ${mediaLimit})` : ""}`
      : "Chưa chọn ảnh nào — bấm vào ảnh để chọn";
    mediaConfirm.disabled = !n;
  }

  function toggleMedia(path, tile) {
    const at = mediaSelection.indexOf(path);
    if (at >= 0) mediaSelection.splice(at, 1);
    else if (mediaLimit === 1 && mediaSelection.length) {
      // Thư viện ảnh chỉ cho chọn 1 ảnh (ảnh bìa blog): bấm ảnh khác thì thay ảnh đang chọn,
      // thay vì báo "đã đủ số ảnh" như khi chọn ảnh sản phẩm.
      mediaSelection = [path];
      renderMedia();
      updateMediaFooter();
      return;
    } else if (mediaSelection.length >= mediaLimit) {
      mediaStatus.textContent = `Mỗi sản phẩm có tối đa ${MAX_IMAGES} ảnh.`;
      return;
    } else mediaSelection.push(path);
    tile?.setAttribute("aria-selected", String(at < 0));
    updateMediaFooter();
  }

  function renderMedia() {
    const q = $("[data-media-search]").value.trim().toLowerCase();
    const folder = $("[data-media-folder]").value;
    const rows = (mediaItems || []).filter(
      (i) => (!folder || i.folder === folder) && (!q || i.path.toLowerCase().includes(q)),
    );
    if (!rows.length) {
      mediaGrid.replaceChildren(h("p", { class: "admin-empty" }, mediaItems?.length ? "Không có ảnh khớp tìm kiếm." : "Thư viện chưa có ảnh. Hãy tải ảnh lên."));
      return;
    }
    mediaGrid.replaceChildren(
      ...rows.map((item) => {
        const tile = h(
          "button",
          {
            type: "button",
            class: "admin-media__item",
            role: "option",
            title: item.path,
            "aria-selected": String(mediaSelection.includes(item.path)),
            dataset: { inUse: String(mediaInUse.has(item.path)), path: item.path },
          },
          h("img", { src: item.path, alt: "", loading: "lazy", decoding: "async" }),
          h("span", {}, item.name),
          h("span", { class: "admin-media__check" }, icon("check")),
        );
        tile.addEventListener("click", () => toggleMedia(item.path, tile));
        tile.addEventListener("dblclick", () => {
          if (!mediaSelection.includes(item.path)) toggleMedia(item.path, tile);
          finishMedia(true);
        });
        return tile;
      }),
    );
  }

  function finishMedia(accept) {
    const resolve = mediaResolve;
    mediaResolve = null;
    const picked = accept ? [...mediaSelection] : null;
    if (mediaDialog.open) mediaDialog.close();
    resolve?.(picked);
  }

  /** Opens the image library; resolves with the chosen image paths, or null. */
  async function openMediaPicker({ inUse = [], limit = MAX_IMAGES } = {}) {
    if (limit <= 0) {
      notify(`Sản phẩm đã có đủ ${MAX_IMAGES} ảnh. Hãy bỏ bớt ảnh trước khi thêm.`, true);
      return null;
    }
    mediaSelection = [];
    mediaInUse = new Set(inUse);
    mediaLimit = limit;
    mediaStatus.textContent = "";
    $("[data-media-search]").value = "";
    updateMediaFooter();
    mediaDialog.showModal();
    const result = new Promise((resolve) => (mediaResolve = resolve));
    try {
      if (!mediaItems) await loadMedia();
    } catch (error) {
      mediaStatus.textContent = error.message;
    }
    renderMedia();
    $("[data-media-search]").focus();
    return result;
  }

  mediaDialog.addEventListener("close", () => finishMedia(false));
  mediaConfirm.addEventListener("click", () => finishMedia(true));
  $("[data-media-search]").addEventListener("input", debounce(renderMedia, 150));
  $("[data-media-folder]").addEventListener("change", renderMedia);

  async function uploadFiles(files) {
    const list = [...files].filter((f) => f && f.size !== undefined);
    if (!list.length) return;
    const uploaded = [];
    const problems = [];
    for (const [index, file] of list.entries()) {
      if (!/^image\/(png|jpe?g|webp|gif)$/.test(file.type)) {
        problems.push(`${file.name}: chỉ nhận PNG, JPG, WEBP, GIF`);
        continue;
      }
      if (file.size > MAX_UPLOAD) {
        problems.push(`${file.name}: lớn hơn 5 MB`);
        continue;
      }
      mediaStatus.textContent = `Đang tải lên ${index + 1}/${list.length}: ${file.name}…`;
      try {
        const response = await fetch("/api/v1/admin/media", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": file.type,
            "X-File-Name": encodeURIComponent(file.name),
            ...(api.csrfToken ? { "X-CSRF-Token": api.csrfToken } : {}),
          },
          body: file,
        });
        const result = await response.json().catch(() => null);
        if (!response.ok) throw new Error(result?.error?.message || "Không tải được ảnh.");
        uploaded.push(result.data);
      } catch (error) {
        problems.push(`${file.name}: ${error.message}`);
      }
    }
    if (uploaded.length) {
      mediaItems = [...uploaded, ...(mediaItems || [])];
      $("[data-media-search]").value = "";
      $("[data-media-folder]").value = "";
      for (const item of uploaded)
        if (mediaSelection.length < mediaLimit && !mediaSelection.includes(item.path)) mediaSelection.push(item.path);
      const folders = [...new Set(mediaItems.map((i) => i.folder))].sort();
      fillSelect($("[data-media-folder]"), "Tất cả thư mục", folders.map((f) => [f, f]));
      renderMedia();
      updateMediaFooter();
    }
    mediaStatus.textContent = [
      uploaded.length ? `Đã tải lên ${uploaded.length} ảnh và chọn sẵn.` : "",
      problems.length ? "Lỗi: " + problems.join("; ") : "",
    ].filter(Boolean).join(" ");
  }

  $("[data-media-file]").addEventListener("change", async (e) => {
    await uploadFiles(e.target.files);
    e.target.value = "";
  });
  let dragDepth = 0;
  mediaDialog.addEventListener("dragenter", (e) => {
    if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
    e.preventDefault();
    dragDepth++;
    mediaDialog.classList.add("is-dragging");
  });
  mediaDialog.addEventListener("dragover", (e) => e.preventDefault());
  mediaDialog.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) mediaDialog.classList.remove("is-dragging");
  });
  mediaDialog.addEventListener("drop", (e) => {
    e.preventDefault();
    dragDepth = 0;
    mediaDialog.classList.remove("is-dragging");
    run(() => uploadFiles(e.dataTransfer.files));
  });
  // Paste a screenshot straight into the library.
  mediaDialog.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) run(() => uploadFiles(files));
  });

  /* ================= 4. DANH MỤC ================= */
  const categoryForm = $("[data-category-form]");
  let categorySlugTouched = false;

  function renderCategories() {
    const counts = new Map();
    cachedProducts.forEach((p) => counts.set(p.categoryId, (counts.get(p.categoryId) || 0) + 1));
    const tbody = $("[data-admin-categories]");
    if (!cachedCategories.length) return emptyRow(tbody, 5, "Chưa có danh mục nào.");
    tbody.replaceChildren(
      ...cachedCategories.map((c) =>
        h(
          "tr",
          {},
          h("td", {}, h("strong", {}, c.name)),
          h("td", { class: "admin-sub" }, "/" + c.slug),
          h("td", { class: "is-num" }, String(counts.get(c.id) || 0)),
          h("td", {}, c.isActive ? badge("Hiển thị", "ok") : badge("Đã ẩn")),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-actions" },
              button("Sửa", "edit", "ghost", () => {
                resetCategoryForm();
                $("[data-category-form-title]").textContent = "Sửa danh mục: " + c.name;
                categoryForm.elements.id.value = c.id;
                categoryForm.elements.name.value = c.name;
                categoryForm.elements.slug.value = c.slug;
                categorySlugTouched = true;
                openEditor("category");
              }),
              button(c.isActive ? "Ẩn" : "Hiện", c.isActive ? "eye-off" : "eye", "ghost", async () => {
                if (c.isActive && counts.get(c.id)) {
                  const yes = await confirmAction(
                    `Ẩn danh mục “${c.name}”?`,
                    `${counts.get(c.id)} sản phẩm trong danh mục này sẽ không còn hiển thị với khách.`,
                    "Ẩn danh mục",
                  );
                  if (!yes) return;
                }
                await api.request("/admin/categories/" + c.id, "PATCH", { isActive: !c.isActive });
                notify(`${c.isActive ? "Đã ẩn" : "Đã hiện"} danh mục “${c.name}”.`);
                await loadCatalogue();
              }),
            ),
          ),
        ),
      ),
    );
  }

  function resetCategoryForm() {
    categoryForm.reset();
    categoryForm.elements.id.value = "";
    categorySlugTouched = false;
    $("[data-category-form-title]").textContent = "Thêm danh mục";
  }
  categoryForm.addEventListener("input", (e) => {
    const f = categoryForm.elements;
    if (e.target === f.name && !categorySlugTouched) f.slug.value = slugify(f.name.value);
    if (e.target === f.slug) categorySlugTouched = true;
  });
  $("[data-create-category]").addEventListener("click", () => {
    resetCategoryForm();
    openEditor("category");
  });
  categoryForm.addEventListener(
    "submit",
    editorSubmit(async (f) => {
      const id = f.id.value;
      const body = { name: f.name.value.trim(), slug: f.slug.value.trim() };
      if (id) await api.request("/admin/categories/" + id, "PATCH", body);
      else await api.request("/admin/categories", "POST", body);
      $("#category-dialog").close();
      notify(`Đã lưu danh mục “${body.name}”.`);
      await loadCatalogue();
    }),
  );

  /* ================= 5. VOUCHER ================= */
  const voucherForm = $("[data-voucher-form]");

  function voucherState(v) {
    const now = Date.now();
    if (!v.isActive) return ["Đã tắt", "neutral"];
    if (new Date(v.startsAt).getTime() > now) return ["Sắp diễn ra", "info"];
    if (new Date(v.endsAt).getTime() < now) return ["Hết hạn", "danger"];
    if (v.usageLimit && (v.usedCount ?? 0) >= v.usageLimit) return ["Hết lượt", "warn"];
    return ["Đang chạy", "ok"];
  }

  function discountText(type, value, max) {
    return type === "PERCENT"
      ? `${value}%` + (max ? ` (tối đa ${ui.money(max)})` : "")
      : ui.money(value);
  }

  async function loadVouchers() {
    cachedVouchers = (await api.request("/admin/vouchers?page=1&pageSize=100")).data;
    const tbody = $("[data-admin-vouchers]");
    if (!cachedVouchers.length) return emptyRow(tbody, 7, "Chưa có voucher nào. Bấm “Thêm voucher” để tạo mã đầu tiên.");
    tbody.replaceChildren(
      ...cachedVouchers.map((v) => {
        const used = v.usedCount ?? 0;
        const fill = h("div", { class: "admin-progress__fill" });
        fill.style.width = v.usageLimit ? Math.min(100, Math.round((used / v.usageLimit) * 100)) + "%" : "0";
        const [stateText, tone] = voucherState(v);
        return h(
          "tr",
          {},
          h("td", {}, h("strong", { class: "admin-code" }, v.code)),
          h("td", {}, discountText(v.discountType, v.discountValue, v.maxDiscountAmount)),
          h("td", { class: "is-num" }, ui.money(v.minOrderAmount || 0)),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-progress" },
              h("span", {}, `${used} / ${v.usageLimit ?? "∞"}`),
              v.usageLimit ? h("div", { class: "admin-progress__track" }, fill) : null,
            ),
          ),
          h("td", {}, `${shortDate(v.startsAt)} → ${shortDate(v.endsAt)}`),
          h("td", {}, badge(stateText, tone)),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-actions" },
              button("Sửa", "edit", "ghost", () => fillVoucherForm(v)),
              button(v.isActive ? "Tắt" : "Bật", v.isActive ? "eye-off" : "eye", "ghost", async () => {
                await api.request("/admin/vouchers/" + v.id, "PATCH", { isActive: !v.isActive });
                notify(`${v.isActive ? "Đã tắt" : "Đã bật"} voucher ${v.code}.`);
                await loadVouchers();
              }),
            ),
          ),
        );
      }),
    );
  }

  function updateVoucherForm() {
    const f = voucherForm.elements;
    const percent = f.discountType.value === "PERCENT";
    $("[data-discount-unit]").textContent = percent ? "%" : "đ";
    f.discountValue.max = percent ? "100" : "";
    $("[data-max-discount-field]").hidden = !percent;
    const value = Number(f.discountValue.value);
    const min = Number(f.minOrderAmount.value || 0);
    const max = Number(f.maxDiscountAmount.value || 0);
    const code = f.code.value.trim().toUpperCase();
    $("[data-voucher-preview]").textContent = value
      ? `Khách nhập ${code || "mã"} được giảm ${discountText(f.discountType.value, value, percent ? max : 0)}` +
        (min ? ` cho đơn từ ${ui.money(min)}` : " cho mọi đơn hàng") +
        (f.startsAt.value && f.endsAt.value
          ? `, từ ${new Date(f.startsAt.value).toLocaleString("vi-VN")} đến ${new Date(f.endsAt.value).toLocaleString("vi-VN")}.`
          : ".")
      : "";
  }

  function setVoucherDuration(days) {
    const f = voucherForm.elements;
    const start = f.startsAt.value ? new Date(f.startsAt.value) : new Date();
    f.startsAt.value = toLocalInput(start);
    f.endsAt.value = toLocalInput(new Date(start.getTime() + days * 86400000));
    updateVoucherForm();
  }

  voucherForm.addEventListener("input", (e) => {
    if (e.target.name === "code") {
      const pos = e.target.selectionStart;
      e.target.value = e.target.value.toUpperCase().replace(/\s+/g, "");
      e.target.setSelectionRange(pos, pos);
    }
    updateVoucherForm();
  });
  voucherForm.addEventListener("change", updateVoucherForm);
  $$("[data-voucher-days]").forEach((b) =>
    b.addEventListener("click", () => setVoucherDuration(Number(b.dataset.voucherDays))),
  );
  $("[data-random-code]").addEventListener("click", () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    voucherForm.elements.code.value = "WL" + [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
    updateVoucherForm();
  });

  function resetVoucherForm() {
    voucherForm.reset();
    voucherForm.elements.id.value = "";
    $("[data-voucher-form-title]").textContent = "Thêm voucher";
    const now = new Date();
    voucherForm.elements.startsAt.value = toLocalInput(now);
    voucherForm.elements.endsAt.value = toLocalInput(new Date(now.getTime() + 30 * 86400000));
    updateVoucherForm();
  }

  function fillVoucherForm(v) {
    resetVoucherForm();
    const f = voucherForm.elements;
    $("[data-voucher-form-title]").textContent = "Sửa voucher: " + v.code;
    f.id.value = v.id;
    f.code.value = v.code;
    f.discountType.value = v.discountType;
    f.discountValue.value = v.discountValue;
    f.minOrderAmount.value = v.minOrderAmount ?? 0;
    f.maxDiscountAmount.value = v.maxDiscountAmount ?? "";
    f.usageLimit.value = v.usageLimit ?? "";
    f.perUserLimit.value = v.perUserLimit ?? "";
    f.startsAt.value = toLocalInput(v.startsAt);
    f.endsAt.value = toLocalInput(v.endsAt);
    updateVoucherForm();
    openEditor("voucher");
  }

  $("[data-create-voucher]").addEventListener("click", () => {
    resetVoucherForm();
    openEditor("voucher");
  });

  voucherForm.addEventListener(
    "submit",
    editorSubmit(async (f) => {
      const id = f.id.value;
      const percent = f.discountType.value === "PERCENT";
      const start = new Date(f.startsAt.value), end = new Date(f.endsAt.value);
      if (!(end > start)) throw new Error("Thời gian kết thúc phải sau thời gian bắt đầu.");
      const body = {
        code: f.code.value.trim().toUpperCase(),
        discountType: f.discountType.value,
        discountValue: Number(f.discountValue.value),
        minOrderAmount: Number(f.minOrderAmount.value || 0),
        maxDiscountAmount: percent && f.maxDiscountAmount.value ? Number(f.maxDiscountAmount.value) : null,
        usageLimit: f.usageLimit.value ? Number(f.usageLimit.value) : null,
        perUserLimit: f.perUserLimit.value ? Number(f.perUserLimit.value) : null,
        startsAt: start.toISOString(),
        endsAt: end.toISOString(),
      };
      if (id) await api.request("/admin/vouchers/" + id, "PATCH", body);
      else await api.request("/admin/vouchers", "POST", body);
      $("#voucher-dialog").close();
      notify(`Đã lưu voucher ${body.code}.`);
      await loadVouchers();
    }),
  );

  /* ================= 6. KHÁCH HÀNG ================= */
  function lockButton(u, after) {
    return button(u.isActive ? "Khóa" : "Mở khóa", u.isActive ? "lock" : "unlock", u.isActive ? "danger" : "ghost", async () => {
      if (u.isActive) {
        const yes = await confirmAction(
          `Khóa tài khoản ${u.name}?`,
          "Khách sẽ không thể đăng nhập cho tới khi được mở khóa.",
          "Khóa tài khoản",
          true,
        );
        if (!yes) return;
      }
      await api.request("/admin/customers/" + u.id, "PATCH", { isActive: !u.isActive });
      notify(`${u.isActive ? "Đã khóa" : "Đã mở khóa"} tài khoản ${u.email}.`);
      await loadCustomers();
      if (after) await after();
    });
  }

  function renderCustomers() {
    const q = $("#customer-search").value.trim().toLowerCase();
    const rows = q
      ? cachedCustomers.filter((u) => [u.name, u.email, u.phone].some((v) => (v || "").toLowerCase().includes(q)))
      : cachedCustomers;
    const locked = cachedCustomers.filter((u) => !u.isActive).length;
    const buyers = cachedCustomers.filter((u) => u.orderCount > 0).length;
    $("[data-customer-summary]").textContent =
      `${cachedCustomers.length} khách hàng · ${buyers} đã đặt hàng` + (locked ? ` · ${locked} bị khóa` : "");
    const tbody = $("[data-admin-customers]");
    if (!rows.length) return emptyRow(tbody, 7, "Không tìm thấy khách hàng phù hợp.");
    tbody.replaceChildren(
      ...rows.map((u) =>
        h(
          "tr",
          {},
          h("td", {}, h("strong", {}, u.name || "—")),
          h("td", {}, h("div", {}, u.email), h("div", { class: "admin-sub" }, u.phone || "Chưa có SĐT")),
          h("td", { class: "is-num" }, String(u.orderCount)),
          h("td", { class: "is-num" }, ui.money(u.totalSpent)),
          h("td", {}, u.isActive ? badge("Hoạt động", "ok") : badge("Bị khóa", "danger")),
          h("td", {}, shortDate(u.createdAt)),
          h(
            "td",
            {},
            h("div", { class: "admin-actions" }, button("Xem", "eye", "ghost", () => inspectCustomer(u.id)), lockButton(u)),
          ),
        ),
      ),
    );
  }

  async function inspectCustomer(id) {
    const c = (await api.request("/admin/customers/" + id)).data;
    $("[data-customer-title]").textContent = c.name || c.email;
    const refresh = () => inspectCustomer(id);
    const fullAddress = (a) => [a.addressLine, a.ward, a.province].filter(Boolean).join(", ");
    const signIn = [
      c.hasPassword ? "Email & mật khẩu" : null,
      ...c.identities.map((i) => (i.provider === "GOOGLE" ? "Google" : i.provider) + (i.email ? ` (${i.email})` : "")),
    ].filter(Boolean);
    const spent = c.orders
      .filter((o) => !["CANCELLED", "EXPIRED", "PENDING_PAYMENT"].includes(o.status))
      .reduce((sum, o) => sum + Number(o.total), 0);

    const addresses = c.addresses.length
      ? c.addresses.map((a) =>
          h(
            "div",
            { class: "admin-address" },
            h(
              "p",
              {},
              h("strong", {}, a.recipientName || "—"),
              " ",
              a.addressType === "BILLING" ? badge("Thanh toán") : badge("Giao hàng", "info"),
              a.isDefault ? [" ", badge("Mặc định", "ok")] : [],
            ),
            h("p", {}, a.phone || ""),
            h("p", { class: "admin-sub" }, fullAddress(a)),
          ),
        )
      : h("p", { class: "admin-sub" }, "Chưa lưu địa chỉ nào.");

    const orders = c.orders.length
      ? h(
          "div",
          { class: "admin-table-wrap" },
          h(
            "table",
            { class: "admin-table" },
            h(
              "thead",
              {},
              h("tr", {}, h("th", {}, "Mã đơn"), h("th", {}, "Ngày đặt"), h("th", {}, "Trạng thái"), h("th", { class: "is-num" }, "Tổng"), h("th", {}, "")),
            ),
            h(
              "tbody",
              {},
              c.orders.map((o) =>
                h(
                  "tr",
                  {},
                  h("td", {}, h("span", { class: "admin-code" }, o.orderCode)),
                  h("td", {}, shortDate(o.createdAt)),
                  h("td", {}, orderBadge(o.status)),
                  h("td", { class: "is-num" }, ui.money(o.total)),
                  h("td", {}, button("Chi tiết", "eye", "ghost", () => inspectOrder(o.id))),
                ),
              ),
            ),
          ),
        )
      : h("p", { class: "admin-sub" }, "Khách chưa đặt đơn nào.");

    $("[data-admin-customer-detail]").replaceChildren(
      h(
        "div",
        { class: "admin-toolbar" },
        c.isActive ? badge("Hoạt động", "ok") : badge("Bị khóa", "danger"),
        h("span", { class: "admin-sub" }, "Tạo tài khoản " + ui.date(c.createdAt)),
        lockButton(c, refresh),
      ),
      h(
        "div",
        { class: "admin-detail-grid" },
        h(
          "section",
          {},
          h("h3", {}, "Liên hệ"),
          h("p", {}, h("strong", {}, c.name || "—")),
          h("p", {}, c.email),
          h("p", {}, c.phone || h("span", { class: "admin-sub" }, "Chưa có số điện thoại")),
        ),
        h(
          "section",
          {},
          h("h3", {}, "Đăng nhập"),
          h("p", {}, signIn.join(" · ") || "—"),
          h("p", { class: "admin-sub" }, c.lastLoginAt ? "Phiên gần nhất: " + ui.date(c.lastLoginAt) : "Chưa có phiên đăng nhập còn lưu"),
        ),
        h(
          "section",
          {},
          h("h3", {}, "Mua hàng"),
          h("p", {}, h("strong", {}, String(c.orders.length)), " đơn"),
          h("p", {}, "Đã chi ", h("strong", {}, ui.money(spent))),
        ),
      ),
      h("h3", { class: "admin-detail-heading" }, "Địa chỉ"),
      h("div", { class: "admin-address-list" }, addresses),
      h("h3", { class: "admin-detail-heading" }, "Đơn hàng"),
      orders,
    );
    const dialog = $("#customer-dialog");
    if (!dialog.open) dialog.showModal();
  }

  async function loadCustomers() {
    cachedCustomers = (await api.request("/admin/customers?page=1&pageSize=100")).data;
    renderCustomers();
  }
  $("#customer-search").addEventListener("input", debounce(renderCustomers, 150));

  /* ================= 8. BLOG =================
   * Tab Blog: bảng bài viết (lọc, xuất bản/ẩn, xem), trình soạn bài trong hộp thoại #blog-dialog
   * và bảng chủ đề. Dữ liệu qua API /admin/blog/*. */
  const blogForm = $("[data-blog-form]");
  const blogTopicForm = $("[data-blog-topic-form]");
  // Trạng thái của tab: dữ liệu đã tải, các mục đang soạn, ảnh bìa đang chọn,
  // và cờ "đã tự sửa slug" (sửa slug bằng tay rồi thì không tự sinh từ tiêu đề nữa).
  let cachedBlogPosts = [];
  let cachedBlogTopics = [];
  let blogSections = [];
  let blogCover = "";
  let blogSlugTouched = false;
  let blogTopicSlugTouched = false;

  // Tải bài viết và chủ đề cùng lúc, đổ chủ đề vào ô lọc và ô chọn trong form, rồi vẽ lại hai bảng.
  // Gọi lại sau mỗi lần thêm/sửa/xóa để bảng luôn khớp với database.
  async function loadBlog() {
    const [posts, topics] = await Promise.all([
      api.request("/admin/blog/posts"),
      api.request("/admin/blog/topics"),
    ]);
    cachedBlogPosts = posts.data;
    cachedBlogTopics = topics.data;
    const filter = $("#blog-topic-filter");
    const current = filter.value;
    fillSelect(filter, "Tất cả chủ đề", cachedBlogTopics.map((t) => [t.id, t.name]));
    filter.value = cachedBlogTopics.some((t) => t.id === current) ? current : "";
    fillSelect(blogForm.elements.topicId, "Chọn chủ đề", cachedBlogTopics.map((t) => [t.id, t.name]));
    blogForm.elements.topicId.options[0].value = "";
    renderBlogPosts();
    renderBlogTopics();
  }

  // Vẽ bảng bài viết theo ô tìm kiếm (so sánh không dấu qua slugify), chủ đề và trạng thái.
  // Mỗi dòng có nút Sửa, Ẩn/Xuất bản (đổi status bằng PATCH) và Xem (chỉ khi đã xuất bản).
  function renderBlogPosts() {
    const q = slugify($("#blog-post-search").value);
    const topicId = $("#blog-topic-filter").value;
    const status = $("#blog-status-filter").value;
    const published = cachedBlogPosts.filter((p) => p.status === "PUBLISHED").length;
    $("[data-blog-summary]").textContent =
      `${cachedBlogPosts.length} bài viết · ${published} đã xuất bản · ${cachedBlogPosts.length - published} bản nháp`;
    const rows = cachedBlogPosts.filter(
      (p) =>
        (!q || slugify(p.title).includes(q)) &&
        (!topicId || p.topicId === topicId) &&
        (!status || p.status === status),
    );
    const tbody = $("[data-admin-blog-posts]");
    if (!rows.length)
      return emptyRow(tbody, 5, cachedBlogPosts.length ? "Không có bài phù hợp bộ lọc." : "Chưa có bài viết nào.");
    tbody.replaceChildren(
      ...rows.map((p) =>
        h(
          "tr",
          {},
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-cell-main" },
              thumb(p.coverImage),
              h("div", {}, h("strong", { title: p.title }, p.title), h("span", { class: "admin-sub" }, "?bai=" + p.slug)),
            ),
          ),
          h("td", {}, p.topicName),
          h("td", {}, p.publishedAt ? shortDate(p.publishedAt) : "—"),
          h("td", {}, p.status === "PUBLISHED" ? badge("Đã đăng", "ok") : badge("Nháp", "neutral")),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-actions" },
              button("Sửa", "edit", "ghost", () => editBlogPost(p)),
              button(p.status === "PUBLISHED" ? "Ẩn" : "Xuất bản", p.status === "PUBLISHED" ? "eye-off" : "eye", "ghost", async () => {
                const next = p.status === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
                await api.request("/admin/blog/posts/" + p.id, "PATCH", { status: next });
                notify(next === "PUBLISHED" ? `Đã xuất bản “${p.title}”.` : `Đã chuyển “${p.title}” về bản nháp.`);
                await loadBlog();
              }),
              p.status === "PUBLISHED"
                ? h("a", { class: "c-btn c-btn--ghost c-btn--sm", href: "blog.html?bai=" + encodeURIComponent(p.slug), target: "_blank", rel: "noopener" }, icon("store"), "Xem")
                : null,
            ),
          ),
        ),
      ),
    );
  }
  // Bộ lọc chạy trên dữ liệu đã tải, không gọi lại API.
  $("#blog-post-search").addEventListener("input", debounce(renderBlogPosts, 150));
  $("#blog-topic-filter").addEventListener("change", renderBlogPosts);
  $("#blog-status-filter").addEventListener("change", renderBlogPosts);

  /* --- Trình soạn bài --- */

  // Khung ảnh bìa: chưa có ảnh thì hiện nút lớn để chọn, có rồi thì hiện ảnh xem trước.
  function renderBlogCover() {
    const box = $("[data-blog-cover]");
    if (!blogCover)
      return box.replaceChildren(
        h(
          "button",
          { type: "button", class: "admin-gallery__empty", onclick: () => run(pickBlogCover) },
          icon("image"),
          h("span", {}, "Chưa có ảnh bìa. Bấm để chọn hoặc tải ảnh lên."),
        ),
      );
    box.replaceChildren(h("img", { src: SAFE_IMAGE.test(blogCover) ? blogCover : FALLBACK_IMAGE, alt: "Ảnh bìa đã chọn", title: blogCover }));
  }
  // Mở thư viện ảnh có sẵn (limit 1 = chỉ chọn 1 ảnh). Trong đó có thể tải ảnh mới lên
  // qua POST /admin/media; ảnh vừa tải được chọn sẵn.
  async function pickBlogCover() {
    const picked = await openMediaPicker({ limit: 1 });
    if (!picked?.length) return;
    blogCover = picked[0];
    renderBlogCover();
  }
  $("[data-pick-blog-cover]").addEventListener("click", () => run(pickBlogCover));

  // Chép nội dung đang gõ trong các ô vào mảng blogSections trước khi vẽ lại danh sách mục,
  // để thêm/xóa/đổi thứ tự mục không làm mất chữ đã gõ.
  function syncBlogSections() {
    $$("[data-blog-section]").forEach((li, i) => {
      blogSections[i] = {
        heading: $("[data-section-heading]", li).value,
        body: $("[data-section-body]", li).value,
      };
    });
  }
  // Vẽ danh sách mục nội dung: mỗi mục có ô tiêu đề, ô nội dung và các nút Lên/Xuống/Xóa mục.
  // focusIndex: đưa con trỏ vào ô tiêu đề của mục đó sau khi vẽ (ví dụ mục vừa thêm).
  function renderBlogSections(focusIndex) {
    const list = $("[data-blog-sections]");
    list.replaceChildren(
      ...blogSections.map((section, i) => {
        const n = i + 1;
        // Tạo hàm chuyển mục i tới vị trí "to" (dùng cho nút Lên và Xuống).
        const move = (to) => () => {
          syncBlogSections();
          blogSections.splice(to, 0, blogSections.splice(i, 1)[0]);
          renderBlogSections(to);
        };
        return h(
          "li",
          { class: "admin-blog-section", dataset: { blogSection: "" } },
          h(
            "div",
            { class: "admin-blog-section__head" },
            h("strong", {}, "Mục " + n),
            h(
              "div",
              { class: "admin-actions" },
              i > 0 ? button("Lên", null, "ghost", move(i - 1)) : null,
              i < blogSections.length - 1 ? button("Xuống", null, "ghost", move(i + 1)) : null,
              blogSections.length > 1
                ? button("Xóa mục", "trash", "ghost", () => {
                    syncBlogSections();
                    blogSections.splice(i, 1);
                    renderBlogSections(Math.max(0, i - 1));
                  })
                : null,
            ),
          ),
          h(
            "div",
            { class: "commerce-field" },
            h("label", { for: `b-section-h-${n}` }, "Tiêu đề mục ", h("abbr", { title: "bắt buộc" }, "*")),
            Object.assign(h("input", { id: `b-section-h-${n}`, required: true, maxLength: 200, dataset: { sectionHeading: "" } }), { value: section.heading }),
          ),
          h(
            "div",
            { class: "commerce-field" },
            h("label", { for: `b-section-b-${n}` }, "Nội dung ", h("abbr", { title: "bắt buộc" }, "*")),
            Object.assign(h("textarea", { id: `b-section-b-${n}`, required: true, maxLength: 5000, rows: 5, dataset: { sectionBody: "" } }), { value: section.body }),
          ),
        );
      }),
    );
    if (focusIndex !== undefined) $(`#b-section-h-${focusIndex + 1}`)?.focus();
  }
  // Nút "Thêm mục": tối đa 30 mục, giống giới hạn của server.
  $("[data-add-blog-section]").addEventListener("click", () => {
    syncBlogSections();
    if (blogSections.length >= 30) return notify("Mỗi bài có tối đa 30 mục.", true);
    blogSections.push({ heading: "", body: "" });
    renderBlogSections(blogSections.length - 1);
  });

  // Đưa form về trạng thái "Viết bài mới": xóa dữ liệu, 1 mục trống, ẩn nút Xóa bài.
  function resetBlogForm() {
    blogForm.reset();
    blogForm.elements.id.value = "";
    blogSlugTouched = false;
    blogCover = "";
    blogSections = [{ heading: "", body: "" }];
    $("[data-blog-form-title]").textContent = "Viết bài mới";
    $("[data-delete-blog-post]").hidden = true;
    renderBlogCover();
    renderBlogSections();
  }
  // Mở form để sửa bài p: điền dữ liệu, hiện nút Xóa bài. Slug giữ nguyên (đã đánh dấu là tự sửa)
  // để đổi tiêu đề không làm đổi đường dẫn của bài đã chia sẻ.
  function editBlogPost(p) {
    resetBlogForm();
    const f = blogForm.elements;
    $("[data-blog-form-title]").textContent = "Sửa bài: " + p.title;
    f.id.value = p.id;
    f.title.value = p.title;
    f.slug.value = p.slug;
    f.topicId.value = p.topicId;
    f.intro.value = p.intro;
    f.ctaLabel.value = p.ctaLabel || "";
    f.ctaHref.value = p.ctaHref || "";
    f.published.checked = p.status === "PUBLISHED";
    blogSlugTouched = true;
    blogCover = p.coverImage;
    blogSections = p.sections.map((s) => ({ ...s }));
    $("[data-delete-blog-post]").hidden = false;
    renderBlogCover();
    renderBlogSections();
    openEditor("blog");
  }
  // Gõ tiêu đề thì tự sinh slug, cho tới khi Admin tự sửa ô slug.
  blogForm.addEventListener("input", (e) => {
    const f = blogForm.elements;
    if (e.target === f.title && !blogSlugTouched) f.slug.value = slugify(f.title.value);
    if (e.target === f.slug) blogSlugTouched = true;
  });
  // Nút "Viết bài mới": cần có ít nhất một chủ đề, vì mỗi bài bắt buộc thuộc một chủ đề.
  $("[data-create-blog-post]").addEventListener("click", () => {
    if (!cachedBlogTopics.length) return notify("Hãy thêm ít nhất một chủ đề trước khi viết bài.", true);
    resetBlogForm();
    openEditor("blog");
  });
  // Lưu bài: kiểm tra nhanh phía trình duyệt (ảnh bìa, nhãn + link nút), gom dữ liệu,
  // có id thì PATCH (sửa), không có thì POST (tạo mới). Lỗi được hiện ngay trong hộp thoại
  // (editorSubmit); trùng slug (409) được báo bằng câu dễ hiểu.
  blogForm.addEventListener(
    "submit",
    editorSubmit(async (f) => {
      syncBlogSections();
      if (!blogCover) throw new Error("Hãy chọn ảnh bìa cho bài viết.");
      const ctaLabel = f.ctaLabel.value.trim(),
        ctaHref = f.ctaHref.value.trim();
      if (!ctaLabel !== !ctaHref) throw new Error("Nút liên kết cần cả nhãn và đường dẫn, hoặc để trống cả hai.");
      const id = f.id.value;
      const body = {
        title: f.title.value.trim(),
        slug: f.slug.value.trim(),
        topicId: f.topicId.value,
        intro: f.intro.value.trim(),
        coverImage: blogCover,
        sections: blogSections.map((s) => ({ heading: s.heading.trim(), body: s.body.trim() })),
        ctaLabel: ctaLabel || null,
        ctaHref: ctaHref || null,
        status: f.published.checked ? "PUBLISHED" : "DRAFT",
      };
      try {
        if (id) await api.request("/admin/blog/posts/" + id, "PATCH", body);
        else await api.request("/admin/blog/posts", "POST", body);
      } catch (error) {
        if (error.status === 409) throw new Error(`Đường dẫn “${body.slug}” đã được bài khác dùng. Hãy đổi slug.`);
        if (error.details?.length) throw new Error(error.message + " (" + error.details.map((d) => d.field).join(", ") + ")");
        throw error;
      }
      $("#blog-dialog").close();
      notify(body.status === "PUBLISHED" ? `Đã lưu và xuất bản “${body.title}”.` : `Đã lưu bản nháp “${body.title}”.`);
      await loadBlog();
    }),
  );
  // Nút "Xóa bài" trong form sửa: hỏi xác nhận trước vì xóa là vĩnh viễn.
  $("[data-delete-blog-post]").addEventListener("click", (e) =>
    run(async () => {
      const id = blogForm.elements.id.value;
      const title = blogForm.elements.title.value;
      if (!id) return;
      if (!(await confirmAction(`Xóa bài “${title}”?`, "Bài viết sẽ bị xóa vĩnh viễn. Nếu chỉ muốn tạm ẩn, hãy bỏ chọn “Xuất bản”.", "Xóa bài", true))) return;
      await api.request("/admin/blog/posts/" + id, "DELETE");
      $("#blog-dialog").close();
      notify(`Đã xóa bài “${title}”.`);
      await loadBlog();
    }, e.currentTarget),
  );

  /* --- Chủ đề --- */

  // Bảng chủ đề: tên, slug, số bài (cả bản nháp), nút Sửa/Xóa.
  // Server từ chối xóa chủ đề còn bài (409); lỗi đó được hiện qua run() → notify().
  function renderBlogTopics() {
    const tbody = $("[data-admin-blog-topics]");
    if (!cachedBlogTopics.length) return emptyRow(tbody, 4, "Chưa có chủ đề nào.");
    tbody.replaceChildren(
      ...cachedBlogTopics.map((t) =>
        h(
          "tr",
          {},
          h("td", {}, h("strong", {}, t.name)),
          h("td", { class: "admin-sub" }, "?chu-de=" + t.slug),
          h("td", { class: "is-num" }, String(t.postCount)),
          h(
            "td",
            {},
            h(
              "div",
              { class: "admin-actions" },
              button("Sửa", "edit", "ghost", () => {
                resetBlogTopicForm();
                $("[data-blog-topic-form-title]").textContent = "Sửa chủ đề: " + t.name;
                blogTopicForm.elements.id.value = t.id;
                blogTopicForm.elements.name.value = t.name;
                blogTopicForm.elements.slug.value = t.slug;
                blogTopicSlugTouched = true;
                openEditor("blog-topic");
              }),
              button("Xóa", "trash", "ghost", async () => {
                if (!(await confirmAction(`Xóa chủ đề “${t.name}”?`, t.postCount ? `Chủ đề còn ${t.postCount} bài viết, cần chuyển các bài sang chủ đề khác trước.` : "Chủ đề chưa có bài viết nào.", "Xóa chủ đề", true))) return;
                await api.request("/admin/blog/topics/" + t.id, "DELETE");
                notify(`Đã xóa chủ đề “${t.name}”.`);
                await loadBlog();
              }),
            ),
          ),
        ),
      ),
    );
  }
  // Đưa form chủ đề về trạng thái "Thêm chủ đề".
  function resetBlogTopicForm() {
    blogTopicForm.reset();
    blogTopicForm.elements.id.value = "";
    blogTopicSlugTouched = false;
    $("[data-blog-topic-form-title]").textContent = "Thêm chủ đề";
  }
  // Gõ tên chủ đề thì tự sinh slug, cho tới khi Admin tự sửa ô slug.
  blogTopicForm.addEventListener("input", (e) => {
    const f = blogTopicForm.elements;
    if (e.target === f.name && !blogTopicSlugTouched) f.slug.value = slugify(f.name.value);
    if (e.target === f.slug) blogTopicSlugTouched = true;
  });
  $("[data-create-blog-topic]").addEventListener("click", () => {
    resetBlogTopicForm();
    openEditor("blog-topic");
  });
  // Lưu chủ đề: sửa thì PATCH; thêm mới thì POST và xếp chủ đề mới xuống cuối (sortOrder lớn nhất + 1).
  blogTopicForm.addEventListener(
    "submit",
    editorSubmit(async (f) => {
      const id = f.id.value;
      const body = { name: f.name.value.trim(), slug: f.slug.value.trim() };
      if (id) await api.request("/admin/blog/topics/" + id, "PATCH", body);
      else
        await api.request("/admin/blog/topics", "POST", {
          ...body,
          sortOrder: Math.max(0, ...cachedBlogTopics.map((t) => t.sortOrder)) + 1,
        });
      $("#blog-topic-dialog").close();
      notify(`Đã lưu chủ đề “${body.name}”.`);
      await loadBlog();
    }),
  );

  resetVoucherForm();
  renderGallery();
  resetBlogForm();
  await Promise.all([loadDashboard(), loadOrders(), loadCatalogue(), loadVouchers(), loadCustomers(), loadBlog()]);
})().catch((e) => window.WonderlabUI.message(e.message, true));
