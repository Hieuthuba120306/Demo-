import { test, expect } from "@playwright/test";

test("sale prices replace stale guest prices and persist through sign-in and checkout", async ({ page }) => {
  const product = (await (await page.request.get("/api/v1/products/marble-run")).json()).data;
  expect(product.originalPrice).toBeGreaterThan(product.price);
  const money = value => new Intl.NumberFormat("vi-VN").format(value) + "đ";
  await page.goto("/cart.html");
  await page.evaluate(product => {
    localStorage.setItem("wonderlab_cart_v1", JSON.stringify([{
      id: product.slug, name: product.name, price: product.originalPrice, qty: 2,
      img: product.image, url: "product-detail.html?sp=" + product.slug,
    }]));
  }, product);
  await page.reload();
  await expect(page.locator(".cart-page__line-total")).toHaveText(money(product.price * 2));
  await expect(page.locator(".cart-preview__total strong")).toHaveText(money(product.price * 2));
  const headers = { Origin: "http://127.0.0.1:4181" };
  const email = `sale-checkout-${crypto.randomUUID()}@example.com`;
  const password = "sale checkout browser password";
  const registered = await page.request.post("/api/v1/auth/register", { headers, data: {
    email, password, firstName: "An", lastName: "Nguyễn", phone: "0901234567", acceptTerms: true,
    billingAddress: { addressLine: "12 Đường A", ward: "Phường A", province: "Hà Nội", country: "VN" },
  } });
  expect(registered.status()).toBe(201);
  await page.goto("/account.html?returnTo=%2Fcheckout.html#login");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.locator("[data-login-form] [type=submit]").click();
  await page.waitForURL(/checkout.html$/);
  await expect(page.locator("[data-checkout-summary]")).toContainText(money(product.price * 2));
  await expect(page.locator("[name=addressLine]")).toHaveValue("12 Đường A");
  await page.locator("[data-checkout-form] [type=submit]").click();
  await page.waitForURL(/orders.html\?id=/);
  const id = new URL(page.url()).searchParams.get("id");
  const order = (await (await page.request.get("/api/v1/orders/" + id)).json()).data;
  expect(order.items[0].unitPrice).toBe(product.price);
  expect(order.items[0].quantity).toBe(2);
  expect(order.subtotal).toBe(product.price * 2);
  expect(order.total).toBe(order.subtotal + order.shippingFee);
  const shop = (await (await page.request.get("/api/v1/shop")).json()).data;
  expect((await page.request.post("/api/v1/orders/" + id + "/cancel", {
    headers: { ...headers, "X-CSRF-Token": shop.csrfToken }, data: {},
  })).status()).toBe(200);
});
