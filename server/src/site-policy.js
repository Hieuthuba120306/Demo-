import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const sitePages = [
  "index.html", "about.html", "blog.html", "products.html", "hot-deal.html",
  "product-detail.html", "cart.html", "3d-experience.html", "account.html",
  "checkout.html", "orders.html", "admin.html",
];

export function sitePolicy(nodeEnv) {
  const hashes = sitePages.flatMap((file) => {
    const source = readFileSync(new URL("../../" + file, import.meta.url), "utf8");
    return [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .filter((match) => match[1].trim())
      .map((match) => "'sha256-" + createHash("sha256").update(match[1]).digest("base64") + "'");
  });
  return {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'wasm-unsafe-eval'", ...hashes],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "blob:", "https://images.pexels.com", "https://vietqr.app", "https://qr.sepay.vn"],
      fontSrc: ["'self'"],
      connectSrc: ["'self'", "blob:"],
      mediaSrc: ["'self'", "blob:"],
      workerSrc: ["'self'", "blob:"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: nodeEnv === "production" ? [] : null,
    },
  };
}
