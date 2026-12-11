(function () {
  const format = new Intl.NumberFormat("vi-VN");
  let modelMap;

  window.renderCatalogueCard = function (card, product) {
    const media = card.querySelector(".p-card__media");
    if (media) {
      modelMap ??= import("../vue-demo/src/model-map.js")
        .then(module => module.modelBySlug)
        .catch(() => ({}));
      modelMap.then(models => {
        if (!Object.hasOwn(models, product.id) || media.querySelector(".p-card__model-badge")) return;
        const badge = document.createElement("span");
        badge.className = "p-card__model-badge";
        badge.textContent = "3D";
        media.appendChild(badge);
      });
    }

    const onSale = product.originalPrice > product.price;
    const prices = card.querySelector(".p-card__prices");
    const price = prices.querySelector(".price");
    prices.querySelector(".p-card__original-price")?.remove();
    card.querySelector(".p-card__discount")?.remove();
    prices.classList.toggle("p-card__prices--sale", onSale);
    price.textContent = format.format(product.price) + "đ";
    price.setAttribute("aria-label", (onSale ? "Giá ưu đãi " : "Giá bán ") + price.textContent);
    if (!onSale) return;

    const originalPrice = document.createElement("del");
    originalPrice.className = "p-card__original-price";
    originalPrice.textContent = format.format(product.originalPrice) + "đ";
    originalPrice.setAttribute("aria-label", "Giá gốc " + originalPrice.textContent);
    prices.appendChild(originalPrice);

    if (media) {
      const discount = Math.round((1 - product.price / product.originalPrice) * 100);
      const badge = document.createElement("span");
      badge.className = "p-card__discount";
      badge.textContent = `−${discount}%`;
      media.appendChild(badge);
    }
  };
})();
