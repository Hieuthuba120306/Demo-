import { modelBySlug } from "../vue-demo/src/model-map.js";

const api = window.WonderlabAPI;
let catalogue = window.products;
await api?.ready;
if (api?.online) {
  try {
    catalogue = await api.catalogue();
  } catch {
    // Use the bundled catalogue when the API is unavailable.
  }
}

const numberFormat = new Intl.NumberFormat("vi-VN");
const counts = {
  products: catalogue.length,
  categories: new Set(catalogue.map(product => product.categoryCode).filter(Boolean)).size,
  models: catalogue.filter(product => Object.hasOwn(modelBySlug, product.id)).length,
};
const section = document.querySelector(".about-stats");
const customers = section.querySelector("[data-stat-customers]");
const counters = Object.entries(counts).map(([name, count]) => ({
  element: section.querySelector(`[data-stat-${name}]`),
  count,
  suffix: "",
}));
counters.push({ element: customers, count: Number.parseInt(customers.textContent, 10), suffix: "+" });

function paintCounters(progress) {
  for (const { element, count, suffix } of counters) {
    element.textContent = numberFormat.format(Math.floor(count * progress)) + suffix;
  }
}

paintCounters(1);
if ("IntersectionObserver" in window && window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    paintCounters(0);
    let start;

    function step(time) {
      start ??= time;
      const progress = Math.min((time - start) / 900, 1);
      paintCounters(1 - (1 - progress) ** 3);
      if (progress < 1) requestAnimationFrame(step);
    }

    requestAnimationFrame(step);
  }, { threshold: 0.25 });
  observer.observe(section);
}
