
import {
  createApp,
  ref,
  h,
  defineAsyncComponent
} from "vue";

import { modelBySlug } from "./model-map.js";
import "./embed.css";

const ProductModelViewer = defineAsyncComponent(
  () => import("./components/ProductModelViewer.vue")
);

// Xác định sản phẩm hiện tại
const params = new URLSearchParams(window.location.search);
const slug = params.get("sp");

const product = window.WONDERLAB_PRODUCTS?.[slug];
const modelPath = modelBySlug[slug];

// Xác định các thành phần gallery cũ
const mount = document.getElementById("product-3d-app");
const mainImage = document.getElementById("gallery-main");
const videoBox = document.getElementById("gallery-video-box");
const video = document.getElementById("gallery-video");
const videoPill = document.querySelector(
  "[data-play-main-video]"
);
const galleryMain = document.querySelector(".gallery__main");

// Chỉ tích hợp khi sản phẩm có mô hình 3D
if (product && modelPath && mount && galleryMain && mainImage) {

  const viewMode = ref("2d");
  const autoRotate = ref(true);
  let lastImageIndex = 0;

  // Chuyển đường dẫn tương đối thành URL
  const assetUrl = (path) =>
    new URL(path, document.baseURI).href;

  // Chuyển sang chế độ 3D
  function show3D() {
    if (viewMode.value === "3d") return;

    const activeImage = document.querySelector(
      '[data-thumbs] [data-type="image"][aria-pressed="true"]'
    );

    if (activeImage) {
      lastImageIndex = Number(activeImage.dataset.index) || 0;
    }

    video?.pause();

    mainImage.hidden = true;
    if (videoBox) videoBox.hidden = true;
    if (videoPill) videoPill.hidden = true;

    document.querySelectorAll(
      "[data-thumbs] .gallery__thumb"
    ).forEach((thumb) => {
      thumb.setAttribute("aria-pressed", "false");
    });

    mount.hidden = false;
    viewMode.value = "3d";
  }

  // Thoát chế độ 3D
  function leave3D() {
    viewMode.value = "2d";
    mount.hidden = true;
  }

  // Yêu cầu gallery cũ hiển thị lại ảnh
  function show2D() {
    leave3D();

    document.dispatchEvent(
      new CustomEvent("wonderlab:show-image", {
        detail: { index: lastImageIndex }
      })
    );
  }

  // Đồng bộ khi người dùng chọn thumbnail hoặc video
  document.addEventListener(
    "wonderlab:legacy-media",
    leave3D
  );

  // Khởi tạo Vue cho vùng hiển thị 3D
  createApp({
    setup() {
      return () =>
        viewMode.value === "3d"
          ? h(ProductModelViewer, {
              src: assetUrl(modelPath),
              alt: `Mô hình 3D của ${product.name}`,
              poster: assetUrl(product.images[0]),
              autoRotate: autoRotate.value,
              onFallback: show2D
            })
          : null;
    }
  }).mount(mount);

  // Tạo vùng chứa toolbar
  const toolbar = document.createElement("div");
  toolbar.id = "product-3d-toolbar";
  galleryMain.after(toolbar);

  // Khởi tạo toolbar bằng Vue
  createApp({
    setup() {
      return () => h(
        "div",
        { class: "wl-media-toolbar" },
        [
          h("button", {
            type: "button",
            "aria-pressed": viewMode.value === "2d",
            onClick: show2D
          }, "Ảnh 2D"),

          h("button", {
            type: "button",
            "aria-pressed": viewMode.value === "3d",
            onClick: show3D
          }, "Xem 3D"),

          viewMode.value === "3d"
            ? h("button", {
                type: "button",
                "aria-pressed": autoRotate.value,
                onClick: () => {
                  autoRotate.value = !autoRotate.value;
                }
              }, autoRotate.value
                ? "Tự xoay: Bật"
                : "Tự xoay: Tắt")
            : null
        ]
      );
    }
  }).mount(toolbar);
}
