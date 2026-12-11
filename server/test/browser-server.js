import { createPool } from "../src/db.js";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { migrate } from "../scripts/migrate.js";
import { seed } from "../scripts/seed.js";
if (
  !process.env.TEST_DATABASE_URL ||
  !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")
)
  throw Error("Dedicated *_test database required");
const pool = createPool(process.env.TEST_DATABASE_URL);
await migrate(pool);
await seed(pool);
await pool.query("TRUNCATE auth_rate_limits");
// Payment tests consume this shared fixture across runs of the persistent test DB.
await pool.query("UPDATE products SET stock=GREATEST(stock,20) WHERE slug='marble-run'");
const config = {
  ...loadConfig(process.env),
  appOrigin: "http://127.0.0.1:4181",
  nodeEnv: "test",
  sepayEnabled: true,
  sepayBank: "Vietcombank",
  sepayGateway: "Vietcombank",
  sepayAccountNumber: "TEST_ONLY_NOT_A_BANK_ACCOUNT",
  sepayAccountName: "AUTOMATED TEST ONLY",
  sepayAuthMode: "hmac",
  sepayWebhookSecret: "automated-test-webhook-secret",
  ghnEnabled: false,
  ghtkEnabled: false,
  viettelPostEnabled: false,
};
const server = createApp(pool, config).listen(4181, "127.0.0.1");
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () =>
    server.close(async () => {
      await pool.end();
      process.exit(0);
    }),
  );
