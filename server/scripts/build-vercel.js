import { cp, mkdir, readdir, readFile, stat, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import helmet from "helmet";
import { sitePages, sitePolicy } from "../src/site-policy.js";
import { fetchDeployMedia } from "./fetch-deploy-media.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
await fetchDeployMedia(root);
const output = path.join(root, "public");
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await writeFile(path.join(output, "404.html"), '<!doctype html><html lang="vi"><meta charset="utf-8"><title>Không tìm thấy trang</title><h1>Không tìm thấy trang.</h1><a href="/">Về trang chủ</a></html>');
let policy;
helmet.contentSecurityPolicy(sitePolicy("production"))(
  {}, { setHeader: (_key, value) => { policy = value; } }, () => {},
);
// frame-ancestors is supplied by X-Frame-Options on the CDN, not by HTML meta.
policy = policy.split(";").filter((part) => !part.startsWith("frame-ancestors")).join(";");
for (const page of sitePages) {
  let html = await readFile(path.join(root, page), "utf8");
  if (page === "admin.html") html = html.replaceAll("tối đa 5 MB", "tối đa 4 MB");
  const escaped = policy.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  html = html.replace(/<head\b[^>]*>/i, (head) => `${head}\n<meta http-equiv="Content-Security-Policy" content="${escaped}">`);
  await writeFile(path.join(output, page), html);
}
for (const folder of ["assets", "css", "img", "js"])
  await cp(path.join(root, folder), path.join(output, folder), {
    recursive: true,
    filter: (file) => !file.split(path.sep).some((part) => part.startsWith(".")) &&
      !file.startsWith(path.join(root, "assets/img/uploads")),
  });
const adminJs = path.join(output, "js/admin.js");
await writeFile(adminJs, (await readFile(adminJs, "utf8"))
  .replace("const MAX_UPLOAD = 5 * 1024 * 1024", "const MAX_UPLOAD = 4 * 1024 * 1024")
  .replaceAll("lớn hơn 5 MB", "lớn hơn 4 MB"));
await mkdir(path.join(output, "vue-demo/src"), { recursive: true });
await cp(path.join(root, "vue-demo/src/model-map.js"), path.join(output, "vue-demo/src/model-map.js"));

const images = [];
async function catalogue(folder) {
  for (const entry of await readdir(path.join(output, folder), { withFileTypes: true })) {
    const file = folder + "/" + entry.name;
    if (entry.isDirectory()) await catalogue(file);
    else if (/\.(png|jpe?g|webp|gif|avif)$/i.test(entry.name) &&
      /^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/.test(file) && !file.includes("..")) {
      const info = await stat(path.join(output, file));
      images.push({ path: file, name: entry.name, folder, size: info.size, updatedAt: info.mtime.toISOString() });
    }
  }
}
await catalogue("assets/img");
await catalogue("img");
const generated = path.join(root, "server/generated");
await mkdir(generated, { recursive: true });
await writeFile(path.join(generated, "media-catalogue.json"), JSON.stringify(images));
console.log(`Vercel build ready: ${sitePages.length} pages, ${images.length} catalogue images; uploads and local configuration excluded.`);
