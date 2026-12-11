/* Light seasonal snowfall on the home page. */
(function () {
  const home = document.querySelector(".page-main--home");
  if (!home) return;

  const snow = document.createElement("div");
  snow.className = "home-snow";
  snow.setAttribute("aria-hidden", "true");

  for (let index = 0; index < 42; index++) {
    const flake = document.createElement("span");
    flake.className = "home-snow__flake";
    flake.style.setProperty("--snow-x", ((index * 37 + 8) % 100) + "%");
    flake.style.setProperty("--snow-size", (4 + index % 7) + "px");
    flake.style.setProperty("--snow-duration", (12 + index % 9) + "s");
    flake.style.setProperty("--snow-delay", -((index * 7 + 3) % 19) + "s");
    flake.style.setProperty("--snow-drift", ((index % 7) - 3) * 10 + "px");
    snow.appendChild(flake);
  }

  home.appendChild(snow);
})();

/* Reveal content below the viewport as it comes into view. */
(function () {
  const main = document.querySelector("#main");
  if (!main || !("IntersectionObserver" in window)) return;

  const blocks = [
    ".page-main--home > section:not(:has(.grid-products))",
    ".grid-products > li",
    ".grid-catalogue > li",
    ".about-history",
    ".about-feature",
    ".p-detail__main",
    ".attr-strip",
    ".detail-body .tabs__list",
    ".detail-body [data-panel-body] > *",
    ".detail-body .overview-video-card",
    ".related",
    ".commerce-card",
    ".cart-page__row",
    "#cartPageContent aside",
  ].join(", ");
  const seen = new WeakSet();
  const observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      seen.add(entry.target);
      entry.target.classList.add("scroll-reveal");
    });
  });

  function observeBlock(block) {
    if (seen.has(block) || !main.contains(block)) return;
    if (
      block.getClientRects().length &&
      block.getBoundingClientRect().top < document.documentElement.clientHeight
    ) {
      seen.add(block);
      observer.unobserve(block);
      return;
    }
    observer.observe(block);
  }

  main.querySelectorAll(blocks).forEach(observeBlock);

  const contentObserver = new MutationObserver(function (changes) {
    changes.forEach(function (change) {
      change.removedNodes.forEach(function (node) {
        if (node.nodeType !== Node.ELEMENT_NODE || main.contains(node)) return;
        observer.unobserve(node);
        node.querySelectorAll(blocks).forEach(function (block) {
          observer.unobserve(block);
        });
      });
      change.addedNodes.forEach(function (node) {
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        if (node.matches(blocks)) observeBlock(node);
        node.querySelectorAll(blocks).forEach(observeBlock);
      });
    });
  });
  contentObserver.observe(main, { childList: true, subtree: true });
})();

/* WONDERLAB — shared behaviour: mobile nav, cart preview, cart drawer, toast.
   Guests use localStorage; signed-in carts use the Express API. */
