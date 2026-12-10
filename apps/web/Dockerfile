FROM oven/bun:1.2-alpine AS base
WORKDIR /app

COPY package.json bun.lock* ./
COPY apps/web/package.json ./apps/web/
COPY apps/api/package.json ./apps/api/
COPY packages/db/package.json ./packages/db/
COPY packages/shared/package.json ./packages/shared/

RUN bun install

COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web ./apps/web

RUN bun --filter @deskathon/web build

ENV NODE_ENV=production
EXPOSE 3000

CMD ["bun", "--filter", "@deskathon/web", "start"]
