import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

async function ensureSecret(file, supplied, name, minimum = 1) {
  if (supplied && (supplied.length < minimum || /[\r\n\0]/.test(supplied)))
    throw new Error(
      `${name} must contain at least ${minimum} characters and no line breaks.`,
    );
  let value;
  try {
    value = await readFile(file, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (value !== undefined) {
    if (supplied && supplied !== value)
      throw new Error(
        `${name} does not match the saved Docker credential. Keep the original credential; changing it also requires a database password change.`,
      );
    return;
  }
  // Files are readable across the node/mysql UIDs; only the required volumes
  // are mounted in each container, read-only for consumers.
  await writeFile(file, supplied || randomBytes(32).toString("hex"), {
    flag: "wx",
    mode: 0o444,
  });
}

export async function initializeSecrets(
  env = process.env,
  { runtimeDir = "/run/wonderlab", rootDir = "/run/mysql-root" } = {},
) {
  await mkdir(runtimeDir, { recursive: true });
  await mkdir(rootDir, { recursive: true });
  await ensureSecret(
    path.join(runtimeDir, "mysql-password"),
    env.MYSQL_PASSWORD,
    "MYSQL_PASSWORD",
  );
  await ensureSecret(
    path.join(runtimeDir, "auth-rate-secret"),
    env.AUTH_RATE_SECRET,
    "AUTH_RATE_SECRET",
    32,
  );
  await ensureSecret(
    path.join(rootDir, "mysql-root-password"),
    env.MYSQL_ROOT_PASSWORD,
    "MYSQL_ROOT_PASSWORD",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await initializeSecrets();
    console.log("Docker credentials ready; existing credentials preserved.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
