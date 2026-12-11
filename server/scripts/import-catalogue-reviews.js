import { createHash, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createPool, transaction } from "../src/db.js";
import { readCatalogue } from "./seed.js";

export async function importCatalogueReviews(pool, catalogue) {
  const products = catalogue ?? await readCatalogue();
  return transaction(pool, async client => {
    const before = (await client.query("SELECT COUNT(*) AS count FROM catalogue_reviews")).rows[0].count;
    let processed = 0;
    for (const product of products) {
      if (!product.reviews?.length) continue;
      const row = (await client.query("SELECT id FROM products WHERE slug=?", [product.id])).rows[0];
      if (!row) throw new Error("Missing catalogue product: " + product.id);
      for (const [index, review] of product.reviews.entries()) {
        const key = createHash("sha256").update("catalogue:" + product.id + ":" + index).digest("hex");
        await client.query(
          `INSERT INTO catalogue_reviews(id,product_id,source_key,author,rating,title,comment,date_label)
           VALUES(?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
           author=VALUES(author),rating=VALUES(rating),title=VALUES(title),comment=VALUES(comment),date_label=VALUES(date_label)`,
          [randomUUID(), row.id, key, review.author, review.rating, review.title, review.comment, review.date ?? null],
        );
        processed++;
      }
    }
    const total = (await client.query("SELECT COUNT(*) AS count FROM catalogue_reviews")).rows[0].count;
    return { processed, inserted: total - before, total };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pool = createPool(process.env.DATABASE_URL);
  try {
    console.log(JSON.stringify(await importCatalogueReviews(pool)));
  } finally {
    await pool.end();
  }
}
