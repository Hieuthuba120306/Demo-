/* Trang Blog (blog.html) và mục "bài viết nổi bật" ở trang chủ (index.html).
 * Bài viết và chủ đề lấy từ API /api/v1/blog; mọi nội dung hiển thị bằng textContent (không dùng innerHTML).
 * File này xử lý 3 trường hợp:
 *   - Trang chủ: hiện 3 bài mới nhất vào [data-featured-posts].
 *   - blog.html?bai=<slug>: hiện chi tiết một bài.
 *   - blog.html (có thể kèm ?q= và ?chu-de=): danh sách bài, tìm kiếm và lọc theo chủ đề. */
(function () {
  "use strict";
  // Kiểm tra lại phía trình duyệt (server đã kiểm tra khi lưu), phòng dữ liệu lạ:
  // ảnh phải là đường dẫn nội bộ, link nút phải là một trang .html của cửa hàng.
  const SAFE_IMAGE = /^(?:assets|img)\/[a-zA-Z0-9_./ -]+$/;
  const SAFE_LINK = /^[a-z0-9-]+\.html(?:[?#][a-zA-Z0-9=&%._~#+-]*)?$/;
  const FALLBACK_IMAGE = "assets/img/logo-wonderlab.png";

  // Gọi API blog và trả về phần data. Lỗi thì ném Error kèm mã HTTP (status) để phân biệt 404.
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

  // Tạo một thẻ HTML, gán class và nội dung chữ (textContent, an toàn với ký tự < >).
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  // Tạo thẻ <a> có chữ và đường dẫn.
  function link(text, href, className) {
    const node = element("a", className, text);
    node.href = href;
    return node;
  }

  // Ảnh bìa của bài; đường dẫn không hợp lệ thì dùng logo thay thế. lazy = tải khi cuộn tới.
  function image(post, lazy = true) {
    const node = element("img", "blog-cover");
    node.src = SAFE_IMAGE.test(post.coverImage || "") ? post.coverImage : FALLBACK_IMAGE;
    node.alt = "";
    node.width = 480;
    node.height = 480;
    if (lazy) node.loading = "lazy";
    return node;
  }

  // Thẻ bài viết trong danh sách: ảnh bìa, chủ đề, tiêu đề (link tới bài) và đoạn mở đầu.
  // Link trên ảnh bị ẩn khỏi trình đọc màn hình (aria-hidden) vì đã có link ở tiêu đề.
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

  /* ---------- Trang chủ: 3 bài mới nhất ---------- */
  // Nếu API lỗi thì ẩn cả khối, không để trống một khung không có bài.
  const featured = document.querySelector("[data-featured-posts]");
  if (featured)
    get("/posts?limit=3")
      .then((posts) => featured.append(...posts.map((post) => card(post, "h3"))))
      .catch(() => featured.closest("section")?.setAttribute("hidden", ""));

  // Các trang khác trang Blog (ví dụ trang chủ) dừng ở đây.
  const index = document.querySelector("[data-blog-index]");
  if (!index) return;
  const params = new URLSearchParams(location.search);
  const articleSlug = params.get("bai");

  /* ---------- Chi tiết bài: blog.html?bai=<slug> ---------- */
  // Ẩn danh sách, hiện khung bài viết. aria-busy báo cho trình đọc màn hình là đang tải.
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
    // Đổi tiêu đề tab trình duyệt; tên chủ đề là link quay về danh sách đã lọc theo chủ đề đó.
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
    // Mỗi mục: một thẻ h2 cho tiêu đề; nội dung tách thành nhiều đoạn <p> theo dòng trống.
    for (const section of post.sections) {
      article.append(element("h2", "", section.heading));
      for (const paragraph of section.body.split(/\n\s*\n/))
        if (paragraph.trim()) article.append(element("p", "", paragraph.trim()));
    }
    // Nút cuối bài chỉ hiện khi có cả nhãn và link hợp lệ.
    if (post.ctaLabel && SAFE_LINK.test(post.ctaHref || ""))
      article.append(link(post.ctaLabel, post.ctaHref, "c-btn c-btn--primary"));
  }

  /* ---------- Danh sách bài: blog.html?q=<từ khóa>&chu-de=<slug> ---------- */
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

    // Lấy chủ đề trước, để chỉ gửi ?topic= khi slug trên URL là chủ đề có thật.
    // Tìm kiếm và lọc làm ở server (API tự bỏ qua dấu tiếng Việt).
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

    // Đang lọc theo chủ đề thì thêm ô ẩn chu-de vào form tìm kiếm, để tìm tiếp vẫn giữ bộ lọc.
    const topic = topics.find((t) => t.slug === requested);
    if (topic) {
      const input = element("input");
      input.type = "hidden";
      input.name = "chu-de";
      input.value = topic.slug;
      search.form.append(input);
    }
    // Cột chủ đề: "Tất cả bài viết" và các chủ đề có ít nhất 1 bài đã xuất bản.
    // Mỗi link giữ lại từ khóa đang tìm; mục đang chọn được đánh dấu aria-current.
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

    // Cập nhật tiêu đề, số bài, danh sách thẻ bài và thông báo "không tìm thấy" khi kết quả rỗng.
    document.getElementById("blog-results-title").textContent = topic?.name || "Tất cả bài viết";
    count.textContent = posts.length + " bài viết";
    results.append(...posts.map((post) => card(post, "h3")));
    empty.hidden = posts.length > 0;
  }

  // Có ?bai= thì hiện chi tiết bài, không có thì hiện danh sách.
  (articleSlug ? showArticle() : showIndex()).catch((error) => console.error(error));
})();
