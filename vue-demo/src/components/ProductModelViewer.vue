<script setup>
import "@google/model-viewer";

defineProps({
  src: { type: String, required: true },
  alt: { type: String, required: true },
  poster: String,
  autoRotate: { type: Boolean, default: true },
});
</script>

<template>
  <model-viewer
    :src="src"
    :alt="alt"
    :poster="poster"
    environment-image="legacy"
    tone-mapping="neutral"
    exposure="0.95"
    camera-controls
    :auto-rotate="autoRotate"
    touch-action="pan-y"
  ></model-viewer>
</template>

<style scoped>
model-viewer {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
