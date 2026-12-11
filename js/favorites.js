(function () {
  "use strict";

  const gridSelector = ":is([data-grid], .hot-products__track, [data-christmas-combos])";
  const grids = document.querySelectorAll(gridSelector);
  const status = document.getElementById("favorite-status");
  const api = window.WonderlabAPI;
  if (!grids.length) return;

  const validSlug = value => /^[a-z0-9-]{1,120}$/.test(value || "");
  const store = () => api?.customer;
  const announce = text => { if (status) status.textContent = text; };

  function slugOf(link) {
    try {
      const url = new URL(link.getAttribute("href"), document.baseURI);
      const slug = url.searchParams.get("sp");
      return url.pathname.endsWith("/product-detail.html") && validSlug(slug) ? slug : null;
    } catch {
      return null;
    }
  }

  function updateButton(button) {
    const selected = Boolean(store()?.isFavorite(button.dataset.favoriteId));
    const label = (selected ? "Bỏ yêu thích: " : "Thêm vào yêu thích: ") + button.dataset.favoriteName;
    button.setAttribute("aria-pressed", String(selected));
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function updateAllButtons() {
    document.querySelectorAll(gridSelector + " [data-favorite-id]").forEach(updateButton);
  }

  async function toggle(button) {
    const slug = button.dataset.favoriteId, name = button.dataset.favoriteName;
    if (!store()) await api?.ready;
    if (!store()) { announce("Chưa tải được danh sách yêu thích. Vui lòng thử lại."); return; }
    const wasSelected = store().isFavorite(slug);
    button.disabled = true;
    try {
      await store().toggleFavorite(slug);
      announce((wasSelected ? "Đã bỏ yêu thích: " : "Đã thêm vào yêu thích: ") + name +
        (api.user ? "." : ". Đăng nhập để lưu vào tài khoản và xem trên thiết bị khác."));
    } catch (error) {
      announce(error.message || "Không thể cập nhật sản phẩm yêu thích.");
    } finally {
      button.disabled = false;
      updateAllButtons();
    }
  }

  function addFavoriteButtons() {
    document.querySelectorAll(gridSelector + " > [data-product]").forEach(card => {
      const article = card.querySelector(".p-card");
      const link = card.querySelector(".p-card__title a[href]");
      if (!article || !link || article.querySelector("[data-favorite-id]")) return;
      const slug = slugOf(link);
      if (!slug) return;

      const button = document.createElement("button");
      button.type = "button";
      button.className = "favorite-button";
      button.dataset.favoriteId = slug;
      button.dataset.favoriteName = card.dataset.name || link.textContent.trim() || "sản phẩm";
      button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
      updateButton(button);
      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        toggle(button);
      });
      (article.querySelector(".p-card__actions, .hot-card__actions") || article).appendChild(button);
    });
  }

  addFavoriteButtons();
  const observer = new MutationObserver(() => {
    observer.disconnect();
    addFavoriteButtons();
    observeGrids();
  });
  function observeGrids() {
    grids.forEach(grid => observer.observe(grid, { childList: true, subtree: true }));
  }
  observeGrids();

  // Trạng thái lấy từ tài khoản (DB) hoặc danh sách khách; cập nhật khi đăng nhập/đổi tab.
  window.addEventListener("wonderlab:customer", updateAllButtons);
  window.addEventListener("wonderlab:session", updateAllButtons);
  api?.ready?.then(updateAllButtons);
})();
