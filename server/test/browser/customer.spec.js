import { insertReturning } from "../../src/db.js";
import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { createPool } from "../../src/db.js";

test("auth forms remain disabled until slow session initialization finishes and use POST", async ({
  page,
}) => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/shop", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("/account.html", { waitUntil: "domcontentloaded" });
  await expect(
    page.locator("[data-login-form] [name=password]"),
  ).toBeDisabled();
  await expect(
    page.locator("[data-register-form] [type=submit]"),
  ).toBeDisabled();
  await expect(page.locator("[data-register-form]")).toHaveAttribute(
    "method",
    "post",
  );
  release();
  await expect(
    page.locator("[data-register-form] [type=submit]"),
  ).toBeEnabled();
});

test("Customer: guest cart → register/login → checkout → signed SePay event → logout", async ({
  page,
}) => {
  // This test spans two auth forms, checkout recovery and payment polling on a shared dev machine.
  test.setTimeout(120000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://vietqr.app/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="280" height="340"><rect width="280" height="340" fill="white"/><text x="20" y="100">AUTOMATED TEST QR</text></svg>',
    }),
  );
  const email = `browser-${Date.now()}@example.com`,
    password = "wonderlab browser test password";
  await page.goto("/product-detail.html?sp=marble-run", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator("[data-name]").first()).toContainText(
    "đường đua bi",
  );
  await page
    .getByRole("button", { name: "Thêm vào giỏ hàng", exact: true })
    .click();
  await page.goto("/cart.html", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#cartPageContent")).toContainText("đường đua bi");
  await page.getByRole("link", { name: "Tiến hành đặt hàng" }).click();
  await page.getByRole("dialog", { name: "Đăng nhập để đặt hàng" }).getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/account.html/);
  await page.getByRole("tab", { name: "Đăng ký" }).click();
  const register = page.locator("[data-register-form]");
  await register.locator("[name=lastName]").fill("Nguyễn");
  await register.locator("[name=firstName]").fill("An");
  await register.locator("[name=email]").fill(email);
  await register.locator("[name=phone]").fill("0912345678");
  await register.locator("[name=addressLine]").fill("12 Lê Lợi");
  await register.locator("[name=provinceSearch]").fill("ha noi");
  await page.getByRole("option", { name: "Thành phố Hà Nội" }).click();
  await register.locator("[name=wardSearch]").fill("ba dinh");
  await page.getByRole("option", { name: "Phường Ba Đình" }).click();
  await register.locator("[name=password]").fill(password);
  await register.locator("[name=passwordConfirm]").fill(password);
  await register
    .getByRole("button", { name: "Điều khoản của WonderLab" })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Đổi trả và hoàn tiền");
  await page.getByRole("button", { name: "Tôi đã đọc và đồng ý" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(register.locator("[name=acceptTerms]")).toBeChecked();
  const registrationResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/auth/register") &&
      response.request().method() === "POST",
  );
  await register.getByRole("button", { name: "Tạo tài khoản" }).click();
  const registered = await registrationResponse;
  expect(registered.status()).toBe(201);
  await registered.finished();
  await expect(page.locator("[data-page-message]")).toContainText(
    "Tạo tài khoản thành công",
  );
  const login = page.locator("[data-login-form]");
  await login.locator("[name=password]").fill(password);
  await login
    .getByRole("button", { name: "Đăng nhập" })
    .click({ noWaitAfter: true });
  await page.waitForURL(/checkout.html/, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/checkout.html/);
  await page.locator("[name=recipientName]").fill("Nguyễn An");
  await page.locator("[name=phone]").fill("0901234567");
  await page.locator("[name=province]").fill("Hà Nội");
  await page.locator("[name=ward]").fill("Phường A");
  await page.locator("[name=addressLine]").fill("12 Đường Kiểm Thử");
  await expect(page.locator("[data-checkout-summary]")).toContainText(
    "đường đua bi",
  );
  await page.screenshot({
    path: "test-results/checkout-desktop.png",
    fullPage: true,
  });
  await page.getByRole("radio", { name: "QR Banking" }).check();
  let lostResponse = false;
  await page.route("**/api/v1/orders", async (route) => {
    if (route.request().method() === "POST" && !lostResponse) {
      lostResponse = true;
      await route.fetch(); // The order commits, but the browser never receives its response.
      await route.abort("failed");
    } else await route.continue();
  });
  await page
    .getByRole("button", { name: "Đặt hàng" })
    .click();
  await expect(page.locator("[data-page-message]")).toContainText(
    "Nhấn thử lại",
  );
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .getByRole("button", { name: "Đặt hàng" })
    .click({ noWaitAfter: true });
  await page.waitForURL(/orders.html\?id=/, { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/orders\.html\?id=.*&payment=qr$/);
  await expect(
    page.getByRole("heading", { name: "Quét VietQR để thanh toán" }),
  ).toBeVisible();
  const id = new URL(page.url()).searchParams.get("id");
  const pool = createPool(process.env.TEST_DATABASE_URL);
  try {
    const {
      rows: [payment],
    } = await pool.query("SELECT * FROM payments WHERE order_id=?", [id]);
    const raw = JSON.stringify({
      id: Math.floor(Math.random() * 1e12),
      gateway: "Vietcombank",
      accountNumber: "TEST_ONLY_NOT_A_BANK_ACCOUNT",
      code: payment.payment_code,
      transferType: "in",
      transferAmount: payment.amount,
    });
    const timestamp = String(Math.floor(Date.now() / 1000)),
      signature =
        "sha256=" +
        createHmac("sha256", "automated-test-webhook-secret")
          .update(timestamp + "." + raw)
          .digest("hex");
    const response = await fetch(
      "http://127.0.0.1:4181/api/v1/webhooks/sepay",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-SePay-Timestamp": timestamp,
          "X-SePay-Signature": signature,
        },
        body: raw,
      },
    );
    expect(response.status).toBe(200);
  } finally {
    await pool.end();
  }
  await expect(page.locator("[data-orders-content]")).toContainText(
    "Thanh toán: Đã thanh toán",
    { timeout: 10000 },
  );
  await expect(page.locator(".payment-panel")).toHaveCount(0);
  await page.goto("/account.html", { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page.locator("[data-login-form]")).toBeVisible();
  await page.goto("/orders.html", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/account.html/);
  expect(errors).toEqual([]);
});

