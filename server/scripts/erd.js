import { writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createPool } from "../src/db.js";
const pool = createPool(process.env.DATABASE_URL);
const escape = (value) =>
  String(value).replace(
    /[&<>\"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
try {
  const columns = (
    await pool.query(`SELECT c.table_name AS table_name,c.column_name AS column_name,c.data_type AS data_type,
    EXISTS(SELECT 1 FROM information_schema.key_column_usage k JOIN information_schema.table_constraints t ON t.constraint_name=k.constraint_name AND t.constraint_schema=k.constraint_schema WHERE k.table_schema=DATABASE() AND k.table_name=c.table_name AND k.column_name=c.column_name AND t.constraint_type='PRIMARY KEY') AS pk,
    EXISTS(SELECT 1 FROM information_schema.key_column_usage k JOIN information_schema.table_constraints t ON t.constraint_name=k.constraint_name AND t.constraint_schema=k.constraint_schema WHERE k.table_schema=DATABASE() AND k.table_name=c.table_name AND k.column_name=c.column_name AND t.constraint_type='FOREIGN KEY') AS fk
    FROM information_schema.columns c WHERE c.table_schema=DATABASE() AND c.table_name<>'schema_migrations' ORDER BY c.table_name,c.ordinal_position`)
  ).rows;
  const relations = (
    await pool.query(
      `SELECT table_name AS table_name,column_name AS column_name,referenced_table_name AS target,referenced_column_name AS target_column FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND referenced_table_name IS NOT NULL ORDER BY table_name,column_name`,
    )
  ).rows;
  const tables = Object.groupBy(columns, (c) => c.table_name);
  let graph =
    'digraph WONDERLAB { graph [rankdir=LR, splines=polyline, bgcolor="white", nodesep=0.4, ranksep=1.2, label="WONDERLAB | MySQL 8.4 ERD | PK: primary key, FK: foreign key\nGenerated from migrated database; arrows point from FK tables to parent tables; timestamps omitted", labelloc=t, fontsize=22, fontname="DejaVu Sans"]; node [shape=plain,fontname="DejaVu Sans"]; edge [color="#66809b",arrowsize=0.7,fontname="DejaVu Sans",fontsize=10];\n';
  for (const [table, cols] of Object.entries(tables)) {
    graph += `"${table}" [label=<<TABLE BORDER="1" CELLBORDER="0" CELLSPACING="0" CELLPADDING="6" BGCOLOR="white"><TR><TD COLSPAN="3" BGCOLOR="#2457A7"><FONT COLOR="white"><B>${table}</B></FONT></TD></TR>`;
    for (const c of cols.filter(
      (c) => !["created_at", "updated_at"].includes(c.column_name),
    )) {
      graph += `<TR><TD ALIGN="LEFT">${c.pk ? "PK" : ""}${c.pk && c.fk ? " / " : ""}${c.fk ? "FK" : ""}</TD><TD PORT="${c.column_name}" ALIGN="LEFT">${escape(c.column_name)}</TD><TD ALIGN="LEFT"><FONT COLOR="#5f6b76">${escape(c.data_type.replace("timestamp with time zone", "timestamptz").replace("USER-DEFINED", "enum"))}</FONT></TD></TR>`;
    }
    graph += "</TABLE>>];\n";
  }
  for (const relation of relations)
    graph += `"${relation.table_name}" -> "${relation.target}";\n`;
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
