import { Router } from "express";
import { ok } from "./http.js";

// Số liệu cho khối "WONDERLAB qua những con số" ở trang Giới thiệu (about.html).
// Mọi con số đếm trực tiếp trong database nên tự cập nhật khi Admin thêm, ẩn sản phẩm
// hay khi có khách đăng ký; API chỉ trả về con số, không trả dữ liệu cá nhân nào.
export async function aboutStats(db) {
  const {
    rows: [row],
  } = await db.query(
    `SELECT
      -- Đồ chơi đang bán: sản phẩm đang hiện và thuộc danh mục đang hiện (giống trang Sản phẩm).
      (SELECT COUNT(*) FROM products p JOIN categories c ON c.id=p.category_id
        WHERE p.is_active AND c.is_active) AS products,
      -- Danh mục đang hiện và có ít nhất một sản phẩm đang bán (danh mục rỗng không tính).
      (SELECT COUNT(*) FROM categories c WHERE c.is_active AND EXISTS
        (SELECT 1 FROM products p WHERE p.category_id=c.id AND p.is_active)) AS categories,
      -- Sản phẩm đang bán có gắn mô hình 3D (đường dẫn file .glb trong details.model).
      (SELECT COUNT(*) FROM products p JOIN categories c ON c.id=p.category_id
        WHERE p.is_active AND c.is_active
          AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p.details,'$.model')),'') NOT IN ('','null')) AS models,
      -- Khách đồng hành: tài khoản khách hàng đang hoạt động (không tính Admin, tài khoản bị khóa).
      (SELECT COUNT(*) FROM users WHERE role='CUSTOMER' AND is_active) AS customers`,
  );
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value)]));
}

export function siteStatsRoutes(pool) {
  const router = Router();
  // GET /stats/about: công khai, không cần đăng nhập.
  router.get("/stats/about", async (_req, res) => ok(res, await aboutStats(pool)));
  return router;
}
