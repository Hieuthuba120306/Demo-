(async function () {
  const grid = document.querySelector("[data-christmas-combos]");
  if (!grid) return;

  const template = document.getElementById("hot-product-card");
  const comboIds = [
    "north-pole-post-combo",
    "gingerbread-workshop-combo",
    "aurora-station-combo",
  ];
  const money = new Intl.NumberFormat("vi-VN");
  const api = window.WonderlabAPI;
  await api?.ready;
  let catalogue;
  try {
    catalogue = api?.online ? await api.catalogue() : window.products;
  } catch {
    return;
  }

  for (const id of comboIds) {
    const product = catalogue.find(item => item.id === id);
    if (!product) continue;
    const card = template.content.firstElementChild.cloneNode(true);
    card.dataset.slug = id;
    card.dataset.name = product.name;
    card.dataset.price = product.price;
    const url = "product-detail.html?sp=" + encodeURIComponent(id);
    card.querySelectorAll("a").forEach(link => { link.href = url; });
    const media = card.querySelector(".p-card__media");
    const image = media.querySelector("img");
    image.src = product.image;
    const secondImage = product.images?.[1];
    if (secondImage && secondImage !== product.image) {
      const preview = image.cloneNode();
      preview.classList.add("christmas-combos__preview");
      preview.addEventListener("load", () => media.classList.add("has-preview"), { once: true });
      preview.src = secondImage;
      media.appendChild(preview);
    }
    card.querySelector(".hot-card__meta").textContent =
      [product.age, product.parts].filter(Boolean).join(" · ");
    card.querySelector(".p-card__title a").textContent = product.name;
    card.querySelector(".hot-card__summary").textContent = product.description;
    card.querySelector(".price").textContent = money.format(product.price) + "đ";
    card.querySelector("[data-add-to-cart]").setAttribute(
      "aria-label", "Thêm vào giỏ hàng: " + product.name
    );
    grid.appendChild(card);
  }
  grid.closest("section").hidden = !grid.childElementCount;
})();
