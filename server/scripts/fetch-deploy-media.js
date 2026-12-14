import { createWriteStream } from "node:fs";
import { access, cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export async function fetchDeployMedia(root) {
  const folders = ["assets/models", "assets/videos"];
  const missing = [];
  for (const folder of folders) {
    try { await access(path.join(root, folder)); }
    catch { missing.push(folder); }
  }
  if (!missing.length) return;
  const { repository, revision } = JSON.parse(await readFile(path.join(root, "deploy/media-source.json"), "utf8"));
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) || !/^[a-f0-9]{40}$/.test(revision))
    throw new Error("Deploy media must reference a pinned GitHub commit");
  const temp = await mkdtemp(path.join(tmpdir(), "wonderlab-media-"));
  try {
    const response = await fetch(`https://codeload.github.com/${repository}/tar.gz/${revision}`, {
      signal: AbortSignal.timeout(300000),
    });
    if (!response.ok) throw new Error(`Media source download failed: HTTP ${response.status}`);
    const archive = path.join(temp, "source.tgz");
    await pipeline(Readable.fromWeb(response.body), createWriteStream(archive));
    execFileSync("tar", ["-xzf", archive, "--strip-components=1", "-C", temp,
      "--wildcards", ...missing.map((folder) => `*/${folder}`)], { stdio: "pipe" });
    for (const folder of missing)
      await cp(path.join(temp, folder), path.join(root, folder), { recursive: true });
    console.log(`Restored deployment media from GitHub commit ${revision.slice(0, 12)}.`);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
