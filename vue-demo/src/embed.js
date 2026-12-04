import { createApp, ref, h, defineAsyncComponent } from "vue";
import { modelBySlug } from "./model-map.js";
import "./embed.css";

// Keep the viewer and its Google Model Viewer dependency in a split chunk.
const ProductModelViewer = defineAsyncComponent(
  () => import("./components/ProductModelViewer.vue")
);

const params = new URLSearchParams(window.location.search);
const root = document.querySelector("[data-product-root]");
const slug = params.get("sp") || root?.dataset.slug || "robot-stem";
const product = window.WONDERLAB_PRODUCTS?.[slug];
const modelPath = modelBySlug[slug];

const mount = document.getElementById("product-3d-app");
const mainImage = document.getElementById("gallery-main");
const videoBox = document.getElementById("gallery-video-box");
const video = document.getElementById("gallery-video");
const videoPill = document.querySelector("[data-play-main-video]");
const galleryMain = document.querySelector(".gallery__main");
const thumbs = document.querySelector("[data-thumbs]");
const heading = document.querySelector("[data-model-heading]");
const details = document.querySelector("[data-model-details]");
const controlsMount = document.querySelector("[data-model-controls]");
const showImageButton = document.querySelector("[data-show-product-image]");

// Products without a mapped GLB retain the existing gallery with no 3D UI.
if (product && modelPath && mount && galleryMain && mainImage && thumbs) {
  const viewMode = ref("2d");
  const autoRotate = ref(false);
  const zoom = ref(100);
  const modelReady = ref(false);
  const viewerElement = ref(null);
  let baseCameraRadius = null;
  let lastImageIndex = 0;

  const assetUrl = (path) => new URL(path, document.baseURI).href;
  const selectedThumb = (type) => {
    thumbs.querySelectorAll(".gallery__thumb").forEach((thumb) => {
      thumb.setAttribute("aria-pressed", String(thumb.dataset.type === type));
    });
  };

  function setCameraZoom(value) {
    zoom.value = Math.max(50, Math.min(200, value));
    const viewer = viewerElement.value;
    if (!viewer) return;
    const orbit = viewer.getCameraOrbit();
    const radius = (baseCameraRadius || orbit.radius) * 100 / zoom.value;
    viewer.cameraOrbit = `${orbit.theta}rad ${orbit.phi}rad ${radius}m`;
  }

  function syncZoomFromCamera() {
    const viewer = viewerElement.value;
    if (!viewer || !baseCameraRadius) return;
    const orbit = viewer.getCameraOrbit();
    zoom.value = Math.max(50, Math.min(200, Math.round(baseCameraRadius / orbit.radius * 100 / 10) * 10));
  }

  function onViewerReady(element) {
    viewerElement.value = element;
    baseCameraRadius = element.getCameraOrbit().radius;
    element.addEventListener("camera-change", syncZoomFromCamera);
    modelReady.value = true;
  }

  function resetCamera() {
    zoom.value = 100;
    const viewer = viewerElement.value;
    if (!viewer) return;
    viewer.cameraOrbit = "0deg 75deg 105%";
    viewer.cameraTarget = "auto auto auto";
    viewer.fieldOfView = "auto";
    viewer.jumpCameraToGoal?.();
  }

  function show3D() {
    if (viewMode.value !== "3d") {
      const activeImage = thumbs.querySelector('[data-type="image"][aria-pressed="true"]');
      if (activeImage) lastImageIndex = Number(activeImage.dataset.index) || 0;
      video?.pause();
      mainImage.hidden = true;
      if (videoBox) videoBox.hidden = true;
      if (videoPill) videoPill.hidden = true;
      mount.hidden = false;
      heading.hidden = false;
      details.hidden = false;
      zoom.value = 100;
      modelReady.value = false;
      viewMode.value = "3d";
    }
    selectedThumb("360");
  }

  function leave3D() {
    if (viewMode.value === "3d") {
      viewMode.value = "2d";
      mount.hidden = true;
      heading.hidden = true;
      details.hidden = true;
      modelReady.value = false;
      viewerElement.value?.removeEventListener("camera-change", syncZoomFromCamera);
      viewerElement.value = null;
      baseCameraRadius = null;
    }
  }

  function show2D() {
    leave3D();
    document.dispatchEvent(new CustomEvent("wonderlab:show-image", {
      detail: { index: lastImageIndex }
    }));
  }

  document.addEventListener("wonderlab:legacy-media", leave3D);
  showImageButton?.addEventListener("click", show2D);
  thumbs.addEventListener("click", (event) => {
    const button = event.target.closest('[data-type="360"]');
    if (button) show3D();
  });

  const orbitThumb = document.createElement("button");
  orbitThumb.type = "button";
  orbitThumb.className = "gallery__thumb gallery__thumb--360";
  orbitThumb.dataset.type = "360";
  orbitThumb.setAttribute("aria-pressed", "false");
  orbitThumb.setAttribute("aria-label", "Xem mô hình 360 độ " + product.name);
  orbitThumb.innerHTML = '<strong>360°</strong><span>Xem 360 độ</span>';
  thumbs.appendChild(orbitThumb);

  createApp({
    setup() {
      return () => viewMode.value === "3d"
        ? h(ProductModelViewer, {
            src: assetUrl(modelPath),
            alt: `Mô hình 3D của ${product.name}`,
            poster: assetUrl(product.images[0]),
            autoRotate: autoRotate.value,
            onViewerReady,
            onFallback: show2D
          })
        : null;
    }
  }).mount(mount);

  createApp({
    setup() {
      return () => h("div", { class: "wl-media-toolbar", role: "group", "aria-label": "Điều khiển mô hình 3D" }, [
        h("div", { class: "wl-zoom-control" }, [
          h("button", { type: "button", class: "wl-zoom-button", disabled: !modelReady.value || zoom.value <= 50, "aria-label": "Thu nhỏ", onClick: () => setCameraZoom(zoom.value - 10) }, "−"),
          h("output", { class: "wl-zoom-value", "aria-live": "polite" }, `${zoom.value}%`),
          h("button", { type: "button", class: "wl-zoom-button", disabled: !modelReady.value || zoom.value >= 200, "aria-label": "Phóng to", onClick: () => setCameraZoom(zoom.value + 10) }, "+"),
          h("button", { type: "button", class: "wl-reset-button", disabled: !modelReady.value, "aria-label": "Đặt lại góc nhìn", onClick: resetCamera }, "↻")
        ]),
        h("button", { type: "button", class: "wl-auto-rotate", "aria-pressed": autoRotate.value, onClick: () => { autoRotate.value = !autoRotate.value; } }, [
          h("span", { class: "wl-rotate-icon", "aria-hidden": "true" }, "⟳"),
          h("span", "Tự động xoay"),
          h("span", { class: "wl-switch", "aria-hidden": "true" }, [h("span")])
        ])
      ]);
    }
  }).mount(controlsMount);

  // Catalogue links may request an immediate 3D preview; regular product
  // detail visits still start in 2D and load the model only after selection.
  if (params.get("view") === "3d") show3D();
}
