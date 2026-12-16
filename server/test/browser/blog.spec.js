// Test trình duyệt (Playwright) cho Blog: trang khách xem và luồng Admin viết, xuất bản bài.
// Chạy: npm run test:browser -- blog.spec.js
import { test, expect } from "@playwright/test";
import { unlink } from "node:fs/promises";
import { createTestPool } from "../test-db.js";
import { insertReturning } from "../../src/db.js";
import { hashPassword } from "../../src/security.js";

let pool, admin;
const password = "blog admin browser test";
const stamp = Date.now();
const title = `Bài kiểm thử trình duyệt ${stamp}`;
const slug = `bai-kiem-thu-trinh-duyet-${stamp}`;
// Smallest valid PNG (1×1), uploaded through the media library like a real cover image.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

// Tạo một tài khoản Admin riêng cho test.
test.beforeAll(async () => {
  pool = createTestPool();
  const email = `blog-${crypto.randomUUID()}@example.com`;
  const result = await insertReturning(pool, "users", "email,name,password_hash,role", "?,?,?,?",
    [email, "Biên tập blog", await hashPassword(password), "ADMIN"], "id");
  admin = { id: result.rows[0].id, email };
});

// Dọn dẹp: xóa ảnh bìa đã upload, bài viết và tài khoản test.
test.afterAll(async () => {
  try {
    const cover = (await pool.query("SELECT cover_image FROM blog_posts WHERE slug=?", [slug])).rows[0]?.cover_image;
    if (cover?.startsWith("assets/img/uploads/"))
      await unlink(new URL("../../../" + cover, import.meta.url)).catch(() => {});
    await pool.query("DELETE FROM blog_posts WHERE slug=?", [slug]);
    await pool.query("DELETE FROM users WHERE id=?", [admin.id]);
  } finally {
    await pool?.end();
  }
});

test("storefront blog lists, filters and opens posts from the API", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/blog.html");
  await expect(page.locator("[data-blog-results] li").first()).toBeVisible();
  await expect(page.locator("[data-blog-count]")).toHaveText(/\d+ bài viết/);
  await page.locator("[data-blog-topics]").getByRole("link", { name: "Tin WONDERLAB" }).click();
  await expect(page.locator("#blog-results-title")).toHaveText("Tin WONDERLAB");
  await page.locator("#blog-search").fill("combo giang sinh");
  await page.locator(".blog-search [type=submit]").click();
  await expect(page).toHaveURL(/chu-de=tin-wonderlab/);
  await expect(page.locator("[data-blog-results] li")).toHaveCount(1);
  await page.locator("[data-blog-results] .blog-card__title a").click();
  await expect(page.locator(".blog-article h1")).toHaveText("Ba combo Giáng sinh mới trên WONDERLAB");
  await expect(page.locator(".blog-article h2")).toHaveCount(3);
  await expect(page.locator(".blog-article .c-btn--primary")).toHaveAttribute("href", "products.html?danh-muc=combo");
  await page.goto("/blog.html?bai=khong-ton-tai");
  await expect(page.locator(".blog-article h1")).toHaveText("Không tìm thấy bài viết");
  await page.goto("/index.html");
  await expect(page.locator("[data-featured-posts] li")).toHaveCount(3);
  expect(errors).toEqual([]);
});

test("admin writes a draft with an uploaded cover, publishes it and it appears on the blog", async ({ page, browser }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/account.html#login");
  await page.locator("#login-email").fill(admin.email);
  await page.locator("#login-password").fill(password);
  await page.locator("[data-login-form] [type=submit]").click();
  await expect(page).toHaveURL(/\/admin\.html/);

  await page.getByRole("button", { name: "Blog", exact: true }).click();
  await expect(page.locator("[data-admin-blog-posts] tr").first()).toBeVisible();
  await expect(page.locator("[data-admin-blog-topics] tr")).not.toHaveCount(0);

  await page.getByRole("button", { name: "Viết bài mới" }).click();
  const dialog = page.locator("#blog-dialog");
  await dialog.locator("#b-title").fill(title);
  await expect(dialog.locator("#b-slug")).toHaveValue(slug);
  await dialog.locator("#b-topic").selectOption({ label: "Chơi cùng trẻ" });
  await dialog.locator("#b-intro").fill("Mở đầu <b>không phải HTML</b>.");
  await dialog.locator("#b-section-h-1").fill("Chuẩn bị");
  await dialog.locator("#b-section-b-1").fill("Đoạn đầu tiên.\n\nĐoạn thứ hai.");
  await dialog.getByRole("button", { name: "Thêm mục" }).click();
  await dialog.locator("#b-section-h-2").fill("Cùng chơi");
  await dialog.locator("#b-section-b-2").fill("Một đoạn duy nhất.");
  await dialog.getByRole("button", { name: "Lên", exact: true }).click();
  await expect(dialog.locator("#b-section-h-1")).toHaveValue("Cùng chơi");
  await dialog.locator("#b-cta-label").fill("Xem đồ chơi");
  await dialog.locator("#b-cta-href").fill("products.html");

  // Save without a cover is refused in the form.
  await dialog.getByRole("button", { name: "Lưu bài viết" }).click();
  await expect(dialog.locator("[data-form-message]")).toHaveText("Hãy chọn ảnh bìa cho bài viết.");

  await dialog.getByRole("button", { name: "Chọn ảnh bìa" }).click();
  const media = page.locator("#media-dialog");
  await media.locator("[data-media-file]").setInputFiles({ name: `bia-blog-${stamp}.png`, mimeType: "image/png", buffer: png });
  await expect(media.locator("[data-media-count]")).toContainText("1");
  await media.getByRole("button", { name: "Dùng ảnh đã chọn" }).click();
  await expect(dialog.locator("[data-blog-cover] img")).toHaveAttribute("src", /assets\/img\/uploads\/bia-blog-/);

  await dialog.getByRole("button", { name: "Lưu bài viết" }).click();
  await expect(dialog).toBeHidden();
  const row = page.locator("[data-admin-blog-posts] tr", { hasText: title });
  await expect(row).toContainText("Nháp");

  // Drafts are not public.
  // Admins are sent away from the storefront, so a separate visitor reads the blog.
  const visitor = await browser.newPage();
  visitor.on("pageerror", (error) => errors.push(error.message));
  const draft = await visitor.request.get(`/api/v1/blog/posts/${slug}`);
  expect(draft.status()).toBe(404);

  await row.getByRole("button", { name: "Xuất bản", exact: true }).click();
  await expect(row).toContainText("Đã đăng");

  await visitor.goto(`/blog.html?bai=${slug}`);
  await expect(visitor.locator(".blog-article h1")).toHaveText(title);
  await expect(visitor.locator(".blog-article__intro")).toHaveText("Mở đầu <b>không phải HTML</b>.");
  await expect(visitor.locator(".blog-article h2")).toHaveText(["Cùng chơi", "Chuẩn bị"]);
  await expect(visitor.locator(".blog-article > p:not(.blog-topic):not(.blog-article__intro)")).toHaveText([
    "Một đoạn duy nhất.", "Đoạn đầu tiên.", "Đoạn thứ hai.",
  ]);
  const cover = visitor.locator(".blog-article .blog-cover");
  await expect(cover).toHaveAttribute("src", /assets\/img\/uploads\//);
  expect(await cover.evaluate((img) => img.complete && img.naturalWidth)).toBe(1);
  await expect(visitor.locator(".blog-article .c-btn--primary")).toHaveText("Xem đồ chơi");
  await visitor.close();
  expect(errors).toEqual([]);
});
