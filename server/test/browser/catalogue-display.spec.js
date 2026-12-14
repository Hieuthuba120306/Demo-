import { test, expect } from "@playwright/test";

test("product details never show the default product while scripts and API data are pending", async ({ page }) => {
  let releaseScript, releaseProduct;
  const scriptGate = new Promise(resolve => { releaseScript = resolve; });
  const productGate = new Promise(resolve => { releaseProduct = resolve; });
  await page.route("**/js/product-detail.js", async route => {
    await scriptGate;
    await route.continue();
  });
  await page.route("**/api/v1/products/marble-run", async route => {
    await productGate;
    await route.continue();
  });
  try {
    await page.goto("/product-detail.html?sp=marble-run", { waitUntil: "commit" });
    await expect(page.locator("[data-product-loading]")).toBeVisible();
    await expect(page.locator("[data-product-root] [data-name]").first()).toBeHidden();
    await expect(page).toHaveTitle("Chi tiết sản phẩm — WONDERLAB");
    const requested = page.waitForRequest(request => new URL(request.url()).pathname === "/api/v1/products/marble-run");
    releaseScript();
    await requested;
    await expect(page.locator("[data-product-loading]")).toBeVisible();
    await expect(page.locator("[data-product-content]")).toBeHidden();
    releaseProduct();
    await expect(page.locator("[data-product-root] [data-name]").first()).toContainText("đường đua bi");
    await expect(page.locator("[data-product-root] [data-name]").first()).toBeVisible();
    await expect(page.locator("[data-product-root]")).toHaveAttribute("aria-busy", "false");
    await expect(page.locator("[data-product-root]")).toHaveAttribute("data-slug", "marble-run");
    await expect(page.locator("[data-product-loading]")).toBeHidden();
    await expect(page.locator("#gallery-main")).toHaveAttribute("src", /marble-run/);
    await expect(page).not.toHaveTitle(/Robot STEM/);
  } finally {
    releaseScript();
    releaseProduct();
  }
});

test("a failed product request shows an error without exposing the template", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/api/v1/products/marble-run", route => route.fulfill({
    status: 503, json: { error: { message: "Cửa hàng tạm gián đoạn" } },
  }));
  await page.goto("/product-detail.html?sp=marble-run");
  await expect(page.locator("[data-product-loading]")).toContainText("Cửa hàng tạm gián đoạn");
  await expect(page.locator("[data-product-loading]")).toHaveAttribute("role", "alert");
  await expect(page.locator("[data-product-content]")).toBeHidden();
  await expect(page.locator("[data-product-root]")).toHaveAttribute("aria-busy", "false");
  await expect(page).not.toHaveTitle(/Robot STEM/);
  expect(errors).toEqual([]);
});

test("static product pages reject unknown slugs instead of showing Robot STEM", async ({ page }) => {
  await page.route("**/api/v1/**", route => route.fulfill({ status: 404, json: {} }));
  await page.goto("/product-detail.html?sp=missing-product");
  await expect(page.locator("[data-product-loading]")).toContainText("Không tìm thấy sản phẩm");
  await expect(page.locator("[data-product-content]")).toBeHidden();
});

// Reviews look the same as the static (GitHub Pages) site: catalogue rating/count, no "sample" labels,
// and real customer reviews from the database are added on top.
test("catalogue reviews from the API render like the static site without claiming a purchase", async ({ page }) => {
  await page.route("**/api/v1/products/marble-run/reviews?*", route => route.fulfill({ json: {
    data: [{ author: "Nội dung cửa hàng", rating: 4, title: "Bản ghi được nhập vào DB", comment: "Nội dung từ API", source: "CATALOGUE", verified: true }],
    meta: { total: 1 },
  } }));
  await page.goto("/product-detail.html?sp=marble-run");
  const expected = await page.evaluate(() => window.WONDERLAB_PRODUCTS["marble-run"].reviewCount);
  await expect(page.locator("[data-reviews-list] .review-card")).toHaveCount(1);
  await expect(page.locator("[data-reviews-list]")).toContainText("Bản ghi được nhập vào DB");
  await expect(page.locator("[data-review-count]").first()).toHaveText(String(expected));
  await expect(page.locator("body")).not.toContainText("Nội dung mẫu từ cửa hàng");
  await expect(page.locator("[data-review-source]")).toHaveCount(0);
  await expect(page.locator(".review-verified-badge")).toHaveCount(0);
});

