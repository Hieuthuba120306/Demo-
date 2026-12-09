import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeTransferRow } from "../../scripts/import-postgres.js";
test("data transfer preserves JSON, booleans, IDs and amounts; timestamps normalize to UTC milliseconds", () => {
  const meta = [
    { column_name: "id", data_type: "char" },
    { column_name: "details", data_type: "json" },
    { column_name: "is_active", data_type: "tinyint" },
    { column_name: "price", data_type: "bigint" },
    { column_name: "created_at", data_type: "datetime" },
  ];
  const source = {
    id: "abc",
    details: { vn: "Tiếng Việt", nested: [1, true] },
    is_active: true,
    price: 9007199254740991,
    created_at: "2026-12-09T10:12:13.123456+07:00",
  };
  const target = {
    ...source,
    is_active: 1,
    created_at: new Date("2026-12-09T03:12:13.123Z"),
  };
  assert.deepEqual(
    normalizeTransferRow(source, meta),
    normalizeTransferRow(target, meta),
  );
  assert.throws(
    () => normalizeTransferRow({ ...source, price: "9007199254740992" }, meta),
    /Unsafe integer/,
  );
});
