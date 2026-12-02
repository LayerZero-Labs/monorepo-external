# node:24.9.0-bookworm-slim, via public.ecr.aws (dodges Docker Hub rate limits) + digest.
ARG NODE_IMAGE=public.ecr.aws/docker/library/node:24.9.0-bookworm-slim@sha256:3e69116c924bfcba6c6979aff60d966c37aef56d488ce091c69d442ebec9f103

FROM ${NODE_IMAGE} AS npm_build

ARG BLUEPRINT_VERSION=0.25.0-beta.1

WORKDIR /opt/npm
COPY lockfiles/${BLUEPRINT_VERSION}/package.docker.json ./package.json
COPY lockfiles/${BLUEPRINT_VERSION}/package-lock.docker.json ./package-lock.json
RUN npm ci
RUN test "$(node -p 'require("./node_modules/@ton/blueprint/package.json").version')" = "$BLUEPRINT_VERSION"

FROM ${NODE_IMAGE}

COPY --from=npm_build /opt/npm/node_modules /usr/local/lib/node_modules
RUN <<-EOF
  set -e
  for executable in /usr/local/lib/node_modules/.bin/*; do
    ln -s "../lib/node_modules/.bin/$(basename "$executable")" "/usr/local/bin/$(basename "$executable")"
  done
EOF
