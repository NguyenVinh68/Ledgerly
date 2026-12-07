import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

// Frontend nằm ở client/, build ra dist/client. Khi dev, mọi /api được proxy sang Express (PORT mặc định 3000).
export default defineConfig({
  root: path.resolve(import.meta.dirname, "client"),
  publicDir: path.resolve(import.meta.dirname, "public"),
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "client/src"),
      "@shared": path.resolve(import.meta.dirname, "shared"),
    },
  },
  build: {
    outDir: path.resolve(import.meta.dirname, "dist/client"),
    emptyOutDir: true,
    sourcemap: false,
    // CSP chỉ cho font từ 'self' (không có data:), nên không để Vite nhúng font nhỏ thành data URI.
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 500,
  },
  server: {
    port: 5173,
    proxy: { "/api": { target: `http://localhost:${process.env.PORT ?? 3000}`, changeOrigin: false } },
  },
});
