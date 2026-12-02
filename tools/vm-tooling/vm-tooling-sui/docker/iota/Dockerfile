# rust:1.97.1-bookworm, via public.ecr.aws (avoids Docker Hub rate limits) + digest.
ARG RUST_IMAGE=public.ecr.aws/docker/library/rust:1.97.1-bookworm@sha256:77fac8b98f9f46062bb680b6d25d5bcaabfc400143952ebc572e924bcbedc3fa
# debian:bookworm-slim, via public.ecr.aws + digest.
ARG DEBIAN_IMAGE=public.ecr.aws/docker/library/debian:bookworm-slim@sha256:7b140f374b289a7c2befc338f42ebe6441b7ea838a042bbd5acbfca6ec875818

FROM ${RUST_IMAGE} AS build

ARG IOTA_VERSION=1.28.3
ARG IOTA_COMMIT=47bfe391839bb1ac4c23cc9c911603edb4a5f030
ARG TARGETARCH
ARG DEBIAN_SNAPSHOT=20260713T000000Z
ARG LIBCLANG_DEV_VERSION=1:14.0-55.7~deb12u1
ARG PROTOBUF_COMPILER_VERSION=3.21.12-3+deb12u1
ARG LIBUDEV_DEV_VERSION=252.39-1~deb12u2
ARG BUILD_APT_HASH_AMD64=e7cdc9e5354d3ac25ec56d2b2128e22a2c19df71855ee0ab18227f6a212f1097
ARG BUILD_APT_HASH_ARM64=1955a4794584501404257195b949e458ad077ad4feb893599a6f2091741bd8ab

ENV CARGO_TARGET_DIR=/tmp/iota-target

RUN cat > /etc/apt/sources.list.d/debian.sources <<-SRC
	Types: deb
	URIs: http://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT}
	Suites: bookworm bookworm-updates
	Components: main
	Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
	Check-Valid-Until: no

	Types: deb
	URIs: http://snapshot.debian.org/archive/debian-security/${DEBIAN_SNAPSHOT}
	Suites: bookworm-security
	Components: main
	Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
	Check-Valid-Until: no
	SRC

RUN <<-EOF
  set -e
  apt-get update
  apt-get install -y --no-install-recommends \
    libclang-dev=${LIBCLANG_DEV_VERSION} \
    protobuf-compiler=${PROTOBUF_COMPILER_VERSION} \
    libudev-dev=${LIBUDEV_DEV_VERSION}
  apt-get clean
  rm -rf /var/lib/apt/lists/*
  case "${TARGETARCH}" in
    amd64) expected_hash="${BUILD_APT_HASH_AMD64}" ;;
    arm64) expected_hash="${BUILD_APT_HASH_ARM64}" ;;
    *) echo "unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;;
  esac
  find $(dpkg-query --showformat='${Package}\n' --show | xargs dpkg -L 2>/dev/null | sort -u) \
    -maxdepth 0 -type f 2>/dev/null | sort | xargs sha256sum | sha256sum | \
    grep -q "${expected_hash}" || \
    (echo "ERROR: apt package binary hash mismatch in build stage" && exit 1)
EOF

RUN <<-EOF
  set -e
  cargo install --locked --git https://github.com/iotaledger/iota.git --rev "$IOTA_COMMIT" --features tracing iota
  cargo install --locked --git https://github.com/iotaledger/iota.git --rev "$IOTA_COMMIT" iota-localnet
  iota --version | awk -v expected="$IOTA_VERSION" '{ for (i = 1; i <= NF; i++) if ($i == expected || index($i, expected "-") == 1) found = 1 } END { exit !found }'
  iota-localnet --version | awk -v expected="$IOTA_VERSION" '{ for (i = 1; i <= NF; i++) if ($i == expected || index($i, expected "-") == 1) found = 1 } END { exit !found }'
EOF

FROM ${DEBIAN_IMAGE}

ARG TARGETARCH
ARG DEBIAN_SNAPSHOT=20260713T000000Z
ARG CA_CERTIFICATES_VERSION=20230311+deb12u1
ARG GIT_VERSION=1:2.39.5-0+deb12u3
ARG GOSU_VERSION=1.14-1+b10
ARG RUNTIME_APT_HASH_AMD64=caade96c2de2ecdb701c6f1a5d3c84af22bf6d9dcc4589484cafc73b36bb4cea
ARG RUNTIME_APT_HASH_ARM64=698a2e927a2bd3f3619595a13738a7c629ff91f659710f299d7c5c6bd2ecfc0e

RUN cat > /etc/apt/sources.list.d/debian.sources <<-SRC
	Types: deb
	URIs: http://snapshot.debian.org/archive/debian/${DEBIAN_SNAPSHOT}
	Suites: bookworm bookworm-updates
	Components: main
	Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
	Check-Valid-Until: no

	Types: deb
	URIs: http://snapshot.debian.org/archive/debian-security/${DEBIAN_SNAPSHOT}
	Suites: bookworm-security
	Components: main
	Signed-By: /usr/share/keyrings/debian-archive-keyring.gpg
	Check-Valid-Until: no
	SRC

RUN <<-EOF
  set -e
  apt-get update
  apt-get install -y --no-install-recommends \
    ca-certificates=${CA_CERTIFICATES_VERSION} \
    git=${GIT_VERSION} \
    gosu=${GOSU_VERSION}
  apt-get clean
  rm -rf /var/lib/apt/lists/*
  case "${TARGETARCH}" in
    amd64) expected_hash="${RUNTIME_APT_HASH_AMD64}" ;;
    arm64) expected_hash="${RUNTIME_APT_HASH_ARM64}" ;;
    *) echo "unsupported TARGETARCH: ${TARGETARCH}" >&2; exit 1 ;;
  esac
  find $(dpkg-query --showformat='${Package}\n' --show | xargs dpkg -L 2>/dev/null | sort -u) \
    -maxdepth 0 -type f 2>/dev/null | sort | xargs sha256sum | sha256sum | \
    grep -q "${expected_hash}" || \
    (echo "ERROR: apt package binary hash mismatch in runtime stage" && exit 1)
EOF

# Pre-create app home so volume mount points and pre-baked config land in one place.
# Actual UID/GID is assigned at runtime by entrypoint.sh based on LOCAL_UID/LOCAL_GID.
RUN mkdir -p /home/app/.iota/iota_config /home/app/.move

COPY client.yaml /home/app/.iota/iota_config/
COPY iota.keystore /home/app/.iota/iota_config/
COPY --from=build /usr/local/cargo/bin/iota /usr/local/bin
COPY --from=build /usr/local/cargo/bin/iota-localnet /usr/local/bin

# Set up dynamic UID/GID entrypoint
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

RUN iota --version && iota-localnet --version

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