for (const hasRealReview of [false, true]) {
  test(`reviews ${hasRealReview ? "add actual customer feedback to the catalogue base" : "fall back to static catalogue reviews without storing them"}`, async ({ page }) => {
    const before = await (await page.request.get("/api/v1/products/marble-run/reviews")).json();
    await page.route("**/api/v1/products/marble-run/reviews?*", route => route.fulfill({ json: {
      data: hasRealReview ? [{ author: "Khách đã mua", rating: 5, title: "Đánh giá thật", comment: "Nội dung từ khách hàng thực tế", verified: true }] : [],
      meta: { total: hasRealReview ? 1 : 0 },
    } }));
    await page.goto("/product-detail.html?sp=marble-run");
    const base = await page.evaluate(() => window.WONDERLAB_PRODUCTS["marble-run"]);
    const list = page.locator("[data-reviews-list]");
    await expect(page.locator("[data-review-count]").first()).toHaveText(String(base.reviewCount + (hasRealReview ? 1 : 0)));
    await expect(page.locator("[data-review-source]")).toHaveCount(0);
    if (hasRealReview) {
      await expect(list.locator(".review-card").first()).toContainText("Nội dung từ khách hàng thực tế");
      await expect(list.locator(".review-verified-badge")).toHaveCount(1);
    } else {
      await expect(list.locator(".review-card")).toHaveCount(base.reviews.length);
      await expect(list.locator(".review-verified-badge")).toHaveCount(0);
      const after = await (await page.request.get("/api/v1/products/marble-run/reviews")).json();
      expect(after).toEqual(before);
      for (const width of [320, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
    }
  });
}

test("related product cards keep their own names after the product page loads", async ({ page }) => {
  await page.route("**/api/v1/products/marble-run", async route => {
    await new Promise(resolve => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.goto("/product-detail.html?sp=marble-run");
  const cards = page.locator("[data-related-carousel] [data-product]");
  await expect(cards.first().locator(".p-card__title")).toBeVisible();
  await expect(page.locator("[data-name]").first()).toHaveText(/./);
  const titles = await cards.evaluateAll(items => items.map(item => [item.dataset.name, item.querySelector(".p-card__title")?.textContent.trim()]));
  expect(titles.length).toBeGreaterThan(0);
  for (const [name, title] of titles) expect(title).toBe(name);
});

test("related combos remain visible with old database metadata and retain live prices", async ({ page }) => {
  await page.route("**/api/v1/products?*", async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.data.forEach(product => {
      delete product.related;
      if (product.details) delete product.details.related;
      product.price = 98765;
    });
    await route.fulfill({ response, json: body });
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/product-detail.html?sp=aurora-station-combo");
  const shelf = page.locator("[data-related-carousel]");
  await expect(shelf).toBeVisible();
  await expect(shelf.locator("[data-slug=aurora-color-slider]")).toBeVisible();
  await expect(shelf.locator("[data-slug=aurora-color-slider]")).toHaveAttribute("data-price", "98765");
  await expect(shelf.locator("[data-slug=aurora-station-combo]")).toHaveCount(0);
  expect(errors).toEqual([]);
});

for (const offline of [false, true]) {
  test(`preview checkout requires sign-in with ${offline ? "static hosting" : "a live API"}`, async ({ page }) => {
    if (offline) {
      await page.route("**/api/v1/**", route => route.fulfill({
        status: 404, json: { error: { message: "Static hosting" } },
      }));
    }
    await page.goto("/product-detail.html?sp=marble-run");
    if (offline) {
      await expect(page.locator("[data-reviews-list] .review-card").first()).toBeVisible();
      await expect(page.locator("[data-reviews-list] .review-verified-badge")).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
    await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
    const button = page.locator(".site-head [data-cart-open]");
    const preview = page.locator(".cart-preview");
    await button.hover();
    await preview.getByRole("link", { name: "Thanh toán ngay" }).click();
    const dialog = page.getByRole("dialog", { name: "Đăng nhập để đặt hàng" });
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(/product-detail.html\?sp=marble-run$/);
    await expect(dialog.getByRole("link", { name: "Đăng nhập", exact: true })).toBeFocused();
    await expect(dialog.getByRole("link", { name: "Đăng ký", exact: true })).toHaveAttribute("href", /returnTo=%2Fcheckout.html#register$/);
    await expect(page.locator("[data-checkout-auth]")).toHaveCount(1);
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
    await button.hover();
    await preview.getByRole("link", { name: "Thanh toán ngay" }).click();
    await dialog.getByRole("link", { name: "Xem giỏ hàng", exact: true }).click();
    await expect(page).toHaveURL(/cart.html$/);
    await expect(page.locator(".cart-page__row")).toHaveCount(1);
    await button.hover();
    await preview.getByRole("link", { name: "Thanh toán ngay" }).click();
    await expect(page.locator("[data-checkout-auth]")).toHaveCount(1);
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: "Đăng nhập", exact: true }).click();
    await expect(page).toHaveURL(/account.html\?returnTo=%2Fcheckout.html#login$/);
  });
}

test("signed-in customers can continue from the preview to checkout", async ({ page }) => {
  const headers = { Origin: "http://127.0.0.1:4181" };
  const email = `preview-${crypto.randomUUID()}@example.com`;
  const password = "signed in preview checkout password";
  expect((await page.request.post("/api/v1/auth/register", { headers, data: {
    email, password, firstName: "An", lastName: "Nguyễn", phone: "0901234567", acceptTerms: true,
    billingAddress: { addressLine: "12 Đường A", ward: "Phường A", province: "Hà Nội", country: "VN" },
  } })).status()).toBe(201);
  expect((await page.request.post("/api/v1/auth/login", { headers, data: { email, password } })).status()).toBe(200);
  await page.goto("/product-detail.html?sp=marble-run");
  await page.getByRole("button", { name: "Thêm vào giỏ hàng", exact: true }).click();
  await expect(page.locator("[data-cart-count]").first()).toHaveText("1");
  await page.locator(".site-head [data-cart-open]").hover();
  await page.locator(".cart-preview").getByRole("link", { name: "Thanh toán ngay" }).click();
  await expect(page).toHaveURL(/checkout.html$/);
  await expect(page.locator("[data-checkout-form]")).toBeVisible();
});
