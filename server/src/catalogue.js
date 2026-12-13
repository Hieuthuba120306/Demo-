import { updateReturning } from "./db.js";
import { insertReturning } from "./db.js";
import { Router } from "express";
import { z } from "zod";
import { transaction } from "./db.js";
import {
  ok,
  fail,
  notFound,
  parsePatch,
  uuid,
  slug,
  money,
  text,
  pageSchema,
  requireAdmin,
  requireAuth,
} from "./http.js";

const resourcePath = z
  .string()
  .max(300)
  .regex(/^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/)
  .refine((v) => !v.includes(".."));
const detailsSchema = z
  .object({
    group: text(100).optional(),
    age: text(80).optional(),
    material: text(200).optional(),
    parts: text(200).optional(),
    partsLabel: text(80).optional(),
    brand: text(80).optional(),
    video: resourcePath.optional(),
    model: resourcePath.optional(),
    specs: z
      .array(z.tuple([text(100), text(1000)]))
      .max(30)
      .optional(),
    body: z
      .array(
        z.union([
          text(5000),
          z.object({ h: text(200) }).strict(),
          z.object({ ul: z.array(text(2000)).max(30) }).strict(),
        ]),
      )
      .max(50)
      .optional(),
    guide: z.array(text(2000)).max(30).optional(),
  })
  .strict();
const productSchema = z
  .object({
    slug,
    name: text(200),
    categoryId: uuid,
    group: text(100).nullable().optional(),
    summary: z.string().max(2000).default(""),
    price: money.min(1),
    originalPrice: money.min(1).nullable().optional(),
    stock: z.number().int().min(0).max(1000000),
    // Shipping quotes need real packed measurements: required on create, never cleared by a patch.
    weight: z.number().int().min(1).max(100000),
    length: z.number().int().min(1).max(200),
    width: z.number().int().min(1).max(200),
    height: z.number().int().min(1).max(200),
    details: detailsSchema.default({}),
    images: z.array(resourcePath).max(20).optional(),
    isActive: z.boolean().default(true),
  })
  .strict();
const categorySchema = z
  .object({ slug, name: text(100), isActive: z.boolean().default(true) })
  .strict();
const reviewSchema = z
  .object({
    rating: z.number().int().min(1).max(5),
    title: text(200),
    comment: text(3000),
  })
  .strict();
export async function patchRow(client, table, id, body, mapping) {
  const entries = Object.entries(body).filter(([key]) => mapping[key]);
  if (!entries.length)
    fail(422, "EMPTY_PATCH", "Cần cung cấp dữ liệu cập nhật.");
  const set = entries.map(([key]) => `${mapping[key]}=?`).join(",");
  const {
    rows: [row],
  } = await updateReturning(
    client,
    `UPDATE ${table} SET ${set} WHERE id=?`,
    [
      ...entries.map(([key, value]) =>
        ["starts_at", "ends_at"].includes(mapping[key])
          ? new Date(value)
          : value,
      ),
      id,
    ],
    `SELECT * FROM ${table} WHERE id=?`,
    [id],
  );
  if (!row) notFound();
  return row;
}
const productSelect = `SELECT p.*,c.name AS category,c.slug AS category_slug,
  CAST(COALESCE(ROUND((
    COALESCE((SELECT SUM(r.rating) FROM reviews r WHERE r.product_id=p.id),0) +
    COALESCE((SELECT SUM(r.rating) FROM catalogue_reviews r WHERE r.product_id=p.id),0)
  ) / NULLIF((SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id) +
             (SELECT COUNT(*) FROM catalogue_reviews r WHERE r.product_id=p.id),0),1),0) AS DOUBLE) AS rating,
  ((SELECT COUNT(*) FROM reviews r WHERE r.product_id=p.id) +
   (SELECT COUNT(*) FROM catalogue_reviews r WHERE r.product_id=p.id)) AS review_count
  FROM products p JOIN categories c ON c.id=p.category_id`;
