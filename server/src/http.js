import { z } from "zod";
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const fail = (status, code, message) => {
  throw new ApiError(status, code, message);
};
export const uuid = z.uuid();
export const slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(120);
export const money = z.number().int().min(0).max(1000000000);
export const text = (max = 200) => z.string().trim().min(1).max(max);
export const pageSchema = z.object({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export function camel(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(camel);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [
        k.replace(/_([a-z])/g, (_, s) => s.toUpperCase()),
        camel(v),
      ]),
    );
  return value;
}
export const ok = (res, data, status = 200, meta) =>
  res.status(status).json({ data: camel(data), ...(meta ? { meta } : {}) });
export function requireAuth(req, _res, next) {
  if (!req.user)
    return next(new ApiError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập."));
  next();
}
export function requireAdmin(req, _res, next) {
  if (!req.user)
    return next(new ApiError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập."));
  if (req.user.role !== "ADMIN")
    return next(
      new ApiError(
        403,
        "FORBIDDEN",
        "Bạn không có quyền thực hiện thao tác này.",
      ),
    );
  next();
}
// Admin accounts run the store; shopping (cart, orders, personal data) is for customers only.
export function requireCustomer(req, _res, next) {
  if (!req.user)
    return next(new ApiError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập."));
  if (req.user.role === "ADMIN")
    return next(
      new ApiError(
        403,
        "ADMIN_CANNOT_SHOP",
        "Tài khoản quản trị không dùng giỏ hàng, đặt hàng hay dữ liệu mua sắm.",
      ),
    );
  next();
}
export const notFound = () => fail(404, "NOT_FOUND", "Không tìm thấy dữ liệu.");
// Zod 4 defaults also apply inside optional fields. PATCH preserves omitted values.
export function parsePatch(schema, body) {
  const parsed = schema.partial().parse(body);
  return Object.fromEntries(
    Object.entries(parsed).filter(([key]) => Object.hasOwn(body, key)),
  );
}
