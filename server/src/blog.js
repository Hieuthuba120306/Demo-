import { Router } from "express";
import { z } from "zod";
import { insertReturning, transaction } from "./db.js";
import { ok, fail, notFound, parsePatch, uuid, slug, text, requireAdmin } from "./http.js";

// Blog: public reading API and Admin management. Post bodies are structured text
// (heading + paragraphs), never HTML, so the storefront renders them with textContent.

const coverImage = z
  .string()
  .max(300)
  .regex(/^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/)
  .refine((v) => !v.includes(".."));
// Call-to-action links stay inside the storefront: a page such as products.html?danh-muc=stem.
const internalLink = z
  .string()
  .trim()
  .max(300)
  .regex(/^[a-z0-9-]+\.html(?:[?#][a-zA-Z0-9=&%._~#+-]*)?$/);
const sectionSchema = z
  .object({ heading: text(200), body: text(5000) })
  .strict();
const statusSchema = z.enum(["DRAFT", "PUBLISHED"]);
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
const postSchema = postFields.refine((p) => !p.ctaLabel === !p.ctaHref, {
    message: "Nút liên kết cần cả nhãn và đường dẫn.",
    path: ["ctaHref"],
  });
const topicSchema = z
  .object({ slug, name: text(100), sortOrder: z.number().int().min(0).max(10000).default(0) })
  .strict();
const listSchema = z.object({
  q: z.string().trim().max(100).default(""),
  topic: slug.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(100),
});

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
const summarySelect = `SELECT p.id,p.slug,p.title,p.intro,p.cover_image,p.status,p.published_at,
  p.created_at,p.updated_at,p.topic_id,t.slug AS topic_slug,t.name AS topic_name
  FROM blog_posts p JOIN blog_topics t ON t.id=p.topic_id`;
const detailSelect = `SELECT p.*,t.slug AS topic_slug,t.name AS topic_name
  FROM blog_posts p JOIN blog_topics t ON t.id=p.topic_id`;
const escapeLike = (value) => value.replace(/[\\%_]/g, (c) => "\\" + c);

async function topicsWithCounts(db, publishedOnly) {
  return (
    await db.query(
      `SELECT t.id,t.slug,t.name,t.sort_order,
        (SELECT COUNT(*) FROM blog_posts p WHERE p.topic_id=t.id${publishedOnly ? " AND p.status='PUBLISHED'" : ""}) AS post_count
       FROM blog_topics t ORDER BY t.sort_order,t.name`,
    )
  ).rows;
}

async function getPostById(db, id) {
  const {
    rows: [row],
  } = await db.query(detailSelect + " WHERE p.id=?", [id]);
  if (!row) notFound();
  return row;
}

/** Fills published_at the first time a post goes live; later edits keep the original date. */
function publishedAt(status, current) {
  return status === "PUBLISHED" ? (current ?? new Date()) : current ?? null;
}

export function blogRoutes(pool) {
  const router = Router();

  /* ---------- public ---------- */
  router.get("/blog/topics", async (_req, res) =>
    ok(res, await topicsWithCounts(pool, true)),
  );

  router.get("/blog/posts", async (req, res) => {
    const { q, topic, limit } = listSchema.parse(req.query);
    const where = ["p.status='PUBLISHED'"],
      values = [];
    if (topic) {
      where.push("t.slug=?");
      values.push(topic);
    }
    if (q) {
      // utf8mb4_0900_ai_ci compares without accents, so "do choi" also finds "đồ chơi".
      where.push("CONCAT_WS(' ',p.title,p.intro,t.name) LIKE ?");
      values.push("%" + escapeLike(q) + "%");
    }
    const { rows } = await pool.query(
      `${summarySelect} WHERE ${where.join(" AND ")} ORDER BY p.published_at DESC,p.created_at DESC LIMIT ?`,
      [...values, limit],
    );
    ok(res, rows);
  });

  router.get("/blog/posts/:slug", async (req, res) => {
    const {
      rows: [row],
    } = await pool.query(detailSelect + " WHERE p.slug=? AND p.status='PUBLISHED'", [
      slug.parse(req.params.slug),
    ]);
    if (!row) notFound();
    const { author_id: _author, ...post } = row;
    ok(res, post);
  });

  /* ---------- admin: posts ---------- */
  router.get("/admin/blog/posts", requireAdmin, async (_req, res) => {
    const { rows } = await pool.query(
      detailSelect + " ORDER BY COALESCE(p.published_at,p.created_at) DESC",
    );
    ok(res, rows);
  });

  router.get("/admin/blog/posts/:id", requireAdmin, async (req, res) =>
    ok(res, await getPostById(pool, uuid.parse(req.params.id))),
  );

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

  router.patch("/admin/blog/posts/:id", requireAdmin, async (req, res) => {
    const id = uuid.parse(req.params.id);
    const b = parsePatch(postFields, req.body);
    const entries = Object.entries(b).filter(([key]) => postColumns[key]);
    if (!entries.length) fail(422, "EMPTY_PATCH", "Cần cung cấp dữ liệu cập nhật.");
    const row = await transaction(pool, async (c) => {
      const {
        rows: [existing],
      } = await c.query("SELECT * FROM blog_posts WHERE id=? FOR UPDATE", [id]);
      if (!existing) notFound();
      const label = Object.hasOwn(b, "ctaLabel") ? b.ctaLabel : existing.cta_label;
      const href = Object.hasOwn(b, "ctaHref") ? b.ctaHref : existing.cta_href;
      if (!label !== !href)
        fail(422, "VALIDATION_ERROR", "Nút liên kết cần cả nhãn và đường dẫn.");
      const set = entries.map(([key]) => `${postColumns[key]}=?`);
      const values = entries.map(([, value]) => value);
      if (b.status) {
        set.push("published_at=?");
        values.push(publishedAt(b.status, existing.published_at));
      }
      await c.query(`UPDATE blog_posts SET ${set.join(",")} WHERE id=?`, [...values, id]);
      return getPostById(c, id);
    });
    ok(res, row);
  });

  router.delete("/admin/blog/posts/:id", requireAdmin, async (req, res) => {
    const { rowCount } = await pool.query("DELETE FROM blog_posts WHERE id=?", [
      uuid.parse(req.params.id),
    ]);
    if (!rowCount) notFound();
    res.sendStatus(204);
  });

  /* ---------- admin: topics ---------- */
  router.get("/admin/blog/topics", requireAdmin, async (_req, res) =>
    ok(res, await topicsWithCounts(pool, false)),
  );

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
