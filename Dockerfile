# syntax=docker/dockerfile:1
#
# geniusgarage.org — one Astro page served by nginx:alpine. The build stage
# compiles the page and its CSS into dist/ and runs the tests on it; the
# serve stage copies only dist/.
#
# Build locally:
#   docker build -t ghcr.io/drunikbe/geniusgarage.org:local .

FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# A failed check stops the image, so the pin job never deploys it.
RUN npm run build && npm test

FROM nginx:1-alpine

# Build metadata
ARG COMMIT_SHA=unknown
LABEL org.opencontainers.image.source="https://github.com/drunikbe/geniusgarage.org"
LABEL org.opencontainers.image.revision="${COMMIT_SHA}"

# Our server block is a template: the nginx image's entrypoint runs envsubst on
# /etc/nginx/templates/*.template (defined env vars only, so $uri & co. survive)
# and writes /etc/nginx/conf.d/default.conf at container start.
RUN rm /etc/nginx/conf.d/default.conf
COPY deploy/nginx.conf /etc/nginx/templates/default.conf.template

# Fails closed: every container is noindex, with a keep-out robots.txt, unless
# its compose says otherwise.
# Only the production stack sets ROBOTS_TAG="" (an empty add_header is not sent).
ENV ROBOTS_TAG="noindex, nofollow"

COPY --from=build /app/dist/ /usr/share/nginx/html/

EXPOSE 80
STOPSIGNAL SIGQUIT
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost/ >/dev/null 2>&1 || exit 1

CMD ["nginx", "-g", "daemon off;"]
