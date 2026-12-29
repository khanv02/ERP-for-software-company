FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json ./backend/
COPY shared/package.json ./shared/
RUN pnpm install --frozen-lockfile --filter backend...

FROM deps AS builder
COPY shared ./shared
COPY backend ./backend
RUN pnpm --filter @erp/shared build
RUN pnpm --filter backend build

FROM node:24-alpine AS runner
ENV NODE_ENV=production
ENV PORT=4000
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/shared/package.json ./shared/package.json
COPY --from=builder /app/backend/node_modules ./backend/node_modules
COPY --from=builder /app/backend/dist ./backend/dist
COPY --from=builder /app/backend/package.json ./backend/package.json
COPY db ./db
EXPOSE 4000
CMD ["node", "backend/dist/main.js"]
