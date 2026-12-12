(async function () {
  "use strict";
  const api = window.WonderlabAPI,
    ui = window.WonderlabUI;
  await api.ready;
  if (!api.online)
    throw new Error(api.connectionError || "Không kết nối được cửa hàng.");
  if (!ui.requireAdmin()) return;

  let cachedProducts = [];
  let cachedCategories = [];
  let cachedVouchers = [];
  let cachedCustomers = [];

  const orderStatusLabels = {
    PENDING_PAYMENT: "Chờ thanh toán",
    CONFIRMED: "Đã xác nhận",
    PROCESSING: "Đang chuẩn bị",
    SHIPPED: "Đang giao",
    DELIVERED: "Đã giao",
    CANCELLED: "Đã hủy",
    EXPIRED: "Hết hạn",
  };

  function toLocalInput(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function showTab(name) {
    document
      .querySelectorAll("[data-admin-tabs] button")
      .forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
    document
      .querySelectorAll("[data-panel]")
      .forEach((p) => p.classList.toggle("is-active", p.dataset.panel === name));
  }
  document
    .querySelector("[data-admin-tabs]")
    .addEventListener("click", (e) => {
      if (e.target.dataset.tab) showTab(e.target.dataset.tab);
    });

  // 1. DASHBOARD
  async function loadDashboard() {
    const d = (await api.request("/admin/dashboard")).data;
    const stats = document.querySelector("[data-dashboard-stats]");
    stats.textContent = "";
    [
      ["Doanh thu đã thanh toán", ui.money(d.revenue.total)],
      ["Tổng đơn hàng", String(d.orders.total)],
      ["Sản phẩm chờ giao", `${d.pendingDelivery?.total_items ?? 0} sp (${d.pendingDelivery?.total_orders ?? 0} đơn)`],
      ["Khách hàng", String(d.customers.total)],
      ["Sản phẩm hết hàng", String(d.products.out_of_stock || 0)],
    ].forEach(([label, value]) => {
      const card = ui.el("div", undefined, "admin-stat");
      card.append(ui.el("span", label), ui.el("strong", value));
      stats.appendChild(card);
    });

    const chart = document.querySelector("[data-daily-chart]");
    chart.textContent = "";
    const max = Math.max(
      1,
      ...d.dailyRevenue.map((r) => Number(r.revenue)),
    );
    if (!d.dailyRevenue.length)
      chart.appendChild(ui.el("p", "Chưa có giao dịch đã thanh toán trong 7 ngày."));
    d.dailyRevenue.forEach((r) => {
      const row = ui.el("div", undefined, "admin-bar"),
        track = ui.el("div", undefined, "admin-bar__track"),
        fill = ui.el("div", undefined, "admin-bar__fill");
      fill.style.width =
        Math.max(4, Math.round((Number(r.revenue) / max) * 100)) + "%";
      track.appendChild(fill);
      row.append(
        ui.el("span", r.day.slice(5)),
        track,
        ui.el("strong", ui.money(r.revenue)),
      );
      chart.appendChild(row);
    });

    const statuses = document.querySelector("[data-status-chart]");
    statuses.textContent = "";
    if (!d.orderStatuses.length)
      statuses.appendChild(ui.el("p", "Chưa có đơn hàng nào."));
    d.orderStatuses.forEach((s) =>
      statuses.appendChild(
        ui.el("p", `${orderStatusLabels[s.status] || s.status}: ${s.count} đơn`),
      ),
    );

    const pendingBox = document.querySelector("[data-pending-products]");
    pendingBox.textContent = "";
    if (!d.pendingProducts || !d.pendingProducts.length) {
      pendingBox.appendChild(ui.el("p", "Không có sản phẩm nào đang chờ giao."));
    } else {
      d.pendingProducts.forEach((p) =>
        pendingBox.appendChild(
          ui.el("p", `${p.product_name} — ${p.quantity} sản phẩm (${p.order_count} đơn)`),
        ),
      );
    }

    const top = document.querySelector("[data-top-products]");
    top.textContent = "";
    if (!d.topProducts.length)
      top.appendChild(ui.el("p", "Chưa có sản phẩm bán chạy."));
    d.topProducts.forEach((p) =>
      top.appendChild(
        ui.el(
          "p",
          `${p.product_name}: ${p.quantity} sp (${ui.money(p.gross)})`,
        ),
      ),
    );
  }

  // 2. QUẢN LÝ ĐƠN HÀNG
  async function loadOrders() {
    const q = document.getElementById("order-search").value.trim();
    const status = document.getElementById("order-status-filter").value;
    const params = new URLSearchParams({ page: "1", pageSize: "50" });
    if (q) params.set("q", q);
    if (status) params.set("status", status);

    const rows = (await api.request("/admin/orders?" + params.toString())).data;
    const tbody = document.querySelector("[data-admin-orders]");
    tbody.textContent = "";
    if (!rows.length) {
      const tr = document.createElement("tr");
      const td = ui.el("td", "Không tìm thấy đơn hàng phù hợp.");
      td.colSpan = 7;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    rows.forEach((o) => {
      const addr = typeof o.shipping_address === "string"
        ? JSON.parse(o.shipping_address)
        : (o.shipping_address || {});
      const recipient = addr.recipient_name || addr.recipientName || "—";
      const phone = addr.phone || "";
      const payLabel = (o.payment_gateway === "COD" ? "COD" : "QR") +
        (o.payment_status ? ` (${o.payment_status})` : "");

      const tr = document.createElement("tr"),
        actions = ui.el("td", undefined, "admin-actions");
      const view = ui.el("button", "Chi tiết", "c-btn c-btn--ghost");
      view.type = "button";
      view.addEventListener("click", () => inspectOrder(o.id));
      actions.appendChild(view);

      if (o.status === "PENDING_PAYMENT") {
        const confirmBtn = ui.el("button", "Xác nhận", "c-btn c-btn--ghost");
        confirmBtn.type = "button";
        confirmBtn.addEventListener("click", () => changeOrderStatus(o.id, "CONFIRMED"));
        actions.appendChild(confirmBtn);
      }
      if (o.status === "CONFIRMED") {
        const prep = ui.el("button", "Chuẩn bị", "c-btn c-btn--ghost");
        prep.type = "button";
        prep.addEventListener("click", () => changeOrderStatus(o.id, "PROCESSING"));
        actions.appendChild(prep);
      }
      if (["CONFIRMED", "PROCESSING"].includes(o.status)) {
        const ship = ui.el("button", "Tạo GHN", "c-btn c-btn--ghost");
        ship.type = "button";
        ship.addEventListener("click", async () => {
          await api.request(`/admin/orders/${o.id}/shipments`, "POST", {
            carrier: "GHN",
          });
          ui.message("Đã gửi yêu cầu tạo vận đơn GHN.");
          await loadOrders();
          await loadDashboard();
        });
        actions.appendChild(ship);
      }
      if (o.status === "SHIPPED") {
        const doneBtn = ui.el("button", "Đã giao", "c-btn c-btn--ghost");
        doneBtn.type = "button";
        doneBtn.addEventListener("click", () => changeOrderStatus(o.id, "DELIVERED"));
        actions.appendChild(doneBtn);
      }
      if (["PENDING_PAYMENT", "CONFIRMED", "PROCESSING"].includes(o.status)) {
        const cancelBtn = ui.el("button", "Hủy đơn", "c-btn c-btn--ghost");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", async () => {
          if (!confirm(`Xác nhận hủy đơn ${o.order_code}? Tồn kho sẽ được hoàn lại.`)) return;
          await changeOrderStatus(o.id, "CANCELLED");
        });
        actions.appendChild(cancelBtn);
      }

      tr.append(
        ui.el("td", o.order_code),
        ui.el("td", phone ? `${recipient} (${phone})` : recipient),
        ui.el("td", orderStatusLabels[o.status] || o.status),
        ui.el("td", payLabel),
        ui.el("td", ui.money(o.total)),
        ui.el("td", ui.date(o.created_at)),
        actions,
      );
      tbody.appendChild(tr);
    });
  }

  async function changeOrderStatus(orderId, status) {
    await api.request(`/admin/orders/${orderId}/status`, "PATCH", { status });
    ui.message(`Đã cập nhật trạng thái đơn sang: ${orderStatusLabels[status] || status}.`);
    await loadOrders();
    await loadDashboard();
  }

  async function inspectOrder(id) {
    const o = (await api.request("/admin/orders/" + id)).data;
    const box = document.querySelector("[data-admin-order-detail]");
    box.hidden = false;
    box.textContent = "";
    const addr = typeof o.shipping_address === "string"
      ? JSON.parse(o.shipping_address)
      : (o.shipping_address || {});

    box.append(
      ui.el("h3", `Chi tiết đơn ${o.order_code}`),
      ui.el(
        "p",
        `Trạng thái: ${orderStatusLabels[o.status] || o.status} · Thanh toán: ${o.payment ? o.payment.method + " (" + o.payment.status + ")" : "—"}`,
      ),
      ui.el(
        "p",
        `Người nhận: ${addr.recipient_name || addr.recipientName || ""} — ${addr.phone || ""} — ${addr.address_line || addr.addressLine || ""}, ${addr.ward || ""}, ${addr.province || ""}`,
      ),
      ui.el(
        "p",
        `Tạm tính: ${ui.money(o.subtotal)} · Giảm giá: −${ui.money(o.discount_amount)} ${o.voucher_code ? "(" + o.voucher_code + ")" : ""} · Phí ship: ${ui.money(o.shipping_fee)} · Tổng: ${ui.money(o.total)}`,
      ),
    );
    o.items.forEach((item) =>
      box.appendChild(
        ui.el(
          "p",
          `• ${item.product_name} × ${item.quantity} = ${ui.money(item.line_total)}`,
        ),
      ),
    );
    if (o.shipment) {
      box.appendChild(
        ui.el(
          "p",
          `Vận đơn ${o.shipment.carrier}: ${o.shipment.tracking_number || "Đang tạo"} (${o.shipment.status})`,
        ),
      );
      const sync = ui.el("button", "Đồng bộ trạng thái GHN", "c-btn c-btn--ghost");
      sync.type = "button";
      sync.addEventListener("click", async () => {
        await api.request(
          `/admin/shipments/${o.shipment.id}/refresh`,
          "POST",
          {},
        );
        ui.message("Đã đồng bộ vận đơn.");
        await inspectOrder(id);
        await loadOrders();
      });
      box.appendChild(sync);
    }
  }

  document.getElementById("order-filter-btn").addEventListener("click", () => {
    loadOrders().catch((err) => ui.message(err.message, true));
  });
  document.getElementById("order-reset-btn").addEventListener("click", () => {
    document.getElementById("order-search").value = "";
    document.getElementById("order-status-filter").value = "";
    loadOrders().catch((err) => ui.message(err.message, true));
  });
  document.getElementById("order-search").addEventListener("keydown", (e) => {
    if (e.key === "Enter") loadOrders().catch((err) => ui.message(err.message, true));
  });

  // 3. SẢN PHẨM & NHÓM SẢN PHẨM
  function renderProductsTable() {
    const groupFilter = document.getElementById("product-group-filter").value;
    const rows = groupFilter
      ? cachedProducts.filter((p) => (p.group || p.details?.group || "") === groupFilter)
      : cachedProducts;

    const tbody = document.querySelector("[data-admin-products]");
    tbody.textContent = "";
    rows.forEach((p) => {
      const tr = document.createElement("tr"),
        actions = ui.el("td", undefined, "admin-actions");
      const edit = ui.el("button", "Sửa", "c-btn c-btn--ghost");
      edit.type = "button";
      edit.addEventListener("click", () => fillProductForm(p));
      const toggle = ui.el(
        "button",
        p.is_active ? "Ẩn" : "Hiện",
        "c-btn c-btn--ghost",
      );
      toggle.type = "button";
      toggle.addEventListener("click", async () => {
        await api.request("/admin/products/" + p.id, "PATCH", {
          isActive: !p.is_active,
        });
        await loadCatalogue();
      });
      actions.append(edit, toggle);

      const groupName = p.group || p.details?.group;
      const catText = groupName ? `${p.category} · [${groupName}]` : p.category;
      const priceText = p.original_price && p.original_price > p.price
        ? `${ui.money(p.price)} (Gốc: ${ui.money(p.original_price)})`
        : ui.money(p.price);

      tr.append(
        ui.el("td", p.name),
        ui.el("td", catText),
        ui.el("td", priceText),
        ui.el("td", String(p.stock)),
        ui.el("td", p.is_active ? "Đang bán" : "Đã ẩn"),
        actions,
      );
      tbody.appendChild(tr);
    });
  }

  function fillProductForm(p) {
    const form = document.querySelector("[data-product-form]");
    document.querySelector("[data-product-form-title]").textContent = "Sửa sản phẩm: " + p.name;
    form.elements.id.value = p.id;
    form.elements.name.value = p.name;
    form.elements.slug.value = p.slug;
    form.elements.categoryId.value = p.category_id;
    form.elements.group.value = p.group || p.details?.group || "";
    form.elements.price.value = p.price;
    form.elements.originalPrice.value = p.original_price || "";
    form.elements.stock.value = p.stock;
    form.elements.weight.value = p.weight || 500;
    form.elements.length.value = p.length || 25;
    form.elements.width.value = p.width || 20;
    form.elements.height.value = p.height || 10;
    form.elements.image.value = (p.images && p.images[0]) || "";
    form.elements.summary.value = p.summary || "";
    form.scrollIntoView({ behavior: "smooth" });
  }

  function resetProductForm() {
    const form = document.querySelector("[data-product-form]");
    form.reset();
    form.elements.id.value = "";
    document.querySelector("[data-product-form-title]").textContent = "Thêm sản phẩm";
  }

  async function loadCatalogue() {
    const q = document.getElementById("product-search").value.trim();
    const params = new URLSearchParams({ page: "1", pageSize: "100" });
    if (q) params.set("q", q);

    const [categories, products] = await Promise.all([
      api.request("/admin/categories"),
      api.request("/admin/products?" + params.toString()),
    ]);
    cachedCategories = categories.data;
    cachedProducts = products.data;

    const select = document.querySelector("[data-product-form]").elements.categoryId;
    const currentCat = select.value;
    select.textContent = "";
    cachedCategories.forEach((c) => select.appendChild(new Option(c.name, c.id)));
    if (currentCat) select.value = currentCat;

    // Cập nhật bộ lọc nhóm sản phẩm
    const groups = [...new Set(
      cachedProducts.map((p) => p.group || p.details?.group).filter(Boolean),
    )];
    const groupFilter = document.getElementById("product-group-filter");
    const currentGroup = groupFilter.value;
    groupFilter.replaceChildren(new Option("Tất cả nhóm sản phẩm", ""));
    groups.forEach((g) => groupFilter.add(new Option(g, g)));
    if (groups.includes(currentGroup)) groupFilter.value = currentGroup;

    renderProductsTable();

    // 4. DANH MỤC
    const cBody = document.querySelector("[data-admin-categories]");
    cBody.textContent = "";
    cachedCategories.forEach((c) => {
      const tr = document.createElement("tr"),
        actions = ui.el("td", undefined, "admin-actions");
      const editBtn = ui.el("button", "Sửa", "c-btn c-btn--ghost");
      editBtn.type = "button";
      editBtn.addEventListener("click", () => {
        const cForm = document.querySelector("[data-category-form]");
        document.querySelector("[data-category-form-title]").textContent = "Sửa danh mục: " + c.name;
        cForm.elements.id.value = c.id;
        cForm.elements.name.value = c.name;
        cForm.elements.slug.value = c.slug;
      });
      const toggle = ui.el(
        "button",
        c.is_active ? "Ẩn" : "Hiện",
        "c-btn c-btn--ghost",
      );
      toggle.type = "button";
      toggle.addEventListener("click", async () => {
        await api.request("/admin/categories/" + c.id, "PATCH", {
          isActive: !c.is_active,
        });
        await loadCatalogue();
      });
      actions.append(editBtn, toggle);
      tr.append(
        ui.el("td", c.name),
        ui.el("td", c.slug),
        ui.el("td", c.is_active ? "Hiển thị" : "Đã ẩn"),
        actions,
      );
      cBody.appendChild(tr);
    });
  }

  document.getElementById("product-search-btn").addEventListener("click", () => {
    loadCatalogue().catch((err) => ui.message(err.message, true));
  });
  document.getElementById("product-group-filter").addEventListener("change", renderProductsTable);
  document.querySelector("[data-product-reset]").addEventListener("click", resetProductForm);

  document
    .querySelector("[data-product-form]")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target.elements,
        id = f.id.value;
      const img = f.image.value.trim();
      const body = {
        name: f.name.value.trim(),
        slug: f.slug.value.trim(),
        categoryId: f.categoryId.value,
        group: f.group.value.trim() || null,
        price: Number(f.price.value),
        originalPrice: f.originalPrice.value ? Number(f.originalPrice.value) : null,
        stock: Number(f.stock.value),
        weight: Number(f.weight.value || 500),
        length: Number(f.length.value || 25),
        width: Number(f.width.value || 20),
        height: Number(f.height.value || 10),
        summary: f.summary.value.trim(),
        ...(img ? { images: [img] } : {}),
      };
      if (id) await api.request("/admin/products/" + id, "PATCH", body);
      else await api.request("/admin/products", "POST", body);
      resetProductForm();
      ui.message("Đã lưu sản phẩm thành công.");
      await loadCatalogue();
      await loadDashboard();
    });

  document.querySelector("[data-category-reset]").addEventListener("click", () => {
    const f = document.querySelector("[data-category-form]");
    f.reset();
    f.elements.id.value = "";
    document.querySelector("[data-category-form-title]").textContent = "Thêm danh mục";
  });

  document
    .querySelector("[data-category-form]")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const id = f.id.value;
      const body = {
        name: f.name.value.trim(),
        slug: f.slug.value.trim(),
      };
      if (id) await api.request("/admin/categories/" + id, "PATCH", body);
      else await api.request("/admin/categories", "POST", body);
      f.reset();
      f.elements.id.value = "";
      document.querySelector("[data-category-form-title]").textContent = "Thêm danh mục";
      ui.message("Đã lưu danh mục.");
      await loadCatalogue();
    });

  // 5. VOUCHER & KHUYẾN MÃI
  function fillVoucherForm(v) {
    const f = document.querySelector("[data-voucher-form]").elements;
    document.querySelector("[data-voucher-form-title]").textContent = "Sửa voucher: " + v.code;
    f.id.value = v.id;
    f.code.value = v.code;
    f.discountType.value = v.discount_type;
    f.discountValue.value = v.discount_value;
    f.minOrderAmount.value = v.min_order_amount ?? 0;
    f.maxDiscountAmount.value = v.max_discount_amount ?? "";
    f.usageLimit.value = v.usage_limit ?? "";
    f.perUserLimit.value = v.per_user_limit ?? "";
    f.startsAt.value = toLocalInput(v.starts_at);
    f.endsAt.value = toLocalInput(v.ends_at);
  }

  function resetVoucherForm() {
    const form = document.querySelector("[data-voucher-form]");
    form.reset();
    form.elements.id.value = "";
    document.querySelector("[data-voucher-form-title]").textContent = "Tạo voucher mới";
  }

  async function loadVouchers() {
    cachedVouchers = (await api.request("/admin/vouchers?page=1&pageSize=100")).data;
    const tbody = document.querySelector("[data-admin-vouchers]");
    tbody.textContent = "";
    cachedVouchers.forEach((v) => {
      const tr = document.createElement("tr"),
        actions = ui.el("td", undefined, "admin-actions");
      const editBtn = ui.el("button", "Sửa", "c-btn c-btn--ghost");
      editBtn.type = "button";
      editBtn.addEventListener("click", () => fillVoucherForm(v));

      const toggle = ui.el(
        "button",
        v.is_active ? "Tắt" : "Bật",
        "c-btn c-btn--ghost",
      );
      toggle.type = "button";
      toggle.addEventListener("click", async () => {
        await api.request("/admin/vouchers/" + v.id, "PATCH", {
          isActive: !v.is_active,
        });
        await loadVouchers();
      });
      actions.append(editBtn, toggle);

      const usedText = `${v.used_count ?? 0} / ${v.usage_limit ?? "∞"}`;
      tr.append(
        ui.el("td", v.code),
        ui.el(
          "td",
          v.discount_type === "PERCENT"
            ? v.discount_value + "%" + (v.max_discount_amount ? ` (tối đa ${ui.money(v.max_discount_amount)})` : "")
            : ui.money(v.discount_value),
        ),
        ui.el("td", ui.money(v.min_order_amount)),
        ui.el("td", usedText),
        ui.el("td", `${ui.date(v.starts_at)} → ${ui.date(v.ends_at)}`),
        ui.el("td", v.is_active ? "Hoạt động" : "Tắt"),
        actions,
      );
      tbody.appendChild(tr);
    });
  }

  document.querySelector("[data-voucher-reset]").addEventListener("click", resetVoucherForm);

  document
    .querySelector("[data-voucher-form]")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const id = f.id.value;
      const body = {
        code: f.code.value.trim().toUpperCase(),
        discountType: f.discountType.value,
        discountValue: Number(f.discountValue.value),
        minOrderAmount: Number(f.minOrderAmount.value || 0),
        maxDiscountAmount: f.maxDiscountAmount.value ? Number(f.maxDiscountAmount.value) : null,
        usageLimit: f.usageLimit.value ? Number(f.usageLimit.value) : null,
        perUserLimit: f.perUserLimit.value ? Number(f.perUserLimit.value) : null,
        startsAt: new Date(f.startsAt.value).toISOString(),
        endsAt: new Date(f.endsAt.value).toISOString(),
      };
      if (id) await api.request("/admin/vouchers/" + id, "PATCH", body);
      else await api.request("/admin/vouchers", "POST", body);
      resetVoucherForm();
      ui.message("Đã lưu voucher.");
      await loadVouchers();
    });

  // 6. KHÁCH HÀNG
  function renderCustomers() {
    const q = document.getElementById("customer-search").value.trim().toLowerCase();
    const rows = q
      ? cachedCustomers.filter(
          (u) =>
            u.name.toLowerCase().includes(q) ||
            u.email.toLowerCase().includes(q),
        )
      : cachedCustomers;

    const tbody = document.querySelector("[data-admin-customers]");
    tbody.textContent = "";
    rows.forEach((u) => {
      const tr = document.createElement("tr"),
        actions = ui.el("td", undefined, "admin-actions");
      if (u.role !== "ADMIN") {
        const toggle = ui.el(
          "button",
          u.is_active ? "Khóa" : "Mở khóa",
          "c-btn c-btn--ghost",
        );
        toggle.type = "button";
        toggle.addEventListener("click", async () => {
          await api.request("/admin/customers/" + u.id, "PATCH", {
            isActive: !u.is_active,
          });
          await loadCustomers();
        });
        actions.appendChild(toggle);
      }
      tr.append(
        ui.el("td", u.name),
        ui.el("td", u.email),
        ui.el("td", u.role),
        ui.el("td", u.is_active ? "Hoạt động" : "Bị khóa"),
        ui.el("td", ui.date(u.created_at)),
        actions,
      );
      tbody.appendChild(tr);
    });
  }

  async function loadCustomers() {
    cachedCustomers = (await api.request("/admin/customers?page=1&pageSize=100")).data;
    renderCustomers();
  }

  document.getElementById("customer-search-btn").addEventListener("click", renderCustomers);
  document.getElementById("customer-search").addEventListener("input", renderCustomers);

  await Promise.all([
    loadDashboard(),
    loadOrders(),
    loadCatalogue(),
    loadVouchers(),
    loadCustomers(),
  ]);
})().catch((e) => window.WonderlabUI.message(e.message, true));
