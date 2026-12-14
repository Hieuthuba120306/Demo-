import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { setup } from "./helpers.js";
import { createApp } from "../../src/app.js";

test("serverless media persists across app instances and upload/maintenance endpoints require authorization", async () => {
  const ctx = await setup({}, { databaseMedia: true, mediaCatalogue: [], cronSecret: "qa-only-cron-secret" });
  let imagePath, second;
  try {
    const admin = await ctx.user("ADMIN");
    const image = Buffer.from("89504e470d0a1a0a0000", "hex");
    const upload = (session, buffer = image) => fetch(ctx.base + "/api/v1/admin/media", {
      method: "POST",
      headers: {
        Origin: ctx.config.appOrigin, "Content-Type": "image/png", "X-File-Name": "test.png",
        ...(session ? { Cookie: session.cookie, "X-CSRF-Token": session.csrfToken } : {}),
      },
      body: buffer,
    });
    assert.equal((await upload()).status, 401);
    const created = await upload(admin);
    assert.equal(created.status, 201);
    imagePath = (await created.json()).data.path;
    const library = await ctx.request("/admin/media", "GET", undefined, admin);
    assert.ok(library.body.data.some((row) => row.path === imagePath));
    second = createApp(ctx.pool, ctx.config, { databaseMedia: true, mediaCatalogue: [] }).listen(0, "127.0.0.1");
    await once(second, "listening");
    const fetched = await fetch(`http://127.0.0.1:${second.address().port}/${imagePath}`);
    assert.equal(fetched.status, 200);
    assert.equal(fetched.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), image);
    assert.equal((await upload(admin, Buffer.from("<svg onload=alert(1)>"))).status, 415);
    assert.equal((await upload(admin, Buffer.alloc(4 * 1024 * 1024 + 1))).status, 413);
    assert.equal((await ctx.request("/internal/expire-orders")).status, 401);
    assert.equal((await ctx.request("/internal/expire-orders", "GET", undefined, undefined,
      { Authorization: "Bearer qa-only-cron-secret" })).status, 200);
  } finally {
    if (second) await new Promise((resolve) => second.close(resolve));
    if (imagePath) await ctx.pool.query("DELETE FROM uploaded_media WHERE path=?", [imagePath]);
    await ctx.close();
  }
});
