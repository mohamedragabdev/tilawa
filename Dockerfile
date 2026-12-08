# Static build of Tilawa served by nginx.
#
# Build:  docker build -t tilawa .
# Run:    docker run --rm -p 8080:80 tilawa
#
# HTTPS is required in production (microphone + service worker); terminate TLS
# in front of this container (reverse proxy, load balancer or CDN).

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm data:verify && pnpm build

FROM nginx:1.27-alpine
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
