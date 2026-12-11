(async function () {
  const track = document.querySelector(".hot-products__track");
  if (!track) return;

  const section = track.closest(".hot-products");
  const template = section.querySelector("#hot-product-card");
  const previous = section.querySelector(".hot-products__arrow--prev");
  const next = section.querySelector(".hot-products__arrow--next");
  const range = section.querySelector(".hot-products__range");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const onlyDeals = section.hasAttribute("data-sale-carousel");
  const cartRelated = section.hasAttribute("data-cart-carousel");
  const related = cartRelated || section.hasAttribute("data-related-carousel");
  const api = window.WonderlabAPI;
  const localProducts = new Map((window.products || []).map(product => [product.id, product]));
  let products = window.products;
  if ((onlyDeals || related) && api) {
    await api.ready;
    if (api.online) {
      try {
        products = await api.catalogue();
      } catch {
        // Keep the local shelf available when the catalogue request fails.
      }
    }
  }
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
  const catalogue = new Map(products.map(product => [product.id, product]));
  const displayedIds = onlyDeals
    ? products.filter(product => {
        if (!(product.originalPrice > product.price)) return false;
        return Math.round((1 - product.price / product.originalPrice) * 100) <= 30;
      }).map(product => product.id)
    : related ? relatedIds() : featuredIds;

  function relatedIds() {
    const cartItems = cartRelated && (api?.online && api.user ? api.cartItems() : api?.guestItems());
    const slugs = cartRelated
      ? cartItems?.map(item => item.id) ?? []
      : [new URLSearchParams(location.search).get("sp") || "robot-stem"];
    if (!slugs.length) return featuredIds.filter(id => catalogue.has(id));

    const source = slugs.map(id => catalogue.get(id)).filter(Boolean);
    const excluded = new Set(slugs);
    const ids = new Set(source.flatMap(product => product.related || localProducts.get(product.id)?.related || [])
      .filter(id => !excluded.has(id) && catalogue.has(id)));
    const categories = new Set(source.filter(product => product.categoryCode !== "combo")
      .map(product => product.categoryCode));
    // Follow the static catalogue order (as on GitHub Pages); DB-only products come last.
    const ordered = [
      ...[...localProducts.keys()].filter(id => catalogue.has(id)).map(id => catalogue.get(id)),
      ...products.filter(product => !localProducts.has(product.id)),
    ];
    for (const candidate of ordered) {
      if (ids.size >= 8) break;
      if (!excluded.has(candidate.id) && categories.has(candidate.categoryCode)) ids.add(candidate.id);
    }
    if (!ids.size) {
      for (const candidate of ordered) {
        if (ids.size >= 8) break;
        if (!excluded.has(candidate.id)) ids.add(candidate.id);
      }
    }
    return [...ids].slice(0, 8);
  }

  function fillCard(card, product) {
    card.dataset.name = product.name;
    card.dataset.price = product.price;
    const detail = "product-detail.html?sp=" + encodeURIComponent(product.id);
    card.querySelectorAll("a").forEach(link => { link.href = detail; });
    card.querySelector("img").src = product.image;
    card.querySelector(".hot-card__meta").textContent =
      [product.category, product.age].filter(Boolean).join(" · ");
    card.querySelector(".p-card__title a").textContent = product.name;
    const summary = card.querySelector(".hot-card__summary");
    if (summary) summary.textContent = product.description;
    if (window.renderCatalogueCard && card.querySelector(".p-card__prices")) {
      window.renderCatalogueCard(card, product);
    } else {
      card.querySelector(".price").textContent = new Intl.NumberFormat("vi-VN").format(product.price) + "đ";
    }
    card.querySelector("[data-add-to-cart]").disabled = product.stock === 0;
    card.querySelector("[data-add-to-cart]").setAttribute(
      "aria-label", "Thêm vào giỏ hàng: " + product.name
    );
  }

  function renderCards(ids) {
    const visibleIds = ids.filter(id => catalogue.has(id));
    if (visibleIds.length === cards.size && visibleIds.every((id, index) => track.children[index].dataset.slug === id)) return;
    const nextCards = visibleIds.map(id => {
      if (cards.has(id)) return cards.get(id);
      const card = template.content.firstElementChild.cloneNode(true);
      card.dataset.slug = id;
      fillCard(card, catalogue.get(id));
      return card;
    });
    cards.clear();
    nextCards.forEach(card => cards.set(card.dataset.slug, card));
    track.replaceChildren(...nextCards);
    section.hidden = !cards.size;
    syncControls();
  }
  renderCards(displayedIds);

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
    if (!track.firstElementChild) return;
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

  if (cartRelated) {
    const syncRelated = () => renderCards(relatedIds());
    window.addEventListener("wonderlab:cart", syncRelated);
    window.addEventListener("storage", event => {
      if (event.key === "wonderlab_cart_v1" || event.key === null) syncRelated();
    });
  }

  async function syncCatalogue() {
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

  if (!onlyDeals && !related) syncCatalogue();
})();
