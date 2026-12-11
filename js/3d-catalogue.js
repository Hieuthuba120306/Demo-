import { modelBySlug } from "../vue-demo/src/model-map.js";

const grid = document.querySelector("[data-model-grid]");
const count = document.querySelector("[data-model-count]");
const empty = document.querySelector("[data-model-empty]");
await window.WonderlabAPI?.ready;
const catalogue = window.WonderlabAPI?.online
  ? await window.WonderlabAPI.catalogue()
  : window.products || [];
const products = catalogue.filter((product) => Object.hasOwn(modelBySlug, product.id));

function createCard(product) {
  const detailUrl = `product-detail.html?sp=${encodeURIComponent(product.id)}&view=3d`;
  const item = document.createElement("li");
  item.dataset.slug = product.id;

  const article = document.createElement("article");
  article.className = "p-card model-product-card";

  const media = document.createElement("a");
  media.className = "p-card__media";
  media.href = detailUrl;
  media.setAttribute("aria-label", `Trải nghiệm 3D: ${product.name}`);
  const image = document.createElement("img");
  image.src = product.image;
  image.alt = product.name;
  image.width = 480;
  image.height = 480;
  image.loading = "lazy";
  media.append(image);
  const badge = document.createElement("span");
  badge.className = "model-product-card__badge";
  badge.textContent = "Mô hình 3D";
  media.append(badge);

  const body = document.createElement("div");
  body.className = "p-card__body";
  const age = document.createElement("p");
  age.className = "p-card__age";
  age.textContent = product.age || product.ages || "";
  const title = document.createElement("h2");
  title.className = "p-card__title";
  const titleLink = document.createElement("a");
  titleLink.href = detailUrl;
  titleLink.textContent = product.name;
  title.append(titleLink);
  const description = document.createElement("p");
  description.className = "p-card__act";
  description.textContent = product.category || "Khám phá sản phẩm trong không gian 3D.";
  const footer = document.createElement("div");
  footer.className = "p-card__foot model-product-card__foot";
  const price = document.createElement("span");
  price.className = "price";
  price.textContent = `${new Intl.NumberFormat("vi-VN").format(product.price)}đ`;
  const action = document.createElement("a");
  action.className = "c-btn c-btn--primary model-product-card__action";
  action.href = detailUrl;
  action.textContent = "Trải nghiệm 3D →";
  footer.append(price, action);
  body.append(age, title, description, footer);
  article.append(media, body);
  item.append(article);
  return item;
}

if (grid) {
  products.forEach((product) => grid.append(createCard(product)));
  if (count) count.textContent = `${products.length} sản phẩm có mô hình 3D`;
  if (empty) empty.hidden = products.length > 0;
}
