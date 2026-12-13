import { test, expect } from "@playwright/test";
import { createTestPool } from "../test-db.js";
import { insertReturning } from "../../src/db.js";
import { hashPassword } from "../../src/security.js";

let pool;
const users = {};
const password = "admin redirect browser test";

test.beforeAll(async () => {
  pool = createTestPool();
  for (const role of ["ADMIN", "CUSTOMER"]) {
    const email = `redirect-${crypto.randomUUID()}@example.com`;
    const result = await insertReturning(pool, "users",
      "email,name,password_hash,role,first_name,phone,terms_accepted_at",
      "?,?,?,?,?,?,?",
      [email, "Kiểm thử chuyển trang", await hashPassword(password), role,
        role === "CUSTOMER" ? "Khách" : null,
        role === "CUSTOMER" ? "0912345678" : null,
        role === "CUSTOMER" ? new Date() : null], "id");
    users[role] = { id: result.rows[0].id, email };
  }
});

test.afterAll(async () => {
  try {
    for (const user of Object.values(users)) await pool.query("DELETE FROM users WHERE id=?", [user.id]);
  } finally {
    await pool?.end();
  }
});

async function login(page, role, query = "") {
  await page.goto("/account.html" + query + "#login");
  await page.locator("#login-email").fill(users[role].email);
  await page.locator("#login-password").fill(password);
  await page.locator("[data-login-form] [type=submit]").click();
}

test("Admin without a shopping profile lands on a working dashboard and stays out of the storefront", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await login(page, "ADMIN", "?returnTo=%2Forders.html");
  await expect(page).toHaveURL(/\/admin\.html$/);
  await expect(page.locator(".admin-stat")).toHaveCount(5);
  await expect(page.locator("[data-page-message]")).toHaveText("");
  await page.getByRole("button", {name:"Sản phẩm & Nhóm", exact:true}).click();
  const product = page.locator("[data-admin-products] tr").first();
  await expect(product).toBeVisible();
  await product.getByRole("button", {name:"Sửa",exact:true}).click();
  await expect(page.locator("[name=categoryId]")).not.toHaveValue("");
  await page.keyboard.press("Escape");
  for (const name of ["Đơn hàng", "Danh mục", "Voucher & KM", "Khách hàng"]) {
    await page.getByRole("button", {name, exact:true}).click();
    await expect(page.locator(".admin-panel:visible")).toHaveCount(1);
  }
  await expect(page.getByRole("link", {name:"Về cửa hàng"})).toHaveCount(0);
  await expect(page.getByRole("button", {name:"Đăng xuất",exact:true})).toBeVisible();
  await expect(page.getByRole("link", {name:"Tài khoản",exact:true})).toHaveCount(0);
  for (const storefront of ["/index.html", "/products.html", "/cart.html", "/checkout.html", "/orders.html", "/account.html"]) {
    await page.goto(storefront);
    await expect(page).toHaveURL(/\/admin\.html$/);
  }
  for (const path of ["/api/v1/cart", "/api/v1/orders", "/api/v1/me/state"]) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(403);
    expect((await response.json()).error.code).toBe("ADMIN_CANNOT_SHOP");
  }
  expect(errors).toEqual([]);
});