test("account forms fit desktop and mobile; existing catalogue still renders", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/account.html", { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-login-form]")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (width === 320)
      await page.screenshot({
        path: "test-results/account-mobile.png",
        fullPage: true,
      });
  }
  const inventory = await page.request.get("/api/v1/products?pageSize=1");
  const total = (await inventory.json()).meta.total;
  expect(total).toBeGreaterThanOrEqual(60);
  await page.goto("/products.html");
  await expect(page.locator("[data-product]")).toHaveCount(total);
  expect(errors).toEqual([]);
});

test("3D catalogue remains available with the restricted static file server", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/3d-experience.html");
  await expect(page.locator("[data-model-grid] li").first()).toBeVisible();
  expect(
    await page.locator("[data-model-grid] li").count(),
  ).toBeGreaterThanOrEqual(6);
  expect(errors).toEqual([]);
});
test("a newly created database product renders its own detail rather than the static fallback", async ({
  page,
}) => {
  const pool = createPool(process.env.TEST_DATABASE_URL),
    slug = "browser-new-" + Date.now();
  const category = (
    await pool.query("SELECT id FROM categories WHERE is_active LIMIT 1")
  ).rows[0];
  const product = (
    await insertReturning(
      pool,
      "products",
      "category_id,slug,name,price,stock",
      "?,?,?,123000,2",
      [category.id, slug, "Sản phẩm mới từ database"],
      "id",
    )
  ).rows[0];
  try {
    await page.goto("/product-detail.html?sp=" + slug);
    await expect(page.locator("[data-name]").first()).toHaveText(
      "Sản phẩm mới từ database",
    );
    await expect(page.locator(".buy__prices .price")).toContainText("123.000");
    await expect(page.locator("#gallery-main")).toHaveAttribute(
      "src",
      "assets/img/logo-wonderlab.png",
    );
  } finally {
    await pool.query("DELETE FROM products WHERE id=?", [product.id]);
    await pool.end();
  }
});

test("guest cart rejects excess quantity without losing the existing item", async ({
  page,
}) => {
  // Isolate the per-item cap from the independently tested stock limit.
  await page.route("**/api/v1/products/marble-run", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.stock = 99;
    await route.fulfill({ response, json: body });
  });
  await page.goto("/product-detail.html?sp=marble-run", {
    waitUntil: "domcontentloaded",
  });
  await expect(page.locator("[data-name]").first()).toContainText(
    "đường đua bi",
  );
  await page.locator("#qty").fill("20");
  for (let index = 0; index < 5; index++)
  {
    await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
    await expect(page.locator("[data-cart-count]").first()).toHaveText(String(Math.min(index + 1, 4) * 20));
  }
  await expect(page.locator("[data-toast-text]")).toContainText("tối đa 99");
  await page.goto("/cart.html", { waitUntil: "domcontentloaded" });
  await expect(page.locator("#cartPageContent")).toContainText("80 sản phẩm");
});
