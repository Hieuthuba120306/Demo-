import { test, expect } from "@playwright/test";

async function guestCart(page) {
  await page.goto("/product-detail.html?sp=marble-run");
  await page
    .getByRole("button", { name: "Thêm vào giỏ hàng", exact: true })
    .click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await page.goto("/cart.html");
}

test("guest checkout asks for an account and preserves the cart and return destination", async ({ page }) => {
  await guestCart(page);
  const proceed = page.getByRole("link", { name: "Tiến hành đặt hàng" });
  const dialog = page.getByRole("dialog", { name: "Đăng nhập để đặt hàng" });
  await proceed.click();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/cart.html$/);
  await expect(dialog.getByRole("link", { name: "Đăng nhập", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(proceed).toBeFocused();
  await proceed.click();
  await dialog.getByRole("button", { name: "Tiếp tục xem giỏ hàng" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.locator(".cart-page__row")).toHaveCount(1);
  await proceed.click();
  await dialog.getByRole("link", { name: "Đăng ký", exact: true }).click();
  await expect(page).toHaveURL(/account.html\?returnTo=%2Fcheckout.html#register$/);
  await expect(page.locator("[data-auth-panel=register]")).toBeVisible();
  await page.getByRole("tab", { name: "Đăng nhập", exact: true }).click();
  expect(new URL(page.url()).searchParams.get("returnTo")).toBe("/checkout.html");
  await page.goto("/cart.html");
  await expect(page.locator(".cart-page__row")).toHaveCount(1);
  await proceed.click();
  await dialog.getByRole("link", { name: "Đăng nhập", exact: true }).click();
  await expect(page).toHaveURL(/account.html\?returnTo=%2Fcheckout.html#login$/);
  await expect(page.locator("[data-auth-panel=login]")).toBeVisible();
});

test("guest cart supports typed quantities, the main related carousel, totals and removal", async ({
  page,
}) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await guestCart(page);
  const row = page.locator(".cart-page__row").first();
  const price = await row.locator(".cart-page__line-total").innerText();
  const unit = Number(price.replace(/\D/g, ""));
  await row.getByRole("spinbutton").fill("3");
  await row.getByRole("spinbutton").press("Tab");
  await expect(page.locator(".cart-summary")).toContainText("3 sản phẩm");
  await expect(row.locator(".cart-page__line-total")).toHaveText(
    new Intl.NumberFormat("vi-VN").format(unit * 3) + "đ",
  );
  await expect(page.locator("[data-cart-count]").first()).toHaveText("3");
  await page.reload();
  await expect(row.getByRole("spinbutton")).toHaveValue("3");
  await row.getByRole("spinbutton").fill("100");
  await row.getByRole("spinbutton").press("Tab");
  await expect(row.getByRole("spinbutton")).toHaveValue("3");
  await expect(page.locator("[data-cart-message]")).toContainText("Số lượng");
  await expect(page.locator("[data-cart-recommendations]")).toHaveCount(0);
  await expect(page.locator("[data-cart-carousel]")).toBeVisible();
  await expect(page.locator("[data-cart-carousel] [data-slug=marble-run]")).toHaveCount(0);
  const suggestion = page
    .locator("[data-cart-carousel] article")
    .first();
  const name = await suggestion.getByRole("link").last().innerText();
  await suggestion.getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await expect(page.locator(".cart-page__row")).toHaveCount(2);
  await expect(page.locator(".cart-page__list")).toContainText(name);
  await expect(page.locator(".cart-summary")).toContainText("4 sản phẩm");
  await page.setViewportSize({ width: 320, height: 900 });
  const track = page.locator("#related-products-track");
  await page.getByRole("button", { name: "Xem sản phẩm tiếp theo", exact: true }).click();
  await expect.poll(() => track.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    if (width === 320)
      await page.screenshot({
        path: "test-results/cart-checkout-mobile.png",
        fullPage: true,
      });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "test-results/cart-checkout-desktop.png",
    fullPage: true,
  });
  await page
    .locator(".cart-page__row")
    .first()
    .getByRole("button", { name: /^Xóa/ })
    .click();
  await page
    .locator(".cart-page__row")
    .first()
    .getByRole("button", { name: /^Xóa/ })
    .click();
  await expect(page.locator("#cartPageContent")).toContainText(
    "Giỏ hàng đang trống",
  );
  await expect(page.locator(".cart-empty__icon")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Tiến hành đặt hàng" }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("guest cart reports storage failures without changing quantities", async ({ page }) => {
  await guestCart(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "wonderlab_cart_v1") throw new Error("Storage unavailable");
      return original.call(this, key, value);
    };
  });
  const quantity = page.locator(".cart-page__row input").first();
  await quantity.fill("2");
  await quantity.press("Tab");
  await expect(page.locator("[data-cart-message]")).toContainText("Không thể lưu giỏ hàng");
  await expect(quantity).toHaveValue("1");
  await expect(page.locator(".cart-summary")).toContainText("1 sản phẩm");
});

test("guest add rejects quantities above current stock", async ({ page }) => {
  await page.goto("/product-detail.html?sp=marble-run");
  const product = (
    await (await page.request.get("/api/v1/products/marble-run")).json()
  ).data;
  await page.locator("#qty").fill(String(Math.min(product.stock, 20)));
  await page
    .getByRole("button", { name: "Thêm vào giỏ hàng", exact: true })
    .click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText(
    String(Math.min(product.stock, 20)),
  );
  // Use the real product stock as the boundary, independent of earlier test orders.
  await page.locator("#qty").fill("20");
  for (let index = 0; index < Math.ceil(product.stock / 20); index++)
    await page
      .getByRole("button", { name: "Thêm vào giỏ hàng", exact: true })
      .click();
  await expect(page.locator("[data-toast-text]")).toContainText(
    /tồn kho|tối đa 99/,
  );
  const count = Number(
    await page.locator("[data-cart-count]").first().innerText(),
  );
  expect(count).toBeLessThanOrEqual(product.stock);
});

test("checkout reports initialization failures with a retry action", async ({
  page,
}) => {
  await page.route("**/api/v1/shop", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ error: { message: "Cửa hàng tạm gián đoạn" } }),
    }),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/checkout.html");
  await expect(page.locator("[data-page-message]")).toContainText(
    "Cửa hàng tạm gián đoạn",
  );
  await expect(page.getByRole("button", { name: "Thử tải lại" })).toBeVisible();
  expect(errors).toEqual([]);
});