async function productDtos(client, rows) {
  if (!rows.length) return [];
  const images = (
    await client.query(
      `SELECT product_id,path FROM product_images WHERE product_id IN (${rows.map(() => "?").join(",")}) ORDER BY product_id,position`,
      rows.map((row) => row.id),
    )
  ).rows;
  const grouped = Object.groupBy(images, (image) => image.product_id);
  return rows.map((row) =>
    productDto({
      ...row,
      images: (grouped[row.id] ?? []).map((image) => image.path),
    }),
  );
}
export const productDto = (p) => ({
  ...p.details,
  ...p,
  image: p.images[0] ?? "assets/img/logo-wonderlab.png",
  description: p.summary,
  categoryCode: p.category_slug,
});
export async function getProduct(client, productSlug) {
  const {
    rows: [row],
  } = await client.query(
    productSelect + " WHERE p.slug=? AND p.is_active AND c.is_active",
    [productSlug],
  );
  if (!row) notFound();
  return (await productDtos(client, [row]))[0];
}
export function catalogueRoutes(pool) {
  const router = Router();
  router.get("/admin/categories", requireAdmin, async (_req, res) =>
    ok(res, (await pool.query("SELECT * FROM categories ORDER BY name")).rows),
  );
  router.get("/admin/products", requireAdmin, async (req, res) => {
    const q = pageSchema
      .extend({ q: z.string().max(120).optional() })
      .strict()
      .parse(req.query);
    const search = q.q ? "%" + q.q + "%" : null;
    const rows = (
      await pool.query(
        productSelect +
          " WHERE (? IS NULL OR p.name LIKE ?) ORDER BY p.created_at DESC,p.id LIMIT ? OFFSET ?",
        [search, search, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    const total = (
      await pool.query(
        "SELECT count(*) AS count FROM products p WHERE (? IS NULL OR p.name LIKE ?)",
        [search, search],
      )
    ).rows[0].count;
    ok(res, await productDtos(pool, rows), 200, {
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });
  router.get("/admin/products/:id", requireAdmin, async (req, res) => {
    const row = (
      await pool.query(productSelect + " WHERE p.id=?", [
        uuid.parse(req.params.id),
      ])
    ).rows[0];
    if (!row) notFound();
    ok(res, (await productDtos(pool, [row]))[0]);
  });
  router.get("/categories", async (_req, res) =>
    ok(
      res,
      (
        await pool.query(
          "SELECT * FROM categories WHERE is_active ORDER BY name",
        )
      ).rows,
    ),
  );
  router.get("/products", async (req, res) => {
    const q = pageSchema
      .extend({
        q: z.string().max(120).optional(),
        category: slug.optional(),
        minPrice: z.coerce.number().int().min(0).optional(),
        maxPrice: z.coerce.number().int().min(0).optional(),
        sort: z.enum(["price-asc", "price-desc", "newest"]).default("newest"),
      })
      .strict()
      .parse(req.query);
    const values = [],
      where = ["p.is_active", "c.is_active"];
    for (const [value, expression] of [
      [q.q, "p.name LIKE"],
      [q.category, "c.slug ="],
      [q.minPrice, "p.price >="],
      [q.maxPrice, "p.price <="],
    ])
      if (value !== undefined) {
        values.push(expression.includes("LIKE") ? "%" + value + "%" : value);
        where.push(expression + " ?");
      }
    const clause = " WHERE " + where.join(" AND ");
    const total = (
      await pool.query(
        "SELECT count(*) AS count FROM products p JOIN categories c ON c.id=p.category_id" +
          clause,
        values,
      )
    ).rows[0].count;
    const sort = {
      "price-asc": "p.price ASC",
      "price-desc": "p.price DESC",
      newest: "p.created_at DESC",
    }[q.sort];
    values.push(q.pageSize, (q.page - 1) * q.pageSize);
    const rows = (
      await pool.query(
        productSelect + clause + ` ORDER BY ${sort},p.id LIMIT ? OFFSET ?`,
        values,
      )
    ).rows;
    ok(res, await productDtos(pool, rows), 200, {
      page: q.page,
      pageSize: q.pageSize,
      total,
    });
  });
  router.get("/products/:slug", async (req, res) =>
    ok(res, await getProduct(pool, slug.parse(req.params.slug))),
  );
  router.get("/products/:slug/reviews", async (req, res) => {
    const product = await getProduct(pool, slug.parse(req.params.slug)),
      q = pageSchema.strict().parse(req.query);
    const rows = (
      await pool.query(
        `SELECT * FROM (
          SELECT r.id,r.user_id,r.rating,r.title,r.comment,r.created_at,u.name AS author,
                 TRUE AS verified,'CUSTOMER' AS source,NULL AS date
          FROM reviews r JOIN users u ON u.id=r.user_id WHERE r.product_id=?
          UNION ALL
          SELECT r.id,NULL,r.rating,r.title,r.comment,NULL,r.author,
                 FALSE,'CATALOGUE',r.date_label
          FROM catalogue_reviews r WHERE r.product_id=?
        ) AS feedback ORDER BY created_at DESC,id LIMIT ? OFFSET ?`,
        [product.id, product.id, q.pageSize, (q.page - 1) * q.pageSize],
      )
    ).rows;
    ok(res, rows, 200, {
      page: q.page,
      pageSize: q.pageSize,
      total: product.review_count,
    });
  });
  router.post("/products/:slug/reviews", requireAuth, async (req, res) => {
    const product = await getProduct(pool, slug.parse(req.params.slug)),
      body = reviewSchema.parse(req.body);
    const bought = await pool.query(
      "SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=? AND i.product_id=? AND o.status='DELIVERED' LIMIT 1",
      [req.user.id, product.id],
    );
    if (!bought.rowCount)
      fail(
        403,
        "PURCHASE_REQUIRED",
        "Chỉ khách đã nhận sản phẩm mới được đánh giá.",
      );
    ok(
      res,
      (
        await insertReturning(
          pool,
          "reviews",
          "user_id,product_id,rating,title,comment",
          "?,?,?,?,?",
          [req.user.id, product.id, body.rating, body.title, body.comment],
          "*",
        )
      ).rows[0],
      201,
    );
  });
  router.patch("/reviews/:id", requireAuth, async (req, res) => {
    const id = uuid.parse(req.params.id),
      body = parsePatch(reviewSchema, req.body);
    const owner = (
      await pool.query("SELECT user_id FROM reviews WHERE id=?", [id])
    ).rows[0];
    if (owner?.user_id !== req.user.id) notFound();
    ok(
      res,
      await patchRow(pool, "reviews", id, body, {
        rating: "rating",
        title: "title",
        comment: "comment",
      }),
    );
  });
  router.delete("/reviews/:id", requireAuth, async (req, res) => {
    const { rowCount } = await pool.query(
      "DELETE FROM reviews WHERE id=? AND (user_id=? OR ?)",
      [uuid.parse(req.params.id), req.user.id, req.user.role === "ADMIN"],
    );
    if (!rowCount) notFound();
    res.sendStatus(204);
  });
  router.post("/admin/categories", requireAdmin, async (req, res) => {
    const b = categorySchema.parse(req.body);
    ok(
      res,
      (
        await insertReturning(
          pool,
          "categories",
          "slug,name,is_active",
          "?,?,?",
          [b.slug, b.name, b.isActive],
          "*",
        )
      ).rows[0],
      201,
    );
  });
  router.patch("/admin/categories/:id", requireAdmin, async (req, res) =>
    ok(
      res,
      await patchRow(
        pool,
        "categories",
        uuid.parse(req.params.id),
        parsePatch(categorySchema, req.body),
        { slug: "slug", name: "name", isActive: "is_active" },
      ),
    ),
  );
    router.post("/admin/products", requireAdmin, async (req, res) => {
    const b = productSchema.parse(req.body);
    const details = { ...b.details, ...(b.group ? { group: b.group } : {}) };
    const p = await transaction(pool, async (c) => {
      const {
        rows: [row],
      } = await insertReturning(
        c,
        "products",
        "slug,name,category_id,summary,price,original_price,stock,details,is_active,weight,length,width,height",
        "?,?,?,?,?,?,?,?,?,?,?,?,?",
        [
          b.slug,
          b.name,
          b.categoryId,
          b.summary,
          b.price,
          b.originalPrice ?? null,
          b.stock,
          details,
          b.isActive,
          b.weight,
          b.length,
          b.width,
          b.height,
        ],
        "*",
      );
      for (const [position, img] of (b.images ?? []).entries())
        await c.query(
          "INSERT INTO product_images(product_id,path,position) VALUES(?,?,?)",
          [row.id, img, position],
        );
      return row;
    });
    ok(res, p, 201);
  });

  router.patch("/admin/products/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id),
      b = parsePatch(productSchema, req.body);
    const p = await transaction(pool, async (c) => {
      const { images, group, ...fields } = b;
      const existing = (
        await c.query("SELECT * FROM products WHERE id=? FOR UPDATE", [id])
      ).rows[0];
      if (!existing) notFound();
      if (group !== undefined) {
        const nextDetails = { ...(existing.details || {}), ...(fields.details || {}) };
        if (group) nextDetails.group = group;
        else delete nextDetails.group;
        fields.details = nextDetails;
      }
      let row = existing;
      if (Object.keys(fields).length)
        row = await patchRow(c, "products", id, fields, {
          slug: "slug",
          name: "name",
          categoryId: "category_id",
          summary: "summary",
          price: "price",
          originalPrice: "original_price",
          stock: "stock",
          details: "details",
          isActive: "is_active",
          weight: "weight",
          length: "length",
          width: "width",
          height: "height",
        });
      else if (!images) {
        fail(422, "EMPTY_PATCH", "Cần cung cấp dữ liệu cập nhật.");
      }
      if (images) {
        await c.query("DELETE FROM product_images WHERE product_id=?", [id]);
        for (const [position, img] of images.entries())
          await c.query(
            "INSERT INTO product_images(product_id,path,position) VALUES(?,?,?)",
            [id, img, position],
          );
      }
      return row;
    });
    ok(res, p);
  });

  router.delete("/admin/products/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const deleted = await transaction(pool, async (c) => {
      const product = (
        await c.query("SELECT id,name FROM products WHERE id=? FOR UPDATE", [id])
      ).rows[0];
      if (!product) notFound();
      // Orders and customer reviews keep a hard reference to the product: those products are hidden, not deleted.
      const { orders, reviews } = (
        await c.query(
          "SELECT (SELECT COUNT(DISTINCT order_id) FROM order_items WHERE product_id=?) AS orders, (SELECT COUNT(*) FROM reviews WHERE product_id=?) AS reviews",
          [id, id],
        )
      ).rows[0];
      if (Number(orders) || Number(reviews))
        fail(
          409,
          "PRODUCT_IN_USE",
          `Không thể xóa “${product.name}” vì đã có ${Number(orders) ? Number(orders) + " đơn hàng" : Number(reviews) + " đánh giá"} gắn với sản phẩm này. Hãy dùng nút “Ẩn” để ngừng bán.`,
        );
      await c.query("DELETE FROM products WHERE id=?", [id]);
      return product;
    });
    ok(res, { id: deleted.id, deleted: true });
  });
  return router;
}
