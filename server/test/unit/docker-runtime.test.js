import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { initializeSecrets } from "../../scripts/docker-init.js";
import { dockerEnvironment } from "../../scripts/docker-start.js";

test("Docker bootstrap generates separate persistent secrets without an env file", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "wonderlab-docker-test-"));
  try {
    const locations = {
      runtimeDir: path.join(dir, "runtime"),
      rootDir: path.join(dir, "root"),
    };
    await initializeSecrets({}, locations);
    const password = await readFile(
      path.join(locations.runtimeDir, "mysql-password"),
      "utf8",
    );
    const rate = await readFile(
      path.join(locations.runtimeDir, "auth-rate-secret"),
      "utf8",
    );
    const root = await readFile(
      path.join(locations.rootDir, "mysql-root-password"),
      "utf8",
    );
    assert.match(password, /^[a-f0-9]{64}$/);
    assert.equal(new Set([password, rate, root]).size, 3);
    await initializeSecrets({}, locations);
    assert.equal(
      await readFile(path.join(locations.runtimeDir, "mysql-password"), "utf8"),
      password,
    );
    await assert.rejects(
      initializeSecrets({ MYSQL_PASSWORD: "changed-password" }, locations),
      /does not match/,
    );
    assert.equal(
      await readFile(path.join(locations.runtimeDir, "mysql-password"), "utf8"),
      password,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Docker bootstrap preserves supplied credentials and rejects invalid ones", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "wonderlab-docker-test-"));
  try {
    const locations = {
      runtimeDir: path.join(dir, "runtime"),
      rootDir: path.join(dir, "root"),
    };
    const env = {
      MYSQL_PASSWORD: "existing-db-password",
      MYSQL_ROOT_PASSWORD: "existing-root-password",
      AUTH_RATE_SECRET: "existing-rate-secret-with-at-least-32-characters",
    };
    await initializeSecrets(env, locations);
    assert.equal(
      await readFile(path.join(locations.runtimeDir, "mysql-password"), "utf8"),
      env.MYSQL_PASSWORD,
    );
    assert.equal(
      await readFile(
        path.join(locations.runtimeDir, "auth-rate-secret"),
        "utf8",
      ),
      env.AUTH_RATE_SECRET,
    );
    await assert.rejects(
      initializeSecrets(
        { AUTH_RATE_SECRET: "short" },
        {
          runtimeDir: path.join(dir, "bad"),
          rootDir: path.join(dir, "bad-root"),
        },
      ),
      /AUTH_RATE_SECRET/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Docker runtime uses service DNS and encodes passwords instead of a host database URL", () => {
  const env = dockerEnvironment(
    {
      DATABASE_URL: "mysql://host-only.invalid/local",
      APP_ORIGIN: "http://localhost:4180",
      MYSQL_ROOT_PASSWORD: "never-pass-root-to-app",
    },
    "special:@/#?%password",
    "a".repeat(64),
  );
  const url = new URL(env.DATABASE_URL);
  assert.equal(url.hostname, "db");
  assert.equal(url.port, "3306");
  assert.equal(url.username, "wonderlab");
  assert.equal(decodeURIComponent(url.password), "special:@/#?%password");
  assert.equal(url.pathname, "/wonderlab");
  assert.equal(new URL(env.TEST_DATABASE_URL).pathname, "/wonderlab_test");
  assert.equal(env.APP_ORIGIN, "http://localhost:4180");
  assert.equal(env.AUTH_RATE_SECRET, "a".repeat(64));
  assert.equal(env.MYSQL_ROOT_PASSWORD, undefined);
});
