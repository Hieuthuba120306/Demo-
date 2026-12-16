import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { pathToFileURL } from "node:url";
import { createPool, transaction } from "../src/db.js";
import { modelBySlug } from "../../vue-demo/src/model-map.js";

export async function readCatalogue() {
  const ctx = vm.createContext({ window: {} });
  // Only evaluate these checked-in catalogue files, never paths/input supplied by HTTP.
  for (const file of ["catalogue-meta.js", "product-data.js"]) {
    vm.runInContext(
      await readFile(new URL("../../js/" + file, import.meta.url), "utf8"),
      ctx,
      { timeout: 2000 },
    );
  }
  return JSON.parse(JSON.stringify(ctx.window.products));
}

export async function seed(pool, stock = 20) {
  if (!Number.isInteger(stock) || stock < 0 || stock > 1000000)
    throw new Error("Invalid SEED_STOCK");
  const products = await readCatalogue();
  const packaging = JSON.parse(
    await readFile(new URL("../db/packaging-estimates.json", import.meta.url), "utf8"),
  );
  await transaction(pool, async (client) => {
    for (const product of products) {
      await client.query(
        "INSERT INTO categories(slug,name) VALUES(?,?) ON DUPLICATE KEY UPDATE slug=VALUES(slug)",
        [product.categoryCode, product.category],
      );
      const category = await client.query(
        "SELECT id FROM categories WHERE slug=?",
        [product.categoryCode],
      );
      const {
        price,
        originalPrice = null,
        name,
        summary,
        images,
        reviews,
        rating,
        reviewCount,
        ...details
      } = JSON.parse(JSON.stringify(product));
      const productId = randomUUID();
      await client.query(
        "INSERT INTO products(id,category_id,slug,name,summary,price,original_price,stock,details) VALUES(?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE slug=VALUES(slug)",
        [
          productId,
          category.rows[0].id,
          product.id,
          name,
          summary,
          price,
          originalPrice,
          stock,
          details,
        ],
      );
      if (
        (
          await client.query("SELECT id FROM products WHERE slug=?", [
            product.id,
          ])
        ).rows[0].id !== productId
      )
        continue;
      for (const [position, path] of images.entries())
        await client.query(
          "INSERT INTO product_images(product_id,path,alt,position) VALUES(?,?,?,?)",
          [productId, path, name, position],
        );
    }
    for (const item of packaging)
      await client.query(
        "UPDATE products SET weight=COALESCE(weight,?),length=COALESCE(length,?),width=COALESCE(width,?),height=COALESCE(height,?) WHERE slug=?",
        [item.weight, item.length, item.width, item.height, item.slug],
      );
    // Ghi đường dẫn mô hình 3D (.glb) vào details.model để database biết sản phẩm nào có mô hình
    // (trang Giới thiệu đếm từ đây). Chỉ điền khi sản phẩm chưa có model, không ghi đè dữ liệu đã sửa.
    for (const [slug, model] of Object.entries(modelBySlug))
      await client.query(
        "UPDATE products SET details=JSON_SET(COALESCE(details,JSON_OBJECT()),'$.model',?) WHERE slug=? AND JSON_EXTRACT(details,'$.model') IS NULL",
        [model, slug],
      );
  });
  // Sau catalogue thì nạp blog (bảng blog_* được tạo bởi migration 012_blog.sql).
  await seedBlog(pool);
}

/* Nạp dữ liệu blog ban đầu từ server/db/blog-seed.json (6 bài cũ từng viết cứng trong js/blog.js).
 * - Chủ đề: thêm nếu chưa có; trùng slug thì bỏ qua (ON DUPLICATE KEY không đổi gì).
 * - Bài viết: chỉ nạp khi bảng blog_posts còn trống, để bài Admin đã xóa không bị nạp lại
 *   ở lần chạy seed sau (seed chạy mỗi lần khởi động Docker và khi setup cloud).
 * Tất cả chạy trong một transaction: lỗi giữa chừng thì không ghi gì. */
export async function seedBlog(pool) {
  const data = JSON.parse(
    await readFile(new URL("../db/blog-seed.json", import.meta.url), "utf8"),
  );
  await transaction(pool, async (client) => {
    for (const topic of data.topics)
      await client.query(
        "INSERT INTO blog_topics(id,slug,name,sort_order) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE slug=VALUES(slug)",
        [randomUUID(), topic.slug, topic.name, topic.sortOrder],
      );
    const { rows } = await client.query("SELECT COUNT(*) AS n FROM blog_posts");
    if (Number(rows[0].n)) return;
    // INSERT ... SELECT: lấy topic_id từ slug chủ đề trong file seed; bài mẫu được xuất bản luôn.
    for (const post of data.posts)
      await client.query(
        `INSERT INTO blog_posts(id,slug,topic_id,title,intro,cover_image,sections,cta_label,cta_href,status,published_at)
         SELECT ?,?,id,?,?,?,?,?,?,'PUBLISHED',? FROM blog_topics WHERE slug=?`,
        [
          randomUUID(),
          post.slug,
          post.title,
          post.intro,
          post.coverImage,
          post.sections,
          post.ctaLabel,
          post.ctaHref,
          new Date(post.publishedAt),
          post.topic,
        ],
      );
  });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    await seed(pool, Number(process.env.SEED_STOCK ?? 20));
    console.log(
      "Catalogue seeded; stock is demonstration data. Existing products unchanged.",
    );
  } finally {
    await pool.end();
  }
}
