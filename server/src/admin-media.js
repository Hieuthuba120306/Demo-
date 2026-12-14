import express, { Router } from "express";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { ok, ApiError } from "./http.js";

// Media library for Admin: lists storefront images and accepts new uploads.
const MEDIA_FOLDERS = ["assets/img", "img"];
export const UPLOAD_FOLDER = "assets/img/uploads";
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const IMAGE_EXT = /\.(?:png|jpe?g|webp|gif|avif)$/i;
// Same rule the product schema applies to image paths.
const SAFE_PATH = /^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/;

const SIGNATURES = [
  { ext: "png", test: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47 },
  { ext: "jpg", test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", test: (b) => b.length > 6 && b.toString("ascii", 0, 4) === "GIF8" },
  {
    ext: "webp",
    test: (b) =>
      b.length > 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP",
  },
];

/** Returns the file extension matching the image bytes, or null for anything else (SVG included). */
export function detectImageType(buffer) {
  return SIGNATURES.find((s) => s.test(buffer))?.ext ?? null;
}

/** Turns an uploaded file name into a safe, readable base name. */
export function safeBaseName(name) {
  const base = path
    .basename(String(name || "").replace(/\\/g, "/"))
    .replace(/\.[^.]*$/, "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return base || "anh";
}

async function walk(root, folder, out) {
  let entries;
  try {
    entries = await readdir(path.join(root, folder), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const rel = folder + "/" + entry.name;
    if (entry.isDirectory()) await walk(root, rel, out);
    else if (IMAGE_EXT.test(entry.name) && SAFE_PATH.test(rel) && !rel.includes("..")) {
      const info = await stat(path.join(root, rel));
      out.push({
        path: rel,
        name: entry.name,
        folder,
        size: info.size,
        updatedAt: info.mtime.toISOString(),
      });
    }
  }
}

export function adminMediaRoutes(root, options = {}) {
  const router = Router();
  router.get("/", async (req, res) => {
    const { q } = z
      .object({ q: z.string().max(120).optional() })
      .strict()
      .parse(req.query);
    const items = options.catalogue ? [...options.catalogue] : [];
    if (!options.catalogue)
      for (const folder of MEDIA_FOLDERS) await walk(root, folder, items);
    if (options.pool) {
      const uploaded = await options.pool.query(
        "SELECT path,name,size,created_at FROM uploaded_media ORDER BY created_at DESC",
      );
      items.push(...uploaded.rows.map((row) => ({
        path: row.path, name: row.name, folder: UPLOAD_FOLDER,
        size: row.size, updatedAt: row.created_at.toISOString(),
      })));
    }
    const needle = q?.trim().toLowerCase();
    const rows = (needle ? items.filter((i) => i.path.toLowerCase().includes(needle)) : items)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.path.localeCompare(b.path));
    ok(res, rows);
  });
  router.post(
    "/",
    express.raw({ type: () => true, limit: options.pool ? 4 * 1024 * 1024 : MAX_UPLOAD_BYTES }),
    async (req, res) => {
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (!buffer.length)
        throw new ApiError(400, "EMPTY_FILE", "Chưa nhận được nội dung ảnh.");
      const ext = detectImageType(buffer);
      if (!ext)
        throw new ApiError(415, "UNSUPPORTED_IMAGE", "Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.");
      let original = "";
      try {
        original = decodeURIComponent(String(req.get("x-file-name") || ""));
      } catch {
        original = "";
      }
      const fileName = `${safeBaseName(original)}-${randomBytes(3).toString("hex")}.${ext}`;
      if (options.pool) {
        const mime = { png: "image/png", jpg: "image/jpeg", gif: "image/gif", webp: "image/webp" }[ext];
        await options.pool.query(
          "INSERT INTO uploaded_media(path,name,mime_type,size,content) VALUES(?,?,?,?,?)",
          [`${UPLOAD_FOLDER}/${fileName}`, fileName, mime, buffer.length, buffer],
        );
      } else {
        await mkdir(path.join(root, UPLOAD_FOLDER), { recursive: true });
        await writeFile(path.join(root, UPLOAD_FOLDER, fileName), buffer, { flag: "wx" });
      }
      ok(
        res,
        {
          path: `${UPLOAD_FOLDER}/${fileName}`,
          name: fileName,
          folder: UPLOAD_FOLDER,
          size: buffer.length,
          updatedAt: new Date().toISOString(),
        },
        201,
      );
    },
  );
  return router;
}

export function uploadedMediaRoutes(pool) {
  const router = Router();
  router.get("/:name", async (req, res) => {
    if (!/^[a-z0-9-]+\.(png|jpg|gif|webp)$/.test(req.params.name))
      throw new ApiError(404, "NOT_FOUND", "Không tìm thấy ảnh.");
    const { rows: [image] } = await pool.query(
      "SELECT mime_type,content FROM uploaded_media WHERE path=?",
      [`${UPLOAD_FOLDER}/${req.params.name}`],
    );
    if (!image) throw new ApiError(404, "NOT_FOUND", "Không tìm thấy ảnh.");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.type(image.mime_type).send(image.content);
  });
  return router;
}
