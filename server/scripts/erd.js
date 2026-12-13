// Exports the ERD of the migrated database: orthogonal edges, crow's-foot cardinality,
// tables grouped by business domain. Output: docs/database-erd.{dot,svg,png}.
import { writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createPool } from "../src/db.js";

const FONT = "DejaVu Sans";
const domains = [
  {
    name: "Tài khoản & bảo mật",
    color: "#2457A7",
    soft: "#EEF4FC",
    tables: [
      "users",
      "user_identities",
      "sessions",
      "addresses",
      "idempotency_keys",
      "auth_rate_limits",
      "user_favorites",
      "user_recent_products",
    ],
  },
  {
    name: "Danh mục & đánh giá",
    color: "#2E8B57",
    soft: "#EEF8F2",
    tables: [
      "categories",
      "products",
      "product_images",
      "reviews",
      "catalogue_reviews",
      "offline_review_drafts",
    ],
  },
  {
    name: "Giỏ hàng & khuyến mãi",
    color: "#C77A12",
    soft: "#FDF5EA",
    tables: ["carts", "cart_items", "vouchers", "voucher_redemptions", "gift_draws"],
  },
  {
    name: "Đơn hàng & thanh toán",
    color: "#7A3FA8",
    soft: "#F5EFFA",
    tables: ["orders", "order_items", "payments", "payment_events"],
  },
  {
    name: "Vận chuyển",
    color: "#B33A3A",
    soft: "#FBEEEE",
    tables: ["shipments", "shipping_events", "shipping_quotes"],
  },
];
const escape = (value) =>
  String(value).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const badge = (text, color) =>
  `<FONT COLOR="${color}" POINT-SIZE="9"><B>${text}</B></FONT>`;

