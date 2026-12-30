# The sync service on Node, for self-hosting. Built from the repository root:
#   docker build -f docker/sync.Dockerfile .
# Built once on the runner's own CPU: the output is one JavaScript file, the same for every platform.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /src
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile --filter "@lelap/docker-server..." \
  && pnpm --filter @lelap/docker-server build

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
COPY --from=build /src/docker/server/dist/sync.mjs ./server.mjs
# Backups: node sync-db.mjs backup | verify <file> | restore <file>
COPY --from=build /src/docker/server/dist/sync-db.mjs ./sync-db.mjs
RUN mkdir /data /secrets && chown node:node /data /secrets
VOLUME /data /secrets
ENV SYNC_DB=/data/sync.db
ENV PORT=8789 NODE_ENV=production
EXPOSE 8789 9789
# The admin page's port (docker/README.md): /health for this check, the rest behind ADMIN_TOKEN.
# Secrets made on first start (ADMIN_TOKEN, CONFIG_SECRET) are kept in /secrets.
ENV ADMIN_PORT=9789 SECRETS_DIR=/secrets
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.ADMIN_PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
USER node
CMD ["node", "server.mjs"]
