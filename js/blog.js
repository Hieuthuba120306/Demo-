/* Blog: posts and topics come from the API (/api/v1/blog). Everything is rendered with textContent. */
(function () {
  "use strict";
  const SAFE_IMAGE = /^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/;
  const SAFE_LINK = /^[a-z0-9-]+\.html(?:[?#][a-zA-Z0-9=&%._~#+-]*)?$/;
  const FALLBACK_IMAGE = "assets/img/logo-wonderlab.png";

  async function get(path) {
    const response = await fetch("/api/v1/blog" + path, {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(result?.error?.message || "Không tải được bài viết.");
      error.status = response.status;
      throw error;
    }
    return result.data;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function link(text, href, className) {
    const node = element("a", className, text);
    node.href = href;
    return node;
  }

  function image(post, lazy = true) {
    const node = element("img", "blog-cover");
    node.src = SAFE_IMAGE.test(post.coverImage || "") ? post.coverImage : FALLBACK_IMAGE;
    node.alt = "";
    node.width = 480;
    node.height = 480;
    if (lazy) node.loading = "lazy";
    return node;
  }

  function card(post, headingTag) {
    const item = element("li");
    const article = element("article", "blog-card");
    const href = "blog.html?bai=" + encodeURIComponent(post.slug);
    const media = link("", href, "blog-card__media");
    media.tabIndex = -1;
    media.setAttribute("aria-hidden", "true");
    media.append(image(post));
    const body = element("div", "blog-card__body");
    const title = element(headingTag, "blog-card__title");
    title.append(link(post.title, href));
    body.append(
      element("p", "blog-topic", post.topicName),
      title,
      element("p", "blog-card__summary", post.intro),
    );
    article.append(media, body);
    item.append(article);
    return item;
  }

  const featured = document.querySelector("[data-featured-posts]");
  if (featured)
    get("/posts?limit=3")
      .then((posts) => featured.append(...posts.map((post) => card(post, "h3"))))
      .catch(() => featured.closest("section")?.setAttribute("hidden", ""));

  const index = document.querySelector("[data-blog-index]");
  if (!index) return;
  const params = new URLSearchParams(location.search);
  const articleSlug = params.get("bai");

  async function showArticle() {
    const article = document.querySelector("[data-blog-article]");
    index.hidden = true;
    article.hidden = false;
    article.setAttribute("aria-busy", "true");
    article.append(link("← Tất cả bài viết", "blog.html", "c-link blog-article__back"));
    let post;
    try {
      post = await get("/posts/" + encodeURIComponent(articleSlug));
    } catch (error) {
      article.append(
        element("h1", "", error.status === 404 ? "Không tìm thấy bài viết" : "Không tải được bài viết"),
      );
      if (error.status !== 404) article.append(element("p", "", error.message));
      return;
    } finally {
      article.removeAttribute("aria-busy");
    }
    document.title = post.title + " | WONDERLAB";
    const topicHref = "blog.html?chu-de=" + encodeURIComponent(post.topicSlug);
    const topic = element("p", "blog-topic");
    topic.append(link(post.topicName, topicHref));
    article.append(
      topic,
      element("h1", "", post.title),
      element("p", "blog-article__intro", post.intro),
      image(post, false),
    );
    for (const section of post.sections) {
      article.append(element("h2", "", section.heading));
      for (const paragraph of section.body.split(/\n\s*\n/))
        if (paragraph.trim()) article.append(element("p", "", paragraph.trim()));
    }
    if (post.ctaLabel && SAFE_LINK.test(post.ctaHref || ""))
      article.append(link(post.ctaLabel, post.ctaHref, "c-btn c-btn--primary"));
  }

  async function showIndex() {
    const query = (params.get("q") || "").trim().slice(0, 100);
    const requested = params.get("chu-de") || "";
    const search = document.getElementById("blog-search");
    const count = document.querySelector("[data-blog-count]");
    const results = document.querySelector("[data-blog-results]");
    const empty = document.querySelector("[data-blog-empty]");
    search.value = query;
    count.textContent = "Đang tải bài viết…";
    results.setAttribute("aria-busy", "true");

    let topics, posts;
    try {
      topics = await get("/topics");
      const topic = topics.find((t) => t.slug === requested);
      const filter = new URLSearchParams();
      if (query) filter.set("q", query);
      if (topic) filter.set("topic", topic.slug);
      posts = await get("/posts" + (filter.size ? "?" + filter : ""));
    } catch (error) {
      count.textContent = "";
      empty.textContent = error.message + " Vui lòng tải lại trang sau ít phút.";
      empty.hidden = false;
      return;
    } finally {
      results.removeAttribute("aria-busy");
    }

    const topic = topics.find((t) => t.slug === requested);
    if (topic) {
      const input = element("input");
      input.type = "hidden";
      input.name = "chu-de";
      input.value = topic.slug;
      search.form.append(input);
    }
    const topicsList = document.querySelector("[data-blog-topics]");
    for (const entry of [{ slug: "", name: "Tất cả bài viết" }, ...topics.filter((t) => t.postCount > 0)]) {
      const filter = new URLSearchParams();
      if (entry.slug) filter.set("chu-de", entry.slug);
      if (query) filter.set("q", query);
      const item = element("li");
      const anchor = link(entry.name, filter.size ? "blog.html?" + filter : "blog.html");
      if (entry.slug === (topic?.slug || "")) anchor.setAttribute("aria-current", "true");
      item.append(anchor);
      topicsList.append(item);
    }

    document.getElementById("blog-results-title").textContent = topic?.name || "Tất cả bài viết";
    count.textContent = posts.length + " bài viết";
    results.append(...posts.map((post) => card(post, "h3")));
    empty.hidden = posts.length > 0;
  }

  (articleSlug ? showArticle() : showIndex()).catch((error) => console.error(error));
})();
