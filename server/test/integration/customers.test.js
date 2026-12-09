import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";
let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());
test("only Admin can manage customers; disabling revokes sessions permanently", async () => {
  const customer = await ctx.user(),
    admin = await ctx.user("ADMIN");
  assert.equal(
    (await ctx.request("/admin/customers", "GET", undefined, customer)).status,
    403,
  );
  const list = await ctx.request("/admin/customers", "GET", undefined, admin);
  assert.equal(list.status, 200);
  assert.ok(list.body.data.every((u) => !("passwordHash" in u)));
  assert.equal(
    (
      await ctx.request(
        "/admin/customers/" + customer.id,
        "PATCH",
        { isActive: false, role: "ADMIN" },
        admin,
      )
    ).status,
    422,
  );
  assert.equal(
    (
      await ctx.request(
        "/admin/customers/" + customer.id,
        "PATCH",
        { isActive: false },
        admin,
      )
    ).status,
    200,
  );
  assert.equal(
    (await ctx.request("/auth/me", "GET", undefined, customer)).status,
    401,
  );
  assert.equal(
    (
      await ctx.request(
        "/admin/customers/" + customer.id,
        "PATCH",
        { isActive: true },
        admin,
      )
    ).status,
    200,
  );
  assert.equal(
    (await ctx.request("/auth/me", "GET", undefined, customer)).status,
    401,
  );
  assert.equal(
    (
      await ctx.request(
        "/admin/customers/" + admin.id,
        "PATCH",
        { isActive: false },
        admin,
      )
    ).status,
    404,
  );
});
