import { z } from "zod";
import { Router } from "express";
import { transaction } from "./db.js";
import { requireAdmin, slug, ok, fail } from "./http.js";
const measure = maximum => z.number().int().min(1).max(maximum);
const schema = z.array(z.object({ slug, weight: measure(50000), length: measure(200), width: measure(200), height: measure(200) }).strict()).min(1).max(200);
export async function packagingInventory(pool) {
  return (await pool.query("SELECT slug,name,weight,length,width,height FROM products WHERE is_active ORDER BY slug")).rows.map(row => ({ ...row, ready: Boolean(row.weight && row.length && row.width && row.height) }));
}
export async function updatePackaging(pool, input, apply = false) {
  const rows = schema.parse(input);
  if (new Set(rows.map(row => row.slug)).size !== rows.length) fail(422, "DUPLICATE_PRODUCT", "CSV chứa mã sản phẩm trùng nhau.");
  return transaction(pool, async client => {
    const preview = [];
    for (const row of [...rows].sort((a, b) => a.slug.localeCompare(b.slug))) {
      const product = (await client.query("SELECT id,name FROM products WHERE slug=? AND is_active" + (apply ? " FOR UPDATE" : ""), [row.slug])).rows[0];
      if (!product) fail(422, "UNKNOWN_PRODUCT", "Không tìm thấy sản phẩm: " + row.slug);
      preview.push({ ...row, name: product.name });
      if (apply) await client.query("UPDATE products SET weight=?,length=?,width=?,height=? WHERE id=?", [row.weight, row.length, row.width, row.height, product.id]);
    }
    return { applied: apply, count: preview.length, rows: preview };
  });
}
export function packagingRoutes(pool) {
  const r = Router(); r.use(requireAdmin);
  r.get("/", async (_req, res) => ok(res, await packagingInventory(pool)));
  r.post("/", async (req, res) => {
    const body = z.object({ rows: z.array(z.unknown()).max(200), apply: z.boolean().default(false) }).strict().parse(req.body);
    ok(res, await updatePackaging(pool, body.rows, body.apply));
  });
  return r;
}
