<script setup>
import { defineAsyncComponent, ref } from "vue";

const ProductModelViewer = defineAsyncComponent(
  () => import("./components/ProductModelViewer.vue"),
);

const props = defineProps({
  product: { type: Object, required: true },
  modelPath: String,
});

const viewMode = ref("2d");
const autoRotate = ref(true);

const money = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
});

const baseUrl = import.meta.env.BASE_URL;
</script>

<template>
  <main class="product-detail">
    <section class="product-layout" aria-labelledby="product-title">
      <div class="gallery">
        <div class="main-image">
          <slot
            v-if="viewMode === '3d' && props.modelPath"
            name="viewer"
            :auto-rotate="autoRotate"
          >
            <ProductModelViewer
              :src="baseUrl + props.modelPath"
              :alt="`Mô hình 3D của ${props.product.name}`"
              :poster="baseUrl + props.product.images[0]"
              :auto-rotate="autoRotate"
            />
          </slot>

          <img
            v-else
            :src="baseUrl + props.product.images[0]"
            :alt="props.product.name"
          />
        </div>

        <div v-if="props.modelPath" class="media-actions">
          <div class="view-modes" role="group" aria-label="Chế độ xem sản phẩm">
            <button
              class="view-3d-button"
              type="button"
              :aria-pressed="viewMode === '2d'"
              @click="viewMode = '2d'"
            >
              Ảnh 2D
            </button>

            <button
              class="view-3d-button"
              type="button"
              :aria-pressed="viewMode === '3d'"
              @click="viewMode = '3d'"
            >
              Xem 3D
            </button>
          </div>

          <button
            v-if="viewMode === '3d'"
            class="view-3d-button"
            type="button"
            :aria-pressed="autoRotate"
            @click="autoRotate = !autoRotate"
          >
            Tự xoay
          </button>
        </div>
      </div>
    </section>
  </main>
</template>

<style scoped>
.product-detail {
  width: min(1200px, calc(100% - 48px));
  margin-inline: auto;
  padding-block: 24px;
  color: #18243a;
}

.product-layout {
  display: grid;
  grid-template-columns: minmax(0, 660px) minmax(0, 480px);
  align-items: start;
  gap: 60px;
}

.main-image {
  display: grid;
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  aspect-ratio: 660 / 504;
  overflow: hidden;
  border: 1px solid #dce2eb;
  border-radius: 8px;
  background: #fcf8f0;
}

.main-image > img {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 0;
  object-fit: contain;
}

.media-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 14px;
}

.view-3d-button {
  min-height: 44px;
  padding: 8px 16px;
  border: 1px solid #3457a5;
  border-radius: 6px;
  background: #3457a5;
  color: #fff;
  font: inherit;
  font-weight: 600;
}

.eyebrow {
  margin: 0 0 10px;
  color: #526176;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
}

.product-summary h1 {
  margin: 0 0 12px;
  font-size: clamp(25px, 2.3vw, 34px);
}

.product-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0;
  list-style: none;
}

.product-tags li {
  padding: 4px 10px;
  border-radius: 4px;
  background: #eef2e9;
  font-size: 0.8rem;
}

.price {
  margin: 18px 0 0;
  padding-bottom: 20px;
  border-bottom: 1px solid #dce2eb;
  font-size: 34px;
  font-weight: 700;
}

.short-description {
  color: #526176;
  line-height: 1.6;
}

@media (max-width: 1024px) {
  .product-layout {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 28px;
  }
}

@media (max-width: 760px) {
  .product-detail {
    width: calc(100% - 32px);
  }

  .product-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .main-image {
    aspect-ratio: 1;
  }

  .price {
    font-size: 30px;
  }
}
.view-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.view-3d-button[aria-pressed="false"] {
  background: #fff;
  color: #3457a5;
}
</style>
<ProductModelViewer
  :src="baseUrl + props.modelPath"
  :alt="`Mô hình 3D của ${props.product.name}`"
  :poster="baseUrl + props.product.images[0]"
  :auto-rotate="autoRotate"
  @fallback="viewMode = '2d'"
/>
