import { insertUniqueReturning } from "./db.js";
import { fail } from "./http.js";
import { digest } from "./security.js";

export async function lockCart(client, userId) {
  await client.query(
    "INSERT INTO carts(user_id) VALUES(?) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id)",
    [userId],
  );
  return (
    await client.query("SELECT id FROM carts WHERE user_id=? FOR UPDATE", [
      userId,
    ])
  ).rows[0].id;
}
export async function getCart(client, userId) {
  const items = (
    await client.query(
      `SELECT p.id AS product_id,p.slug,p.name,p.price,p.stock,p.is_active,cat.is_active AS category_active,c.quantity,
    (SELECT path FROM product_images WHERE product_id=p.id ORDER BY position LIMIT 1) AS image,
    p.weight,p.length,p.width,p.height FROM cart_items c JOIN carts cart ON cart.id=c.cart_id
    JOIN products p ON p.id=c.product_id JOIN categories cat ON cat.id=p.category_id WHERE cart.user_id=? ORDER BY p.id`,
      [userId],
    )
  ).rows;
  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  if (!Number.isSafeInteger(subtotal))
    fail(422, "AMOUNT_TOO_LARGE", "Tổng tiền vượt giới hạn.");
  return { items, subtotal };
}
export async function claimIntent(client, userId, scope, key, payload) {
  const hash = digest(JSON.stringify(payload));
  const inserted = await insertUniqueReturning(
    client,
    "idempotency_keys",
    "user_id,scope,`key`,request_hash",
    "?,?,?,?",
    [userId, scope, key, hash],
  );
  if (inserted.rowCount) return null;
  const old = (
    await client.query(
      "SELECT * FROM idempotency_keys WHERE user_id=? AND scope=? AND `key`=? FOR UPDATE",
      [userId, scope, key],
    )
  ).rows[0];
  if (old.request_hash !== hash)
    fail(409, "IDEMPOTENCY_KEY_REUSED", "Mã yêu cầu đã dùng cho dữ liệu khác.");
  if (!old.result) fail(409, "REQUEST_IN_PROGRESS", "Yêu cầu đang được xử lý.");
  return old;
}
export async function finishIntent(
  client,
  userId,
  scope,
  key,
  result,
  orderId = null,
) {
  await client.query(
    "UPDATE idempotency_keys SET result=?,order_id=? WHERE user_id=? AND scope=? AND `key`=?",
    [JSON.stringify(result), orderId, userId, scope, key],
  );
}
