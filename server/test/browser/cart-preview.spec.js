import { test, expect } from "@playwright/test";

async function cartWithOneItem(page) {
  await page.goto("/product-detail.html?sp=marble-run");
  await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await page.goto("/cart.html");
}

test("preview, drawer and full cart stay synchronized, including changes from another tab", async ({ page, context }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await cartWithOneItem(page);
  const unit = Number((await page.locator(".cart-page__line-total").innerText()).replace(/\D/g, ""));
  const money = amount => new Intl.NumberFormat("vi-VN").format(amount) + "đ";
  const button = page.locator(".site-head [data-cart-open]");
  const preview = page.locator(".cart-preview");
  await button.hover();
  await expect(preview).toBeVisible();
  await expect(preview.locator(".cart-preview__total strong")).toHaveText(money(unit));
  await preview.getByRole("button", { name: /^Tăng số lượng/ }).click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText("2");
  await expect(page.locator(".cart-page__qty input")).toHaveValue("2");
  await expect(preview.locator(".cart-preview__total strong")).toHaveText(money(unit * 2));
  await expect(preview.getByRole("button", { name: /^Tăng số lượng/ })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(preview).toBeHidden();
  await expect(button).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(preview).toBeVisible();
  await page.keyboard.press("Escape");

  await page.evaluate(() => window.WonderlabCart.open());
  const drawer = page.locator("[data-cart-drawer]");
  await expect(drawer).toBeVisible();
  await expect(drawer.locator("[data-cart-total]")).toHaveText(money(unit * 2));
  await drawer.getByRole("button", { name: /^Giảm số lượng/ }).click();
  await expect(page.locator(".cart-page__qty input")).toHaveValue("1");
  await expect(preview.locator(".cart-preview__total strong")).toHaveText(money(unit));
  await drawer.locator(".icon-btn[data-cart-close]").click();

  const second = await context.newPage();
  await second.goto("/cart.html");
  await second.locator(".cart-page__qty input").fill("3");
  await second.locator(".cart-page__qty input").press("Tab");
  await expect(page.locator("[data-cart-count]").first()).toHaveText("3");
  await expect(preview.locator(".cart-preview__total strong")).toHaveText(money(unit * 3));
  await expect(drawer.locator("[data-cart-total]")).toHaveText(money(unit * 3));
  await expect(page.locator(".cart-page__qty input")).toHaveValue("3");
  await second.close();

  await button.hover();
  await preview.getByRole("button", { name: /^Xóa/ }).click();
  await expect(preview).toContainText("Giỏ hàng đang trống");
  await expect(preview.getByRole("link", { name: "Thanh toán ngay" })).toBeHidden();
  await expect(page.locator(".cart-empty")).toBeVisible();
  await button.click();
  await expect(page).toHaveURL(/cart.html$/);
  expect(errors).toEqual([]);
});

test("failed guest additions do not report success or change the preview", async ({ page }) => {
  await cartWithOneItem(page);
  const before = await page.locator(".cart-preview__total strong").textContent();
  const result = await page.evaluate(async () => {
    const original = Storage.prototype.setItem;
    let events = 0;
    window.addEventListener("wonderlab:cart", () => events++);
    Storage.prototype.setItem = function (key, value) {
      if (key === "wonderlab_cart_v1") throw new Error("Storage unavailable");
      return original.call(this, key, value);
    };
    const success = await window.WonderlabCart.add({ id: "marble-run", qty: 1 });
    return { success, events };
  });
  expect(result).toEqual({ success: false, events: 0 });
  await expect(page.locator("[data-toast-text]")).toContainText("Không thể lưu giỏ hàng");
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await expect(page.locator(".cart-preview__total strong")).toHaveText(before);
  await page.reload();
  await expect(page.locator(".cart-page__qty input")).toHaveValue("1");
  await page.route("**/api/v1/products/marble-run", async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.stock = 1;
    await route.fulfill({ response, json: body });
  });
  const success = await page.evaluate(() => window.WonderlabCart.add({ id: "marble-run", qty: 1 }));
  expect(success).toBe(false);
  await expect(page.locator("[data-toast-text]")).toContainText("vượt tồn kho");
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await expect(page.locator(".cart-preview__total strong")).toHaveText(before);
});
