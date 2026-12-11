import { test, expect } from "@playwright/test";

test("registration address is visible, editable, and supports additional default addresses", async ({ page }) => {
  const email = `address-${crypto.randomUUID()}@example.com`;
  const password = "address registration test password";
  const headers = { Origin: "http://127.0.0.1:4181" };
  const response = await page.request.post("/api/v1/auth/register", { headers, data: {
    email, password, lastName: "Nguyễn", firstName: "An", phone: "0901234567", acceptTerms: true,
    billingAddress: { addressLine: "12 Lê Lợi", ward: "Phường Ba Đình", province: "Hà Nội", country: "VN" },
  } });
  expect(response.status()).toBe(201);
  await page.goto("/account.html#login");
  await page.locator("#login-email").fill(email);
  await page.locator("#login-password").fill(password);
  await page.locator("[data-login-form] [type=submit]").click();
  const list = page.locator("[data-address-list]");
  await expect(list).toContainText("12 Lê Lợi");
  await expect(list).toContainText("Nguyễn An");
  await expect(list).toContainText("0901234567");
  await expect(list).toContainText("Mặc định");
  await list.getByRole("button", { name: "Sửa", exact: true }).click();
  const form = page.locator("[data-address-form]");
  await expect(form.locator("[name=addressLine]")).toHaveValue("12 Lê Lợi");
  await form.locator("[name=addressLine]").fill("34 Lê Lợi");
  await form.getByRole("button", { name: "Lưu địa chỉ" }).click();
  await expect(list).toContainText("34 Lê Lợi");
  await expect(list).not.toContainText("12 Lê Lợi");
  await page.getByRole("button", { name: "Thêm địa chỉ", exact: true }).click();
  await form.locator("[name=addressLine]").fill("56 Đường B");
  await form.locator("[name=ward]").fill("Phường B");
  await form.locator("[name=province]").fill("Hà Nội");
  await form.getByRole("button", { name: "Lưu địa chỉ" }).click();
  await expect(list.locator("li")).toHaveCount(2);
  await list.locator("li").filter({ hasText: "56 Đường B" }).getByRole("button", { name: "Đặt làm mặc định" }).click();
  await expect(list.locator("li").filter({ hasText: "56 Đường B" })).toContainText("Mặc định");
  await page.reload();
  await expect(list.locator("li")).toHaveCount(2);
  await expect(list).toContainText("34 Lê Lợi");
  await expect(list.locator("li").filter({ hasText: "56 Đường B" })).toContainText("Mặc định");
  await page.goto("/product-detail.html?sp=marble-run");
  await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await page.goto("/checkout.html");
  await expect(page.locator("[name=addressLine]")).toHaveValue("56 Đường B");
  await expect(page.locator("[name=savedAddress] option")).toHaveCount(3);
});
