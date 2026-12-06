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
RUN npm exec -- turbo run build --filter=nestjs-core...

FROM base AS runner
ENV NODE_ENV=production

# Retain built workspace packages/proto and the Prisma client generated for Linux.
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages ./packages
COPY --from=builder /app/apps/nestjs-core/dist ./apps/nestjs-core/dist
COPY --from=builder /app/apps/nestjs-core/prisma ./apps/nestjs-core/prisma
COPY --from=builder /app/apps/nestjs-core/scripts/migrate-release.cjs ./apps/nestjs-core/scripts/migrate-release.cjs
COPY --from=builder /app/apps/nestjs-core/package.json ./apps/nestjs-core/package.json

WORKDIR /app/apps/nestjs-core
RUN install -d -o node -g node logs
USER node
CMD ["node", "dist/src/main.js"]
