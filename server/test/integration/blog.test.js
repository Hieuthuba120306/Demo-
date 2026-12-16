// Integration test cho API blog (server/src/blog.js), chạy với database *_test thật.
// Chạy: npm run test:integration
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";
let ctx;
before(async () => {
  ctx = await setup();
});
after(() => ctx.close());

// Tạo dữ liệu một bài hợp lệ với slug không trùng; overrides dùng để thay từng trường khi thử lỗi.
const post = (topicId, overrides = {}) => ({
  slug: "bai-test-" + Date.now() + "-" + Math.floor(Math.random() * 1e6),
  topicId,
  title: "Bài kiểm thử đồ chơi gỗ",
  intro: "Đoạn mở đầu kiểm thử.",
  coverImage: "assets/img/uploads/anh-bia.png",
  sections: [{ heading: "Mục một", body: "Đoạn một.\n\nĐoạn hai." }],
  ...overrides,
});

// Dữ liệu seed đọc được công khai; tìm kiếm không dấu; danh sách không trả nội dung bài; slug lạ → 404.
test("seeded blog is public; search ignores Vietnamese accents", async () => {
  const topics = await ctx.request("/blog/topics");
  assert.equal(topics.status, 200);
  assert.ok(topics.body.data.length >= 3);
  const all = await ctx.request("/blog/posts");
  assert.equal(all.status, 200);
  assert.ok(all.body.data.length >= 6);
  assert.equal(all.body.data[0].sections, undefined, "list omits post bodies");
  const found = await ctx.request("/blog/posts?q=" + encodeURIComponent("chon do choi cho tre"));
  assert.ok(found.body.data.some((p) => p.slug === "chon-do-choi-theo-do-tuoi"));
  const byTopic = await ctx.request("/blog/posts?topic=tin-wonderlab");
  assert.ok(byTopic.body.data.length >= 1);
  assert.ok(byTopic.body.data.every((p) => p.topicSlug === "tin-wonderlab"));
  const one = await ctx.request("/blog/posts/goc-ve-de-tre-tu-thu");
  assert.equal(one.status, 200);
  assert.ok(one.body.data.sections.length >= 1);
  assert.equal(one.body.data.authorId, undefined);
  assert.equal((await ctx.request("/blog/posts/khong-co-bai-nay")).status, 404);
  assert.equal((await ctx.request("/blog/posts?q=%25")).status, 200);
});

// Phân quyền (khách 401, customer 403), vòng đời nháp → xuất bản → sửa → xóa, giữ ngày xuất bản đầu tiên.
test("only admins manage posts; drafts stay hidden until published", async () => {
  const customer = await ctx.user(),
    admin = await ctx.user("ADMIN");
  const topicId = (await ctx.request("/blog/topics")).body.data[0].id;
  const body = post(topicId);

  assert.equal((await ctx.request("/admin/blog/posts", "POST", body)).status, 401);
  assert.equal((await ctx.request("/admin/blog/posts", "POST", body, customer)).status, 403);
  assert.equal((await ctx.request("/admin/blog/posts", "GET", undefined, customer)).status, 403);

  const created = await ctx.request("/admin/blog/posts", "POST", body, admin);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.data.id;
  assert.equal(created.body.data.status, "DRAFT");
  assert.equal(created.body.data.publishedAt, null);
  assert.equal(created.body.data.authorId, admin.id);
  assert.equal((await ctx.request("/blog/posts/" + body.slug)).status, 404, "draft is not public");

  assert.equal((await ctx.request("/admin/blog/posts", "POST", body, admin)).status, 409, "slug is unique");

  const published = await ctx.request("/admin/blog/posts/" + id, "PATCH", { status: "PUBLISHED" }, admin);
  assert.equal(published.status, 200);
  assert.ok(published.body.data.publishedAt);
  assert.equal(published.body.data.title, body.title, "PATCH keeps other fields");
  const live = await ctx.request("/blog/posts/" + body.slug);
  assert.equal(live.status, 200);
  assert.deepEqual(live.body.data.sections, body.sections);
  assert.equal((await ctx.request("/blog/posts?limit=1")).body.data[0].slug, body.slug, "newest first");

  const firstDate = published.body.data.publishedAt;
  const edited = await ctx.request("/admin/blog/posts/" + id, "PATCH", { title: "Tiêu đề mới", status: "PUBLISHED" }, admin);
  assert.equal(edited.body.data.title, "Tiêu đề mới");
  assert.equal(edited.body.data.publishedAt, firstDate, "republishing keeps the first date");

  assert.equal((await ctx.request("/admin/blog/posts/" + id, "PATCH", {}, admin)).status, 422);
  assert.equal((await ctx.request("/admin/blog/posts/" + id, "DELETE", undefined, customer)).status, 403);
  assert.equal((await ctx.request("/admin/blog/posts/" + id, "DELETE", undefined, admin)).status, 204);
  assert.equal((await ctx.request("/blog/posts/" + body.slug)).status, 404);
  assert.equal((await ctx.request("/admin/blog/posts/" + id, "DELETE", undefined, admin)).status, 404);
});

