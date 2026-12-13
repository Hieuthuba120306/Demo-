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

test("Admin without a shopping profile lands on a working dashboard and can return to the store", async ({ page }) => {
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
  for (const name of ["Đơn hàng", "Danh mục", "Voucher & KM", "Khách hàng"]) {
    await page.getByRole("button", {name, exact:true}).click();
    await expect(page.locator(".admin-panel:visible")).toHaveCount(1);
  }
  await page.getByRole("link", {name:"Về cửa hàng", exact:true}).click();
  await expect(page).toHaveURL(/\/index\.html$/);
  await expect(page.getByRole("link", {name:"Trang quản trị",exact:true})).toBeVisible();
  expect(errors).toEqual([]);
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
