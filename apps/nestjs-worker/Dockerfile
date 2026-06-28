# --- Stage 1: Development / Build ---
FROM node:20-alpine AS builder

WORKDIR /app
# Cài đặt turbo toàn cục để build
RUN npm install -g turbo

# Copy toàn bộ mã nguồn của Monorepo vào để Turbo xử lý
COPY . .

# Cài đặt dependencies (ở root)
RUN npm install

# Sinh ra Prisma Client từ schema nằm bên nestjs-core (dùng chung CSDL)
WORKDIR /app/apps/nestjs-core
RUN npx prisma generate

# Quay lại root và build riêng nestjs-worker cùng các thư viện phụ thuộc
WORKDIR /app
RUN turbo run build --filter=nestjs-worker...

# --- Stage 2: Production ---
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

# Copy package.json của root và của workspace để cài đặt chuẩn xác
COPY package*.json ./
COPY apps/nestjs-worker/package*.json ./apps/nestjs-worker/

# Cài đặt thư viện Production (bỏ qua scripts như husky)
RUN npm install --omit=dev --ignore-scripts

# Cài đặt Prisma CLI toàn cục để sinh Prisma Client
RUN npm install -g prisma@5.21.1

# Copy thư mục dist của worker và schema từ core
COPY --from=builder /app/apps/nestjs-worker/dist ./apps/nestjs-worker/dist
COPY --from=builder /app/apps/nestjs-core/prisma ./apps/nestjs-core/prisma

# Chạy lệnh generate (sử dụng schema của core)
WORKDIR /app/apps/nestjs-core
RUN prisma generate

# Di chuyển về thư mục chạy của worker
WORKDIR /app/apps/nestjs-worker

# Cài đặt pm2 toàn cục
RUN npm install -g pm2

# Chạy ứng dụng qua pm2-runtime để giữ tiến trình sống trong Docker
CMD ["pm2-runtime", "start", "dist/main.js", "--name", "nestjs-worker"]
