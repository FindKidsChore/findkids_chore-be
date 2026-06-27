# --- Stage 1: Development / Build ---
FROM node:20-alpine AS builder

WORKDIR /app
# Cài đặt turbo toàn cục để build
RUN npm install -g turbo

# Copy toàn bộ mã nguồn của Monorepo vào để Turbo xử lý
COPY . .

# Cài đặt dependencies (ở root)
RUN npm install

# Sinh ra Prisma Client cho NestJS
WORKDIR /app/apps/nestjs-core
RUN npx prisma generate

# Quay lại root và build riêng nestjs-core cùng các thư viện phụ thuộc
WORKDIR /app
RUN turbo run build --filter=nestjs-core...

# --- Stage 2: Production ---
FROM node:20-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

# Copy package.json và cài đặt thư viện Production
COPY package*.json ./
RUN npm install --omit=dev

# Copy thư mục dist từ bước Builder
COPY --from=builder /app/apps/nestjs-core/dist ./apps/nestjs-core/dist
COPY --from=builder /app/apps/nestjs-core/prisma ./apps/nestjs-core/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

WORKDIR /app/apps/nestjs-core

# Chạy ứng dụng
CMD ["node", "dist/main"]
