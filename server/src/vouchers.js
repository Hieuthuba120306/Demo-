import { z } from "zod";
import { money, text, fail } from "./http.js";
import { voucherDiscount } from "./security.js";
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
