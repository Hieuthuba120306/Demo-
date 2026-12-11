const fields = ["slug", "weight_grams", "length_cm", "width_cm", "height_cm"];
export function packagingCsv(rows) {
  return "\uFEFF" + [fields.join(","), ...rows.map(row => [row.slug, row.weight ?? "", row.length ?? "", row.width ?? "", row.height ?? ""].join(","))].join("\r\n");
}
export function parsePackagingCsv(text) {
  if (text.length > 1000000) throw new Error("File CSV quá lớn.");
  const lines = []; let row = [], value = "", quoted = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (c === "," || c === "\n" || c === undefined)) {
      row.push(value.trim().replace(/^\uFEFF/, "")); value = "";
      if (c !== ",") { if (row.some(Boolean)) lines.push(row); row = []; }
    } else if (c !== "\r" || quoted) value += c ?? "";
  }
  if (quoted) throw new Error("CSV có dấu ngoặc kép chưa đóng.");
  if (!lines.length) throw new Error("File CSV trống.");
  const header = lines.shift();
  if (fields.some(field => !header.includes(field))) throw new Error("CSV cần các cột: " + fields.join(", "));
  const result = [];
  for (const [index, line] of lines.entries()) {
    if (line.length !== header.length) throw new Error("Dòng " + (index + 2) + " sai số cột.");
    const values = fields.map(field => line[header.indexOf(field)]);
    if (values.slice(1).every(value => value === "")) continue;
    if (values.slice(1).some(value => value === "")) throw new Error("Dòng " + (index + 2) + " chưa đủ bốn số đo.");
    if (values.slice(1).some(value => !/^\d+(?:\.\d+)?$/.test(value))) throw new Error("Dòng " + (index + 2) + " cần số dương, dùng dấu chấm cho phần thập phân.");
    result.push({ slug: values[0], weight: Math.ceil(Number(values[1])), length: Math.ceil(Number(values[2])), width: Math.ceil(Number(values[3])), height: Math.ceil(Number(values[4])) });
  }
  return result;
}
