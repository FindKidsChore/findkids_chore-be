FROM node:22-bookworm-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl tzdata \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

FROM base AS builder
COPY package.json package-lock.json ./
COPY apps/nestjs-core/package.json apps/nestjs-core/
COPY apps/nestjs-worker/package.json apps/nestjs-worker/
COPY packages/grpc-protos/package.json packages/grpc-protos/
COPY packages/ts-types/package.json packages/ts-types/
RUN npm ci
COPY . .
RUN npm exec -- prisma generate --schema=apps/nestjs-core/prisma/schema.prisma
RUN npm exec -- turbo run build --filter=nestjs-worker...

FROM base AS runner
ENV NODE_ENV=production

# Retain workspace libraries/proto and the Prisma client built for Linux.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/nestjs-worker/dist ./apps/nestjs-worker/dist
COPY --from=builder /app/apps/nestjs-core/prisma ./apps/nestjs-core/prisma
COPY --from=builder /app/apps/nestjs-worker/package.json ./apps/nestjs-worker/package.json

WORKDIR /app/apps/nestjs-worker
RUN install -d -o node -g node logs
USER node
CMD ["node", "dist/src/main.js"]
