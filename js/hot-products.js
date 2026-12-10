(function () {
  const track = document.querySelector(".hot-products__track");
  if (!track) return;

  const section = track.closest(".hot-products");
  const template = section.querySelector("#hot-product-card");
  const previous = section.querySelector(".hot-products__arrow--prev");
  const next = section.querySelector(".hot-products__arrow--next");
  const range = section.querySelector(".hot-products__range");
  const money = new Intl.NumberFormat("vi-VN");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const featuredIds = [
    "solar-rover",
    "weaving-loom",
    "animal-memory",
    "math-market",
    "volcano-kit",
    "marble-run",
    "robot-stem",
    "wooden-xylophone",
    "vet-clinic",
  ];
  const cards = new Map();
  const catalogue = new Map(window.products.map(product => [product.id, product]));

  function fillCard(card, product) {
    card.dataset.name = product.name;
    card.dataset.price = product.price;
    const detail = "product-detail.html?sp=" + encodeURIComponent(product.id);
    card.querySelectorAll("a").forEach(link => { link.href = detail; });
    card.querySelector("img").src = product.image;
    card.querySelector(".hot-card__meta").textContent =
      [product.category, product.age].filter(Boolean).join(" · ");
    card.querySelector(".p-card__title a").textContent = product.name;
    card.querySelector(".hot-card__summary").textContent = product.description;
    card.querySelector(".price").textContent = money.format(product.price) + "đ";
    card.querySelector("[data-add-to-cart]").setAttribute(
      "aria-label", "Thêm vào giỏ hàng: " + product.name
    );
  }

  for (const id of featuredIds) {
    const product = catalogue.get(id);
    if (!product) continue;
    const card = template.content.firstElementChild.cloneNode(true);
    card.dataset.slug = id;
    fillCard(card, product);
    cards.set(id, card);
    track.appendChild(card);
  }

  function maxScroll() {
    return track.scrollWidth - track.clientWidth;
  }

  function syncControls() {
    const max = maxScroll();
    const progress = max > 0 ? track.scrollLeft / max * 100 : 0;
    range.value = progress;
    range.style.setProperty("--hot-progress", range.value + "%");
    previous.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft >= max - 1;
    previous.hidden = next.hidden = range.hidden = max <= 1;
  }

  function moveCard(direction) {
    const gap = parseFloat(getComputedStyle(track).columnGap);
    const distance = track.firstElementChild.getBoundingClientRect().width + gap;
    track.scrollBy({
      left: direction * distance,
      behavior: reducedMotion.matches ? "instant" : "smooth",
    });
  }

  previous.addEventListener("click", () => moveCard(-1));
  next.addEventListener("click", () => moveCard(1));
  range.addEventListener("input", () => {
    track.scrollLeft = Number(range.value) / 100 * maxScroll();
  });
  track.addEventListener("scroll", syncControls, { passive: true });
  window.addEventListener("resize", syncControls);
  syncControls();

  async function syncCatalogue() {
    const api = window.WonderlabAPI;
    if (!api) return;
    await api.ready;
    if (!api.online) return;
    try {
      for (const product of await api.catalogue()) {
        const card = cards.get(product.id);
        if (card) fillCard(card, product);
      }
    } catch {
      // The local catalogue keeps the shelf usable when the API is unavailable.
    }
  }

  syncCatalogue();
})();
