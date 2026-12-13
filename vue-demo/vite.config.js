// Builds the product 3D viewer embedded by product-detail.html (npm run build).
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "./",

  publicDir: false,

  plugins: [
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag) =>
            tag === "model-viewer"
        }
      }
    })
  ],

  build: {
    // The site serves the built viewer from assets/vue-viewer.
    outDir: "../assets/vue-viewer",
    emptyOutDir: true,

    cssCodeSplit: false,

    rollupOptions: {
      input: fileURLToPath(
        new URL("./src/embed.js", import.meta.url)
      ),

      output: {
        entryFileNames: "viewer.js",

        chunkFileNames: "chunks/[name]-[hash].js",

        assetFileNames: (assetInfo) =>
          assetInfo.name?.endsWith(".css")
            ? "viewer.css"
            : "assets/[name]-[hash][extname]"
      }
    }
  }
});
