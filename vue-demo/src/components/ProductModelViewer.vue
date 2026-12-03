<script setup>
import { ref, watch } from "vue";
import "@google/model-viewer";

const props = defineProps({
  src: { type: String, required: true },
  alt: { type: String, required: true },
  poster: String,
  autoRotate: { type: Boolean, default: true },
});

// load     : model đã tải xong
// error    : model lỗi (file hỏng hoặc sai đường dẫn)
// fallback : người dùng bấm "Quay lại ảnh 2D" ở màn hình lỗi
const emit = defineEmits(["load", "error", "fallback"]);

// Góc nhìn mặc định (theta phi bán-kính), dùng cho thuộc tính và nút Đặt lại
const DEFAULT_ORBIT = "0deg 75deg 105%";

const viewer = ref(null);
const status = ref("loading"); // loading | ready | error
const progress = ref(0); // 0 - 100
const retryKey = ref(0); // đổi giá trị để tạo lại <model-viewer> khi "Thử lại"

function onProgress(event) {
  if (status.value !== "loading") return;
  progress.value = Math.round((event?.detail?.totalProgress ?? 0) * 100);
}

function onLoad() {
  status.value = "ready";
  progress.value = 100;
  emit("load", props.src);
}

function onError(event) {
  console.error("model-viewer error:", event?.detail);
  status.value = "error";
  emit("error", { src: props.src });
}

function retry() {
  progress.value = 0;
  status.value = "loading";
  retryKey.value += 1;
}

function resetView() {
  const el = viewer.value;
  if (!el) return;
  el.cameraOrbit = DEFAULT_ORBIT;
  el.cameraTarget = "auto auto auto";
  el.fieldOfView = "auto";
  if (typeof el.jumpCameraToGoal === "function") el.jumpCameraToGoal();
}

// Đổi sang model khác thì quay lại trạng thái đang tải
watch(
  () => props.src,
  () => {
    progress.value = 0;
    status.value = "loading";
  },
);
</script>

<template>
  <div class="viewer">
    <model-viewer
      ref="viewer"
      :key="`${src}-${retryKey}`"
      :src="src"
      :alt="alt"
      :poster="poster"
      environment-image="legacy"
      tone-mapping="neutral"
      exposure="0.95"
      camera-controls
      :auto-rotate.attr="autoRotate ? '' : null"
      :camera-orbit.attr="DEFAULT_ORBIT"
      min-camera-orbit="auto auto 50%"
      max-camera-orbit="auto auto 200%"
      touch-action="pan-y"
      @progress="onProgress"
      @load="onLoad"
      @error="onError"
    ></model-viewer>

    <!-- Nút đặt lại góc nhìn: chỉ hiện khi model đã tải xong -->
    <button
      v-if="status === 'ready'"
      class="reset-button"
      type="button"
      @click="resetView"
    >
      ↺ Đặt lại góc nhìn
    </button>

    <!-- Đang tải -->
    <div
      v-if="status === 'loading'"
      class="overlay"
      role="status"
      aria-live="polite"
    >
      <p>Đang tải mô hình 3D… {{ progress }}%</p>
      <div class="bar"><span :style="{ width: progress + '%' }"></span></div>
      <small>File 3D khá nặng, bạn vui lòng chờ một chút.</small>
    </div>

    <!-- Lỗi -->
    <div v-else-if="status === 'error'" class="overlay overlay-error" role="alert">
      <p>Không tải được mô hình 3D. File có thể bị lỗi hoặc sai đường dẫn.</p>
      <div class="actions">
        <button type="button" class="btn" @click="retry">Thử lại</button>
        <button type="button" class="btn btn-primary" @click="emit('fallback')">
          Quay lại ảnh 2D
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.viewer {
  position: relative;
  width: 100%;
  height: 100%;
}

model-viewer {
  display: block;
  width: 100%;
  height: 100%;
}

.reset-button {
  position: absolute;
  right: 12px;
  bottom: 12px;
  min-height: 40px;
  padding: 6px 14px;
  border: 1px solid #3457a5;
  border-radius: 6px;
  background: #fff;
  color: #3457a5;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 600;
  cursor: pointer;
}

.reset-button:hover {
  background: #eef2fb;
}

.overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  text-align: center;
  background: rgba(252, 248, 240, 0.9);
  color: #18243a;
}

.overlay p {
  margin: 0;
  font-weight: 600;
}

.overlay small {
  color: #526176;
}

.overlay-error {
  background: rgba(252, 248, 240, 0.97);
}

.bar {
  width: min(280px, 80%);
  height: 8px;
  overflow: hidden;
  border-radius: 99px;
  background: #dce2eb;
}

.bar span {
  display: block;
  height: 100%;
  background: #3457a5;
  transition: width 0.2s;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.btn {
  min-height: 44px;
  padding: 8px 16px;
  border: 1px solid #3457a5;
  border-radius: 6px;
  background: #fff;
  color: #3457a5;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.btn-primary {
  background: #3457a5;
  color: #fff;
}
</style>
