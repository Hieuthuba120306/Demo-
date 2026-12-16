import { Router } from "express";
import { z } from "zod";
import { insertReturning, transaction } from "./db.js";
import { ok, fail, notFound, parsePatch, uuid, slug, text, requireAdmin } from "./http.js";

// Blog: API đọc bài công khai và API quản trị cho Admin.
// Nội dung bài là văn bản có cấu trúc (tiêu đề mục + đoạn văn), không bao giờ là HTML,
// nên trang Blog hiển thị bằng textContent và không có nguy cơ XSS từ nội dung Admin nhập.

/* ================= Kiểm tra dữ liệu đầu vào (zod) ================= */

// Ảnh bìa: chỉ nhận đường dẫn nội bộ trong assets/ hoặc img/ (cùng quy tắc với ảnh sản phẩm).
// Không nhận URL ngoài; chặn "..", để không trỏ ra ngoài thư mục ảnh.

const coverImage = z
  .string()
  .max(300)
  .regex(/^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/)
  .refine((v) => !v.includes(".."));
// Link của nút cuối bài chỉ được trỏ tới một trang của cửa hàng, ví dụ products.html?danh-muc=stem.
// Regex này loại bỏ URL ngoài (https://...) và các link nguy hiểm như javascript:.
const internalLink = z
  .string()
  .trim()
  .max(300)
  .regex(/^[a-z0-9-]+\.html(?:[?#][a-zA-Z0-9=&%._~#+-]*)?$/);
// Một mục trong bài: tiêu đề nhỏ + nội dung (dòng trống trong body dùng để tách đoạn).
const sectionSchema = z
  .object({ heading: text(200), body: text(5000) })
  .strict();
// DRAFT: bản nháp, chỉ Admin thấy. PUBLISHED: đã xuất bản, hiện trên trang Blog.
const statusSchema = z.enum(["DRAFT", "PUBLISHED"]);
// Các trường của một bài viết. .strict() từ chối mọi trường lạ client gửi lên.
// Tách riêng postFields (chưa có refine) để PATCH dùng được .partial() qua parsePatch.
const postFields = z
  .object({
    slug,
    topicId: uuid,
    title: text(200),
    intro: text(1000),
    coverImage,
    sections: z.array(sectionSchema).min(1).max(30),
    ctaLabel: text(100).nullable().default(null),
    ctaHref: internalLink.nullable().default(null),
    status: statusSchema.default("DRAFT"),
  })
  .strict();
// Schema khi tạo bài: thêm điều kiện nhãn nút và link nút phải cùng có hoặc cùng trống.
const postSchema = postFields.refine((p) => !p.ctaLabel === !p.ctaHref, {
    message: "Nút liên kết cần cả nhãn và đường dẫn.",
    path: ["ctaHref"],
  });
// Chủ đề: slug (dùng trên URL ?chu-de=...), tên hiển thị và thứ tự sắp xếp.
const topicSchema = z
  .object({ slug, name: text(100), sortOrder: z.number().int().min(0).max(10000).default(0) })
  .strict();
// Tham số query của GET /blog/posts: từ khóa tìm, slug chủ đề và số bài tối đa.
const listSchema = z.object({
  q: z.string().trim().max(100).default(""),
  topic: slug.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

/* ================= Hỗ trợ truy vấn ================= */

// Ánh xạ tên trường trong API (camelCase) sang tên cột trong DB (snake_case).
// Chỉ các khóa có trong đây mới được đưa vào câu UPDATE, nên client không sửa được cột khác.
const postColumns = {
  slug: "slug",
  topicId: "topic_id",
  title: "title",
  intro: "intro",
  coverImage: "cover_image",
  sections: "sections",
  ctaLabel: "cta_label",
  ctaHref: "cta_href",
  status: "status",
};
// Câu SELECT cho danh sách: không lấy cột sections (nội dung dài) để trả về gọn nhẹ.
const summarySelect = `SELECT p.id,p.slug,p.title,p.intro,p.cover_image,p.status,p.published_at,
  p.created_at,p.updated_at,p.topic_id,t.slug AS topic_slug,t.name AS topic_name
  FROM blog_posts p JOIN blog_topics t ON t.id=p.topic_id`;
// Câu SELECT cho chi tiết bài: lấy toàn bộ cột, kèm slug và tên của chủ đề.
const detailSelect = `SELECT p.*,t.slug AS topic_slug,t.name AS topic_name
  FROM blog_posts p JOIN blog_topics t ON t.id=p.topic_id`;
// Thoát ký tự đặc biệt của LIKE (%, _ và \), để từ khóa "%" không khớp mọi bài.
const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => "\\" + c);

// Lấy danh sách chủ đề kèm số bài của mỗi chủ đề.
// publishedOnly = true (trang công khai): chỉ đếm bài đã xuất bản. false (Admin): đếm cả bản nháp.
async function topicsWithCounts(db, publishedOnly) {
  return (
    await db.query(
      `SELECT t.id,t.slug,t.name,t.sort_order,
        (SELECT COUNT(*) FROM blog_posts p WHERE p.topic_id=t.id${publishedOnly ? " AND p.status='PUBLISHED'" : ""}) AS post_count
       FROM blog_topics t ORDER BY t.sort_order,t.name`,
    )
  ).rows;
}

// Đọc một bài theo id (dùng cho Admin); không có thì trả lỗi 404.
async function getPostById(db, id) {
  const {
    rows: [row],
  } = await db.query(detailSelect + " WHERE p.id=?", [id]);
  if (!row) notFound();
  return row;
}

// Tính ngày xuất bản: lần đầu chuyển sang PUBLISHED thì lấy thời điểm hiện tại;
// những lần sửa sau giữ nguyên ngày cũ. Chuyển về DRAFT cũng giữ ngày cũ.
function publishedAt(status, current) {
  return status === "PUBLISHED" ? (current ?? new Date()) : current ?? null;
}

/* ================= Các route API ================= */
// Được mount ở /api/v1 trong app.js.
export function blogRoutes(pool) {
  const router = Router();

  /* ---------- API công khai (không cần đăng nhập) ---------- */

  // GET /blog/topics: danh sách chủ đề cho cột lọc của trang Blog.
  router.get("/blog/topics", async (_req, res) =>
    ok(res, await topicsWithCounts(pool, true)),
  );

  // GET /blog/posts?q=&topic=&limit=: danh sách bài đã xuất bản, mới nhất trước.
  // Các điều kiện WHERE được ghép từ những phần cố định; giá trị người dùng nhập luôn đi qua tham số ?.
  router.get("/blog/posts", async (req, res) => {
    const { q, topic, limit } = listSchema.parse(req.query);
    const where = ["p.status='PUBLISHED'"],
      values = [];
    if (topic) {
      where.push("t.slug=?");
      values.push(topic);
    }
    if (q) {
      // Collation utf8mb4_0900_ai_ci so sánh không phân biệt dấu, nên gõ "do choi" vẫn tìm ra "đồ chơi".
      where.push("CONCAT_WS(' ',p.title,p.intro,t.name) LIKE ?");
      values.push("%" + escapeLike(q) + "%");
    }
    const { rows } = await pool.query(
      `${summarySelect} WHERE ${where.join(" AND ")} ORDER BY p.published_at DESC,p.created_at DESC LIMIT ?`,
      [...values, limit],
    );
    ok(res, rows);
  });

  // GET /blog/posts/:slug: chi tiết một bài. Bản nháp trả 404 như bài không tồn tại.
  router.get("/blog/posts/:slug", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(detailSelect + " WHERE p.slug=? AND p.status='PUBLISHED'", [
      slug.parse(req.params.slug),
    ]);
    if (!row) notFound();
    // Bỏ author_id: khách không cần biết tài khoản Admin nào viết bài.
    const { author_id: _author, ...post } = row;
    ok(res, post);
  });

  /* ---------- API Admin: bài viết (requireAdmin: phải là tài khoản ADMIN) ---------- */

  // GET /admin/blog/posts: mọi bài, kể cả bản nháp, sắp theo ngày đăng (hoặc ngày tạo nếu chưa đăng).
  router.get("/admin/blog/posts", requireAdmin, async (_req, res) => {
    const { rows } = await pool.query(
      detailSelect + " ORDER BY COALESCE(p.published_at,p.created_at) DESC",
    );
    ok(res, rows);
  });

  // GET /admin/blog/posts/:id: một bài theo UUID.
  router.get("/admin/blog/posts/:id", requireAdmin, async (req, res) =>
    ok(res, await getPostById(pool, uuid.parse(req.params.id))),
  );

  // POST /admin/blog/posts: tạo bài mới. Dữ liệu sai → 422; slug đã có → 409 (do ràng buộc UNIQUE).
  // author_id lấy từ phiên đăng nhập, không nhận từ client.
  router.post("/admin/blog/posts", requireAdmin, async (req, res) => {
    const b = postSchema.parse(req.body);
    const {
      rows: [row],
    } = await insertReturning(
      pool,
      "blog_posts",
      "slug,topic_id,title,intro,cover_image,sections,cta_label,cta_href,status,published_at,author_id",
      "?,?,?,?,?,?,?,?,?,?,?",
      [
        b.slug,
        b.topicId,
        b.title,
        b.intro,
        b.coverImage,
        b.sections,
        b.ctaLabel,
        b.ctaHref,
        b.status,
        publishedAt(b.status, null),
        req.user.id,
      ],
      "id",
    );
    ok(res, await getPostById(pool, row.id), 201);
  });

  // PATCH /admin/blog/posts/:id: chỉ sửa những trường client gửi lên, các trường khác giữ nguyên.
  router.patch("/admin/blog/posts/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const b = parsePatch(postFields, req.body);
    const entries = Object.entries(b).filter(([key]) => postColumns[key]);
    if (!entries.length) fail(422, "EMPTY_PATCH", "Cần cung cấp dữ liệu cập nhật.");
    // Chạy trong transaction và khóa dòng (FOR UPDATE), để hai lần sửa cùng lúc không ghi đè lẫn nhau.
    const row = await transaction(pool, async (c) => {
      const {
        rows: [existing],
      } = await c.query("SELECT * FROM blog_posts WHERE id=? FOR UPDATE", [id]);
      if (!existing) notFound();
      // Kiểm tra nhãn/link nút sau khi gộp với dữ liệu cũ: ví dụ chỉ xóa nhãn mà còn link thì báo lỗi.
      const label = Object.hasOwn(b, "ctaLabel") ? b.ctaLabel : existing.cta_label;
      const href = Object.hasOwn(b, "ctaHref") ? b.ctaHref : existing.cta_href;
      if (!label !== !href)
        fail(422, "VALIDATION_ERROR", "Nút liên kết cần cả nhãn và đường dẫn.");
      // Tạo phần SET từ danh sách cột cho phép; giá trị truyền qua tham số ?.
      const set = entries.map(([key]) => `${postColumns[key]}=?`);
      const values = entries.map(([, value]) => value);
      // Đổi trạng thái thì cập nhật luôn ngày xuất bản theo quy tắc của publishedAt().
      if (b.status) {
        set.push("published_at=?");
        values.push(publishedAt(b.status, existing.published_at));
      }
      await c.query(`UPDATE blog_posts SET ${set.join(",")} WHERE id=?`, [...values, id]);
      return getPostById(c, id);
    });
    ok(res, row);
  });

  // DELETE /admin/blog/posts/:id: xóa vĩnh viễn; 204 nếu xóa được, 404 nếu không có bài.
  router.delete("/admin/blog/posts/:id", requireAdmin, async (req, res) => {
    const { rowCount } = await pool.query("DELETE FROM blog_posts WHERE id=?", [
      uuid.parse(req.params.id),
    ]);
    if (!rowCount) notFound();
    res.sendStatus(204);
  });

  /* ---------- API Admin: chủ đề ---------- */

  // GET /admin/blog/topics: chủ đề kèm số bài (đếm cả bản nháp).
  router.get("/admin/blog/topics", requireAdmin, async (_req, res) =>
    ok(res, await topicsWithCounts(pool, false)),
  );

  // POST /admin/blog/topics: thêm chủ đề; slug trùng → 409.
  router.post("/admin/blog/topics", requireAdmin, async (req, res) => {
    const b = topicSchema.parse(req.body);
    const {
      rows: [row],
    } = await insertReturning(
      pool,
      "blog_topics",
      "slug,name,sort_order",
      "?,?,?",
      [b.slug, b.name, b.sortOrder],
      "*",
    );
    ok(res, row, 201);
  });

  // PATCH /admin/blog/topics/:id: đổi tên, slug hoặc thứ tự của chủ đề.
  router.patch("/admin/blog/topics/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const b = parsePatch(topicSchema, req.body);
    const columns = { slug: "slug", name: "name", sortOrder: "sort_order" };
    const entries = Object.entries(b);
    if (!entries.length) fail(422, "EMPTY_PATCH", "Cần cung cấp dữ liệu cập nhật.");
    await pool.query(
      `UPDATE blog_topics SET ${entries.map(([k]) => columns[k] + "=?").join(",")} WHERE id=?`,
      [...entries.map(([, v]) => v), id],
    );
    const {
      rows: [row],
    } = await pool.query("SELECT * FROM blog_topics WHERE id=?", [id]);
    if (!row) notFound();
    ok(res, row);
  });

  // DELETE /admin/blog/topics/:id: chỉ xóa được chủ đề không còn bài nào (409 TOPIC_IN_USE nếu còn),
  // để bài viết không bị mất chủ đề. Khóa dòng trong transaction để đếm và xóa nhất quán.
  router.delete("/admin/blog/topics/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(pool, async (c) => {
      const {
        rows: [topic],
      } = await c.query("SELECT id,name FROM blog_topics WHERE id=? FOR UPDATE", [id]);
      if (!topic) notFound();
      const { rows } = await c.query("SELECT COUNT(*) AS n FROM blog_posts WHERE topic_id=?", [id]);
      if (Number(rows[0].n))
        fail(
          409,
          "TOPIC_IN_USE",
          `Không thể xóa chủ đề “${topic.name}” vì còn ${Number(rows[0].n)} bài viết. Hãy chuyển các bài sang chủ đề khác trước.`,
        );
      await c.query("DELETE FROM blog_topics WHERE id=?", [id]);
    });
    res.sendStatus(204);
  });

  return router;
}
