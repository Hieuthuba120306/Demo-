export function resolveDatabaseUrl(env = process.env) {
  if (env.DATABASE_URL) return env.DATABASE_URL;
  if (!env.TIDB_HOST || !env.TIDB_USER || !env.TIDB_PASSWORD) return undefined;
  const url = new URL("mysql://localhost/wonderlab");
  url.hostname = env.TIDB_HOST;
  url.port = env.TIDB_PORT || "4000";
  url.username = encodeURIComponent(env.TIDB_USER);
  url.password = encodeURIComponent(env.TIDB_PASSWORD);
  url.pathname = "/" + (env.TIDB_DATABASE || "wonderlab");
  return url.href;
}

export function databaseSettings(connectionString, env = process.env) {
  const url = new URL(connectionString || resolveDatabaseUrl(env));
  if (url.protocol !== "mysql:" || !/^\/[a-zA-Z0-9_]+$/.test(url.pathname))
    throw new Error("Expected a mysql:// database URL");
  const cloud = url.hostname.endsWith(".tidbcloud.com");
  const dialect = env.DATABASE_DIALECT || (cloud ? "tidb" : "mysql");
  if (!["mysql", "tidb"].includes(dialect))
    throw new Error("DATABASE_DIALECT must be mysql or tidb");
  if (env.DATABASE_SSL && !["true", "false"].includes(env.DATABASE_SSL))
    throw new Error("DATABASE_SSL must be true or false");
  if (cloud && env.DATABASE_SSL === "false")
    throw new Error("TiDB Cloud requires verified TLS");
  return {
    dialect,
    options: {
      host: url.hostname,
      port: Number(url.port || 3306),
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
      connectionLimit: env.VERCEL ? 3 : 10,
      maxIdle: env.VERCEL ? 3 : 10,
      idleTimeout: 5000,
      connectTimeout: 10000,
      charset: "utf8mb4_0900_ai_ci",
      timezone: "Z",
      flags: ["FOUND_ROWS"],
      supportBigNumbers: true,
      bigNumberStrings: true,
      ...(cloud || env.DATABASE_SSL === "true"
        ? { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } }
        : {}),
    },
  };
}