// Mỗi dữ liệu xấu (ảnh/link ngoài, javascript:, thiếu mục, trường lạ…) đều bị từ chối.
test("post validation rejects unsafe images, links and HTML-only structure", async () => {
  const admin = await ctx.user("ADMIN");
  const topicId = (await ctx.request("/blog/topics")).body.data[0].id;
  const bad = [
    { coverImage: "https://evil.example/x.png" },
    { coverImage: "assets/../.env" },
    { ctaLabel: "Xem", ctaHref: "javascript:alert(1)" },
    { ctaLabel: "Xem", ctaHref: "https://evil.example/" },
    { ctaLabel: "Chỉ có nhãn" },
    { sections: [] },
    { sections: [{ heading: "Thiếu nội dung" }] },
    { slug: "Có Dấu" },
    { status: "SECRET" },
    { topicId: "00000000-0000-4000-8000-000000000000" },
    { extra: true },
  ];
  for (const change of bad) {
    const response = await ctx.request("/admin/blog/posts", "POST", post(topicId, change), admin);
    assert.ok([409, 422].includes(response.status), JSON.stringify(change) + " → " + response.status);
  }
  const ok = await ctx.request(
    "/admin/blog/posts",
    "POST",
    post(topicId, { ctaLabel: "Xem sản phẩm", ctaHref: "products.html?danh-muc=stem", status: "PUBLISHED" }),
    admin,
  );
  assert.equal(ok.status, 201);
  // Removing only the label would leave a link without text.
  assert.equal((await ctx.request("/admin/blog/posts/" + ok.body.data.id, "PATCH", { ctaLabel: null }, admin)).status, 422);
  await ctx.pool.query("DELETE FROM blog_posts WHERE id=?", [ok.body.data.id]);
});

// Thêm/sửa/xóa chủ đề; chủ đề còn bài thì không xóa được; trang công khai không đếm bản nháp.
test("topics: admin CRUD, a topic with posts cannot be deleted", async () => {
  const admin = await ctx.user("ADMIN");
  const slug = "chu-de-" + Date.now();
  const created = await ctx.request("/admin/blog/topics", "POST", { slug, name: "Chủ đề thử" }, admin);
  assert.equal(created.status, 201);
  const topicId = created.body.data.id;
  const renamed = await ctx.request("/admin/blog/topics/" + topicId, "PATCH", { name: "Đổi tên" }, admin);
  assert.equal(renamed.body.data.name, "Đổi tên");
  assert.equal(renamed.body.data.slug, slug);

  const p = await ctx.request("/admin/blog/posts", "POST", post(topicId), admin);
  assert.equal((await ctx.request("/admin/blog/topics/" + topicId, "DELETE", undefined, admin)).status, 409);
  const counts = (await ctx.request("/admin/blog/topics", "GET", undefined, admin)).body.data;
  assert.equal(counts.find((t) => t.id === topicId).postCount, 1);
  assert.equal(
    (await ctx.request("/blog/topics")).body.data.find((t) => t.id === topicId).postCount,
    0,
    "public count ignores drafts",
  );
  await ctx.request("/admin/blog/posts/" + p.body.data.id, "DELETE", undefined, admin);
  assert.equal((await ctx.request("/admin/blog/topics/" + topicId, "DELETE", undefined, admin)).status, 204);
});
