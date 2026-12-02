<script setup>
import ProductDetail from "./ProductDetail.vue";

const product = window.WONDERLAB_PRODUCTS["marble-run"];
</script>

<template>
  <ProductDetail :product="product" model-path="assets/models/marble-run-optimized.glb" />
</template>
