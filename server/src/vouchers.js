import { z } from "zod";
import { money, text, fail } from "./http.js";
import { voucherDiscount } from "./security.js";
import { transaction } from "./db.js";
export const voucherSchema = z
  .object({
    code: text(40)
      .regex(/^[A-Za-z0-9_-]+$/)
      .transform((v) => v.toUpperCase()),
    discountType: z.enum(["PERCENT", "FIXED"]),
    discountValue: money.min(1),
    minOrderAmount: money.default(0),
    maxDiscountAmount: money.min(1).nullable().optional(),
    usageLimit: z.number().int().min(1).nullable().optional(),
    perUserLimit: z.number().int().min(1).nullable().optional(),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    isActive: z.boolean().default(true),
  })
  .strict()
  .refine(
    (v) => Date.parse(v.startsAt) < Date.parse(v.endsAt),
    "Ngày hết hạn phải sau ngày bắt đầu.",
  )
  .refine(
    (v) => v.discountType !== "PERCENT" || v.discountValue <= 100,
    "Phần trăm tối đa 100.",
  );
export const christmasDrawSchema = z.object({
  playId: z.string().regex(/^[a-f0-9]{32}$/),
  box: z.number().int().min(0).max(2),
}).strict();

export async function issueChristmasVoucher(pool, { playId, box }, context = {}) {
  return transaction(pool, async client => {
    if (context.userId) await client.query("SELECT id FROM users WHERE id=? FOR UPDATE", [context.userId]);
    const draw = (await client.query("SELECT * FROM gift_draws WHERE play_id=? FOR UPDATE", [playId])).rows[0];
    if (draw) {
      if (draw.user_id && draw.user_id !== context.userId)
        fail(404, "NOT_FOUND", "Không tìm thấy lượt nhận quà của bạn.");
      if (!draw.user_id && context.userId && (!draw.guest_token_hash || draw.guest_token_hash === context.guestTokenHash))
        await client.query("UPDATE gift_draws SET user_id=?,claimed_at=NOW(3) WHERE play_id=? AND user_id IS NULL", [context.userId, playId]);
      const { rows: [voucher] } = await client.query(
        "SELECT code,discount_value FROM vouchers WHERE id=? AND is_active AND ends_at>NOW(3) FOR UPDATE",
        [draw.voucher_id],
      );
      if (!voucher) fail(409, "VOUCHER_UNAVAILABLE", "Mã quà tặng đã hết hạn.");
      return { code: voucher.code, percent: Number(voucher.discount_value), box: draw.selected_box ?? box };
    }
    const code = ["XMAS-HOP-DO", "XMAS-HOP-XANH", "XMAS-HOP-BIEN"][box];
    const { rows: [voucher] } = await client.query(
      "SELECT id,code,discount_value FROM vouchers WHERE code=? AND is_active AND starts_at<=NOW(3) AND ends_at>NOW(3) FOR UPDATE",
      [code],
    );
    if (!voucher) fail(409, "VOUCHER_UNAVAILABLE", "Mã quà tặng chưa được cấu hình hoặc đã hết hạn.");
    await client.query("INSERT INTO gift_draws(play_id,voucher_id,user_id,guest_token_hash,selected_box,claimed_at) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE play_id=VALUES(play_id)", [playId, voucher.id, context.userId ?? null, context.guestTokenHash ?? null, box, context.userId ? new Date() : null]);
    const savedDraw = (await client.query("SELECT * FROM gift_draws WHERE play_id=? FOR UPDATE", [playId])).rows[0];
    if (savedDraw.user_id && savedDraw.user_id !== context.userId)
      fail(404, "NOT_FOUND", "Không tìm thấy lượt nhận quà của bạn.");
    const { rows: [savedVoucher] } = await client.query(
      "SELECT code,discount_value FROM vouchers WHERE id=? AND is_active AND ends_at>NOW(3) FOR UPDATE",
      [savedDraw.voucher_id],
    );
    if (!savedVoucher) fail(409, "VOUCHER_UNAVAILABLE", "Mã quà tặng đã hết hạn.");
    return { code: savedVoucher.code, percent: Number(savedVoucher.discount_value), box: savedDraw.selected_box ?? box };
  });
}

export async function validVoucher(
  client,
  code,
  userId,
  subtotal,
  lock = false,
) {
  if (!code) return { voucher: null, discount: 0 };
  const {
    rows: [v],
  } = await client.query(
    "SELECT * FROM vouchers WHERE code=?" + (lock ? " FOR UPDATE" : ""),
    [code.toUpperCase()],
  );
  if (
    !v ||
    !v.is_active ||
    v.starts_at > new Date() ||
    v.ends_at <= new Date() ||
    subtotal < v.min_order_amount
  )
    fail(
      409,
      "VOUCHER_UNAVAILABLE",
      "Voucher không hợp lệ hoặc chưa đủ giá trị đơn hàng.",
    );
  // New holiday codes are shared by every customer who wins the matching box.
  // Keep the owner check for legacy per-play XMAS codes created before migration 011.
  if (/^XMAS-[A-F0-9]{32}$/.test(v.code)) {
    const gift = (await client.query("SELECT user_id FROM gift_draws WHERE voucher_id=? AND user_id IS NOT NULL LIMIT 1", [v.id])).rows[0];
    if (gift && gift.user_id !== userId)
      fail(409, "VOUCHER_UNAVAILABLE", "Mã quà tặng không thuộc tài khoản này.");
  }
  const {
    rows: [usage],
  } = await client.query(
    "SELECT count(*) AS total,COALESCE(SUM(user_id=?),0) AS personal FROM voucher_redemptions WHERE voucher_id=? AND status IN ('RESERVED','CONSUMED')",
    [userId, v.id],
  );
  if (
    (v.usage_limit !== null && usage.total >= v.usage_limit) ||
    (v.per_user_limit !== null && usage.personal >= v.per_user_limit)
  )
    fail(409, "VOUCHER_LIMIT", "Voucher đã hết lượt sử dụng.");
  return { voucher: v, discount: voucherDiscount(v, subtotal) };
}
