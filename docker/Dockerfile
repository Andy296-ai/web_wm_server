# syntax=docker/dockerfile:1
#
# Two build targets from one file:
#   docker build --target server -t webos-tide-server .
#   docker build --target web    -t webos-tide-web .
# docker-compose.yml builds both. Context must be the repo root (see compose's `context: ..`).

# SPEC targets Node >=20 for the app itself, but pnpm 11.x (pinned via package.json's
# packageManager field) requires Node >=22.13 to run at all — this is the toolchain's floor,
# not the app's.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS build
# node-pty is a native addon — needs a real toolchain to compile against this image's musl libc.
RUN apk add --no-cache python3 make g++
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY packages/server/package.json packages/server/package.json
COPY packages/web/package.json packages/web/package.json
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY packages/server packages/server
COPY packages/web packages/web
RUN pnpm --filter @webos-tide/shared run build \
 && pnpm --filter @webos-tide/server run build \
 && pnpm --filter @webos-tide/web run build
# Self-contained prod-only output for the server: pruned node_modules (dev deps and the other
# workspace packages' devDependencies dropped) with @webos-tide/shared inlined as real files
# instead of the workspace symlink pnpm normally uses. --legacy: pnpm >=10's non-legacy deploy
# needs inject-workspace-packages=true set repo-wide (changes normal `pnpm install` behavior
# too) just for this one build step — not worth it for a single Dockerfile RUN.
RUN pnpm --filter @webos-tide/server deploy --prod --legacy /out/server

FROM base AS server
# fish is SPEC's default WEBSOS_SHELL (falls back to bash if missing, see resolveShell.ts) —
# both installed so the container matches the non-Docker default experience. tini reaps
# `pty:kill`ed child shells; without a real init, they'd linger as zombies under PID 1. ffmpeg
# is only ever spawned when TRANSCODE=1, but installing it conditionally isn't worth the extra
# build complexity for ~60MB.
RUN apk add --no-cache bash fish tini ffmpeg
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/server ./
RUN mkdir -p /data/root && chown -R node:node /data /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD \
  node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["tini", "--"]
CMD ["node", "dist/index.js"]

FROM nginx:1.27-alpine AS web
COPY --from=build /repo/packages/web/dist /usr/share/nginx/html
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80 443
