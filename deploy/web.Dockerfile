FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /src
COPY package.json pnpm-workspace.yaml turbo.json ./
COPY packages ./packages
COPY apps/web ./apps/web
ARG NEXT_PUBLIC_API_URL=http://localhost:8080
ARG NEXT_PUBLIC_RPC_URL=http://localhost:26657
ARG NEXT_PUBLIC_REGISTRY=gno.land/r/nym-deleo123/reclaim/registry
ARG NEXT_PUBLIC_CHAIN_ID=dev
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm install --frozen-lockfile=false && pnpm --filter @reclaim/sdk build && pnpm --filter @reclaim/web build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build /src/apps/web/.next/standalone ./
COPY --from=build /src/apps/web/.next/static ./apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
