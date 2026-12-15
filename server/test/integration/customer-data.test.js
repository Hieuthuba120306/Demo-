import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { setup } from "./helpers.js";

const payments = {
  sepayEnabled: true,
  sepayAuthMode: "hmac",
  sepayWebhookSecret: "test-webhook-secret",
  sepayBank: "Vietcombank",
  sepayGateway: "Vietcombank",
  sepayAccountNumber: "test-account",
  sepayAccountName: "TEST ONLY",
};
const address = {
  recipientName: "Khách kiểm thử",
  phone: "0912345678",
  addressLine: "1 Lê Lợi",
  ward: "Bến Nghé",
  province: "Hồ Chí Minh",
};

test("favorites and recently viewed products belong to the signed-in account", async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const [a, b] = [await ctx.user(), await ctx.user()];
  assert.equal((await ctx.request("/me/favorites/marble-run", "PUT", {}, a)).status, 200);
  assert.equal((await ctx.request("/me/favorites/marble-run", "PUT", {}, a)).status, 200);
  assert.equal((await ctx.request("/me/recent/marble-run", "POST", {}, a)).status, 200);
  const stateA = (await ctx.request("/me/state", "GET", undefined, a)).body.data;
  assert.deepEqual(stateA.favorites.map(p => p.slug), ["marble-run"]);
  assert.deepEqual(stateA.recent.map(p => p.slug), ["marble-run"]);
  const stateB = (await ctx.request("/me/state", "GET", undefined, b)).body.data;
  assert.equal(stateB.favorites.length, 0);
  assert.equal(stateB.recent.length, 0);
  assert.equal((await ctx.request("/me/favorites/marble-run", "DELETE", undefined, a)).body.data.favorites.length, 0);
  assert.equal((await ctx.request("/me/state")).status, 401);
  assert.equal((await ctx.request("/me/favorites/khong-ton-tai", "PUT", {}, a)).status, 404);
});

test("offline reviews import once as private drafts and publish only after delivery", async (t) => {
  const ctx = await setup(payments);
  const buyer = await ctx.user();
  t.after(async () => {
    // Other tests assume seeded products have no customer reviews.
    await ctx.pool.query("DELETE FROM reviews WHERE user_id=?", [buyer.id]);
    await ctx.close();
  });
  const review = { slug: "marble-run", rating: 4, title: "Bé thích", comment: "Lắp nhanh, chắc chắn." };
  const first = await ctx.request("/me/import", "POST", { reviews: [review], favorites: ["marble-run", "khong-ton-tai"] }, buyer);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.data.accepted.favorites, ["marble-run"]);
  await ctx.request("/me/import", "POST", { reviews: [review] }, buyer);
  const drafts = first.body.data.state.drafts;
  assert.equal(drafts.length, 1);
  assert.equal((await ctx.request("/me/state", "GET", undefined, buyer)).body.data.drafts.length, 1);
  assert.equal(drafts[0].canPublish, false);
  const product = (await ctx.request("/products/marble-run")).body.data;
  const publicBefore = (await ctx.request("/products/marble-run/reviews?pageSize=100")).body.data.length;
  assert.equal((await ctx.request(`/me/review-drafts/${drafts[0].id}/publish`, "POST", {}, buyer)).status, 403);

  await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, buyer);
  const saved = (await ctx.request("/addresses", "POST", address, buyer)).body.data;
  const order = await ctx.request("/orders", "POST", { addressId: saved.id, paymentMethod: "SEPAY" }, buyer, { "Idempotency-Key": randomUUID() });
  assert.equal(order.status, 201, JSON.stringify(order.body));
  await ctx.pool.query("UPDATE orders SET status='DELIVERED' WHERE id=?", [order.body.data.id]);

  const edited = await ctx.request(`/me/review-drafts/${drafts[0].id}`, "PATCH", { ...review, slug: undefined, rating: 5 }, buyer);
  assert.equal(edited.status, 200);
  assert.equal(edited.body.data.drafts[0].canPublish, true);
  assert.equal((await ctx.request(`/me/review-drafts/${drafts[0].id}/publish`, "POST", {}, buyer)).status, 200);
  const publicAfter = (await ctx.request("/products/marble-run/reviews?pageSize=100")).body.data;
  assert.equal(publicAfter.length, publicBefore + 1);
  assert.ok(publicAfter.some(r => r.title === review.title && r.rating === 5));
  assert.equal((await ctx.request("/me/state", "GET", undefined, buyer)).body.data.drafts.length, 0);
});

