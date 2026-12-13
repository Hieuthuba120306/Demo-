# Trình xem 3D sản phẩm (Vue 3 + Vite)

Mã nguồn của trình xem mô hình 3D trên `product-detail.html`. Bản build nằm ở
`../assets/vue-viewer/` và được website tải trực tiếp, nên chỉ cần build lại khi sửa thư mục này.

```bash
cd vue-demo
npm install
npm run build   # ghi đè ../assets/vue-viewer/
```

- `src/embed.js`: gắn trình xem vào thư viện ảnh của trang chi tiết (chuyển 2D/3D).
- `src/components/ProductModelViewer.vue`: bọc `@google/model-viewer`.
- `src/model-map.js`: sản phẩm nào có mô hình nào trong `assets/models/`. Trang danh sách,
  trang giới thiệu và trang chi tiết cùng đọc file này (server công khai riêng file này).
