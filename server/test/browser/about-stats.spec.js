// Test trình duyệt: các con số ở trang Giới thiệu lấy từ API, không phải số viết cứng.
import { test, expect } from "@playwright/test";

test("about page shows the numbers returned by the stats API", async ({ page }) => {
  const stats = (await (await page.request.get("/api/v1/stats/about")).json()).data;
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/about.html");
  const format = (n) => new Intl.NumberFormat("vi-VN").format(n);
  for (const name of ["products", "categories", "models", "customers"])
    await expect(page.locator(`[data-stat-${name}]`)).toHaveText(format(stats[name]));
});

test("about page keeps placeholders when the stats API fails", async ({ page }) => {
  await page.route("**/api/v1/stats/about", (route) => route.fulfill({ status: 503, body: "{}" }));
  await page.goto("/about.html");
  await expect(page.locator("[data-stat-products]")).toHaveText("—");
  await expect(page.locator("[data-stat-customers]")).toHaveText("—");
});
