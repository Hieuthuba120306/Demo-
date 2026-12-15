import { test, expect } from "@playwright/test";
import { createPool } from "../../src/db.js";

test("opening a gift stores the matching voucher and retains it across reloads", async ({ page }) => {
  const pool = createPool(process.env.TEST_DATABASE_URL);
  try {
    await page.goto("/");
    const dialog = page.locator(".gift-draw");
    await expect(dialog).toBeVisible();
    await dialog.locator("[data-gift-box='1']").click();
    const input = dialog.locator(".gift-draw__reward input");
    await expect(input).toHaveValue(/^XMAS-HOP-(?:DO|XANH|BIEN)$/);
    const code = await input.inputValue();
    const rows = (await pool.query("SELECT discount_value FROM vouchers WHERE code=?", [code])).rows;
    expect(rows).toHaveLength(1);
    await expect(dialog.locator(".gift-draw__prize strong")).toHaveText(rows[0].discount_value + "%");
    await page.reload();
    await expect(input).toHaveValue(code);
    expect((await pool.query("SELECT id FROM vouchers WHERE code=?", [code])).rowCount).toBe(1);
    await dialog.locator(".gift-draw__close").click();
    await page.reload();
    await expect(dialog).toBeHidden();
    expect(await page.evaluate(() => sessionStorage.getItem("wonderlab.christmas.voucher"))).toBe(code);
  } finally {
    await pool.end();
  }
});

test("an offline gift receives a server voucher on reconnect and is usable at checkout", async ({ page }) => {
  const playId = crypto.randomUUID().replaceAll("-", "");
  await page.addInitScript(playId => {
    if (!sessionStorage.getItem("wonderlab.christmas.draw"))
      sessionStorage.setItem("wonderlab.christmas.draw", JSON.stringify({ id: playId, box: 1, result: { percent: 99 }, dismissed: true }));
  }, playId);
  await page.goto("/");
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("wonderlab.christmas.voucher"))).toMatch(/^XMAS-HOP-(?:DO|XANH|BIEN)$/);
  await expect(page.locator(".gift-draw")).toBeHidden();
  const state = await page.evaluate(() => JSON.parse(sessionStorage.getItem("wonderlab.christmas.draw")));
  expect([10, 20, 30]).toContain(state.result.percent);
  const pool = createPool(process.env.TEST_DATABASE_URL);
  try {
    const voucher = (await pool.query("SELECT discount_value FROM vouchers WHERE code=?", [state.result.code])).rows[0];
    expect(voucher.discount_value).toBe(state.result.percent);
    const headers = { Origin: "http://127.0.0.1:4181" };
    const email = `gift-${crypto.randomUUID()}@example.com`;
    const password = "gift voucher checkout password";
    expect((await page.request.post("/api/v1/auth/register", { headers, data: {
      email, password, firstName: "An", lastName: "Nguyễn", phone: "0901234567", acceptTerms: true,
      billingAddress: { addressLine: "12 Đường A", ward: "Phường A", province: "Hà Nội", country: "VN" },
    } })).status()).toBe(201);
    expect((await page.request.post("/api/v1/auth/login", { headers, data: { email, password } })).status()).toBe(200);
    await page.goto("/product-detail.html?sp=marble-run");
    await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
    await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
    await page.goto("/checkout.html");
    const voucherSelect = page.getByLabel("Thêm mã giảm giá");
    await expect(voucherSelect.locator("option", { hasText: "Giảm " + state.result.percent + "%" })).toHaveCount(1);
    await voucherSelect.selectOption(state.result.code);
    const product = (await (await page.request.get("/api/v1/products/marble-run")).json()).data;
    const discount = Math.floor(product.price * state.result.percent / 100);
    const savings = page.locator(".checkout-savings");
    await expect(savings).toContainText("Giảm " + state.result.percent + "%");
    await expect(savings).toContainText("−" + new Intl.NumberFormat("vi-VN").format(discount) + "đ");
  } finally {
    await pool.end();
  }
});
