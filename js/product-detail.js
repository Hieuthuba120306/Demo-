/* WONDERLAB — product detail: gallery, tabs, quantity stepper, add to cart.
   Keep the template hidden until the selected product has finished rendering. */
(async function () {
  "use strict";

  var root = document.querySelector("[data-product-root]");
  if (!root) return;

  // Clicks on "Thêm vào giỏ hàng"/"Mua ngay" before product data has loaded must not submit
  // the form (which reloads the page); remember them and replay once handlers are ready.
  var earlyAction = null;
  var earlyForm = document.querySelector("[data-buy-form]");
  var earlyBuyNow = document.querySelector("[data-buy-now]");
  function rememberSubmit(event) { event.preventDefault(); earlyAction = earlyAction || "add"; }
  function rememberBuyNow() { earlyAction = "buy"; }
  if (earlyForm) earlyForm.addEventListener("submit", rememberSubmit);
  if (earlyBuyNow) earlyBuyNow.addEventListener("click", rememberBuyNow);

  var api = window.WonderlabAPI;
  if (api) await api.ready;
  var liveReviews = null;
  var catalogue = window.WONDERLAB_PRODUCTS || {};
  var slug = new URLSearchParams(window.location.search).get("sp");
  var productId = slug || "robot-stem";
  var product = catalogue[productId];
  if (!product && !(api && api.online)) throw new Error("Không tìm thấy sản phẩm.");

  if (api && api.online) {
    var response = await api.request('/products/' + encodeURIComponent(productId));
    product = Object.assign({specs:[],guide:[],body:[]}, response.data.details, response.data);
    if (!product.images || !product.images.length) product.images = ['assets/img/logo-wonderlab.png'];
    liveReviews = (await api.request('/products/' + encodeURIComponent(productId) + '/reviews?pageSize=100')).data;
  }
  root.dataset.slug = productId;
  function setAll(selector, value) {
    Array.prototype.forEach.call(document.querySelectorAll(selector), function (el) {
      // Product cards (e.g. related carousel) also carry data-name; never overwrite them.
      if (el.closest("[data-product]")) return;
      el.textContent = value == null ? '' : value;
    });
  }

  setAll("[data-name]", product.name);
  window.renderCatalogueCard(document.querySelector(".buy__prices").parentElement, product);
  setAll("[data-age]", product.age);
  setAll("[data-parts]", product.parts);
  setAll("[data-parts-label]", product.partsLabel || "Số chi tiết");
  setAll("[data-brand]", product.brand || "WONDERLAB");
  setAll("[data-material]", product.material);
  setAll("[data-category]", product.category);

  setAll("[data-crumb]", product.name);
  document.title = product.name + " — WONDERLAB";
  var descriptionMeta = document.querySelector('meta[name="description"]');
  if (descriptionMeta) descriptionMeta.content = product.summary || ("Thông tin sản phẩm " + product.name + " tại WONDERLAB.");
  // Lịch sử xem lưu theo tài khoản trong DB để đồng bộ giữa các thiết bị.
  if (api?.user && /^[a-z0-9-]{1,120}$/.test(productId)) {
    api.ready
      .then(() => api.customer?.view(productId))
      .catch(() => {
        // Product viewing still works when history cannot be saved.
      });
  }

  /* gallery --------------------------------------------------------------- */
  var mainImage = document.getElementById("gallery-main");
  var galleryVideoBox = document.getElementById("gallery-video-box");
  var galleryVideo = document.getElementById("gallery-video");
  var thumbs = document.querySelector("[data-thumbs]");

  function loadVideo(player) {
    if (player && !player.getAttribute("src")) {
      player.src = player.getAttribute("data-src");
    }
  }

  if (mainImage) {
    mainImage.src = product.images[0];
    mainImage.alt = product.name;
    mainImage.hidden = false;
  }
  if (galleryVideoBox) {
    galleryVideoBox.hidden = true;
  }

  if (product.video && galleryVideo) {
    galleryVideo.setAttribute("data-src", product.video);
    galleryVideo.poster = product.images[0] || "";
    galleryVideo.setAttribute("aria-label", "Video sản phẩm: " + product.name);
  }

  function showGalleryVideo() {
    if (!product.video || !galleryVideoBox || !mainImage) return;
    document.dispatchEvent(
  new CustomEvent("wonderlab:legacy-media")
);
    mainImage.hidden = true;
    galleryVideoBox.hidden = false;
    if (galleryVideo) {
      loadVideo(galleryVideo);
      galleryVideo.play().catch(function () {});
    }

    if (thumbs) {
      Array.prototype.forEach.call(thumbs.querySelectorAll(".gallery__thumb"), function (thumb) {
        thumb.setAttribute("aria-pressed", thumb.getAttribute("data-type") === "video" ? "true" : "false");
      });
    }
  }

  function showGalleryImage(index) {
    var src = product.images[index];
    if (!src || !mainImage) return;
document.dispatchEvent(
  new CustomEvent("wonderlab:legacy-media")
);
    if (galleryVideo) galleryVideo.pause();
    if (galleryVideoBox) galleryVideoBox.hidden = true;
    mainImage.hidden = false;
    mainImage.src = src;
    mainImage.alt = product.name + " — ảnh " + (index + 1);

    if (thumbs) {
      Array.prototype.forEach.call(thumbs.querySelectorAll(".gallery__thumb"), function (thumb) {
        var isTarget = thumb.getAttribute("data-type") === "image" && Number(thumb.getAttribute("data-index")) === index;
        thumb.setAttribute("aria-pressed", isTarget ? "true" : "false");
      });
    }
  }

  document.addEventListener(
  "wonderlab:show-image",
  function (event) {
    showGalleryImage(event.detail.index || 0);
  }
);

  if (thumbs) {
    thumbs.textContent = "";

    var totalItems = product.images.length + (product.video ? 1 : 0);

    thumbs.hidden = totalItems < 2;

    if (totalItems > 0) {
      // Add image thumbnails
      product.images.forEach(function (src, index) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = "gallery__thumb";
        button.setAttribute("data-type", "image");
        button.setAttribute("data-index", String(index));
        button.setAttribute("aria-pressed", index === 0 ? "true" : "false");
        button.setAttribute("aria-label", "Xem ảnh " + (index + 1) + " của " + product.name);

        var img = document.createElement("img");
        img.src = src;
        img.alt = "";
        img.width = 160;
        img.height = 160;
        img.loading = "lazy";

        button.appendChild(img);
        thumbs.appendChild(button);
      });

      // Add video thumbnail if product has video
      if (product.video) {
        var vButton = document.createElement("button");
        vButton.type = "button";
        vButton.className = "gallery__thumb gallery__thumb--video";
        vButton.setAttribute("data-type", "video");
        vButton.setAttribute("aria-pressed", "false");
        vButton.setAttribute("aria-label", "Xem video thực tế " + product.name);

        var vIcon = document.createElement("div");
        vIcon.className = "thumb-video-icon";
        vIcon.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';

        var vImg = document.createElement("img");
        vImg.src = product.images[0] || "";
        vImg.alt = "";
        vImg.width = 160;
        vImg.height = 160;
        vImg.loading = "lazy";

        var vBadge = document.createElement("span");
        vBadge.className = "thumb-video-badge";
        vBadge.textContent = "Video";

        vButton.appendChild(vIcon);
        vButton.appendChild(vImg);
        vButton.appendChild(vBadge);
        thumbs.appendChild(vButton);
      }
    }

    thumbs.addEventListener("click", function (event) {
      var button = event.target.closest(".gallery__thumb");
      if (!button) return;

      var type = button.getAttribute("data-type");
      if (type === "video") {
        showGalleryVideo();
      } else if (type === "image") {
        var index = Number(button.getAttribute("data-index"));
        showGalleryImage(index);
      }
    });

    import("../vue-demo/src/model-map.js").then(async function ({ modelBySlug }) {
      if (!Object.hasOwn(modelBySlug, productId)) return;

      // The viewer adds its thumbnail and may open 3D during module initialization.
      await import("../assets/vue-viewer/viewer.js");
      if (thumbs.querySelector('[data-type="360"]')) thumbs.hidden = false;
    }).catch(function (error) {
      console.error("Unable to load the product 3D viewer", error);
    });
  }

  /* tab panels ------------------------------------------------------------ */
  var specBody = document.querySelector("[data-panel-specs]");
  var guideBody = document.querySelector("[data-panel-guide]");
  var bodyPanel = document.querySelector("[data-panel-body]");

  if (specBody && product.specs) {
    specBody.textContent = "";
    product.specs.forEach(function (row) {
      var tr = document.createElement("tr");
      var th = document.createElement("th");
      th.setAttribute("scope", "row");
      th.textContent = row[0];
      var td = document.createElement("td");
      td.textContent = row[1];
      tr.appendChild(th);
      tr.appendChild(td);
      specBody.appendChild(tr);
    });
  }

  if (guideBody && product.guide) {
    guideBody.textContent = "";
    product.guide.forEach(function (line) {
      var li = document.createElement("li");
      li.textContent = line;
      guideBody.appendChild(li);
    });
  }

  if (bodyPanel && product.body) {
    bodyPanel.textContent = "";
    /* a body block is a paragraph string, { h: "heading" } or { ul: ["item", …] } */
    product.body.forEach(function (block) {
      var el;

      if (typeof block === "string") {
        el = document.createElement("p");
        el.textContent = block;
      } else if (block.h) {
        el = document.createElement("h2");
        el.textContent = block.h;
      } else if (block.ul) {
        el = document.createElement("ul");
        el.className = "spec-list";
        block.ul.forEach(function (text) {
          var li = document.createElement("li");
          li.textContent = text;
          el.appendChild(li);
        });
      }

      if (el) bodyPanel.appendChild(el);
    });
  }

  const descriptionToggle = document.querySelector("[data-description-toggle]");
  if (bodyPanel && descriptionToggle) {
    const description = document.getElementById(descriptionToggle.getAttribute("aria-controls"));
    function syncDescription() {
      if (!bodyPanel.getClientRects().length) return;
      const limit = parseFloat(getComputedStyle(description).getPropertyValue("--description-preview-height"));
      const height = Math.ceil(bodyPanel.getBoundingClientRect().height);
      const isLong = height > limit + 1;
      const expanded = isLong && descriptionToggle.getAttribute("aria-expanded") === "true";
      description.style.setProperty("--description-content-height", `${height}px`);
      descriptionToggle.hidden = !isLong;
      descriptionToggle.setAttribute("aria-expanded", String(expanded));
      descriptionToggle.textContent = expanded ? "Thu gọn" : "Xem thêm";
      description.classList.toggle("is-collapsed", isLong && !expanded);
    }

    descriptionToggle.addEventListener("click", function () {
      const expanded = descriptionToggle.getAttribute("aria-expanded") === "true";
      description.classList.add("is-animated");
      descriptionToggle.setAttribute("aria-expanded", String(!expanded));
      syncDescription();
    });
    new ResizeObserver(syncDescription).observe(bodyPanel);
    syncDescription();
  }

  var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));

  function selectTab(tab, focus) {
    tabs.forEach(function (item) {
      var selected = item === tab;
      item.setAttribute("aria-selected", selected ? "true" : "false");
      item.tabIndex = selected ? 0 : -1;

      var panel = document.getElementById(item.getAttribute("aria-controls"));
      if (panel) {
        panel.hidden = !selected;
        if (!selected) {
          var vid = panel.querySelector("video");
          if (vid && typeof vid.pause === "function") vid.pause();
        }
      }
    });

    if (focus) tab.focus();
  }

  tabs.forEach(function (tab, index) {
    tab.addEventListener("click", function () {
      selectTab(tab, false);
    });

    tab.addEventListener("keydown", function (event) {
      var next = null;

      if (event.key === "ArrowRight") next = tabs[(index + 1) % tabs.length];
      if (event.key === "ArrowLeft") next = tabs[(index - 1 + tabs.length) % tabs.length];
      if (event.key === "Home") next = tabs[0];
      if (event.key === "End") next = tabs[tabs.length - 1];

      if (next) {
        event.preventDefault();
        selectTab(next, true);
      }
    });
  });

  /* quantity -------------------------------------------------------------- */
  var qtyInput = document.getElementById("qty");
  var buyForm = document.querySelector("[data-buy-form]");
  var buyNow = document.querySelector("[data-buy-now]");

  function currentQty() {
    var value = qtyInput ? parseInt(qtyInput.value, 10) : 1;
    if (isNaN(value)) value = 1;
    return Math.min(20, Math.max(1, value));
  }

  Array.prototype.forEach.call(document.querySelectorAll("[data-qty]"), function (button) {
    button.addEventListener("click", function () {
      if (!qtyInput) return;
      var next = currentQty() + Number(button.getAttribute("data-qty"));
      qtyInput.value = String(Math.min(20, Math.max(1, next)));
    });
  });

  if (qtyInput) {
    qtyInput.addEventListener("change", function () {
      qtyInput.value = String(currentQty());
    });
  }

  /* cart ------------------------------------------------------------------ */
  function addCurrent() {
    if (!window.WonderlabCart) return;
    window.WonderlabCart.add({
      id: productId,
      name: product.name,
      price: product.price,
      img: product.images[0],
      url: "product-detail.html?sp=" + productId,
      qty: currentQty()
    });
  }

  if (buyForm) {
    buyForm.addEventListener("submit", function (event) {
      event.preventDefault();
      addCurrent();
    });
  }

  if (buyNow) {
    buyNow.addEventListener("click", function () {
      addCurrent();
      if (window.WonderlabCart) window.WonderlabCart.open();
    });
  }

  if (earlyForm) earlyForm.removeEventListener("submit", rememberSubmit);
  if (earlyBuyNow) earlyBuyNow.removeEventListener("click", rememberBuyNow);
  if (earlyAction) {
    addCurrent();
    if (earlyAction === "buy" && window.WonderlabCart) window.WonderlabCart.open();
  }

  /* customer reviews & ratings -------------------------------------------- */
  function getStoredReviews(pid) {
    try {
      var raw = localStorage.getItem("wonderlab_reviews_" + pid);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  function saveStoredReviews(pid, list) {
    try {
      localStorage.setItem("wonderlab_reviews_" + pid, JSON.stringify(list));
    } catch (e) {}
  }

  function starString(rating) {
    var full = Math.round(rating);
    var res = "";
    for (var i = 0; i < 5; i++) {
      res += i < full ? "★" : "☆";
    }
    return res;
  }

  function initReviews() {
    // Hiển thị giống bản tĩnh (GitHub Pages): điểm/số lượt và nhận xét mẫu lấy từ catalogue,
    // đánh giá thật của khách trong DB được cộng thêm lên trên.
    var staticProduct = catalogue[productId];
    var hasStaticBase = staticProduct && typeof staticProduct.reviewCount === "number";
    var stored, baseReviews, baseCount, baseRating;
    // Catalogue sample reviews are not purchases at WONDERLAB: never show the purchase badge.
    var asSample = function (list) {
      return (list || []).map(function (review) { return Object.assign({}, review, { verified: false }); });
    };
    if (liveReviews === null) {
      stored = getStoredReviews(productId);
      baseReviews = asSample(product.reviews);
      baseCount = typeof product.reviewCount === "number" ? product.reviewCount : baseReviews.length;
      baseRating = product.rating;
    } else if (hasStaticBase) {
      stored = liveReviews.filter(function (review) { return review.source !== "CATALOGUE"; });
      var samples = liveReviews.filter(function (review) { return review.source === "CATALOGUE"; });
      baseReviews = asSample(samples.length ? samples : staticProduct.reviews);
      baseCount = staticProduct.reviewCount;
      baseRating = staticProduct.rating;
    } else {
      stored = [];
      baseReviews = liveReviews;
      baseCount = typeof product.reviewCount === "number" ? product.reviewCount : baseReviews.length;
      baseRating = product.rating;
    }
    var allReviews = stored.concat(baseReviews);
    var totalReviews = baseCount + stored.length;

    var baseScore = typeof baseRating === "number"
      ? baseRating
      : baseReviews.reduce((sum, review) => sum + review.rating, 0) / (baseReviews.length || 1);
    var avg = baseScore;
    if (stored.length > 0) {
      var userSum = 0;
      stored.forEach(function (r) { userSum += r.rating; });
      avg = (baseScore * baseCount + userSum) / totalReviews;
    }
    var avgStr = Number(avg).toFixed(1);

    var dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    allReviews.forEach(function (r) {
      var starKey = Math.min(5, Math.max(1, Math.round(r.rating)));
      dist[starKey] = (dist[starKey] || 0) + 1;
    });

    // Set numbers in UI
    setAll("[data-rating-score]", avgStr);
    setAll("[data-score-main]", avgStr);
    setAll("[data-review-count]", String(totalReviews));
    setAll("[data-review-count-bold]", String(totalReviews));
    setAll("[data-review-count-list]", String(allReviews.length));

    var starsText = starString(parseFloat(avgStr));
    setAll("[data-stars-inline]", starsText);
    setAll("[data-stars-main]", starsText);
    document.querySelectorAll("[data-stars-inline], [data-stars-main]").forEach(element => {
      element.setAttribute("aria-label", avgStr + " trên 5 sao");
    });

    // Update distribution bars
    for (var s = 1; s <= 5; s++) {
      var pct = Math.round(dist[s] * 100 / (allReviews.length || 1));
      var fillEl = document.querySelector("[data-dist-" + s + "]");
      var pctEl = document.querySelector("[data-dist-pct-" + s + "]");
      if (fillEl) fillEl.style.width = pct + "%";
      if (pctEl) pctEl.textContent = pct + "%";
    }

    // Render review cards list
    var listContainer = document.querySelector("[data-reviews-list]");
    if (listContainer) {
      listContainer.textContent = allReviews.length ? "" : "Sản phẩm này chưa có đánh giá.";
      allReviews.forEach(function (rev) {
        var card = document.createElement("article");
        card.className = "review-card";

        var header = document.createElement("div");
        header.className = "review-card__header";

        var authorBox = document.createElement("div");
        authorBox.className = "review-author";

        var avatar = document.createElement("div");
        avatar.className = "review-avatar";
        avatar.textContent = (rev.author || "K").trim().charAt(0).toUpperCase();

        var authorInfo = document.createElement("div");
        authorInfo.className = "review-author__info";

        var authorName = document.createElement("span");
        authorName.className = "review-author__name";
        authorName.textContent = rev.author;

        var verified = document.createElement("span");
        verified.className = "review-verified-badge";
        verified.innerHTML = '<svg class="icon" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M20 6L9 17l-5-5"/></svg> Đã mua tại WONDERLAB';

        authorInfo.appendChild(authorName);
        if (rev.verified === true && rev.source !== "CATALOGUE") authorInfo.appendChild(verified);

        authorBox.appendChild(avatar);
        authorBox.appendChild(authorInfo);

        var dateEl = document.createElement("span");
        dateEl.className = "review-date";
        dateEl.textContent = rev.createdAt ? new Date(rev.createdAt).toLocaleDateString("vi-VN") : rev.date || "Vừa xong";

        header.appendChild(authorBox);
        header.appendChild(dateEl);

        var ratingDiv = document.createElement("div");
        ratingDiv.className = "review-card__rating";
        var starsSpan = document.createElement("span");
        starsSpan.className = "review-stars-mini";
        starsSpan.textContent = starString(rev.rating);
        ratingDiv.appendChild(starsSpan);

        var titleEl = document.createElement("h4");
        titleEl.className = "review-card__title";
        titleEl.textContent = rev.title;

        var contentEl = document.createElement("p");
        contentEl.className = "review-card__content";
        contentEl.textContent = rev.comment;

        card.appendChild(header);
        card.appendChild(ratingDiv);
        card.appendChild(titleEl);
        card.appendChild(contentEl);

        listContainer.appendChild(card);
      });
    }
  }

  initReviews();

  // Toggle review form
  var formCard = document.querySelector("[data-review-form-card]");
  var toggleBtn = document.querySelector("[data-toggle-review-form]");
  var closeBtns = document.querySelectorAll("[data-close-review-form]");

  if (formCard && location.hash === "#review-form-card") {
    formCard.hidden = false;
    formCard.querySelector("input[name='title']")?.focus();
    formCard.scrollIntoView({ block: "center" });
  }

  if (toggleBtn && formCard) {
    toggleBtn.addEventListener("click", function () {
      formCard.hidden = !formCard.hidden;
      if (!formCard.hidden) {
        formCard.scrollIntoView({ behavior: "smooth", block: "center" });
        var firstInput = formCard.querySelector("input[name='author']");
        if (firstInput) firstInput.focus();
      }
    });
  }

  if (closeBtns && formCard) {
    Array.prototype.forEach.call(closeBtns, function (btn) {
      btn.addEventListener("click", function () {
        formCard.hidden = true;
      });
    });
  }

  // Star picker in review form
  var starButtons = document.querySelectorAll("[data-star-picker] button");
  var ratingInput = document.querySelector("[data-rating-input]");
  var starLabel = document.querySelector("[data-star-label]");

  var STAR_LABELS = {
    1: "Cần cải thiện (1/5 sao)",
    2: "Tạm ổn (2/5 sao)",
    3: "Hài lòng (3/5 sao)",
    4: "Rất tốt (4/5 sao)",
    5: "Tuyệt vời (5/5 sao)"
  };

  function setPickerScore(val) {
    if (ratingInput) ratingInput.value = String(val);
    if (starLabel) starLabel.textContent = STAR_LABELS[val] || (val + "/5 sao");
    Array.prototype.forEach.call(starButtons, function (btn) {
      var btnVal = Number(btn.getAttribute("data-val"));
      btn.classList.toggle("is-active", btnVal <= val);
    });
  }

  Array.prototype.forEach.call(starButtons, function (btn) {
    btn.addEventListener("click", function () {
      var val = Number(btn.getAttribute("data-val"));
      setPickerScore(val);
    });
  });

  // Submit review form
  var reviewForm = document.querySelector("[data-user-review-form]");
  if (reviewForm) {
    if (api && api.online) {
      var authorInput = reviewForm.querySelector("[name='author']");
      authorInput.value = api.user ? api.user.name : "";
      authorInput.readOnly = true;
      authorInput.required = false;
      authorInput.placeholder = "Đăng nhập để đánh giá bằng tên tài khoản";
    }
    reviewForm.addEventListener("submit", async function (event) {
      event.preventDefault();
      var authorVal = (reviewForm.querySelector("[name='author']").value || "").trim();
      var titleVal = (reviewForm.querySelector("[name='title']").value || "").trim();
      var commentVal = (reviewForm.querySelector("[name='comment']").value || "").trim();
      var scoreVal = Number(ratingInput ? ratingInput.value : 5) || 5;

      if (location.hash === "#review-form-card" && !api?.online) {
        window.WonderlabCart.showToast("Chưa kết nối được cửa hàng. Vui lòng thử lại để gửi đánh giá.");
        return;
      }
      if (api && api.online) {
        var button = reviewForm.querySelector('[type="submit"]');
        button.disabled = true;
        try {
          if (!api.user) { location.href = 'account.html?returnTo=' + encodeURIComponent(location.pathname + location.search); return; }
          await api.request('/products/' + encodeURIComponent(productId) + '/reviews', 'POST', { rating:scoreVal,title:titleVal,comment:commentVal });
          product = Object.assign({}, product, (await api.request('/products/' + encodeURIComponent(productId))).data);
          liveReviews = (await api.request('/products/' + encodeURIComponent(productId) + '/reviews?pageSize=100')).data;
          initReviews(); reviewForm.reset(); setPickerScore(5); if (formCard) formCard.hidden = true;
          window.WonderlabCart.showToast('Đã gửi đánh giá. Cảm ơn bạn!');
        } catch (error) { window.WonderlabCart.showToast(error.message); }
        finally { button.disabled = false; }
        return;
      }
      if (!authorVal || !titleVal || !commentVal) return;

      var newRev = {
        author: authorVal,
        rating: scoreVal,
        date: "Vừa xong",
        title: titleVal,
        comment: commentVal,
        verified: false
      };

      var curStored = getStoredReviews(productId);
      curStored.unshift(newRev);
      saveStoredReviews(productId, curStored);

      // Re-init reviews display
      initReviews();

      // Reset & hide form
      reviewForm.reset();
      setPickerScore(5);
      if (formCard) formCard.hidden = true;

      // Toast feedback
      if (window.WonderlabCart && typeof window.WonderlabCart.showToast === "function") {
        window.WonderlabCart.showToast("Cảm ơn bạn đã gửi đánh giá cho sản phẩm!");
      }
    });
  }

  root.querySelector("[data-product-content]").hidden = false;
  root.querySelector("[data-product-loading]").hidden = true;
  root.setAttribute("aria-busy", "false");
})().catch(function (error) {
  var root = document.querySelector("[data-product-root]");
  if (!root) return;
  var status = root.querySelector("[data-product-loading]");
  root.setAttribute("aria-busy", "false");
  if (status) {
    status.textContent = "Không thể tải sản phẩm: " + error.message;
    status.setAttribute("role", "alert");
  }
});
