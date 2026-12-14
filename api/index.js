import { attachDatabasePool, waitUntil } from "@vercel/functions";
import { readFileSync } from "node:fs";
import { createApp } from "../server/src/app.js";
import { createPool } from "../server/src/db.js";
import { loadConfig } from "../server/src/config.js";
import { expireOrders } from "../server/src/orders.js";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
attachDatabasePool(pool.driverPool);
pool.on("error", () => console.error("Database pool connection failed."));
const mediaCatalogue = JSON.parse(readFileSync(
  new URL("../server/generated/media-catalogue.json", import.meta.url), "utf8",
));
const app = createApp(pool, config, {
  databaseMedia: true,
  mediaCatalogue,
  cronSecret: process.env.CRON_SECRET,
});
let nextMaintenance = 0;

export default function handler(req, res) {
  // Hobby cron runs daily. Active API traffic also releases expired orders
  // at most once per minute per warm instance; no always-running timer is needed.
  if (req.url.startsWith("/api/") && Date.now() >= nextMaintenance) {
    nextMaintenance = Date.now() + 60000;
    waitUntil(expireOrders(pool).catch((error) => {
      console.error(JSON.stringify({ worker: "expireOrders", code: error.code || "INTERNAL_ERROR" }));
    }));
  }
  return app(req, res);
}