async function customer(page) {
  const email = `cart-checkout-${crypto.randomUUID()}@example.com`;
  const password = "cart checkout browser password";
  const headers = { Origin: "http://127.0.0.1:4181" };
  const registered = await page.request.post("/api/v1/auth/register", {
    headers,
    data: {
      email,
      password,
      firstName: "An",
      lastName: "Nguyễn",
      phone: "0901234567",
      acceptTerms: true,
      billingAddress: {
        addressLine: "12 Đường A",
        ward: "Phường A",
        province: "Hà Nội",
        country: "VN",
      },
    },
  });
  expect(registered.status()).toBe(201);
  const login = await page.request.post("/api/v1/auth/login", {
    headers,
    data: { email, password },
  });
  expect(login.status()).toBe(200);
  const session = (await login.json()).data;
  const product = (
    await (await page.request.get("/api/v1/products/marble-run")).json()
  ).data;
  const writeHeaders = { ...headers, "X-CSRF-Token": session.csrfToken };
  expect(
    (
      await page.request.put("/api/v1/cart/items/" + product.id, {
        headers: writeHeaders,
        data: { quantity: 2 },
      })
    ).status(),
  ).toBe(200);
  return { product, writeHeaders };
}

test("checkout updates across tabs, ignores stale vouchers and saves one order on repeated submit", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { product, writeHeaders } = await customer(page);
  const testCodes = ["XMAS-" + "A".repeat(32), "XMAS-" + "B".repeat(32)];
  await page.route("**/api/v1/me/state", async (route) => {
    const response = await route.fetch();
    const payload = await response.json();
    payload.data.gifts = testCodes.map((code, index) => ({
      code, discountType: "PERCENT", discountValue: (index + 1) * 10, available: true,
    }));
    await route.fulfill({ response, json: payload });
  });
  await page.goto("/cart.html");
  await page.getByRole("link", { name: "Tiến hành đặt hàng" }).click();
  await expect(page).toHaveURL(/checkout.html$/);
  const form = page.locator("[data-checkout-form]");
  await expect(page.locator("[data-checkout-summary]")).toContainText("Số lượng: 2");
  const second = await context.newPage();
  await second.goto("/cart.html");
  await second.locator(".cart-page__row input").fill("3");
  await second.locator(".cart-page__row input").press("Tab");
  await expect(page.locator("[data-checkout-summary]")).toContainText("Số lượng: 3");
  const previewTotal = new Intl.NumberFormat("vi-VN").format(product.price * 3) + "đ";
  await expect(page.locator(".cart-preview__total strong")).toHaveText(previewTotal);
  await expect(second.locator(".cart-preview__total strong")).toHaveText(previewTotal);
  await expect(page.locator("[data-page-message]")).toContainText(
    "Giỏ hàng đã thay đổi",
  );

  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/vouchers/preview", async (route) => {
    const oldSelection = route.request().postDataJSON().code === testCodes[0];
    if (oldSelection) await gate;
    await route.fulfill({ json: { data: { discount: oldSelection ? 10000 : 20000 } } });
  });
  const voucherSelect = page.getByLabel("Thêm mã giảm giá");
  await expect(voucherSelect.locator("option")).toHaveCount(3);
  await voucherSelect.selectOption(testCodes[0]);
  await voucherSelect.selectOption(testCodes[1]);
  await expect(page.locator(".checkout-savings")).toContainText("−20.000đ");
  const oldResponse = page.waitForResponse((response) =>
    response.url().endsWith("/vouchers/preview") &&
    response.request().postDataJSON().code === testCodes[0],
  );
  release();
  await oldResponse;
  await expect(page.locator(".checkout-savings")).toContainText("Giảm 20%");
  await expect(page.locator(".checkout-savings")).toContainText("−20.000đ");
  await voucherSelect.selectOption("");
  await expect(page.locator(".checkout-savings")).toContainText("0đ");
  await form.locator("[name=recipientName]").fill("   ");
  await form.locator("[name=phone]").fill("0901234567");
  await form.locator("[name=province]").fill("Hà Nội");
  await form.locator("[name=ward]").fill("Phường A");
  await form.locator("[name=addressLine]").fill("12 Đường A");
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/api/v1/orders"))
      posts++;
  });
  await form.locator("[type=submit]").click();
  await expect(page.locator("[data-page-message]")).toHaveClass(/error/);
  expect(posts).toBe(0);
  await form.locator("[name=recipientName]").fill("Nguyễn An");
  await form.evaluate((element) => {
    element.requestSubmit();
    element.requestSubmit();
  });
  await page.waitForURL(/orders.html\?id=/);
  expect(posts).toBe(1);
  const orderId = new URL(page.url()).searchParams.get("id");
  const response = await page.request.get("/api/v1/orders/" + orderId);
  const order = (await response.json()).data;
  expect(order.status).toBe("CONFIRMED");
  expect(order.payment.method).toBe("COD");
  expect(order.payment.qrUrl).toBeNull();
  expect(order.items[0].quantity).toBe(3);
  expect(order.items[0].unitPrice).toBe(product.price);
  expect(order.shippingAddress.recipientName).toBe("Nguyễn An");
  await page.goto("/orders.html");
  await expect(page.locator("[data-orders-content]")).toContainText(order.orderCode);
  await expect(page.locator("[data-orders-content]")).toContainText(order.items[0].productName);
  expect(order.total).toBe(
    order.subtotal - order.discountAmount + order.shippingFee,
  );
  const cart = (await (await page.request.get("/api/v1/cart")).json()).data;
  expect(cart.items).toEqual([]);
  await expect(second.locator("#cartPageContent")).toContainText(
    "Giỏ hàng đang trống",
  );
  await second.close();
  expect(
    (
      await page.request.post("/api/v1/orders/" + orderId + "/cancel", {
        headers: writeHeaders,
        data: {},
      })
    ).status(),
  ).toBe(200);
  expect(errors).toEqual([]);
});

test("checkout cart load errors remain recoverable", async ({ page }) => {
  await customer(page);
  await page.route("**/api/v1/cart", (route) =>
    route.fulfill({
      status: 503,
      json: { error: { message: "Không thể tải giỏ hàng" } },
    }),
  );
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/checkout.html");
  await expect(page.locator("[data-page-message]")).toContainText(
    "Không thể tải giỏ hàng",
  );
  await expect(page.getByRole("button", { name: "Thử tải lại" })).toBeVisible();
  await expect(
    page.locator("[data-checkout-form] [type=submit]"),
  ).toBeDisabled();
  expect(errors).toEqual([]);
});
