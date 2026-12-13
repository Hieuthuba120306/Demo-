// Generate an editable draw.io ER diagram (docs/database-erd.drawio) from the migrated MySQL schema.
// Every column is shown with its full type, PK/FK markers and N (nullable) / U (unique) flags;
// relationships use crow's-foot notation derived from FK nullability and uniqueness.
// Every relationship line is routed with explicit right-angle waypoints: through the gutter between
// columns, or over a corridor above/below the diagram, so no line runs diagonally or through a table.
import { writeFile } from "node:fs/promises";
import { createPool } from "../src/db.js";

const out = process.argv[2] || "docs/database-erd.drawio";
const pool = createPool(process.env.DATABASE_URL);

// Tables grouped by domain; each inner array is one column of the layout, top to bottom.
const layout = [
  ["users", "sessions", "user_identities", "addresses", "auth_rate_limits"],
  ["carts", "cart_items", "user_favorites", "user_recent_products", "shipping_quotes", "idempotency_keys"],
  ["categories", "products", "product_images", "reviews", "catalogue_reviews", "offline_review_drafts"],
  ["orders", "order_items", "vouchers", "voucher_redemptions", "gift_draws"],
  ["payments", "payment_events", "shipments", "shipping_events"],
];
const colors = {
  users: ["#dae8fc", "#6c8ebf"], sessions: ["#dae8fc", "#6c8ebf"], user_identities: ["#dae8fc", "#6c8ebf"],
  addresses: ["#dae8fc", "#6c8ebf"], auth_rate_limits: ["#f5f5f5", "#666666"],
  carts: ["#d5e8d4", "#82b366"], cart_items: ["#d5e8d4", "#82b366"], shipping_quotes: ["#d5e8d4", "#82b366"],
  idempotency_keys: ["#d5e8d4", "#82b366"],
  categories: ["#fff2cc", "#d6b656"], products: ["#fff2cc", "#d6b656"], product_images: ["#fff2cc", "#d6b656"],
  reviews: ["#fff2cc", "#d6b656"],
  orders: ["#f8cecc", "#b85450"], order_items: ["#f8cecc", "#b85450"], vouchers: ["#f8cecc", "#b85450"],
  voucher_redemptions: ["#f8cecc", "#b85450"],
  payments: ["#e1d5e7", "#9673a6"], payment_events: ["#e1d5e7", "#9673a6"], shipments: ["#e1d5e7", "#9673a6"],
  shipping_events: ["#e1d5e7", "#9673a6"],
};
const added = ["#ffe6cc", "#d79b00"]; // tables added since the Visual Paradigm diagram (migrations 009–010)
const newTables = new Set(["catalogue_reviews", "user_favorites", "user_recent_products", "gift_draws", "offline_review_drafts"]);

const esc = value => String(value).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ROW = 22, HEAD = 30, WIDTH = 330, GAP_Y = 50, MIN_GAP_X = 170;
const LANE = 12, GUTTER_PAD = 24, CORRIDOR_GAP = 40;