test("Admin reviews a customer's contact details, addresses and orders", async ({ page }) => {
  const customer = users.CUSTOMER;
  await pool.query(
    `INSERT INTO addresses (id,user_id,address_type,recipient_name,phone,address_line,ward,province,country_code,is_default)
     VALUES (UUID(),?,'SHIPPING','Người nhận thử','0987654321','12 Đường Thử','Phường Bến Nghé','TP. Hồ Chí Minh','VN',1)`,
    [customer.id],
  );
  await login(page, "ADMIN");
  await page.getByRole("button", {name:"Khách hàng", exact:true}).click();
  await page.locator("#customer-search").fill("0912345678");
  const row = page.locator("[data-admin-customers] tr", {hasText: customer.email});
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("0912345678");
  await row.getByRole("button", {name:"Xem", exact:true}).click();
  const dialog = page.locator("#customer-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(customer.email);
  await expect(dialog).toContainText("Email & mật khẩu");
  await expect(dialog).toContainText("12 Đường Thử, Phường Bến Nghé, TP. Hồ Chí Minh");
  await expect(dialog).toContainText("Khách chưa đặt đơn nào.");
  expect((await page.request.get("/api/v1/admin/customers/" + users.ADMIN.id)).status()).toBe(404);
});

test("Customer keeps a safe return destination and cannot load Admin data", async ({ page }) => {
  await login(page, "CUSTOMER", "?returnTo=%2Forders.html");
  await expect(page).toHaveURL(/\/orders\.html$/);
  await expect(page.getByRole("link", {name:"Trang quản trị",exact:true})).toHaveCount(0);
  await page.goto("/admin.html");
  await expect(page.locator("[data-page-message]")).toContainText("không có quyền");
  expect((await page.request.get("/api/v1/admin/dashboard")).status()).toBe(403);
  await expect(page.locator(".admin-stat")).toHaveCount(0);
});

test("Customer cannot be redirected to an external site or Admin by returnTo", async ({ page }) => {
  await login(page, "CUSTOMER", "?returnTo=https%3A%2F%2Fexample.com");
  await expect(page.locator("[data-profile]")).toBeVisible();
  await expect(page).toHaveURL(/\/account\.html$/);
  await page.context().clearCookies();
  await login(page, "CUSTOMER", "?returnTo=%2Fadmin.html");
  await expect(page.locator("[data-profile]")).toBeVisible();
  await expect(page).toHaveURL(/\/account\.html$/);
});

test("Guest opening Admin is sent to login", async ({ page }) => {
  await page.goto("/admin.html");
  await expect(page).toHaveURL(/\/account\.html\?returnTo=%2Fadmin.html#login$/);
  await expect(page.locator("[data-login-form]")).toBeVisible();
});

test("Admin editors open as accessible dialogs and keep data after a failed save", async ({ page }) => {
  const suffix = Date.now();
  const categorySlug = `dialog-category-${suffix}`;
  const productSlug = `dialog-product-${suffix}`;
  const voucherCode = `DIALOG-${suffix}`;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await login(page, "ADMIN");
  await expect(page.locator(".admin-stat")).toHaveCount(5);
  try {
    await page.getByRole("button", { name: "Danh mục", exact: true }).click();
    const addCategory = page.getByRole("button", { name: "Thêm danh mục", exact: true });
    await expect(addCategory.locator("svg")).toHaveCount(1);
    await expect(page.locator("#category-dialog")).not.toBeVisible();
    await addCategory.click();
    const category = page.getByRole("dialog", { name: "Thêm danh mục", exact: true });
    await expect(category.locator("#c-name")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(category).not.toBeVisible();
    await expect(addCategory).toBeFocused();
    await addCategory.click();
    await category.locator("#c-name").fill("Danh mục popup " + suffix);
    await category.locator("#c-slug").fill(categorySlug);
    await category.getByRole("button", { name: "Lưu danh mục", exact: true }).click();
    await expect(page.locator("#category-dialog")).not.toBeVisible();
    await expect(page.locator("[data-admin-categories]")).toContainText(categorySlug);

    await page.getByRole("button", { name: "Sản phẩm & Nhóm", exact: true }).click();
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator('[data-panel="products"] td').first().evaluate(el => getComputedStyle(el).whiteSpace)).toBe("nowrap");
    }
    await page.getByRole("button", { name: "Thêm sản phẩm", exact: true }).click();
    const product = page.getByRole("dialog", { name: "Thêm sản phẩm", exact: true });
    await expect(product.locator("#p-name")).toBeFocused();
    await product.locator("#p-name").fill("Sản phẩm popup " + suffix);
    await product.locator("#p-slug").fill(productSlug);
    await product.locator("#p-category").selectOption({ label: "Danh mục popup " + suffix });
    await product.locator("#p-price").fill("125000");
    await product.locator("#p-stock").fill("12");
    await product.locator("#p-weight").fill("450");
    await product.locator("#p-length").fill("24");
    await product.locator("#p-width").fill("18");
    await product.locator("#p-height").fill("6");
    const failSave = route => route.fulfill({ status: 503, json: { error: { message: "Không thể lưu lúc này" } } });
    await page.route("**/api/v1/admin/products", failSave);
    await product.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(product.getByRole("alert")).toContainText("Không thể lưu lúc này");
    await expect(product.locator("#p-name")).toHaveValue("Sản phẩm popup " + suffix);
    await expect(product.getByRole("button", { name: "Lưu sản phẩm", exact: true })).toBeEnabled();
    await page.unroute("**/api/v1/admin/products", failSave);
    await product.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(page.locator("#product-dialog")).not.toBeVisible();
    const row = page.locator("[data-admin-products] tr").filter({ hasText: "Sản phẩm popup " + suffix });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Sửa", exact: true }).click();
    const edit = page.getByRole("dialog");
    await expect(edit.locator("#p-price")).toHaveValue("125000");
    await edit.locator("#p-price").fill("130000");
    await edit.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(page.locator("#product-dialog")).not.toBeVisible();
    await expect(row).toContainText("130.000đ");

    await page.getByRole("button", { name: "Voucher & KM", exact: true }).click();
    await page.getByRole("button", { name: "Thêm voucher", exact: true }).click();
    const voucher = page.getByRole("dialog", { name: "Thêm voucher", exact: true });
    await voucher.locator("#v-code").fill(voucherCode);
    await voucher.locator("#v-value").fill("10");
    await voucher.locator("#v-start").fill(new Date(Date.now() - 86400000).toISOString().slice(0, 16));
    await voucher.locator("#v-end").fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
    await voucher.getByRole("button", { name: "Lưu voucher", exact: true }).click();
    await expect(page.locator("#voucher-dialog")).not.toBeVisible();
    const voucherRow = page.locator("[data-admin-vouchers] tr").filter({ hasText: voucherCode });
    await expect(voucherRow).toContainText("10%");
    await voucherRow.getByRole("button", { name: "Sửa", exact: true }).click();
    await expect(page.getByRole("dialog").locator("#v-value")).toHaveValue("10");
    await page.getByRole("dialog").getByRole("button", { name: "Đóng", exact: true }).click();
    await expect(page.locator("#voucher-dialog")).not.toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await pool.query("DELETE FROM products WHERE slug=?", [productSlug]);
    await pool.query("DELETE FROM categories WHERE slug=?", [categorySlug]);
    await pool.query("DELETE FROM vouchers WHERE code=?", [voucherCode]);
  }
});

test("Admin picks product images from the library or uploads one instead of typing a path", async ({ page }) => {
  const { unlink } = await import("node:fs/promises");
  const productSlug = `picker-product-${Date.now()}`;
  const errors = [];
  let uploadedPath;
  page.on("pageerror", error => errors.push(error.message));
  await login(page, "ADMIN");
  await expect(page.locator(".admin-stat")).toHaveCount(5);
  try {
    await page.getByRole("button", { name: "Sản phẩm & Nhóm", exact: true }).click();
    await page.getByRole("button", { name: "Thêm sản phẩm", exact: true }).click();
    const product = page.getByRole("dialog", { name: "Thêm sản phẩm", exact: true });
    await product.locator("#p-name").fill("Sản phẩm chọn ảnh");
    await expect(product.locator("#p-slug")).toHaveValue("san-pham-chon-anh");
    await product.locator("#p-slug").fill(productSlug);
    await product.locator("#p-price").fill("99000");
    await product.locator("#p-stock").fill("3");
    await expect(product.locator("#p-weight")).toHaveValue("");
    await product.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(product.locator("#p-weight")).toBeFocused();
    await product.locator("#p-weight").fill("300");
    await product.locator("#p-length").fill("20");
    await product.locator("#p-width").fill("15");
    await product.locator("#p-height").fill("5");
    await expect(product.locator("input[name=image]")).toHaveCount(0);

    await product.getByRole("button", { name: "Chọn ảnh", exact: true }).click();
    const media = page.getByRole("dialog", { name: "Thư viện ảnh", exact: true });
    await expect(media.locator(".admin-media__item").first()).toBeVisible();
    const libraryPath = await media.locator(".admin-media__item").first().getAttribute("data-path");
    await media.locator(".admin-media__item").first().click();

    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
    await media.locator("[data-media-file]").setInputFiles({ name: "Ảnh thử nghiệm.png", mimeType: "image/png", buffer: png });
    await expect(media.locator("[data-media-status]")).toContainText("Đã tải lên 1 ảnh");
    await expect(media.locator('.admin-media__item[aria-selected="true"]')).toHaveCount(2);
    await media.getByRole("button", { name: "Dùng ảnh đã chọn", exact: true }).click();
    await expect(media).not.toBeVisible();
    await expect(product.locator(".admin-gallery__item")).toHaveCount(2);
    await expect(product.locator(".admin-gallery__item img").first()).toHaveAttribute("src", libraryPath);
    uploadedPath = await product.locator(".admin-gallery__item img").nth(1).getAttribute("src");
    expect(uploadedPath).toMatch(/^assets\/img\/uploads\/anh-thu-nghiem-[0-9a-f]{6}\.png$/);

    await product.getByRole("button", { name: /^Đặt .* làm ảnh chính$/ }).click();
    await expect(product.locator(".admin-gallery__item img").first()).toHaveAttribute("src", uploadedPath);
    await product.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(page.locator("#product-dialog")).not.toBeVisible();
    const row = page.locator("[data-admin-products] tr").filter({ hasText: productSlug });
    await expect(row.locator("img")).toHaveAttribute("src", uploadedPath);
    const { rows } = await pool.query(
      "SELECT i.path FROM product_images i JOIN products p ON p.id=i.product_id WHERE p.slug=? ORDER BY i.position", [productSlug]);
    expect(rows.map(r => r.path)).toEqual([uploadedPath, libraryPath]);

    const svgStatus = await page.evaluate(async () => (await fetch("/api/v1/admin/media", {
      method: "POST",
      headers: { "Content-Type": "image/svg+xml", "X-CSRF-Token": window.WonderlabAPI.csrfToken },
      body: "<svg onload=alert(1)></svg>",
    })).status);
    expect(svgStatus).toBe(415);
    expect(errors).toEqual([]);
  } finally {
    await pool.query("DELETE FROM products WHERE slug=?", [productSlug]);
    if (uploadedPath) await unlink(new URL("../../../" + uploadedPath, import.meta.url)).catch(() => {});
  }
});

test("Admin deletes an unsold product but is told to hide one that already has orders", async ({ page }) => {
  const productSlug = `delete-product-${Date.now()}`;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const category = (await pool.query("SELECT id FROM categories ORDER BY name LIMIT 1")).rows[0];
  await insertReturning(pool, "products", "slug,name,category_id,summary,price,stock,details,is_active",
    "?,?,?,?,?,?,?,?", [productSlug, "Sản phẩm cần xóa " + productSlug, category.id, "", 50000, 1, {}, true], "id");
  const sold = (await pool.query("SELECT p.id,p.name,p.slug FROM products p JOIN order_items i ON i.product_id=p.id LIMIT 1")).rows[0];
  try {
    await login(page, "ADMIN");
    await expect(page.locator(".admin-stat")).toHaveCount(5);
    await page.getByRole("button", { name: "Sản phẩm & Nhóm", exact: true }).click();
    const row = page.locator("[data-admin-products] tr").filter({ hasText: productSlug });
    await row.getByRole("button", { name: "Xóa", exact: true }).click();
    const confirm = page.getByRole("dialog", { name: /^Xóa vĩnh viễn/ });
    await confirm.getByRole("button", { name: "Quay lại", exact: true }).click();
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Xóa", exact: true }).click();
    await confirm.getByRole("button", { name: "Xóa sản phẩm", exact: true }).click();
    await expect(row).toHaveCount(0);
    await expect(page.locator("[data-page-message]")).toContainText("Đã xóa sản phẩm");
    expect((await pool.query("SELECT id FROM products WHERE slug=?", [productSlug])).rows).toEqual([]);

    if (sold) {
      await page.locator("#product-search").fill(sold.name);
      const soldRow = page.locator("[data-admin-products] tr").filter({ hasText: "/" + sold.slug });
      await soldRow.getByRole("button", { name: "Sửa", exact: true }).click();
      const editor = page.locator("#product-dialog");
      await editor.getByRole("button", { name: "Xóa sản phẩm", exact: true }).click();
      await page.getByRole("dialog", { name: /^Xóa vĩnh viễn/ }).getByRole("button", { name: "Xóa sản phẩm", exact: true }).click();
      await expect(editor.getByRole("alert")).toContainText("đơn hàng");
      await expect(editor).toBeVisible();
      expect((await pool.query("SELECT id FROM products WHERE id=?", [sold.id])).rows).toHaveLength(1);
    }
    expect(errors).toEqual([]);
  } finally {
    await pool.query("DELETE FROM products WHERE slug=?", [productSlug]);
  }
});

test("Packaging lives inside Admin and missing measurements are entered from the product editor", async ({ page }) => {
  const productSlug = `packaging-product-${Date.now()}`;
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const category = (await pool.query("SELECT id FROM categories ORDER BY name LIMIT 1")).rows[0];
  await insertReturning(pool, "products", "slug,name,category_id,summary,price,stock,details,is_active",
    "?,?,?,?,?,?,?,?", [productSlug, "Đóng gói " + productSlug, category.id, "", 50000, 4, {}, true], "id");
  try {
    await login(page, "ADMIN");
    await expect(page.locator(".admin-stat")).toHaveCount(5);
    await page.goto("/admin.html#packaging");
    const panel = page.locator('[data-panel="packaging"]');
    await expect(panel).toBeVisible();
    await expect(panel.locator("[data-packaging-summary]")).toContainText("sản phẩm đang bán đã đủ số đo");
    await expect(page.getByRole("link", { name: "Quy cách đóng gói" })).toHaveCount(0);

    await panel.getByRole("button", { name: "Còn thiếu số đo", exact: true }).click();
    await panel.locator("[data-packaging-search]").fill(productSlug);
    const row = panel.locator("[data-packaging-rows] tr").filter({ hasText: productSlug });
    await expect(row).toContainText("Thiếu số đo");
    await row.getByRole("button", { name: "Nhập số đo", exact: true }).click();
    const editor = page.locator("#product-dialog");
    await expect(editor.locator("#p-weight")).toBeFocused();
    await expect(editor.locator("#p-weight")).toHaveValue("");
    await editor.locator("#p-weight").fill("350");
    await editor.locator("#p-length").fill("20");
    await editor.locator("#p-width").fill("15");
    await editor.locator("#p-height").fill("8");
    await editor.getByRole("button", { name: "Lưu sản phẩm", exact: true }).click();
    await expect(editor).not.toBeVisible();
    await panel.getByRole("button", { name: "Đã đủ", exact: true }).click();
    await expect(row).toContainText("20 × 15 × 8 cm");
    await expect(row).toContainText("Đủ số đo");
    expect((await pool.query("SELECT weight,length,width,height FROM products WHERE slug=?", [productSlug])).rows[0])
      .toEqual({ weight: 350, length: 20, width: 15, height: 8 });
    expect(errors).toEqual([]);
  } finally {
    await pool.query("DELETE FROM products WHERE slug=?", [productSlug]);
  }
});

test("Admin shipment buttons call shipment endpoints that exist", async ({ page }) => {
  await login(page, "ADMIN");
  await expect(page.locator(".admin-stat")).toHaveCount(5);
  const missingOrder = crypto.randomUUID();
  const results = await page.evaluate(async (id) => {
    const send = async (path) => {
      const response = await fetch("/api/v1" + path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": window.WonderlabAPI.csrfToken },
        body: JSON.stringify(path.endsWith("/sync") ? {} : { carrier: "GHN" }),
      });
      return { status: response.status, message: (await response.json()).error?.message };
    };
    return [await send(`/admin/orders/${id}/shipment`), await send(`/admin/orders/${id}/shipment/sync`)];
  }, missingOrder);
  for (const result of results) {
    // The route exists and looked for the order; an unknown route answers "API không tồn tại."
    expect(result.status).toBe(404);
    expect(result.message).not.toBe("API không tồn tại.");
  }
});
