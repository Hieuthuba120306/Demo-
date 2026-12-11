import { readFile, writeFile } from "node:fs/promises";
import { createPool } from "../src/db.js";
import { packagingInventory, updatePackaging } from "../src/packaging.js";
import { packagingCsv, parsePackagingCsv } from "../../js/packaging-csv.js";
const args = process.argv.slice(2);
const pool = createPool(process.env.DATABASE_URL);
try {
  if (args[0] === "--export" && args[1]) {
    const rows = await packagingInventory(pool);
    await writeFile(args[1], packagingCsv(rows));
    console.log(JSON.stringify({ exported: rows.length, missing: rows.filter(row => !row.ready).length }));
  } else if (args[0] === "--file" && args[1]) {
    const rows = parsePackagingCsv(await readFile(args[1], "utf8"));
    console.log(JSON.stringify(await updatePackaging(pool, rows, args.includes("--apply"))));
  } else throw new Error("Dùng --export file.csv hoặc --file file.csv [--apply]. Thiếu --apply chỉ kiểm tra, không lưu.");
} finally { await pool.end(); }