test("gift draws are recorded and follow the account to other devices", async (t) => {
  const ctx = await setup();
  t.after(() => ctx.close());
  const [owner, other] = [await ctx.user(), await ctx.user()];
  const playId = randomBytes(16).toString("hex");
  const guest = await ctx.request("/christmas-draw", "POST", { playId, box: 2 });
  assert.equal(guest.status, 200);
  const receipt = guest.response.headers.get("set-cookie").split(";")[0];
  const draw = (await ctx.pool.query("SELECT * FROM gift_draws WHERE play_id=?", [playId])).rows[0];
  assert.equal(draw.selected_box, 2);
  assert.equal(draw.user_id, null);

  // Another account on a different browser cannot claim the code.
  assert.equal((await ctx.request("/me/gifts/claim", "POST", { code: guest.body.data.code }, other)).status, 404);
  // The owner signs in on the same browser: the receipt cookie claims the gift.
  const sameBrowser = { ...owner, cookie: owner.cookie + "; " + receipt };
  const claimed = await ctx.request("/me/gifts/claim", "POST", {}, sameBrowser);
  assert.deepEqual(claimed.body.data.gifts.map(g => g.code), [guest.body.data.code]);
  assert.equal(claimed.body.data.gifts[0].selectedBox, 2);
  // A new device (no receipt cookie) still sees the gift from the database.
  assert.equal((await ctx.request("/me/state", "GET", undefined, owner)).body.data.gifts.length, 1);
  assert.equal((await ctx.request("/me/state", "GET", undefined, other)).body.data.gifts.length, 0);
  // Retrying the same draw returns the same code; the other account cannot reuse the draw itself.
  const retry = await ctx.request("/christmas-draw", "POST", { playId, box: 0 }, owner);
  assert.equal(retry.body.data.code, guest.body.data.code);
  assert.equal(retry.body.data.box, 2);
  assert.equal((await ctx.request("/christmas-draw", "POST", { playId, box: 0 }, other)).status, 404);
  const product = (await ctx.request("/products/marble-run")).body.data;
  await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, other);
  // The voucher code is shared, so any customer holding it can apply it (one use each).
  assert.equal((await ctx.request("/vouchers/preview", "POST", { code: guest.body.data.code }, other)).status, 200);
});

test("account addresses keep their country and international ones cannot be quoted", async (t) => {
  const ctx = await setup(payments);
  t.after(() => ctx.close());
  const buyer = await ctx.user();
  const intl = await ctx.request("/addresses", "POST", { ...address, countryCode: "JP" }, buyer);
  assert.equal(intl.status, 201, JSON.stringify(intl.body));
  assert.equal(intl.body.data.countryCode, "JP");
  assert.equal((await ctx.request("/addresses", "POST", { ...address, countryCode: "ZZ" }, buyer)).status, 422);
  const patched = await ctx.request("/addresses/" + intl.body.data.id, "PATCH", { addressLine: "2 Lê Lợi" }, buyer);
  assert.equal(patched.body.data.countryCode, "JP");
  const domestic = (await ctx.request("/addresses", "POST", address, buyer)).body.data;
  assert.equal(domestic.countryCode, "VN");
  const product = (await ctx.request("/products/marble-run")).body.data;
  await ctx.request("/cart/items/" + product.id, "PUT", { quantity: 1 }, buyer);
  const order = await ctx.request("/orders", "POST", { addressId: intl.body.data.id, paymentMethod: "SEPAY" }, buyer, { "Idempotency-Key": randomUUID() });
  assert.equal(order.status, 422);
  assert.equal(order.body.error.code, "DESTINATION_NOT_SUPPORTED");
});
