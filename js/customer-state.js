const guestKey = "wonderlab.favorites.guest.v2";
const legacyKey = "wonderlab.favorites.v1";
const validSlug = value => typeof value === "string" && /^[a-z0-9-]{1,120}$/.test(value);
function read(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || "[]"); return Array.isArray(value) ? value : []; } catch { return []; }
}
function toSlug(value) {
  if (validSlug(value)) return value;
  try { const url = new URL(value, location.origin); return url.origin === location.origin && url.pathname.endsWith("/product-detail.html") && validSlug(url.searchParams.get("sp")) ? url.searchParams.get("sp") : null; } catch { return null; }
}
function offlineReviews() {
  const records = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith("wonderlab_reviews_")) continue;
      const slug = key.slice("wonderlab_reviews_".length);
      if (!validSlug(slug)) continue;
      for (const review of read(key)) {
        if (!review || !Number.isInteger(review.rating) || review.rating < 1 || review.rating > 5 || typeof review.title !== "string" || typeof review.comment !== "string") continue;
        const title = review.title.trim(), comment = review.comment.trim();
        if (title && title.length <= 200 && comment && comment.length <= 3000) records.push({ slug, rating: review.rating, title, comment });
      }
    }
  } catch {}
  return records;
}
const reviewKey = review => JSON.stringify([review.slug, review.rating, review.title?.trim(), review.comment?.trim()]);

