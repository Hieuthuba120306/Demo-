// Khối "WONDERLAB qua những con số" ở trang Giới thiệu.
// Các con số lấy từ API /api/v1/stats/about (đếm trực tiếp trong database), không viết cứng.
// Khi chưa tải xong hoặc API lỗi, ô số giữ ký tự "—" thay vì hiện một con số cũ.

const section = document.querySelector(".about-stats");
const numberFormat = new Intl.NumberFormat("vi-VN");

// Gọi API; lỗi mạng hoặc lỗi server thì trả về null.
async function loadStats() {
  try {
    const response = await fetch("/api/v1/stats/about", {
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return null;
    return (await response.json()).data;
  } catch {
    return null;
  }
}

const stats = section && (await loadStats());
if (stats) {
  // Mỗi ô số trong HTML có thuộc tính data-stat-<tên>, khớp với khóa trong dữ liệu API.
  const counters = ["products", "categories", "models", "customers"]
    .map((name) => ({ element: section.querySelector(`[data-stat-${name}]`), count: stats[name] }))
    .filter(({ element, count }) => element && Number.isFinite(count));

  // Vẽ các số ở mức progress (0 → 1) của hiệu ứng đếm.
  const paintCounters = (progress) => {
    for (const { element, count } of counters)
      element.textContent = numberFormat.format(Math.floor(count * progress));
  };

  paintCounters(1);
  // Hiệu ứng đếm từ 0 khi khối số cuộn vào màn hình; bỏ qua nếu người dùng tắt chuyển động.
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
}
