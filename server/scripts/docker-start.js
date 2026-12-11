import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

export function dockerEnvironment(env, password, rateSecret) {
  const databaseUrl = `mysql://wonderlab:${encodeURIComponent(password)}@db:3306/`;
  const result = {
    ...env,
    DATABASE_URL: databaseUrl + "wonderlab",
    TEST_DATABASE_URL: databaseUrl + "wonderlab_test",
    AUTH_RATE_SECRET: rateSecret,
  };
  delete result.MYSQL_ROOT_PASSWORD;
  return result;
}

async function start() {
  const [password, rateSecret] = await Promise.all([
    readFile("/run/wonderlab/mysql-password", "utf8"),
    readFile("/run/wonderlab/auth-rate-secret", "utf8"),
  ]);
  const env = dockerEnvironment(process.env, password, rateSecret);
  delete process.env.MYSQL_ROOT_PASSWORD;
  Object.assign(process.env, env);
  if (process.argv[2] === "admin") {
    await import("./create-admin.js");
    return;
  }
  const [{ createPool }, { loadConfig }, { migrate }, { seed }] =
    await Promise.all([
      import("../src/db.js"),
      import("../src/config.js"),
      import("./migrate.js"),
      import("./seed.js"),
    ]);
  // Validate configuration before changing the schema or importing the catalogue.
  const config = loadConfig();
  const pool = createPool(config.databaseUrl);
  try {
    await migrate(pool);
    console.log("Migrations applied.");
    await seed(pool, Number(process.env.SEED_STOCK ?? 20));
    console.log("Catalogue ready; existing products and stock preserved.");
  } finally {
    await pool.end();
  }
  await import("../src/server.js");
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await start();
  } catch (error) {
    // A driver error may contain connection details; log only its code.
    console.error("Docker startup failed:", error.code || error.name);
    if (error.name === "ZodError")
      console.error(
        "Check the optional .env configuration against .env.example.",
      );
    process.exitCode = 1;
  }
}
