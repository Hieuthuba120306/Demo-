import { createApp } from "./app.js";
import { createPool } from "./db.js";
import { loadConfig } from "./config.js";
import { expireOrders } from "./orders.js";
const config = loadConfig();
const pool = createPool(config.databaseUrl);
pool.on("error", () => console.error("Database pool connection failed."));
await pool.query("SELECT 1 FROM schema_migrations LIMIT 1");
const server = createApp(pool, config).listen(config.port, () =>
  console.log(`WONDERLAB running at ${config.appOrigin}`),
);
let expiring = false;
const worker = setInterval(async () => {
  if (expiring) return;
  expiring = true;
  try {
    await expireOrders(pool);
  } catch (error) {
    console.error(
      JSON.stringify({
        worker: "expireOrders",
        code: error.code ?? "INTERNAL_ERROR",
      }),
    );
  } finally {
    expiring = false;
  }
}, 15000);
worker.unref();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    clearInterval(worker);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
