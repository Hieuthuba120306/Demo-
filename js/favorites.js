(function () {
  "use strict";

  const gridSelector = ":is([data-grid], .hot-products__track, [data-christmas-combos])";
  const grids = document.querySelectorAll(gridSelector);
  const status = document.getElementById("favorite-status");
  const storageKey = "wonderlab.favorites.v1";

  if (!grids.length) return;

  let favorites = new Set();
  let storageAvailable = true;

  function readFavorites() {
    let raw;

    try {
      raw = localStorage.getItem(storageKey);
    } catch {
      return null;
    }

    try {
      const saved = JSON.parse(raw || "[]");

      return new Set(
        Array.isArray(saved)
          ? saved.filter(value => typeof value === "string")
          : []
      );
    } catch {
      return new Set();
    }
  }

  favorites = readFavorites() || favorites;

  function updateButton(button) {
    const selected = favorites.has(
      button.dataset.favoriteId
    );

    const name = button.dataset.favoriteName;

    const label = selected
      ? "Bỏ yêu thích: " + name
      : "Thêm vào yêu thích: " + name;

    button.setAttribute(
      "aria-pressed",
      String(selected)
    );

    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function updateAllButtons() {
    document
      .querySelectorAll(gridSelector + " [data-favorite-id]")
      .forEach(updateButton);
  }

  function addFavoriteButtons() {
    const cards = document.querySelectorAll(
      gridSelector + " > [data-product]"
    );

    cards.forEach(card => {
      const article = card.querySelector(".p-card");

      const link = card.querySelector(
        ".p-card__title a[href]"
      );

      if (
        !article ||
        !link ||
        article.querySelector("[data-favorite-id]")
      ) {
        return;
      }

      // Dùng đường dẫn chi tiết làm mã lưu yêu thích.
      // Cách này tương thích với bản HTML trước đó.
      const url = new URL(
        link.getAttribute("href"),
        document.baseURI
      );

      url.searchParams.sort();

      const productId = url.pathname + url.search;

      const productName =
        card.dataset.name ||
        link.textContent.trim() ||
        "sản phẩm";

      const button = document.createElement("button");

      button.type = "button";
      button.className = "favorite-button";
      button.dataset.favoriteId = productId;
      button.dataset.favoriteName = productName;

      button.innerHTML = `
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="
            M20.84 4.61
            a5.5 5.5 0 0 0-7.78 0
            L12 5.67
            l-1.06-1.06
            a5.5 5.5 0 0 0-7.78 7.78
            L12 21.23
            l8.84-8.84
            a5.5 5.5 0 0 0 0-7.78
            z
          "></path>
        </svg>
      `;

      updateButton(button);

      button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();

        // Đọc lựa chọn mới nhất khi có nhiều tab.
        // Nếu lưu bị chặn, giữ trạng thái trong bộ nhớ.
        if (storageAvailable) {
          favorites = readFavorites() || favorites;
        }

        const wasSelected = favorites.has(productId);

        if (wasSelected) {
          favorites.delete(productId);
        } else {
          favorites.add(productId);
        }

        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify([...favorites])
          );
          storageAvailable = true;
        } catch {
          storageAvailable = false;
        }

        updateAllButtons();

        status.textContent =
          (wasSelected
            ? "Đã bỏ yêu thích: "
            : "Đã thêm vào yêu thích: ") +
          productName +
          (storageAvailable
            ? "."
            : ". Trình duyệt không cho phép lưu; lựa chọn chỉ được giữ trong lần mở trang này.");
      });

      // Đặt ngoài liên kết để bấm trái tim
      // không mở trang chi tiết sản phẩm.
      (article.querySelector(".p-card__actions, .hot-card__actions") || article).appendChild(button);
    });
  }

  // Thêm trái tim cho các sản phẩm đã hiển thị.
  addFavoriteButtons();

  // Thêm trái tim nếu danh sách sản phẩm được tạo lại.
  const observer = new MutationObserver(() => {
    observer.disconnect();

    addFavoriteButtons();

    observeGrids();
  });

  function observeGrids() {
    grids.forEach(grid => observer.observe(grid, { childList: true, subtree: true }));
  }

  observeGrids();

  // Đồng bộ lựa chọn giữa các tab cùng website.
  window.addEventListener("storage", event => {
    if (
      event.key !== storageKey &&
      event.key !== null
    ) {
      return;
    }

    const saved = readFavorites();

    if (saved !== null) {
      favorites = saved;
      storageAvailable = true;
      updateAllButtons();
    }
  });
})();