try {
  const columns = (await pool.query(`SELECT table_name AS t, column_name AS c, column_type AS type, is_nullable AS nullable
    FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name<>'schema_migrations'
    ORDER BY table_name, ordinal_position`)).rows;
  const keys = (await pool.query(`SELECT s.table_name AS t, s.index_name AS i, s.non_unique AS nonUnique,
      GROUP_CONCAT(s.column_name ORDER BY s.seq_in_index) AS cols
    FROM information_schema.statistics s WHERE s.table_schema=DATABASE()
    GROUP BY s.table_name, s.index_name, s.non_unique`)).rows;
  const fks = (await pool.query(`SELECT table_name AS t, column_name AS c, referenced_table_name AS rt, referenced_column_name AS rc
    FROM information_schema.key_column_usage WHERE table_schema=DATABASE() AND referenced_table_name IS NOT NULL
    ORDER BY table_name, column_name`)).rows;

  const tables = Object.groupBy(columns, row => row.t);
  const missing = Object.keys(tables).filter(t => !layout.flat().includes(t));
  if (missing.length) layout.push(missing); // new tables still appear if the layout is not updated
  const pk = (t, c) => keys.some(k => k.t === t && k.i === "PRIMARY" && k.cols.split(",").includes(c));
  const soleUnique = (t, c) => keys.some(k => k.t === t && !Number(k.nonUnique) && k.cols === c);
  const isFk = (t, c) => fks.some(f => f.t === t && f.c === c);

  const cells = [];
  const rowId = (t, c) => `${t}__${c}`;

  // Vertical placement: each layout column is a stack of tables.
  const place = {};
  layout.forEach((stack, col) => {
    let y = 0;
    for (const t of stack) {
      if (!tables[t]) continue;
      const height = HEAD + ROW * tables[t].length;
      place[t] = { col, y, height };
      y += height + GAP_Y;
    }
  });
  const diagramBottom = Math.max(...Object.values(place).map(p => p.y + p.height));
  const rowCenter = (t, c) => place[t].y + HEAD + ROW * tables[t].findIndex(col => col.c === c) + ROW / 2;

  // Orthogonal routing. Gutter g lies to the right of layout column g. Lines that share a parent
  // row share one lane (a trunk), so a parent's relationships read as one tree.
  const lanes = new Map(); // "g:key" -> lane index, per gutter
  const laneCount = {};
  const lane = (space, key) => {
    const id = space + "|" + key;
    if (!lanes.has(id)) {
      lanes.set(id, laneCount[space] ?? 0);
      laneCount[space] = (laneCount[space] ?? 0) + 1;
    }
    return lanes.get(id);
  };
  const routes = fks.map((f, index) => {
    const a = place[f.t].col, b = place[f.rt].col;
    const yS = rowCenter(f.t, f.c), yT = rowCenter(f.rt, f.rc);
    const parentKey = f.rt + "." + f.rc;
    if (a === b) return { index, exit: 1, entry: 1, legs: [{ g: a, lane: lane("g" + a, parentKey) }], yS, yT };
    const right = b > a;
    if (Math.abs(a - b) === 1)
      return { index, exit: right ? 1 : 0, entry: right ? 0 : 1, legs: [{ g: Math.min(a, b), lane: lane("g" + Math.min(a, b), parentKey) }], yS, yT };
    const gS = right ? a : a - 1, gT = right ? b - 1 : b;
    const top = yS + yT <= 2 * diagramBottom - yS - yT;
    const corridor = top ? "top" : "bottom";
    return {
      index, exit: right ? 1 : 0, entry: right ? 0 : 1, yS, yT, corridor,
      corridorLane: lane(corridor, parentKey),
      legs: [{ g: gS, lane: lane("g" + gS, "edge" + index) }, { g: gT, lane: lane("g" + gT, parentKey) }],
    };
  });
  const maxLanes = Math.max(0, ...Object.entries(laneCount).filter(([k]) => k.startsWith("g")).map(([, n]) => n));
  const GAP_X = Math.max(MIN_GAP_X, GUTTER_PAD * 2 + maxLanes * LANE);
  const colX = col => col * (WIDTH + GAP_X);
  const laneX = (g, n) => colX(g) + WIDTH + GUTTER_PAD + n * LANE;
  const corridorY = (corridor, n) => corridor === "top" ? -CORRIDOR_GAP - n * LANE : diagramBottom + CORRIDOR_GAP + n * LANE;

  layout.forEach((stack, columnIndex) => {
    for (const t of stack) {
      const cols = tables[t];
      if (!cols) continue;
      const [fill, stroke] = newTables.has(t) ? added : colors[t] || ["#f5f5f5", "#666666"];
      const height = HEAD + ROW * cols.length;
      const x = colX(columnIndex), y = place[t].y;
      cells.push(`<mxCell id="${t}" value="${esc(t + (newTables.has(t) ? "  (mới)" : ""))}" style="shape=table;startSize=${HEAD};container=1;collapsible=0;childLayout=tableLayout;fixedRows=1;rowLines=0;fontStyle=1;align=center;resizeLast=1;html=1;fillColor=${fill};strokeColor=${stroke};swimlaneFillColor=#ffffff;fontSize=13;" vertex="1" parent="1"><mxGeometry x="${x}" y="${y}" width="${WIDTH}" height="${height}" as="geometry"/></mxCell>`);
      cols.forEach((col, index) => {
        const key = [pk(t, col.c) && "PK", isFk(t, col.c) && "FK"].filter(Boolean).join(",");
        const flags = [col.nullable === "YES" && "N", !pk(t, col.c) && soleUnique(t, col.c) && "U"].filter(Boolean).join(" ");
        const id = rowId(t, col.c);
        const bold = pk(t, col.c) ? "fontStyle=5;" : "";
        const highlight = t === "products" && col.c === "original_price" ? "fillColor=#ffe6cc;" : "fillColor=none;";
        cells.push(`<mxCell id="${id}" value="" style="shape=tableRow;horizontal=0;startSize=0;swimlaneHead=0;swimlaneBody=0;${highlight}collapsible=0;dropTarget=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;top=0;left=0;right=0;bottom=${pk(t, col.c) && !pk(t, cols[index + 1]?.c) ? 1 : 0};html=1;" vertex="1" parent="${t}"><mxGeometry y="${HEAD + ROW * index}" width="${WIDTH}" height="${ROW}" as="geometry"/></mxCell>`);
        const cell = (suffix, value, width, offset, style) =>
          cells.push(`<mxCell id="${id}__${suffix}" value="${esc(value)}" style="shape=partialRectangle;connectable=0;fillColor=none;top=0;left=0;bottom=0;right=0;overflow=hidden;whiteSpace=wrap;html=1;fontSize=11;${style}" vertex="1" parent="${id}"><mxGeometry x="${offset}" width="${width}" height="${ROW}" as="geometry"><mxRectangle width="${width}" height="${ROW}" as="alternateBounds"/></mxGeometry></mxCell>`);
        cell("k", key, 50, 0, "fontStyle=1;align=center;fontColor=#1f4e9c;");
        cell("n", col.c, 150, 50, `align=left;spacingLeft=4;${bold}`);
        cell("t", col.type, 95, 200, "align=left;fontColor=#555555;");
        cell("f", flags, 35, 295, "align=center;fontStyle=1;fontColor=#b85450;");
      });
    }
  });

  fks.forEach((f, index) => {
    const nullable = columns.find(c => c.t === f.t && c.c === f.c).nullable === "YES";
    const oneToOne = soleUnique(f.t, f.c) || (pk(f.t, f.c) && keys.find(k => k.t === f.t && k.i === "PRIMARY").cols === f.c);
    const child = oneToOne ? "ERzeroToOne" : "ERzeroToMany";
    const parent = nullable ? "ERzeroToOne" : "ERmandOne";
    const route = routes[index];
    const points = route.legs.length === 1
      ? [[laneX(route.legs[0].g, route.legs[0].lane), route.yS], [laneX(route.legs[0].g, route.legs[0].lane), route.yT]]
      : (() => {
          const xS = laneX(route.legs[0].g, route.legs[0].lane), xT = laneX(route.legs[1].g, route.legs[1].lane);
          const yC = corridorY(route.corridor, route.corridorLane);
          return [[xS, route.yS], [xS, yC], [xT, yC], [xT, route.yT]];
        })();
    const waypoints = points.map(([x, y]) => `<mxPoint x="${x}" y="${y}"/>`).join("");
    cells.push(`<mxCell id="fk${index}" value="" style="edgeStyle=none;html=1;rounded=0;exitX=${route.exit};exitY=0.5;exitDx=0;exitDy=0;exitPerimeter=0;entryX=${route.entry};entryY=0.5;entryDx=0;entryDy=0;entryPerimeter=0;startArrow=${child};endArrow=${parent};startFill=0;endFill=0;strokeColor=#5b6f86;${nullable ? "dashed=1;" : ""}" edge="1" parent="1" source="${rowId(f.t, f.c)}" target="${rowId(f.rt, f.rc)}"><mxGeometry relative="1" as="geometry"><Array as="points">${waypoints}</Array></mxGeometry></mxCell>`);
  });

  const legendY = diagramBottom + CORRIDOR_GAP + (laneCount.bottom ?? 0) * LANE + 30;
  cells.push(`<mxCell id="legend" value="&lt;b&gt;WONDERLAB — MySQL 8.4 ERD&lt;/b&gt; (${Object.keys(tables).length} bảng, ${fks.length} khóa ngoại)&lt;br&gt;PK: khóa chính · FK: khóa ngoại · N: cho phép NULL · U: duy nhất&lt;br&gt;Đường nét đứt: FK cho phép NULL · Màu cam: bảng/cột mới so với bản Visual Paradigm (migration 007–010)" style="text;html=1;align=left;verticalAlign=top;whiteSpace=wrap;fontSize=13;strokeColor=#999999;fillColor=#ffffff;spacing=8;" vertex="1" parent="1"><mxGeometry x="0" y="${legendY}" width="620" height="80" as="geometry"/></mxCell>`);

  const xml = `<mxfile host="wonderlab-erd"><diagram id="erd" name="WONDERLAB ERD"><mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join("")}</root></mxGraphModel></diagram></mxfile>\n`;
  await writeFile(out, xml);
  console.log(`draw.io ERD exported: ${Object.keys(tables).length} tables, ${fks.length} foreign keys -> ${out}`);
} finally {
  await pool.end();
}
