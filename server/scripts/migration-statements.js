// Keep checked-in migration sources/checksums intact for existing MySQL databases.
// TiDB needs opaque identifiers created with their final collation before indexing.
export function migrationStatements(name, source, dialect) {
  if (dialect === "tidb" && name === "001_initial.sql") {
    const asciiColumns = new Set([
      "token_hash", "csrf_token", "order_code", "payment_code", "request_key",
      "event_key", "fingerprint", "bucket_key", "request_hash", "`key`",
    ]);
    source = source.replace(
      /^(  )(\w+|`key`)( VARCHAR\(\d+\))(?=[ ,\n])/gm,
      (match, indent, column, type) => {
        if (asciiColumns.has(column))
          return `${indent}${column}${type} CHARACTER SET ascii COLLATE ascii_bin`;
        if (["provider_reference", "tracking_number"].includes(column))
          return `${indent}${column}${type} COLLATE utf8mb4_0900_bin`;
        return match;
      },
    );
  }
  if (dialect === "tidb" && name === "002_binary_identifiers.sql")
    return ["SELECT 1"]; // Already incorporated into the TiDB initial schema.
  let statements = source
    .replace(/^\s*--.*$/gm, "")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  // TiDB ignores CHECK inside ALTER ADD COLUMN; add a separate table constraint.
  if (dialect === "tidb" && name === "007_catalogue_sale_prices.sql")
    statements = statements.flatMap((statement) =>
      statement === "ALTER TABLE products ADD COLUMN original_price BIGINT NULL CHECK (original_price > 0)"
        ? [
            "ALTER TABLE products ADD COLUMN original_price BIGINT NULL",
            "ALTER TABLE products ADD CONSTRAINT chk_products_original_price CHECK (original_price > 0)",
          ]
        : [statement],
    );
  // TiDB refuses to drop the FK-backing index before its replacement exists.
  if (dialect === "tidb" && name === "011_shared_gift_vouchers.sql")
    statements = statements.flatMap((statement) =>
      statement === "ALTER TABLE gift_draws DROP INDEX voucher_id, ADD INDEX idx_gift_voucher(voucher_id)"
        ? [
            "ALTER TABLE gift_draws ADD INDEX idx_gift_voucher(voucher_id)",
            "ALTER TABLE gift_draws DROP INDEX voucher_id",
          ]
        : [statement],
    );
  if (dialect === "tidb")
    statements = statements.flatMap((statement) => {
      const alter = statement.match(/^ALTER TABLE (`?\w+`?)\s+([\s\S]+)$/i);
      if (!alter) return [statement];
      // TiDB resolves multi-action ALTER against the old schema. Sequential
      // statements let AFTER/generated columns/constraints use preceding additions.
      const parts = [];
      let start = 0, depth = 0, quote = "";
      for (let i = 0; i < alter[2].length; i++) {
        const char = alter[2][i];
        if (quote) {
          if (char === "\\") i++;
          else if (char === quote) {
            if (alter[2][i + 1] === quote) i++;
            else quote = "";
          }
        } else if (["'", '"', "`"].includes(char)) quote = char;
        else if (char === "(") depth++;
        else if (char === ")") depth--;
        else if (char === "," && depth === 0) {
          parts.push(alter[2].slice(start, i).trim());
          start = i + 1;
        }
      }
      parts.push(alter[2].slice(start).trim());
      return parts.map((part) => `ALTER TABLE ${alter[1]} ${part}`);
    });
  return statements;
}
