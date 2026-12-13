import { test } from "node:test";
import assert from "node:assert/strict";
import { detectImageType, safeBaseName } from "../../src/admin-media.js";

test("image uploads are recognised by their bytes, not their name", () => {
  assert.equal(detectImageType(Buffer.from("89504e470d0a1a0a0000", "hex")), "png");
  assert.equal(detectImageType(Buffer.from("ffd8ffe000104a46", "hex")), "jpg");
  assert.equal(detectImageType(Buffer.from("GIF89a....")), "gif");
  assert.equal(detectImageType(Buffer.from("RIFF\0\0\0\0WEBPVP8 ")), "webp");
  assert.equal(detectImageType(Buffer.from("<svg onload=alert(1)></svg>")), null);
  assert.equal(detectImageType(Buffer.alloc(0)), null);
});

test("uploaded file names become safe storefront paths", () => {
  assert.equal(safeBaseName("Đồ chơi Gỗ (mới).PNG"), "do-choi-go-moi");
  assert.equal(safeBaseName("../../etc/passwd"), "passwd");
  assert.equal(safeBaseName(""), "anh");
  assert.match(safeBaseName("x".repeat(200)), /^x{60}$/);
});
