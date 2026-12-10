(function () {
  const topics = {
    "chon-do-choi": "Chọn đồ chơi",
    "choi-cung-tre": "Chơi cùng trẻ",
    "tin-wonderlab": "Tin WONDERLAB",
  };

  const posts = [
    {
      id: "choi-lap-rap-luyen-tu-duy",
      topic: "choi-cung-tre",
      image: "product-wooden-blocks.jpg",
      title: "Ba cách chơi lắp ráp để trẻ tập giải quyết vấn đề",
      intro: "Từ chiếc cầu bị đổ đến tòa tháp đứng vững, mỗi lần lắp lại là một dịp để trẻ thử ý tưởng mới.",
      sections: [
        ["Bắt đầu bằng một thử thách nhỏ", "Đặt hai khối cách nhau rồi đưa cho trẻ vài miếng ghép để làm cầu. Hỏi trẻ chọn miếng nào và vì sao. Nếu cầu đổ, hãy để trẻ quan sát trước khi gợi ý đặt hai trụ gần nhau hơn."],
        ["Mỗi lần chỉ đổi một thứ", "Khi tòa tháp nghiêng, thử đổi khối ở chân đế hoặc xoay một khối ngang. Giữ các chi tiết khác như cũ giúp trẻ thấy thay đổi nào làm tháp vững hơn."],
        ["Để trẻ kể lại cách làm", "Cuối buổi, mời trẻ chỉ ra một cách chưa hiệu quả và một cách hiệu quả. Ngày hôm sau, thử dựng chiếc cầu đủ rộng cho một xe đồ chơi đi qua."],
      ],
      link: ["Xem đồ chơi lắp ráp", "products.html?danh-muc=stem"],
    },
    {
      id: "chon-do-choi-theo-do-tuoi",
      topic: "chon-do-choi",
      image: "product-robot-stem.jpg",
      title: "Chọn đồ chơi cho trẻ 4–12 tuổi từ những gì trẻ thích làm",
      intro: "Bắt đầu từ sở thích của trẻ, rồi dùng độ tuổi gợi ý và số chi tiết để chọn mức thử thách phù hợp.",
      sections: [
        ["4–6 tuổi: chọn hoạt động dễ bắt đầu", "Hãy quan sát trẻ thường xếp khối, ghép hình hay đóng vai. Với trẻ thích xếp hình, vài khối lớn có thể dùng để dựng nhà, phân nhóm màu hoặc tạo một đường đi."],
        ["6–8 tuổi: thêm một luật hoặc một mục tiêu", "Thử trò lật thẻ theo lượt hoặc bộ lắp ráp có một mục tiêu rõ ràng. Nếu trẻ thích chơi cùng người khác, chọn trò cho phép đổi vai sau mỗi ván."],
        ["9–12 tuổi: chọn bộ có nhiều cách thử", "Một bộ có thể lắp nhiều kiểu hoặc thay đổi độ dốc cho phép trẻ tự đặt câu hỏi. Trước khi mua, đọc hướng dẫn của từng bộ và kiểm tra chi tiết nhỏ nếu gia đình có em bé."],
      ],
      link: ["Xem danh mục đồ chơi", "products.html"],
    },
    {
      id: "ba-combo-giang-sinh-wonderlab",
      topic: "tin-wonderlab",
      image: "north-pole-post-combo.webp",
      title: "Ba combo Giáng sinh mới trên WONDERLAB",
      intro: "Cùng giao quà ở Bắc Cực, soạn khay bánh gừng hoặc tạo một bầu trời cực quang ngay tại nhà.",
      sections: [
        ["Bưu Điện Bắc Cực", "Dựng làng, quay cáp đưa quà về bưu điện rồi dùng xe trượt để giao đến từng nhà. Cả nhóm có thể chia vai xây làng, vận chuyển và điều phối đường đi."],
        ["Xưởng Bánh Gừng", "Dùng cân mô hình để cân nguyên liệu, trang trí bánh gỗ và soạn đúng đơn theo thẻ. Thử đổi vai giữa người làm bánh và người đặt món sau mỗi lượt."],
        ["Trạm Cực Quang", "Trượt các tấm màu để quan sát phần giao nhau, nối các ngôi sao và thử đèn chiếu bóng. Mỗi combo có trang riêng để xem thành phần, độ tuổi gợi ý và mô hình 3D."],
      ],
      link: ["Xem các combo Giáng sinh", "products.html?danh-muc=combo"],
    },
    {
      id: "choi-board-game-tai-nha",
      topic: "choi-cung-tre",
      image: "product-board-game.jpg",
      title: "Tổ chức một buổi board game gia đình dễ bắt đầu",
      intro: "Một ván thử ngắn giúp trẻ làm quen với luật, theo dõi lượt chơi và kể lại quyết định của mình.",
      sections: [
        ["Chơi thử một lượt cùng nhau", "Mở bàn chơi, chỉ chỗ bắt đầu và làm mẫu một lượt. Khi trẻ đã hiểu cách di chuyển hoặc lật thẻ, hãy giải thích điều kiện kết thúc."],
        ["Cho trẻ giữ một vai", "Mời trẻ chia thẻ, giữ lượt hoặc kiểm tra số bước. Nếu trò khó, cả nhà có thể cùng thảo luận nước đi trong ván đầu rồi trở lại luật đầy đủ ở ván sau."],
        ["Kết thúc bằng một câu hỏi", "Hỏi trẻ lượt nào khiến mình bất ngờ hoặc muốn chơi lại. Nếu cả nhà có ít thời gian, thử trò lật thẻ và bắt đầu với số cặp ít hơn."],
      ],
      link: ["Xem các trò chơi bàn cờ", "products.html?danh-muc=boardgame"],
    },
    {
      id: "goc-ve-de-tre-tu-thu",
      topic: "chon-do-choi",
      image: "product-art-set.jpg",
      title: "Chuẩn bị một góc vẽ để trẻ tự thử màu",
      intro: "Giấy nháp, vài màu và một chiếc khăn lau là đủ để bắt đầu một buổi vẽ tại nhà.",
      sections: [
        ["Đặt dụng cụ trong tầm với", "Chọn bề mặt dễ lau, để giấy và hai hoặc ba màu trước mặt trẻ. Dùng khay riêng cho bút vẽ và khăn để trẻ dễ lấy, dễ cất."],
        ["Thử trước trên giấy nháp", "Mời trẻ đoán màu tạo ra khi trộn hai màu rồi thử với lượng nhỏ. Cho trẻ vẽ một ô màu và ghi lại hoặc kể tên hai màu đã dùng."],
        ["Giữ lại dấu vết của quá trình", "Để trẻ chọn một bức vẽ hoặc bảng thử màu muốn giữ. Nếu trẻ hứng thú, dùng những ô màu đó làm bảng màu cho lần chơi tiếp theo."],
      ],
      link: ["Xem đồ chơi vẽ và sáng tạo", "products.html?danh-muc=sang-tao"],
    },
    {
      id: "xem-do-choi-360-do",
      topic: "tin-wonderlab",
      image: "product-marble-run.jpg",
      title: "Cách xem đồ chơi 360° trên WONDERLAB",
      intro: "Mở mô hình 3D để quan sát các góc mà ảnh bìa khó thể hiện, chẳng hạn chân đế hoặc mặt sau.",
      sections: [
        ["Tìm sản phẩm hỗ trợ mô hình", "Mở mục Trải nghiệm 3D và chọn một bộ, chẳng hạn đường đua bi. Trong thư viện ảnh ở trang chi tiết, chọn nút xem 360° để mở mô hình."],
        ["Xoay và phóng to chi tiết", "Kéo mô hình để quan sát các mặt. Dùng nút phóng to nếu muốn xem điểm nối, phần chân đế hoặc đường ray."],
        ["Quay lại ảnh và thông số", "Sau khi xem mô hình, chuyển về ảnh sản phẩm rồi đọc độ tuổi, thành phần và hướng dẫn chơi trên trang chi tiết."],
      ],
      link: ["Mở danh mục trải nghiệm 3D", "3d-experience.html"],
    },
  ];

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
    node.src = "assets/img/products/" + post.image;
    node.alt = "";
    node.width = 480;
    node.height = 480;
    if (lazy) node.loading = "lazy";
    return node;
  }

  function card(post, headingTag) {
    const item = element("li");
    const article = element("article", "blog-card");
    const href = "blog.html?bai=" + encodeURIComponent(post.id);
    const media = link("", href, "blog-card__media");
    media.tabIndex = -1;
    media.setAttribute("aria-hidden", "true");
    media.append(image(post));
    const body = element("div", "blog-card__body");
    const title = element(headingTag, "blog-card__title");
    title.append(link(post.title, href));
    body.append(
      element("p", "blog-topic", topics[post.topic]),
      title,
      element("p", "blog-card__summary", post.intro),
    );
    article.append(media, body);
    item.append(article);
    return item;
  }

  function normalize(value) {
    return value.toLocaleLowerCase("vi")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replaceAll("đ", "d");
  }

  const featured = document.querySelector("[data-featured-posts]");
  if (featured) featured.append(...posts.slice(0, 3).map(post => card(post, "h3")));

  const index = document.querySelector("[data-blog-index]");
  if (!index) return;
  const params = new URLSearchParams(location.search);
  const articleId = params.get("bai");
  if (articleId) {
    const article = document.querySelector("[data-blog-article]");
    const post = posts.find(item => item.id === articleId);
    index.hidden = true;
    article.hidden = false;
    article.append(link("← Tất cả bài viết", "blog.html", "c-link blog-article__back"));
    if (!post) {
      article.append(element("h1", "", "Không tìm thấy bài viết"));
      return;
    }
    document.title = post.title + " | WONDERLAB";
    article.append(
      element("p", "blog-topic", topics[post.topic]),
      element("h1", "", post.title),
      element("p", "blog-article__intro", post.intro),
      image(post, false),
    );
    for (const [heading, paragraph] of post.sections) {
      article.append(element("h2", "", heading), element("p", "", paragraph));
    }
    article.append(link(...post.link, "c-btn c-btn--primary"));
    return;
  }

  const query = (params.get("q") || "").trim();
  const topic = Object.hasOwn(topics, params.get("chu-de")) ? params.get("chu-de") : "";
  const search = document.getElementById("blog-search");
  search.value = query;
  if (topic) {
    const input = element("input");
    input.type = "hidden";
    input.name = "chu-de";
    input.value = topic;
    search.form.append(input);
  }
  const topicsList = document.querySelector("[data-blog-topics]");
  for (const [id, name] of [["", "Tất cả bài viết"], ...Object.entries(topics)]) {
    const filter = new URLSearchParams();
    if (id) filter.set("chu-de", id);
    if (query) filter.set("q", query);
    const item = element("li");
    const entry = link(name, filter.size ? "blog.html?" + filter : "blog.html");
    if (id === topic) entry.setAttribute("aria-current", "true");
    item.append(entry);
    topicsList.append(item);
  }

  const phrase = normalize(query);
  const results = posts.filter(post =>
    (!topic || post.topic === topic) &&
    normalize([post.title, post.intro, topics[post.topic]].join(" ")).includes(phrase)
  );
  document.getElementById("blog-results-title").textContent = topics[topic] || "Tất cả bài viết";
  document.querySelector("[data-blog-count]").textContent = results.length + " bài viết";
  document.querySelector("[data-blog-results]").append(...results.map(post => card(post, "h3")));
  document.querySelector("[data-blog-empty]").hidden = results.length > 0;
})();
