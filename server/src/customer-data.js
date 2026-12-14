import { Router } from "express";
import { z } from "zod";
import { createHash } from "node:crypto";
import { transaction, insertReturning } from "./db.js";
import { requireAuth, requireCustomer, ok, fail, slug, uuid, text } from "./http.js";
import { claimGuestGifts, claimGiftCode, giftTokenHash } from "./gift-ownership.js";

const draftSchema = z.object({ rating: z.number().int().min(1).max(5), title: text(200), comment: text(3000) }).strict();
const productFields = `p.slug,p.name,p.price,p.original_price,
  COALESCE((SELECT path FROM product_images WHERE product_id=p.id ORDER BY position LIMIT 1),'assets/img/logo-wonderlab.png') AS image`;
async function lockUser(client, userId) {
  await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [userId]);
}
async function findProduct(client, productSlug) {
  const row = (await client.query("SELECT p.id FROM products p JOIN categories c ON c.id=p.category_id WHERE p.slug=? AND p.is_active AND c.is_active", [productSlug])).rows[0];
  if (!row) fail(404, "NOT_FOUND", "Sản phẩm không còn được bán.");
  return row.id;
}
async function addFavorite(client, userId, productId) {
  const found = (await client.query("SELECT product_id FROM user_favorites WHERE user_id=? AND product_id=?", [userId, productId])).rowCount;
  if (!found && (await client.query("SELECT COUNT(*) AS count FROM user_favorites WHERE user_id=?", [userId])).rows[0].count >= 200)
    fail(409, "FAVORITE_LIMIT", "Tối đa 200 sản phẩm yêu thích.");
  await client.query("INSERT INTO user_favorites(user_id,product_id) VALUES(?,?) ON DUPLICATE KEY UPDATE product_id=VALUES(product_id)", [userId, productId]);
}
async function trimRecent(client, userId) {
  const extra = (await client.query("SELECT product_id FROM user_recent_products WHERE user_id=? ORDER BY viewed_at DESC,product_id LIMIT 50,200", [userId])).rows;
  for (const row of extra) await client.query("DELETE FROM user_recent_products WHERE user_id=? AND product_id=?", [userId, row.product_id]);
}
export async function customerState(pool, userId) {
  const [favorites, recent, gifts, drafts] = await Promise.all([
    pool.query(`SELECT ${productFields} FROM user_favorites f JOIN products p ON p.id=f.product_id JOIN categories c ON c.id=p.category_id WHERE f.user_id=? AND p.is_active AND c.is_active ORDER BY f.created_at DESC,p.id`, [userId]),
    pool.query(`SELECT ${productFields},r.viewed_at FROM user_recent_products r JOIN products p ON p.id=r.product_id JOIN categories c ON c.id=p.category_id WHERE r.user_id=? AND p.is_active AND c.is_active ORDER BY r.viewed_at DESC,p.id LIMIT 12`, [userId]),
    pool.query(`SELECT v.code,v.discount_type,v.discount_value,v.ends_at,g.selected_box,g.created_at,
      (v.is_active AND v.starts_at<=NOW(3) AND v.ends_at>NOW(3) AND NOT EXISTS
       (SELECT 1 FROM voucher_redemptions r WHERE r.voucher_id=v.id AND r.user_id=? AND r.status IN ('RESERVED','CONSUMED'))) AS available
      FROM gift_draws g JOIN vouchers v ON v.id=g.voucher_id WHERE g.user_id=? ORDER BY g.created_at DESC,g.play_id LIMIT 100`, [userId, userId]),
    pool.query(`SELECT d.id,d.rating,d.title,d.comment,d.created_at,p.slug,p.name,
      EXISTS(SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=d.user_id AND i.product_id=d.product_id AND o.status='DELIVERED') AS can_publish
      FROM offline_review_drafts d JOIN products p ON p.id=d.product_id WHERE d.user_id=? AND d.status='DRAFT' ORDER BY d.created_at DESC,d.id LIMIT 200`, [userId]),
  ]);
  const uniqueGifts = new Map();
  for (const row of gifts.rows) {
    const gift = uniqueGifts.get(row.code);
    if (!gift || row.created_at > gift.created_at)
      uniqueGifts.set(row.code, { ...row, available: Boolean(row.available) });
  }
  return { userId, favorites: favorites.rows, recent: recent.rows, gifts: [...uniqueGifts.values()], drafts: drafts.rows.map(row => ({ ...row, can_publish: Boolean(row.can_publish) })) };
}

