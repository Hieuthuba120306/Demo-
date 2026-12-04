
<script setup>
import ProductDetail from "./ProductDetail.vue";
import { modelBySlug } from "./model-map.js";

const params = new URLSearchParams(window.location.search);

const slug = params.get("sp") || "marble-run";

const product = window.WONDERLAB_PRODUCTS?.[slug];

const modelPath = modelBySlug[slug] || null;
</script>

<template>
  <ProductDetail
    v-if="product"
    :key="slug"
    :product="product"
    :model-path="modelPath"
  />

  <p v-else>Không tìm thấy sản phẩm.</p>
</template>
