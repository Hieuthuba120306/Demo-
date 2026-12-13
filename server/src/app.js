import express from "express";
import helmet from "helmet";
import { randomUUID, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { ZodError } from "zod";
import {
  authRoutes,
  sessionMiddleware,
  rateLimit,
  customerAdminRoutes,
} from "./auth.js";
import { ok, requireAdmin, ApiError } from "./http.js";
import { catalogueRoutes } from "./catalogue.js";
import { googleRoutes } from "./google.js";
import { commerceRoutes } from "./commerce.js";
import { handleSePay } from "./payments.js";
import { createCarriers } from "./carriers.js";
import { createShipping, shippingRoutes } from "./shipping.js";
import { christmasDrawSchema, issueChristmasVoucher } from "./vouchers.js";
import { ensureGiftReceipt } from "./gift-ownership.js";
import { customerDataRoutes } from "./customer-data.js";
import { packagingRoutes } from "./packaging.js";
import { adminDashboardRoutes } from "./admin-dashboard.js";
import { adminMediaRoutes } from "./admin-media.js";
const root = fileURLToPath(new URL("../../", import.meta.url));
const pages = [
  "index.html",
  "about.html",
  "blog.html",
  "products.html",
  "hot-deal.html",
  "product-detail.html",
  "cart.html",
  "3d-experience.html",
  "account.html",
  "checkout.html",
  "orders.html",
  "admin-packaging.html",
  "admin.html",
];
export function createApp(pool, config, options = {}) {
  const app = express();
  const carriers = createCarriers(config),
    shipping = createShipping(pool, config, carriers);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    req.requestId = randomUUID();
    res.setHeader("X-Request-Id", req.requestId);
    next();
  });
  // Keep existing inline static scripts working with hashes rather than unsafe-inline scripts.
  const hashes = pages.flatMap((file) => {
    try {
      return [
        ...readFileSync(path.join(root, file), "utf8").matchAll(
          /<script\b[^>]*>([\s\S]*?)<\/script>/gi,
        ),
      ]
        .filter((m) => m[1].trim())
        .map(
          (m) =>
            "'sha256-" +
            createHash("sha256").update(m[1]).digest("base64") +
            "'",
        );
    } catch {
      return [];
    }
  });
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // model-viewer's decoder uses WebAssembly; JavaScript eval stays blocked.
          scriptSrc: ["'self'", "'wasm-unsafe-eval'", ...hashes],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: [
            "'self'",
            "data:",
            "blob:",
            "https://images.pexels.com",
            "https://vietqr.app",
            "https://qr.sepay.vn",
          ],
          fontSrc: ["'self'"],
          // Three.js fetches blob URLs for textures embedded in GLB files.
          connectSrc: ["'self'", "blob:"],
          mediaSrc: ["'self'", "blob:"],
          workerSrc: ["'self'", "blob:"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.nodeEnv === "production" ? [] : null,
        },
      },
    }),
  );
  app.post(
    "/api/v1/webhooks/sepay",
    express.raw({ type: "application/json", limit: "64kb" }),
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      await handleSePay(pool, config, req.body, req.headers);
      res.json({ success: true });
    },
  );
  app.use(express.json({ limit: "64kb" }));
  app.use("/api", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.get("/api/v1/health", (_req, res) => ok(res, { status: "ok" }));
  app.get("/api/v1/ready", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
    } catch {
      throw new ApiError(503, "UNAVAILABLE", "Database chưa sẵn sàng.");
    }
    ok(res, { status: "ready" });
  });
  app.use("/api", sessionMiddleware(pool, config));
  app.use("/api", async (req, _res, next) => {
    await rateLimit(pool, config, "api", req.ip, 3000);
    next();
  });
  app.use(
    "/api/v1/auth/google",
    googleRoutes(pool, config, { fetch: options.googleFetch }),
  );
  app.use("/api/v1/auth", authRoutes(pool, config));
  app.use("/api/v1/admin", requireAdmin);
  app.use("/api/v1/admin", customerAdminRoutes(pool));
  app.use("/api/v1/admin/packaging", packagingRoutes(pool));
  app.use("/api/v1/admin/media", adminMediaRoutes(options.mediaRoot ?? root));
  app.use("/api/v1", adminDashboardRoutes(pool));
  app.use("/api/v1", catalogueRoutes(pool));
  app.use("/api/v1", shippingRoutes(pool, config, carriers, shipping));
  app.post("/api/v1/christmas-draw", async (req, res) => {
    const draw = christmasDrawSchema.parse(req.body);
    await rateLimit(pool, config, "christmas-draw", req.ip, 30);
    ok(res, await issueChristmasVoucher(pool, draw, { userId: req.user?.id, guestTokenHash: ensureGiftReceipt(req, res, config) }));
  });
  app.use("/api/v1", customerDataRoutes(pool));
  app.use("/api/v1", commerceRoutes(pool, config, shipping.resolveQuote));
  app.use("/api", () => {
    throw new ApiError(404, "NOT_FOUND", "API không tồn tại.");
  });
  // Existing 3D catalogue imports this public mapping. Expose only this exact file.
  app.get("/vue-demo/src/model-map.js", (_req, res) =>
    res.sendFile(path.join(root, "vue-demo/src/model-map.js")),
  );
  for (const folder of ["assets", "css", "img", "js", "ASSET 3D optimized"])
    app.use(
      "/" + folder,
      express.static(path.join(root, folder), {
        dotfiles: "deny",
        index: false,
      }),
    );
  app.get("/", (_req, res) => res.sendFile(path.join(root, "index.html")));
  for (const file of pages)
    app.get("/" + file, (_req, res, next) =>
      res.sendFile(path.join(root, file), (error) => error && next(error)),
    );
  app.use((_req, res) => res.status(404).send("Không tìm thấy trang."));
  app.use((error, req, res, _next) => {
    let status = 500,
      code = "INTERNAL_ERROR",
      message = "Không thể xử lý yêu cầu lúc này.",
      details;
    if (error instanceof ApiError) {
      ({ status, code, message } = error);
    } else if (error instanceof ZodError) {
      status = 422;
      code = "VALIDATION_ERROR";
      message = "Dữ liệu không hợp lệ.";
      details = error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
    } else if (error.type === "entity.parse.failed") {
      status = 400;
      code = "INVALID_JSON";
      message = "JSON không hợp lệ.";
    } else if (error.type === "entity.too.large") {
      status = 413;
      code = "BODY_TOO_LARGE";
      message = "Dữ liệu quá lớn.";
    } else if (error.code === "ER_DUP_ENTRY") {
      status = 409;
      code = "CONFLICT";
      message = "Dữ liệu đã tồn tại.";
    } else if (
      [
        "ER_NO_REFERENCED_ROW_2",
        "ER_ROW_IS_REFERENCED_2",
        "ER_CHECK_CONSTRAINT_VIOLATED",
        "ER_WARN_DATA_OUT_OF_RANGE",
        "ER_DATA_TOO_LONG",
      ].includes(error.code)
    ) {
      status = 422;
      code = "INVALID_DATA";
      message = "Dữ liệu vi phạm ràng buộc.";
    } else if (error.status === 404 || error.code === "ENOENT") {
      status = 404;
      code = "NOT_FOUND";
      message = "Không tìm thấy trang.";
    } else if (
      [
        "ECONNREFUSED",
        "PROTOCOL_CONNECTION_LOST",
        "ER_CON_COUNT_ERROR",
      ].includes(error.code)
    ) {
      status = 503;
      code = "UNAVAILABLE";
    }
    if (status >= 500)
      console.error(
        JSON.stringify({
          requestId: req.requestId,
          status,
          code: error.code ?? "INTERNAL_ERROR",
        }),
      );
    res.status(status).json({
      error: { code, message, ...(details ? { details } : {}) },
      requestId: req.requestId,
    });
  });
  return app;
}