const pool = createPool(process.env.DATABASE_URL);
try {
  const columns = (
    await pool.query(
      `SELECT table_name AS table_name, column_name AS column_name, column_type AS column_type,
        is_nullable AS is_nullable, column_key AS column_key
       FROM information_schema.columns
       WHERE table_schema=DATABASE() AND table_name<>'schema_migrations'
       ORDER BY table_name, ordinal_position`,
    )
  ).rows;
  const relations = (
    await pool.query(
      `SELECT k.table_name AS table_name, k.column_name AS column_name,
        k.referenced_table_name AS target, c.is_nullable AS is_nullable
       FROM information_schema.key_column_usage k
       JOIN information_schema.columns c ON c.table_schema=k.table_schema
        AND c.table_name=k.table_name AND c.column_name=k.column_name
       WHERE k.table_schema=DATABASE() AND k.referenced_table_name IS NOT NULL
       ORDER BY k.table_name, k.column_name`,
    )
  ).rows;
  // Columns that are unique on their own (a unique FK means a one-to-one relation).
  const uniqueColumns = new Set(
    (
      await pool.query(
        `SELECT table_name AS table_name, MIN(column_name) AS column_name
         FROM information_schema.statistics
         WHERE table_schema=DATABASE() AND non_unique=0 AND index_name<>'PRIMARY'
         GROUP BY table_name, index_name HAVING COUNT(*)=1`,
      )
    ).rows.map((r) => r.table_name + "." + r.column_name),
  );
  const fkColumns = new Set(
    relations.map((r) => r.table_name + "." + r.column_name),
  );
  const tables = Object.groupBy(columns, (c) => c.table_name);
  const domainOf = new Map(domains.flatMap((d) => d.tables.map((t) => [t, d])));
  const unassigned = Object.keys(tables).filter((t) => !domainOf.has(t));
  if (unassigned.length)
    domains.push({
      name: "Khác",
      color: "#5F6B76",
      soft: "#F4F6F8",
      tables: unassigned,
    });
  for (const d of domains) for (const t of d.tables) domainOf.set(t, d);

  const tableNode = (table) => {
    const d = domainOf.get(table);
    let html = `<TABLE BORDER="1" COLOR="${d.color}" CELLBORDER="0" CELLSPACING="0" CELLPADDING="5" BGCOLOR="white">`;
    html += `<TR><TD COLSPAN="3" BGCOLOR="${d.color}" CELLPADDING="7"><FONT COLOR="white" POINT-SIZE="13"><B>${table}</B></FONT></TD></TR>`;
    tables[table]
      .filter((c) => !["created_at", "updated_at"].includes(c.column_name))
      .forEach((c, index) => {
        const key = table + "." + c.column_name,
          marks = [];
        if (c.column_key === "PRI") marks.push(badge("PK", "#B8860B"));
        if (fkColumns.has(key)) marks.push(badge("FK", d.color));
        if (uniqueColumns.has(key)) marks.push(badge("UK", "#5F6B76"));
        const bg = index % 2 ? ` BGCOLOR="${d.soft}"` : "";
        const name =
          c.column_key === "PRI"
            ? `<B><U>${escape(c.column_name)}</U></B>`
            : escape(c.column_name);
        const type =
          escape(c.column_type.replace(/ (unsigned|zerofill)/g, "")) +
          (c.is_nullable === "YES" ? " ?" : "");
        html += `<TR><TD ALIGN="LEFT"${bg}>${marks.join(" ") || " "}</TD><TD ALIGN="LEFT"${bg}>${name}</TD><TD ALIGN="RIGHT"${bg}><FONT COLOR="#6B7785" POINT-SIZE="10">${type}</FONT></TD></TR>`;
      });
    return `"${table}" [label=<${html}</TABLE>>];\n`;
  };

  let graph = `digraph WONDERLAB {
  graph [rankdir=TB, splines=ortho, nodesep=0.6, ranksep=0.9, pad=0.4, dpi=144,
    bgcolor="white", fontname="${FONT}", newrank=true, compound=true,
    label=<<FONT POINT-SIZE="26"><B>WONDERLAB — Sơ đồ quan hệ dữ liệu (MySQL 8.4)</B></FONT><BR/><BR/><FONT POINT-SIZE="13" COLOR="#5F6B76">${Object.keys(tables).length} bảng · ${relations.length} khóa ngoại · sinh tự động từ database đã migrate (npm run db:erd) · ẩn created_at/updated_at</FONT>>,
    labelloc=t, labeljust=c];
  node [shape=plain, fontname="${FONT}", fontsize=11];
  edge [penwidth=1.6, arrowsize=1.3, dir=both];
`;
  domains.forEach((d, i) => {
    graph += `  subgraph cluster_${i} {\n    label=<<B>${escape(d.name)}</B>>; fontsize=15; fontcolor="${d.color}"; style="rounded,filled"; color="${d.color}"; fillcolor="${d.soft}80"; penwidth=1.5; margin=18;\n`;
    for (const t of d.tables) if (tables[t]) graph += "    " + tableNode(t);
    graph += "  }\n";
  });
  // Edges run parent → child. Parent end: exactly one (||) or zero-or-one (o| for nullable FK).
  // Child end: many (crow) or, for a unique FK, one.
  for (const r of relations) {
    const optional = r.is_nullable === "YES",
      unique = uniqueColumns.has(r.table_name + "." + r.column_name);
    const color = domainOf.get(r.target).color;
    graph += `  "${r.target}" -> "${r.table_name}" [color="${color}", arrowtail="${optional ? "teeodot" : "teetee"}", arrowhead="${unique ? "teetee" : "crowodot"}", tooltip="${r.table_name}.${r.column_name} → ${r.target}"];\n`;
  }
  // Legend.
  graph += `  legend [label=<<TABLE BORDER="1" COLOR="#C4CFDA" CELLBORDER="0" CELLSPACING="0" CELLPADDING="6" BGCOLOR="white">
    <TR><TD COLSPAN="2" BGCOLOR="#263238"><FONT COLOR="white"><B>Chú thích</B></FONT></TD></TR>
    <TR><TD ALIGN="LEFT">${badge("PK", "#B8860B")}</TD><TD ALIGN="LEFT">Khóa chính (gạch chân)</TD></TR>
    <TR><TD ALIGN="LEFT">${badge("FK", "#2457A7")}</TD><TD ALIGN="LEFT">Khóa ngoại</TD></TR>
    <TR><TD ALIGN="LEFT">${badge("UK", "#5F6B76")}</TD><TD ALIGN="LEFT">Duy nhất (unique)</TD></TR>
    <TR><TD ALIGN="LEFT"><FONT COLOR="#6B7785">kiểu ?</FONT></TD><TD ALIGN="LEFT">Cho phép NULL</TD></TR>
    <TR><TD ALIGN="LEFT">┤├──&lt;○</TD><TD ALIGN="LEFT">Một – nhiều (0..n)</TD></TR>
    <TR><TD ALIGN="LEFT">┤├──┤├</TD><TD ALIGN="LEFT">Một – một (FK unique)</TD></TR>
    <TR><TD ALIGN="LEFT">○┤──&lt;○</TD><TD ALIGN="LEFT">Cha tùy chọn (FK có thể NULL)</TD></TR>
    <TR><TD COLSPAN="2" ALIGN="LEFT"><FONT COLOR="#5F6B76" POINT-SIZE="10">Màu đường nối = màu nhóm của bảng cha</FONT></TD></TR>
  </TABLE>>];\n`;
  graph += "}\n";
  await writeFile("docs/database-erd.dot", graph);
  for (const format of ["svg", "png"]) {
    const result = spawnSync(
      "dot",
      [
        "-T" + format,
        "docs/database-erd.dot",
        "-o",
        "docs/database-erd." + format,
      ],
      { stdio: "inherit" },
    );
    if (result.error || result.status)
      throw new Error("Install Graphviz to export ERD. DOT source was saved.");
  }
  console.log(
    `ERD exported: ${Object.keys(tables).length} tables, ${relations.length} foreign keys.`,
  );
} finally {
  await pool.end();
}
