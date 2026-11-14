FROM node:24-slim
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/sync-server/package.json apps/sync-server/
# Workspace members other than sync-server are not needed in this image.
RUN pnpm install --frozen-lockfile --filter @lf-local/sync-server...
COPY tsconfig.base.json ./
COPY apps/sync-server apps/sync-server
WORKDIR /app/apps/sync-server
ENV PORT=3030 DATA_DIR=/app/data
EXPOSE 3030
CMD ["pnpm", "start"]
