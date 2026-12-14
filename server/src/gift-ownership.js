import * as cookie from "cookie";
import { randomBytes } from "node:crypto";
import { digest } from "./security.js";
import { transaction } from "./db.js";
import { fail } from "./http.js";

const cookieName = "wonderlab_gift_receipt";
export function giftTokenHash(req) {
  const token = cookie.parseCookie(req.headers.cookie ?? "")[cookieName];
  return /^[a-f0-9]{64}$/.test(token ?? "") ? digest(token) : null;
}
export function ensureGiftReceipt(req, res, config) {
  const existing = giftTokenHash(req);
  if (existing) return existing;
  const token = randomBytes(32).toString("hex");
  res.append("Set-Cookie", cookie.stringifySetCookie({ name: cookieName, value: token, httpOnly: true, secure: config.nodeEnv === "production", sameSite: "lax", path: "/api/v1", maxAge: 30 * 86400 }));
  return digest(token);
}
async function claimOne(client, userId, voucherId, tokenHash, explicit) {
  const voucher = (await client.query("SELECT * FROM vouchers WHERE id=? FOR UPDATE", [voucherId])).rows[0];
  const draw = (await client.query("SELECT * FROM gift_draws WHERE voucher_id=? FOR UPDATE", [voucherId])).rows[0];
  if (!draw || (draw.user_id && draw.user_id !== userId)) {
    if (explicit) fail(404, "NOT_FOUND", "Không thể nhận mã quà tặng này.");
    return;
  }
  if (draw.user_id === userId) return;
  if (draw.guest_token_hash ? draw.guest_token_hash !== tokenHash : !explicit) {
    if (explicit) fail(404, "NOT_FOUND", "Mã quà tặng thuộc lượt nhận trên trình duyệt khác.");
    return;
  }
  const used = (await client.query("SELECT 1 FROM voucher_redemptions WHERE voucher_id=? AND status IN ('RESERVED','CONSUMED') LIMIT 1", [voucherId])).rowCount;
  if (!voucher.is_active || voucher.ends_at <= new Date() || used) {
    if (explicit) fail(409, "VOUCHER_UNAVAILABLE", "Mã quà tặng đã hết hạn hoặc đã được dùng.");
    return;
  }
  await client.query("UPDATE gift_draws SET user_id=?,claimed_at=NOW(3) WHERE voucher_id=? AND user_id IS NULL", [userId, voucherId]);
}
export async function claimGuestGifts(pool, userId, tokenHash) {
  if (!tokenHash) return;
  await transaction(pool, async client => {
    await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [userId]);
    await client.query("UPDATE gift_draws SET user_id=?,claimed_at=NOW(3) WHERE guest_token_hash=? AND user_id IS NULL", [userId, tokenHash]);
  });
}
export async function claimGiftCode(pool, userId, code, tokenHash) {
  await transaction(pool, async client => {
    await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [userId]);
    const voucher = (await client.query("SELECT id FROM vouchers WHERE code=?", [code])).rows[0];
    if (!voucher) fail(404, "NOT_FOUND", "Không tìm thấy mã quà tặng.");
    if (/^XMAS-HOP-(DO|XANH|BIEN)$/.test(code)) {
      const draw = (await client.query("SELECT play_id FROM gift_draws WHERE voucher_id=? AND guest_token_hash=? LIMIT 1", [voucher.id, tokenHash])).rows[0];
      if (!draw) fail(404, "NOT_FOUND", "Mã quà tặng thuộc lượt nhận trên trình duyệt khác.");
      await client.query("UPDATE gift_draws SET user_id=?,claimed_at=NOW(3) WHERE voucher_id=? AND guest_token_hash=? AND user_id IS NULL", [userId, voucher.id, tokenHash]);
      return;
    }
    await claimOne(client, userId, voucher.id, tokenHash, true);
  });
}
