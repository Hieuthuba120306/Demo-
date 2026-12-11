import { packagingCsv, parsePackagingCsv } from "./packaging-csv.js";

const api = window.WonderlabAPI;
const ui = window.WonderlabUI;
const root = document.querySelector("[data-packaging]");
const rowsBody = document.querySelector("[data-packaging-rows]");
const summary = document.querySelector("[data-packaging-summary]");
const preview = document.querySelector("[data-packaging-preview]");
const applyButton = document.querySelector("[data-packaging-apply]");
let inventory = [];
let pending = null;

const cell = (text) => {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
};

function render() {
  const missing = inventory.filter((row) => !row.ready).length;
  summary.textContent = `${inventory.length - missing}/${inventory.length} sản phẩm đã đủ số đo; ${missing} sản phẩm còn thiếu.`;
  rowsBody.replaceChildren(...[...inventory]
    .sort((a, b) => Number(a.ready) - Number(b.ready) || a.slug.localeCompare(b.slug))
    .map((row) => {
      const tr = document.createElement("tr");
      tr.append(
        cell(row.name),
        cell(row.weight ?? "—"),
        cell(row.ready ? `${row.length} × ${row.width} × ${row.height}` : "—"),
        cell(row.ready ? "Đủ" : "Thiếu"),
      );
      if (!row.ready) tr.className = "is-missing";
      return tr;
    }));
}

async function load() {
  inventory = (await api.request("/admin/packaging")).data;
  render();
}

async function check(rows, apply) {
  const result = (await api.request("/admin/packaging", "POST", { rows, apply })).data;
  preview.replaceChildren(ui.el("p", apply
    ? `Đã lưu số đo cho ${result.count} sản phẩm.`
    : `File hợp lệ: ${result.count} sản phẩm sẽ được cập nhật. Bấm “Lưu vào database” để xác nhận.`));
  return result;
}

document.querySelector("[data-packaging-export]").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([packagingCsv(inventory)], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: "wonderlab-packaging.csv" });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

document.querySelector("[data-packaging-file]").addEventListener("change", async (event) => {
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
    preview.replaceChildren(ui.el("p", error.message));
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
    ui.message(error.message, true);
    applyButton.disabled = false;
  }
});

await api.ready;
if (api.user?.role === "ADMIN") {
  root.hidden = false;
  load().catch((error) => { summary.textContent = error.message; });
} else document.querySelector("[data-packaging-denied]").hidden = false;