export function createCustomerState(api, broadcast) {
  let owner = null, state = { favorites: [], recent: [], gifts: [], drafts: [] };
  let queue = Promise.resolve(), loading = null, loadingOwner = null, lastView = null;
  let error = null;
  const emit = () => window.dispatchEvent(new Event("wonderlab:customer"));
  function reset(id) { owner = id; state = { favorites: [], recent: [], gifts: [], drafts: [] }; error = null; emit(); }
  function apply(data, id) {
    if (api.user?.id !== id || owner !== id || data.userId !== id) return;
    state = data; error = null; emit();
  }
  function schedule(action) { const result = queue.catch(() => {}).then(action); queue = result; return result; }
  async function mutate(path, method = "POST", body = {}) {
    const id = api.user?.id;
    if (!id || !api.online) throw new Error("Vui lòng đăng nhập để lưu vào tài khoản.");
    return schedule(async () => {
      if (api.user?.id !== id) throw new Error("Tài khoản đã thay đổi. Vui lòng thử lại.");
      const result = await api.request(path, method, body);
      apply(result.data, id); broadcast?.("customer"); return result.data;
    });
  }
  function removeAccepted(key, accepted) {
    const remaining = read(key).filter(value => !accepted.includes(toSlug(value)));
    if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining));
    else localStorage.removeItem(key);
  }
  async function sync(force = false) {
    const id = api.user?.id ?? null;
    if (owner !== id) reset(id);
    // Admin accounts keep no favourites, history or gifts.
    if (!id || !api.online || api.user?.role === "ADMIN") { emit(); return state; }
    if (loading && loadingOwner === id) return loading;
    loadingOwner = id;
    const task = schedule(async () => {
      if (api.user?.id !== id) return;
      await api.request("/me/gifts/claim", "POST", {});
      const favorites = [...new Set(read(guestKey).map(toSlug).filter(Boolean))].slice(0, 200);
      const recentKey = "wonderlab.recent.v1." + id;
      const recent = read(recentKey).filter(validSlug).slice(0, 12);
      if (favorites.length || recent.length) {
        const result = await api.request("/me/import", "POST", { favorites, recent });
        if (api.user?.id !== id) return;
        try { removeAccepted(guestKey, result.data.accepted.favorites); removeAccepted(recentKey, result.data.accepted.recent); } catch {}
        apply(result.data.state, id);
      } else apply((await api.request("/me/state")).data, id);
      return state;
    });
    loading = task;
    try { return await task; }
    catch (failure) { if (owner === id) { error = failure.message; emit(); } throw failure; }
    finally { if (loading === task) { loading = null; loadingOwner = null; } }
  }
  const store = {
    get owner() { return owner; },
    get error() { return error; },
    get favorites() {
      if (api.user) return owner === api.user.id ? state.favorites : [];
      return read(guestKey).filter(validSlug).map(slug => ({ slug }));
    },
    get recent() { return api.user?.id === owner ? state.recent : []; },
    get gifts() { return api.user?.id === owner ? state.gifts : []; },
    get drafts() { return api.user?.id === owner ? state.drafts : []; },
    isFavorite(slug) { return store.favorites.some(product => product.slug === slug); },
    sync,
    async toggleFavorite(slug) {
      if (!validSlug(slug)) throw new Error("Mã sản phẩm không hợp lệ.");
      if (api.online && api.user) return mutate("/me/favorites/" + encodeURIComponent(slug), store.isFavorite(slug) ? "DELETE" : "PUT");
      const saved = new Set(read(guestKey).filter(validSlug));
      if (!saved.delete(slug)) saved.add(slug);
      if (saved.size > 200) throw new Error("Tối đa 200 sản phẩm yêu thích.");
      localStorage.setItem(guestKey, JSON.stringify([...saved])); emit();
    },
    async view(slug) {
      if (!api.user || !api.online || !validSlug(slug)) return;
      const key = api.user.id + ":" + slug;
      if (lastView === key) return;
      await mutate("/me/recent/" + encodeURIComponent(slug)); lastView = key;
    },
    legacyInfo() { return { favorites: [...new Set(read(legacyKey).map(toSlug).filter(Boolean))].length, reviews: offlineReviews().length }; },
    async importLegacy(kind) {
      const id = api.user?.id;
      if (!id) throw new Error("Vui lòng đăng nhập.");
      const favorites = kind === "favorites" ? [...new Set(read(legacyKey).map(toSlug).filter(Boolean))].slice(0, 200) : [];
      const reviews = kind === "reviews" ? offlineReviews().slice(0, 100) : [];
      return schedule(async () => {
        if (api.user?.id !== id) throw new Error("Tài khoản đã thay đổi.");
        const result = (await api.request("/me/import", "POST", { favorites, reviews })).data;
        apply(result.state, id);
        if (api.user?.id !== id) return;
        try {
          if (kind === "favorites") removeAccepted(legacyKey, result.accepted.favorites);
          else {
            const accepted = new Set(result.accepted.reviews.map(reviewKey));
            for (const slug of new Set(reviews.map(review => review.slug))) {
              const key = "wonderlab_reviews_" + slug;
              const remaining = read(key).filter(review => !accepted.has(reviewKey({ ...review, slug })));
              if (remaining.length) localStorage.setItem(key, JSON.stringify(remaining)); else localStorage.removeItem(key);
            }
          }
        } catch { /* Database acknowledgements are retained; retrying does not duplicate imports. */ }
        emit(); broadcast?.("customer"); return result.accepted;
      });
    },
    claimGift(code) { return mutate("/me/gifts/claim", "POST", { code: code.trim().toUpperCase() }); },
    selectGift(code) {
      if (!api.user) throw new Error("Vui lòng đăng nhập.");
      sessionStorage.setItem("wonderlab.christmas.voucher." + api.user.id, code);
    },
    selectedGift() {
      if (!api.user) return null;
      try { return sessionStorage.getItem("wonderlab.christmas.voucher." + api.user.id); } catch { return null; }
    },
    saveDraft(id, body) { return mutate("/me/review-drafts/" + encodeURIComponent(id), "PATCH", body); },
    publishDraft(id) { return mutate("/me/review-drafts/" + encodeURIComponent(id) + "/publish"); },
  };
  window.addEventListener("wonderlab:session", () => { sync().catch(() => {}); });
  window.addEventListener("storage", event => { if (!event.key || event.key === guestKey || event.key === legacyKey || event.key.startsWith("wonderlab_reviews_")) emit(); });
  return store;
}