(async function () {
  "use strict";

  var api = window.WonderlabAPI;
  if (api) await api.ready;
  var CART_KEY = "wonderlab_cart_v1";
  var nf = new Intl.NumberFormat("vi-VN");

  function money(value) {
    return nf.format(value) + "đ";
  }

  function readCart() {
    if (api && api.online && api.user) return api.cartItems();
    if (api) return api.guestItems();
    try {
      var raw = localStorage.getItem(CART_KEY);
      var list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) return [];
      return list.filter(function (item) {
        return item && item.id && Number(item.qty) > 0;
      });
    } catch (error) {
      return [];
    }
  }

  function saveCart(list) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(list));
      localStorage.removeItem("wonderlab_cart_merge_intent");
    } catch (error) {
      showToast("Không thể lưu giỏ hàng trên thiết bị. Vui lòng cho phép lưu trữ và thử lại.");
      return false;
    }
    window.dispatchEvent(new Event("wonderlab:cart"));
    return true;
  }

  var drawer = document.querySelector("[data-cart-drawer]");
  var itemsEl = document.querySelector("[data-cart-items]");
  var totalEl = document.querySelector("[data-cart-total]");
  var countEls = document.querySelectorAll("[data-cart-count]");
  var lastFocused = null;
  const cartButton = document.querySelector(".site-head [data-cart-open]");
  const preview = createCartPreview(cartButton);
  const previewItems = preview?.querySelector(".cart-preview__items");
  const previewTotal = preview?.querySelector(".cart-preview__total strong");
  const previewCheckout = preview?.querySelector("[href='checkout.html']");
  previewCheckout?.addEventListener("click", function (event) {
    if (api?.user) return;
    event.preventDefault();
    preview.hidden = true;
    const dialog = document.querySelector("[data-checkout-auth]") || createCheckoutAuth();
    dialog.addEventListener("close", () => cartButton.focus(), { once: true });
    if (!dialog.open) dialog.showModal();
  });

  function createCheckoutAuth() {
    const dialog = document.createElement("dialog");
    dialog.className = "checkout-auth";
    dialog.dataset.checkoutAuth = "";
    dialog.setAttribute("aria-labelledby", "checkout-auth-title");
    dialog.setAttribute("aria-describedby", "checkout-auth-description");
    dialog.innerHTML = `
      <div class="checkout-auth__head">
        <h2 id="checkout-auth-title">Đăng nhập để đặt hàng</h2>
        <button type="button" class="icon-btn" data-auth-close aria-label="Đóng thông báo">×</button>
      </div>
      <p id="checkout-auth-description">Vui lòng đăng nhập để tiếp tục đặt hàng. Chưa có tài khoản? Đăng ký để lưu giỏ hàng và theo dõi đơn hàng của bạn.</p>
      <div class="checkout-auth__actions">
        <a class="c-btn c-btn--primary" href="account.html?returnTo=%2Fcheckout.html#login" autofocus>Đăng nhập</a>
        <a class="c-btn c-btn--ghost" href="account.html?returnTo=%2Fcheckout.html#register">Đăng ký</a>
        <a class="c-btn c-btn--ghost" href="cart.html">Xem giỏ hàng</a>
      </div>`;
    dialog.querySelector("[data-auth-close]").addEventListener("click", () => dialog.close());
    document.body.append(dialog);
    return dialog;
  }

  function createCartPreview(button) {
    if (!button) return null;

    const anchor = document.createElement("div");
    anchor.className = "cart-preview-anchor";
    const panel = document.createElement("section");
    panel.className = "cart-preview";
    panel.id = "header-cart-preview";
    panel.hidden = true;
    panel.setAttribute("aria-labelledby", "header-cart-preview-title");
    panel.innerHTML = `
      <h2 id="header-cart-preview-title">Giỏ hàng của bạn</h2>
      <div class="cart-preview__items"></div>
      <div class="cart-preview__foot">
        <p class="cart-preview__total"><span>Tạm tính</span><strong>0đ</strong></p>
        <div class="cart-preview__actions">
          <a class="c-btn c-btn--ghost" href="cart.html">Xem giỏ hàng</a>
          <a class="c-btn c-btn--primary" href="checkout.html">Thanh toán ngay</a>
        </div>
      </div>`;
    button.before(anchor);
    anchor.append(button, panel);
    button.setAttribute("aria-controls", panel.id);

    anchor.addEventListener("pointerenter", function (event) {
      if (event.pointerType === "mouse" && (!drawer || drawer.hidden)) panel.hidden = false;
    });
    anchor.addEventListener("pointerleave", function () {
      if (!panel.contains(document.activeElement)) panel.hidden = true;
    });
    anchor.addEventListener("focusout", function (event) {
      if (!anchor.matches(":hover") && !anchor.contains(event.relatedTarget)) panel.hidden = true;
    });
    anchor.addEventListener("keydown", function (event) {
      if (event.target === button && event.key === "ArrowDown") {
        event.preventDefault();
        panel.hidden = false;
        panel.querySelector("a").focus();
      } else if (event.key === "Escape" && !panel.hidden) {
        event.preventDefault();
        panel.hidden = true;
        button.focus();
      }
    });
    return panel;
  }

  function paintCart() {
    var list = readCart();
    var count = list.reduce(function (sum, item) {
      return sum + Number(item.qty);
    }, 0);

    Array.prototype.forEach.call(countEls, function (el) {
      el.textContent = String(count);
      el.hidden = count === 0;
    });

    if (!itemsEl && !previewItems) return;
    const rows = document.createDocumentFragment();

    if (!list.length) {
      var empty = document.createElement("p");
      empty.className = "cart-drawer__empty";
      empty.textContent = "Giỏ hàng đang trống.";
      rows.appendChild(empty);
    }

    var total = 0;

    list.forEach(function (item) {
      total += Number(item.price) * Number(item.qty);

      var row = document.createElement("div");
      row.className = "cart-item";

      var img = document.createElement("img");
      img.className = "cart-item__img";
      img.src = item.img;
      img.alt = "";
      img.width = 64;
      img.height = 64;

      var body = document.createElement("div");

      var name = document.createElement("a");
      name.className = "cart-item__name";
      name.href = item.url;
      name.textContent = item.name;

      var price = document.createElement("p");
      price.className = "cart-item__price";
      price.textContent = money(Number(item.price));

      var actions = document.createElement("div");
      actions.className = "cart-item__row";

      var qty = document.createElement("div");
      qty.className = "cart-item__qty";

      var minus = document.createElement("button");
      minus.type = "button";
      minus.setAttribute("data-cart-qty", "-1");
      minus.setAttribute("data-id", item.id);
      minus.setAttribute("aria-label", "Giảm số lượng " + item.name);
      minus.textContent = "−";

      var qtyValue = document.createElement("span");
      qtyValue.textContent = String(item.qty);

      var plus = document.createElement("button");
      plus.type = "button";
      plus.setAttribute("data-cart-qty", "1");
      plus.setAttribute("data-id", item.id);
      plus.setAttribute("aria-label", "Tăng số lượng " + item.name);
      plus.textContent = "+";

      qty.appendChild(minus);
      qty.appendChild(qtyValue);
      qty.appendChild(plus);

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "cart-item__remove";
      remove.setAttribute("data-cart-remove", "");
      remove.setAttribute("data-id", item.id);
      remove.setAttribute("aria-label", "Xóa " + item.name + " khỏi giỏ hàng");
      remove.textContent = "Xóa";

      actions.appendChild(qty);
      actions.appendChild(remove);
      body.appendChild(name);
      body.appendChild(price);
      body.appendChild(actions);
      row.appendChild(img);
      row.appendChild(body);
      rows.appendChild(row);
    });

    if (previewItems) {
      const focused = previewItems.contains(document.activeElement) ? document.activeElement : null;
      previewItems.replaceChildren(rows.cloneNode(true));
      if (focused) {
        const replacement = Array.from(previewItems.querySelectorAll("button[data-id]")).find(button =>
          button.dataset.id === focused.dataset.id &&
          button.dataset.cartQty === focused.dataset.cartQty &&
          button.hasAttribute("data-cart-remove") === focused.hasAttribute("data-cart-remove"),
        );
        (replacement || preview.querySelector("a[href='cart.html']")).focus();
      }
      previewTotal.textContent = money(total);
      previewCheckout.hidden = list.length === 0;
    }
    if (itemsEl) itemsEl.replaceChildren(rows);
    if (totalEl) totalEl.textContent = money(total);
  }

  async function addToCart(item) {
    if (api && api.online && api.user) {
      try { await api.add(item.id, Number(item.qty || 1)); showToast("Đã thêm sản phẩm vào giỏ hàng."); return true; }
      catch (error) { showToast(error.message); return false; }
    }
    var product;
    if (api && api.online) {
      try {
        product = (await api.request("/products/" + encodeURIComponent(item.id))).data;
        item = Object.assign({}, item, {
          name: product.name, price: product.price, img: product.image,
          url: "product-detail.html?sp=" + encodeURIComponent(product.slug),
        });
      } catch (error) {
        showToast(error.message);
        return false;
      }
    }
    var list = readCart();
    var found = null;

    list.forEach(function (entry) {
      if (entry.id === item.id) found = entry;
    });

    var addedQuantity = Number(item.qty || 1);
    if (!Number.isInteger(addedQuantity) || addedQuantity < 1 || addedQuantity + (found ? Number(found.qty) : 0) > 99) {
      showToast("Mỗi sản phẩm có số lượng tối đa 99 trong giỏ hàng.");
      return false;
    }
    if (!found && list.length >= 100) {
      showToast("Giỏ hàng có tối đa 100 loại sản phẩm.");
      return false;
    }
    if (product && addedQuantity + (found ? Number(found.qty) : 0) > product.stock) {
      showToast("Số lượng vượt tồn kho. Hiện còn " + product.stock + " sản phẩm.");
      return false;
    }

    if (found) {
      Object.assign(found, {
        name: item.name,
        price: Number(item.price),
        img: item.img,
        url: item.url,
        qty: Number(found.qty) + addedQuantity,
      });
    } else {
      list.push({
        id: item.id,
        name: item.name,
        price: Number(item.price),
        img: item.img,
        url: item.url,
        qty: Number(item.qty || 1),
      });
    }

    if (saveCart(list)) {
      showToast("Đã thêm “" + item.name + "” vào giỏ hàng.");
      return true;
    }
    return false;
  }

  async function changeQty(id, delta) {
    if (api && api.online && api.user) {
      try { await api.change(id, delta); } catch (error) { showToast(error.message); }
      return;
    }
    var product;
    if (api && api.online) {
      try { product = (await api.request("/products/" + encodeURIComponent(id))).data; }
      catch (error) { showToast(error.message); return; }
    }
    var list = readCart();
    var current = list.find(function (entry) { return entry.id === id; });
    if (current && delta > 0 && product && current.qty + delta > product.stock) {
      showToast("Số lượng vượt tồn kho. Hiện còn " + product.stock + " sản phẩm.");
      return;
    }
    list.forEach(function (entry) {
      if (entry.id !== id) return;
      entry.qty = Math.min(99, Number(entry.qty) + delta);
    });
    saveCart(
      list.filter(function (entry) {
        return Number(entry.qty) > 0;
      }),
    );
  }

  async function removeItem(id) {
    if (api && api.online && api.user) {
      try { await api.remove(id); } catch (error) { showToast(error.message); }
      return;
    }
    saveCart(
      readCart().filter(function (entry) {
        return entry.id !== id;
      }),
    );
  }

  /* cart drawer ----------------------------------------------------------- */
  function focusable() {
    if (!drawer) return [];
    return Array.prototype.slice.call(
      drawer.querySelectorAll(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    );
  }

  function onDrawerKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeDrawer();
      return;
    }
    if (event.key !== "Tab") return;

    var nodes = focusable();
    if (!nodes.length) return;

    var first = nodes[0];
    var last = nodes[nodes.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function openDrawer() {
    if (!drawer) return;
    if (preview) preview.hidden = true;
    lastFocused = document.activeElement;
    paintCart();
    drawer.hidden = false;
    document.body.classList.add("is-scroll-locked");
    document.addEventListener("keydown", onDrawerKeydown);
    var closeBtn = drawer.querySelector("[data-cart-close]");
    if (closeBtn) closeBtn.focus();
  }

  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true;
    document.body.classList.remove("is-scroll-locked");
    document.removeEventListener("keydown", onDrawerKeydown);
    if (lastFocused && typeof lastFocused.focus === "function")
      lastFocused.focus();
  }

  /* toast ----------------------------------------------------------------- */
  var toast = document.querySelector("[data-toast]");
  var toastText = document.querySelector("[data-toast-text]");
  var toastTimer = null;

  function showToast(message) {
    if (!toast || !toastText) return;
    toastText.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.hidden = true;
    }, 4000);
  }

  /* clicks ---------------------------------------------------------------- */
  document.addEventListener("click", function (event) {
    var target = event.target;
    var addButton = target.closest("[data-add-to-cart]");

    if (addButton) {
      var productCard = addButton.closest("[data-product]");

      if (productCard) {
        addToCart({
          id: productCard.getAttribute("data-slug"),
          name: productCard.getAttribute("data-name"),
          price: Number(productCard.getAttribute("data-price")),
          img: productCard.querySelector(".p-card__media img")
            ? productCard
                .querySelector(".p-card__media img")
                .getAttribute("src")
            : "",
          url:
            "product-detail.html?sp=" +
            encodeURIComponent(productCard.getAttribute("data-slug")),
          qty: 1,
        });
      }

      return;
    }

    if (target.closest("[data-cart-open]")) {
      event.preventDefault();
      window.location.assign("cart.html");
      return;
    }

    if (target.closest("[data-cart-close]")) {
      closeDrawer();
      return;
    }

    if (target.closest("[data-toast-close]")) {
      if (toast) toast.hidden = true;
      return;
    }

    var qtyBtn = target.closest("[data-cart-qty]");
    if (qtyBtn) {
      changeQty(
        qtyBtn.getAttribute("data-id"),
        Number(qtyBtn.getAttribute("data-cart-qty")),
      );
      return;
    }

    var removeBtn = target.closest("[data-cart-remove]");
    if (removeBtn) {
      removeItem(removeBtn.getAttribute("data-id"));
    }
  });

  /* mobile navigation ----------------------------------------------------- */
  var navToggle = document.querySelector("[data-nav-toggle]");
  var navBar = document.querySelector("[data-nav-bar]");

  if (navToggle && navBar) {
    function closeMobileNav() {
      navBar.classList.remove("is-open");
      navToggle.setAttribute("aria-expanded", "false");
    }

    navToggle.addEventListener("click", function () {
      var isOpen = navBar.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", isOpen ? "true" : "false");
    });

    document.addEventListener("pointerdown", function (event) {
      if (
        navBar.classList.contains("is-open") &&
        !navBar.contains(event.target)
      )
        closeMobileNav();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && navBar.classList.contains("is-open")) {
        closeMobileNav();
        navToggle.focus();
      }
    });

    var touchStartY = null;
    var suppressNavClick = false;
    var mobileNav = navBar.querySelector(".site-nav");
    if (mobileNav) {
      mobileNav.addEventListener("pointerdown", function (event) {
        touchStartY = event.pointerType === "touch" ? event.clientY : null;
      });
      mobileNav.addEventListener("pointerup", function (event) {
        if (touchStartY === null) return;
        var swipeDistance = event.clientY - touchStartY;
        touchStartY = null;
        if (swipeDistance > 55) {
          suppressNavClick = true;
          closeMobileNav();
          window.setTimeout(function () { suppressNavClick = false; }, 350);
        }
      });
      mobileNav.addEventListener("pointercancel", function () {
        touchStartY = null;
      });
      mobileNav.addEventListener("click", function (event) {
        if (!suppressNavClick) return;
        event.preventDefault();
        event.stopPropagation();
        suppressNavClick = false;
      }, true);
    }
  }

  window.WonderlabCart = {
    add: addToCart,
    open: openDrawer,
    showToast: showToast,
    refresh: paintCart,
  };
  // Đồng bộ giỏ hàng khi localStorage
  // được thay đổi từ tab khác.
  window.addEventListener("storage", function (event) {
    if (event.key === CART_KEY || event.key === null) {
      paintCart();
    }
  });

  window.addEventListener("wonderlab:cart", paintCart);
  paintCart();
})();