export function customerDataRoutes(pool) {
  const r = Router();
  r.use(requireAuth);
  r.use("/me", requireCustomer);
  r.get("/me/state", async (req, res) => ok(res, await customerState(pool, req.user.id)));
  r.put("/me/favorites/:slug", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await transaction(pool, async c => { await lockUser(c, req.user.id); await addFavorite(c, req.user.id, await findProduct(c, slug.parse(req.params.slug))); });
    ok(res, await customerState(pool, req.user.id));
  });
  r.delete("/me/favorites/:slug", async (req, res) => {
    await pool.query("DELETE f FROM user_favorites f JOIN products p ON p.id=f.product_id WHERE f.user_id=? AND p.slug=?", [req.user.id, slug.parse(req.params.slug)]);
    ok(res, await customerState(pool, req.user.id));
  });
  r.post("/me/recent/:slug", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await transaction(pool, async c => {
      await lockUser(c, req.user.id);
      await c.query("INSERT INTO user_recent_products(user_id,product_id,viewed_at) VALUES(?,?,NOW(3)) ON DUPLICATE KEY UPDATE viewed_at=VALUES(viewed_at)", [req.user.id, await findProduct(c, slug.parse(req.params.slug))]);
      await trimRecent(c, req.user.id);
    });
    ok(res, await customerState(pool, req.user.id));
  });
  r.post("/me/import", async (req, res) => {
    const body = z.object({ favorites: z.array(slug).max(200).default([]), recent: z.array(slug).max(12).default([]), reviews: z.array(draftSchema.extend({ slug })).max(100).default([]) }).strict().parse(req.body);
    const accepted = await transaction(pool, async c => {
      await lockUser(c, req.user.id);
      const result = { favorites: [], recent: [], reviews: [] };
      for (const name of new Set(body.favorites)) {
        const p = (await c.query("SELECT id FROM products WHERE slug=? AND is_active", [name])).rows[0];
        if (!p) continue;
        await addFavorite(c, req.user.id, p.id); result.favorites.push(name);
      }
      for (const [index, name] of body.recent.entries()) {
        const p = (await c.query("SELECT id FROM products WHERE slug=? AND is_active", [name])).rows[0];
        if (!p) continue;
        await c.query("INSERT INTO user_recent_products(user_id,product_id,viewed_at) VALUES(?,?,?) ON DUPLICATE KEY UPDATE viewed_at=GREATEST(viewed_at,VALUES(viewed_at))", [req.user.id, p.id, new Date(1000 + (12 - index) * 1000)]);
        result.recent.push(name);
      }
      await trimRecent(c, req.user.id);
      for (const review of body.reviews) {
        const p = (await c.query("SELECT id FROM products WHERE slug=?", [review.slug])).rows[0];
        if (!p) continue;
        const key = createHash("sha256").update(JSON.stringify([review.slug, review.rating, review.title, review.comment])).digest("hex");
        await c.query("INSERT INTO offline_review_drafts(user_id,product_id,source_key,rating,title,comment) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE source_key=VALUES(source_key)", [req.user.id, p.id, key, review.rating, review.title, review.comment]);
        result.reviews.push({ slug: review.slug, rating: review.rating, title: review.title, comment: review.comment });
      }
      return result;
    });
    ok(res, { accepted, state: await customerState(pool, req.user.id) });
  });
  r.post("/me/gifts/claim", async (req, res) => {
    const body = z.object({ code: z.string().regex(/^(?:XMAS-[A-F0-9]{32}|XMAS-HOP-(?:DO|XANH|BIEN))$/).optional() }).strict().parse(req.body);
    if (body.code) await claimGiftCode(pool, req.user.id, body.code, giftTokenHash(req));
    else await claimGuestGifts(pool, req.user.id, giftTokenHash(req));
    ok(res, await customerState(pool, req.user.id));
  });
  r.patch("/me/review-drafts/:id", async (req, res) => {
    const id = uuid.parse(req.params.id), body = draftSchema.parse(req.body);
    const updated = await pool.query("UPDATE offline_review_drafts SET rating=?,title=?,comment=? WHERE id=? AND user_id=? AND status='DRAFT'", [body.rating, body.title, body.comment, id, req.user.id]);
    if (!updated.rowCount) fail(404, "NOT_FOUND", "Không tìm thấy bản nháp.");
    ok(res, await customerState(pool, req.user.id));
  });
  r.post("/me/review-drafts/:id/publish", async (req, res) => {
    z.object({}).strict().parse(req.body);
    await transaction(pool, async c => {
      await lockUser(c, req.user.id);
      const draft = (await c.query("SELECT * FROM offline_review_drafts WHERE id=? AND user_id=? FOR UPDATE", [uuid.parse(req.params.id), req.user.id])).rows[0];
      if (!draft) fail(404, "NOT_FOUND", "Không tìm thấy bản nháp.");
      if (draft.status === "PUBLISHED") return;
      if (!(await c.query("SELECT 1 FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.user_id=? AND i.product_id=? AND o.status='DELIVERED' LIMIT 1", [req.user.id, draft.product_id])).rowCount)
        fail(403, "PURCHASE_REQUIRED", "Bản nháp đã được lưu. Bạn chỉ có thể đăng đánh giá sau khi nhận sản phẩm.");
      if ((await c.query("SELECT id FROM reviews WHERE user_id=? AND product_id=?", [req.user.id, draft.product_id])).rowCount)
        fail(409, "REVIEW_EXISTS", "Bạn đã có đánh giá cho sản phẩm này. Bản nháp vẫn được giữ.");
      const review = (await insertReturning(c, "reviews", "user_id,product_id,rating,title,comment", "?,?,?,?,?", [req.user.id, draft.product_id, draft.rating, draft.title, draft.comment], "id")).rows[0];
      await c.query("UPDATE offline_review_drafts SET status='PUBLISHED',review_id=? WHERE id=?", [review.id, draft.id]);
    });
    ok(res, await customerState(pool, req.user.id));
  });
  return r;
}
