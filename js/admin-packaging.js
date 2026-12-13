// "Đóng gói" panel of the Admin page: shipping measurements per product, single edits and CSV bulk import.
import { packagingCsv, parsePackagingCsv } from "./packaging-csv.js";

const api = window.WonderlabAPI;
const ui = window.WonderlabUI;
const panel = document.querySelector('[data-panel="packaging"]');
const $ = (selector) => panel.querySelector(selector);
const rowsBody = $("[data-packaging-rows]");
const summary = $("[data-packaging-summary]");
const progress = $("[data-packaging-progress]");
const preview = $("[data-packaging-preview]");
const applyButton = $("[data-packaging-apply]");
const search = $("[data-packaging-search]");
let inventory = [];
let pending = null;
let filter = "";

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function badge(text, tone) {
  const node = el("span", text, "admin-badge");
  node.dataset.tone = tone;
  return node;
}

function render() {
  const missing = inventory.filter((row) => !row.ready).length;
  const ready = inventory.length - missing;
  summary.textContent = inventory.length
    ? `${ready}/${inventory.length} sản phẩm đang bán đã đủ số đo` + (missing ? ` · còn ${missing} sản phẩm thiếu` : " · tất cả đã sẵn sàng báo giá GHN")
    : "Chưa có sản phẩm đang bán.";
  progress.style.width = inventory.length ? Math.round((ready / inventory.length) * 100) + "%" : "0";

  const q = search.value.trim().toLowerCase();
  const rows = inventory
    .filter((row) => (!filter || (filter === "ready") === row.ready) && (!q || row.name.toLowerCase().includes(q) || row.slug.includes(q)))
    .sort((a, b) => Number(a.ready) - Number(b.ready) || a.name.localeCompare(b.name, "vi"));

  if (!rows.length) {
    const td = el("td", "Không có sản phẩm phù hợp.", "admin-empty");
    td.colSpan = 5;
    const tr = el("tr");
    tr.append(td);
    rowsBody.replaceChildren(tr);
    return;
  }
  rowsBody.replaceChildren(
    ...rows.map((row) => {
      const tr = el("tr");
      const name = el("td");
      const wrap = el("div", undefined, "admin-cell-main");
      const text = el("div");
      text.append(el("strong", row.name), el("span", "/" + row.slug, "admin-sub"));
      wrap.append(text);
      name.append(wrap);

      const action = el("button", undefined, `c-btn c-btn--sm ${row.ready ? "c-btn--ghost" : "c-btn--primary"}`);
      action.type = "button";
      action.textContent = row.ready ? "Sửa số đo" : "Nhập số đo";
      action.addEventListener("click", () =>
        window.dispatchEvent(new CustomEvent("admin:edit-product", { detail: row.slug })),
      );
      const actions = el("td");
      actions.append(action);

      tr.append(
        name,
        el("td", row.weight ? `${row.weight} g` : "—", "is-num"),
        el("td", row.ready ? `${row.length} × ${row.width} × ${row.height} cm` : "—", "is-num"),
        (() => {
          const td = el("td");
          td.append(row.ready ? badge("Đủ số đo", "ok") : badge("Thiếu số đo", "warn"));
          return td;
        })(),
        actions,
      );
      return tr;
    }),
  );
}

async function load() {
  inventory = (await api.request("/admin/packaging")).data;
  render();
}

async function check(rows, apply) {
  const result = (await api.request("/admin/packaging", "POST", { rows, apply })).data;
  preview.textContent = apply
    ? `Đã lưu số đo cho ${result.count} sản phẩm.`
    : `File hợp lệ: ${result.count} sản phẩm sẽ được cập nhật. Bấm “Lưu vào database” để xác nhận.`;
  return result;
}

$("[data-packaging-export]").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([packagingCsv(inventory)], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "wonderlab-packaging.csv" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

$("[data-packaging-file]").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  pending = null;
  applyButton.disabled = true;
  if (!file) return;
  try {
    const rows = parsePackagingCsv(await file.text());
    if (!rows.length) throw new Error("File chưa có dòng nào đủ số đo.");
    await check(rows, false);
    pending = rows;
    applyButton.disabled = false;
  } catch (error) {
    preview.textContent = "Lỗi: " + error.message;
  }
});

applyButton.addEventListener("click", async () => {
  if (!pending) return;
  applyButton.disabled = true;
  try {
    await check(pending, true);
    pending = null;
    await load();
  } catch (error) {
    preview.textContent = "Lỗi: " + error.message;
    applyButton.disabled = false;
  }
});

$("[data-packaging-chips]").addEventListener("click", (event) => {
  const chip = event.target.closest("button[data-filter]");
  if (!chip) return;
  filter = chip.dataset.filter;
  panel.querySelectorAll("[data-packaging-chips] button").forEach((b) => {
    b.classList.toggle("is-active", b === chip);
    b.setAttribute("aria-pressed", String(b === chip));
  });
  render();
});
search.addEventListener("input", render);

await api.ready;
if (api.online && api.user?.role === "ADMIN") {
  // Product edits made elsewhere on the page change measurements and the active list.
  window.addEventListener("admin:catalogue-changed", () => load().catch((error) => (summary.textContent = error.message)));
  load().catch((error) => (summary.textContent = error.message));
}