(function () {
  const picker = document.querySelector("[data-hero-age-picker]");
  if (!picker) return;

  const summary = picker.querySelector("summary");
  picker.addEventListener("pointerenter", (event) => {
    if (event.pointerType === "mouse") picker.open = true;
  });
  picker.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "mouse" && !picker.querySelector("a:focus")) {
      picker.open = false;
    }
  });
  picker.addEventListener("focusout", (event) => {
    if (!picker.contains(event.relatedTarget)) picker.open = false;
  });
  picker.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !picker.open) return;
    picker.open = false;
    summary.focus();
  });
  document.addEventListener("click", (event) => {
    if (!picker.contains(event.target)) picker.open = false;
  });
})();
// Chuyển sản phẩm giới thiệu trên trang chủ
(function () {
  const slider = document.querySelector("[data-hero-slider]");
  if (!slider) return;

  const track = slider.querySelector(".hero-slider__track");
  const slides = track.querySelectorAll(".hero__figure");
  const dotsContainer = slider.querySelector("[data-slider-dots]");
  if (!slides.length) return;

  let current = 0;
  let timer;

  // Tạo các chấm theo số lượng sản phẩm
  const dots = Array.from(slides, function (slide, index) {
    const dot = document.createElement("button");

    dot.type = "button";
    dot.className = "hero-slider__dot";
    dot.setAttribute("aria-label", `Xem sản phẩm ${index + 1}`);

    dot.addEventListener("click", function () {
      showSlide(index);
      startAuto();
    });

    dotsContainer.appendChild(dot);
    return dot;
  });

  function showSlide(index) {
    current = (index + slides.length) % slides.length;
    track.style.transform = `translateX(-${current * 100}%)`;

    slides.forEach(function (slide, index) {
      const active = index === current;

      slide.inert = !active;
      slide.setAttribute("aria-hidden", String(!active));

      dots[index].classList.toggle("is-active", active);
      dots[index].setAttribute("aria-pressed", String(active));
    });
  }

  function startAuto() {
    clearInterval(timer);

    timer = setInterval(function () {
      showSlide(current + 1);
    }, 4000);
  }

  slider.querySelector("[data-prev]").addEventListener("click", function () {
    showSlide(current - 1);
    startAuto();
  });

  slider.querySelector("[data-next]").addEventListener("click", function () {
    showSlide(current + 1);
    startAuto();
  });

  showSlide(0);
  startAuto();
})();

