/* Same-origin API client and cart state. Auth credentials stay in HttpOnly cookies. */
(function () {
  "use strict";
  var cart = [],
    queue = Promise.resolve(),
    cataloguePromise;
  var productPrices = new Map();
  var CART_KEY = "wonderlab_cart_v1";
  var channel =
    typeof BroadcastChannel === "function"
      ? new BroadcastChannel("wonderlab-store")
      : null;
  function emit() {
    window.dispatchEvent(new Event("wonderlab:cart"));
  }
  var api = (window.WonderlabAPI = {
    online: false,
    user: null,
    csrfToken: null,
    shop: null,
    mergeError: null,
    guestItems() {
      var items;
      try {
        items = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      } catch (_) {
        return [];
      }
      if (!Array.isArray(items)) return [];
      return items
        .filter(function (item) {
          return (
            item &&
            /^[a-z0-9-]{1,120}$/.test(item.id) &&
            Number.isInteger(Number(item.qty)) &&
            Number(item.qty) > 0 &&
            Number(item.qty) <= 99
          );
        })
        .slice(0, 100)
        .map(function (item) {
          return Object.assign({}, item, {
            name: String(item.name || item.id),
            qty: Number(item.qty),
            price: productPrices.get(item.id) ??
              (!api.online ? window.WONDERLAB_PRODUCTS?.[item.id]?.price : undefined) ?? (
              Number.isSafeInteger(Number(item.price)) &&
              Number(item.price) >= 0
                ? Number(item.price)
                : 0),
            url: "product-detail.html?sp=" + encodeURIComponent(item.id),
            img:
              /^(assets|img)\/[a-zA-Z0-9_./ -]+$/.test(item.img || "") &&
              !item.img.includes("..")
                ? item.img
                : "",
          });
        });
    },
    async request(path, method, body, headers) {
      method = method || "GET";
      var response = await fetch("/api/v1" + path, {
        method: method,
        credentials: "same-origin",
        cache: "no-store",
        headers: Object.assign(
          { "Content-Type": "application/json" },
          api.csrfToken ? { "X-CSRF-Token": api.csrfToken } : {},
          headers || {},
        ),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      var result = response.status === 204 ? null : await response.json();
      if (!response.ok) {
        var error = new Error(
          result && result.error
            ? result.error.message
            : "Không thể xử lý yêu cầu.",
        );
        error.code = result && result.error && result.error.code;
        error.status = response.status;
        error.details = result && result.error && result.error.details;
        if (response.status === 401) {
          api.user = null;
          api.csrfToken = null;
          cart = [];
          emit();
          window.dispatchEvent(new Event("wonderlab:session"));
        }
        throw error;
      }
      return result;
    },
    async loadSession() {
      var result = await api.request("/shop");
      api.shop = result.data;
      api.user = result.data.user;
      api.csrfToken = result.data.csrfToken;
      api.online = true;
      try {
        if (api.user && api.user.role === "ADMIN") localStorage.setItem("wonderlab_role", "ADMIN");
        else localStorage.removeItem("wonderlab_role");
      } catch (error) {
        // Storage unavailable: the redirect below still applies.
      }
      if (!api.user) cart = [];
      window.dispatchEvent(new Event("wonderlab:session"));
      return api.user;
    },
    async refreshCart(broadcast = false) {
      // Admin accounts have no cart: the server refuses shopping requests from them.
      if (!api.user || api.user.role === "ADMIN") {
        cart = [];
        emit();
        return;
      }
      var snapshot = (await api.request("/cart")).data;
      cart = snapshot.items;
      emit();
      if (broadcast && channel) channel.postMessage("cart");
      return snapshot;
    },
    cartItems() {
      return cart.map(function (item) {
        return {
          id: item.slug,
          productId: item.productId,
          name: item.name,
          price: item.price,
          qty: item.quantity,
          stock: item.stock,
          isActive: item.isActive,
          categoryActive: item.categoryActive,
          img: item.image,
          url: "product-detail.html?sp=" + encodeURIComponent(item.slug),
        };
      });
    },
    mutateCart(action) {
      queue = queue
        .catch(function () {})
        .then(async function () {
          var result = await action();
          cart = result.data.items;
          emit();
          if (channel) channel.postMessage("cart");
          return api.cartItems();
        });
      return queue;
    },
    setQuantity(slug, quantity) {
      return api.mutateCart(async function () {
        var existing = cart.find(function (item) {
          return item.slug === slug;
        });
        if (quantity <= 0)
          return existing
            ? api.request("/cart/items/" + existing.productId, "DELETE")
            : api.request("/cart");
        var product = (
          await api.request("/products/" + encodeURIComponent(slug))
        ).data;
        return api.request(
          "/cart/items/" + product.id,
          quantity <= 0 ? "DELETE" : "PUT",
          quantity <= 0 ? undefined : { quantity: quantity },
        );
      });
    },
    add(slug, quantity) {
      return api.mutateCart(async function () {
        var product = (
          await api.request("/products/" + encodeURIComponent(slug))
        ).data;
        var current = cart.find(function (item) {
          return item.slug === slug;
        });
        return api.request("/cart/items/" + product.id, "PUT", {
          quantity: (current ? current.quantity : 0) + quantity,
        });
      });
    },
    change(slug, delta) {
      return api.mutateCart(async function () {
        var current = cart.find(function (item) {
          return item.slug === slug;
        });
        if (!current) return api.request("/cart");
        var quantity = current.quantity + delta;
        return api.request(
          "/cart/items/" + current.productId,
          quantity <= 0 ? "DELETE" : "PUT",
          quantity <= 0 ? undefined : { quantity: quantity },
        );
      });
    },
    remove(slug) {
      return api.setQuantity(slug, 0);
    },
    async importGuestCart() {
      var items;
      try {
        items = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      } catch (_) {
        return;
      }
      if (!Array.isArray(items) || !items.length || api.user?.role === "ADMIN") return;
      var intent = localStorage.getItem("wonderlab_cart_merge_intent");
      if (!intent) {
        intent = crypto.randomUUID();
        localStorage.setItem("wonderlab_cart_merge_intent", intent);
      }
      await api.request(
        "/cart/merge",
        "POST",
        {
          items: items.map(function (item) {
            return { slug: item.id, quantity: Number(item.qty) };
          }),
        },
        { "Idempotency-Key": intent },
      );
      localStorage.removeItem(CART_KEY);
      localStorage.removeItem("wonderlab_cart_merge_intent");
      api.mergeError = null;
    },
    async login(email, password) {
      var result = await api.request("/auth/login", "POST", {
        email: email,
        password: password,
      });
      api.user = result.data.user;
      api.csrfToken = result.data.csrfToken;
      try {
        await api.importGuestCart();
      } catch (error) {
        api.mergeError = error.message;
      }
      await api.refreshCart();
      window.dispatchEvent(new Event("wonderlab:session"));
      if (channel) channel.postMessage("session");
    },
    async logout() {
      await queue.catch(function () {});
      await api.request("/auth/logout", "POST", {});
      try { localStorage.removeItem("wonderlab_role"); } catch (error) { /* ignore */ }
      api.user = null;
      api.csrfToken = null;
      cart = [];
      emit();
      window.dispatchEvent(new Event("wonderlab:session"));
      if (channel) channel.postMessage("session");
    },
    catalogue() {
      if (!cataloguePromise)
        cataloguePromise = (async function () {
          var all = [],
            page = 1,
            result;
          do {
            result = await api.request("/products?pageSize=100&page=" + page++);
            all = all.concat(result.data);
          } while (all.length < result.meta.total);
          return all.map(function (p) {
            productPrices.set(p.slug, p.price);
            return Object.assign({}, p.details, p, {
              dbId: p.id,
              id: p.slug,
              reviewCount: p.reviewCount,
            });
          });
        })();
      return cataloguePromise;
    },
  });
  api.ready = (async function () {
    try {
      const module = await import(new URL("js/customer-state.js", document.baseURI));
      api.customer = module.createCustomerState(api, function (message) { if (channel) channel.postMessage(message); });
      await api.loadSession();
      // Admins manage the store from admin.html only; storefront pages send them back there.
      var admin = Boolean(api.user && api.user.role === "ADMIN");
      if (admin && !/\/admin\.html$/.test(location.pathname)) {
        location.replace("admin.html");
        return;
      }
      // Customer data (favorites, history, gifts) loads in the background so pages stay responsive.
      api.customer.sync().catch(function () {});
      if (api.user) {
        try {
          await api.importGuestCart();
        } catch (error) {
          api.mergeError = error.message;
        }
        await api.refreshCart();
      } else if (api.online && api.guestItems().length) {
        await api.catalogue().catch(function () {
          // Keep the stored cart available if the catalogue cannot be reached.
          cataloguePromise = null;
        });
      }
    } catch (error) {
      api.connectionError = error.message;
    }
    var top = document.querySelector(".site-head__top");
    if (top) {
      var group = document.createElement("div");
      group.className = "account-links";
      top.appendChild(group);
      var makeLink = function (text, href, modifier) {
        var link = document.createElement("a");
        link.className = "account-link account-link--" + modifier;
        link.href = href;
        link.textContent = text;
        return link;
      };
      var update = function () {
        group.textContent = "";
        if (api.user) {
          if (api.user.role === "ADMIN")
            group.appendChild(makeLink("Trang quản trị", "admin.html", "admin"));
          else group.appendChild(makeLink("Tài khoản", "account.html", "account"));
          var logout = document.createElement("button");
          logout.type = "button";
          logout.dataset.logout = "";
          logout.className = "account-link account-link--login";
          logout.textContent = "Đăng xuất";
          logout.addEventListener("click", async function () {
            logout.disabled = true;
            try {
              await api.logout();
              location.href = "account.html#login";
              group.querySelector(".account-link--login")?.focus();
            } catch (error) {
              if (window.WonderlabUI && document.querySelector("[data-page-message]"))
                window.WonderlabUI.message(error.message, true);
              else window.alert(error.message);
              logout.disabled = false;
            }
          });
          group.appendChild(logout);
        } else {
          group.appendChild(
            makeLink("Đăng nhập", "account.html#login", "login"),
          );
          group.appendChild(
            makeLink("Đăng ký", "account.html#register", "register"),
          );
        }
      };
      update();
      window.addEventListener("wonderlab:session", update);
    }
  })();
  if (channel)
    channel.onmessage = function (message) {
      queue = queue
        .catch(function () {})
        .then(async function () {
          if (message.data === "session") await api.loadSession();
          if (message.data === "customer") { await api.customer?.sync(true); return; }
          await api.refreshCart();
        })
        .catch(function () {});
    };
})();
