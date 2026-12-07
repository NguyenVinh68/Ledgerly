# syntax=docker/dockerfile:1
#
# Ledgerly: build nhiều giai đoạn. Ảnh cuối chỉ chứa 4 thư viện chạy (express, mysql2, zod, compression),
# mã server đã gói, frontend đã build và thư mục migration — không có compiler, test hay mã nguồn TypeScript.

# --- 1. Cài thư viện chạy (không có devDependencies) ---------------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# --- 2. Build frontend (Vite) và server (esbuild) ------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts ./
COPY client ./client
COPY public ./public
COPY shared ./shared
COPY server ./server
# Kiểm tra kiểu trước khi build: image không bao giờ được tạo từ mã không qua type-check.
RUN npm run check
RUN npm run build

# --- 3. Ảnh chạy thật ------------------------------------------------------------------------------
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY db ./db
COPY package.json ./
# Tiến trình không chạy bằng root; ứng dụng không ghi gì xuống đĩa nên không cần thư mục ghi được.
USER node
EXPOSE 3000
# Gọi /api/health (có truy vấn SELECT 1): container "unhealthy" khi mất kết nối CSDL.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Dùng node trực tiếp (không qua npm) để SIGTERM của Docker tới thẳng tiến trình → tắt êm trong 10 giây.
CMD ["node", "dist/server/index.mjs"]
