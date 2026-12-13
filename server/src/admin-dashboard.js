import { Router } from "express";
import { pageSchema, ok } from "./http.js";

export function adminDashboardRoutes(pool) {
  const router = Router();

  router.get("/admin/dashboard", async (req, res) => {
    pageSchema.parse({ page: 1, pageSize: 20 });

    const [
      orders,
      customers,
      products,
      pendingDelivery,
      revenue,
      dailyRevenue,
      topProducts,
      pendingProducts,
      orderStatuses,
    ] = await Promise.all([
      pool.query(
        `SELECT
          COUNT(*) AS total,
          SUM(status IN ('PENDING_PAYMENT','CONFIRMED')) AS awaiting,
          SUM(status IN ('PROCESSING','SHIPPED')) AS fulfilling,
          SUM(status='DELIVERED') AS delivered,
          SUM(status='CANCELLED') AS cancelled
         FROM orders`,
      ),
      pool.query(
        "SELECT COUNT(*) AS total, SUM(is_active=1) AS active FROM users WHERE role='CUSTOMER'",
      ),
      pool.query(
        "SELECT COUNT(*) AS total, SUM(stock=0 AND is_active=1) AS out_of_stock FROM products",
      ),
      pool.query(
        `SELECT
          COALESCE(SUM(oi.quantity), 0) AS total_items,
          COUNT(DISTINCT o.id) AS total_orders
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.status IN ('CONFIRMED', 'PROCESSING')`,
      ),
      pool.query(
        `SELECT COALESCE(SUM(CASE
          WHEN status='PAID' THEN amount
          WHEN status='REFUNDED' THEN -amount
          ELSE 0 END),0) AS total
         FROM payments`,
      ),
      pool.query(
        `SELECT DATE_FORMAT(paid_at,'%Y-%m-%d') AS day,
                SUM(amount) AS revenue
         FROM payments
         WHERE status='PAID' AND paid_at >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
         GROUP BY DATE_FORMAT(paid_at,'%Y-%m-%d')
         ORDER BY day`,
      ),
      pool.query(
        `SELECT oi.product_id, oi.product_name,
                SUM(oi.quantity) AS quantity,
                SUM(oi.line_total) AS gross
         FROM order_items oi
         WHERE EXISTS (
           SELECT 1 FROM payments p
           WHERE p.order_id=oi.order_id AND p.status='PAID'
         )
         GROUP BY oi.product_id, oi.product_name
         ORDER BY quantity DESC, gross DESC
         LIMIT 5`,
      ),
      pool.query(
        `SELECT oi.product_id, oi.product_name,
                SUM(oi.quantity) AS quantity,
                COUNT(DISTINCT o.id) AS order_count
         FROM orders o
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.status IN ('CONFIRMED', 'PROCESSING')
         GROUP BY oi.product_id, oi.product_name
         ORDER BY quantity DESC
         LIMIT 10`,
      ),
      pool.query(
        "SELECT status, COUNT(*) AS count FROM orders GROUP BY status ORDER BY status",
      ),
    ]);

    const shipmentCounts = await pool.query(
      `SELECT
        SUM(status IN ('PENDING','CREATING','UNKNOWN')) AS waiting,
        SUM(status='SHIPPED') AS in_transit,
        SUM(status='DELIVERED') AS delivered
       FROM shipments`,
    );

    ok(res, {
      orders: orders.rows[0],
      customers: customers.rows[0],
      products: products.rows[0],
      pendingDelivery: pendingDelivery.rows[0],
      revenue: revenue.rows[0],
      shipments: shipmentCounts.rows[0],
      dailyRevenue: dailyRevenue.rows,
      topProducts: topProducts.rows,
      pendingProducts: pendingProducts.rows,
      orderStatuses: orderStatuses.rows,
    });
  });

  return router;
}