// Slider banner khuyến mãi
(function () {
  const slider = document.querySelector("[data-promo-slider]");
  if (!slider) return;

  const track = slider.querySelector(".promo__track");
  const slides = track.querySelectorAll(".promo__slide");
  const dotsContainer = slider.querySelector("[data-promo-dots]");
  if (!slides.length || !dotsContainer) return;

  let current = 0;
  let timer;

  const dots = Array.from(slides, function (slide, index) {
    const dot = document.createElement("button");

    dot.type = "button";
    dot.className = "promo__dot";
    dot.setAttribute("aria-label", `Xem khuyến mãi ${index + 1}`);

    dot.addEventListener("click", function () {
      showSlide(index);
      startAuto();
    });

    dotsContainer.appendChild(dot);
    return dot;
  });

  function showSlide(index) {
    current = (index + slides.length) % slides.length;
    track.style.transform = `translateX(-${current * 100}%)`;

    slides.forEach(function (slide, index) {
      const active = index === current;

      slide.inert = !active;
      slide.setAttribute("aria-hidden", String(!active));

      dots[index].classList.toggle("is-active", active);
      dots[index].setAttribute("aria-pressed", String(active));
    });
  }

  function startAuto() {
    clearInterval(timer);

    timer = setInterval(function () {
      showSlide(current + 1);
    }, 4000);
  }

  slider
    .querySelector("[data-promo-prev]")
    .addEventListener("click", function () {
      showSlide(current - 1);
      startAuto();
    });

  slider
    .querySelector("[data-promo-next]")
    .addEventListener("click", function () {
      showSlide(current + 1);
      startAuto();
    });

  showSlide(0);
  startAuto();
})();
