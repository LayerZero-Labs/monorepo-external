ARG OS_VERSION=bookworm
ARG RUST_VERSION=1.90.0

FROM rust:$RUST_VERSION-$OS_VERSION AS build

ARG APTOS_VERSION=4.7.0

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install clang libdw-dev libudev-dev lld
EOF

WORKDIR /src

RUN curl -fsSL https://github.com/aptos-labs/aptos-core/archive/refs/tags/aptos-cli-v$APTOS_VERSION.tar.gz | tar xz --strip-components 1
RUN cargo build --profile cli
RUN find target/cli -maxdepth 1 -type f -executable -name 'aptos*' -exec cp {} /usr/local/bin \;

# Build movefmt from source for Aptos CLI v7+ (needed for `aptos move fmt`).
# We build from source rather than using `aptos update movefmt` because the
# pre-built movefmt binary requires glibc 2.38+, which is not available in
# Debian Bookworm (glibc 2.36).
ARG MOVEFMT_VERSION=1.0.8
RUN <<-EOF
  set -e
  MAJOR=$(echo "$APTOS_VERSION" | cut -d. -f1)
  if [ "$MAJOR" -ge 7 ]; then
    echo "Building movefmt v${MOVEFMT_VERSION} from source..."
    git clone --depth 1 --branch v${MOVEFMT_VERSION} https://github.com/movebit/movefmt.git /movefmt
    cd /movefmt && cargo build --release
    cp target/release/movefmt /usr/local/bin/
  fi
EOF

FROM debian:$OS_VERSION-slim

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install curl git
  apt-get -y clean
  rm -rf /var/lib/apt
EOF

COPY --from=build /usr/local/bin/* /usr/local/bin

RUN aptos --version

# Pre-fetch AptosFramework into the Move compiler's cache directory so that
# consumers can compile/publish with --skip-fetch-latest-git-deps. Uses a
# tarball download instead of git clone for speed and reliability.
# When APTOS_FRAMEWORK_VERSION is unset (empty) the step is skipped.
ARG APTOS_FRAMEWORK_VERSION=
RUN <<-EOF
  set -e
  if [ -z "$APTOS_FRAMEWORK_VERSION" ]; then
    echo "APTOS_FRAMEWORK_VERSION not set — skipping AptosFramework pre-fetch"
    exit 0
  fi
  CACHE_DIR="/root/.move/https___github_com_aptos-labs_aptos-core_git_${APTOS_FRAMEWORK_VERSION}"
  echo "Pre-fetching AptosFramework (rev: $APTOS_FRAMEWORK_VERSION) into $CACHE_DIR..."
  mkdir -p "$CACHE_DIR"
  curl -fsSL "https://github.com/aptos-labs/aptos-core/archive/refs/heads/${APTOS_FRAMEWORK_VERSION}.tar.gz" \
    | tar xz --strip-components 1 -C "$CACHE_DIR" --wildcards '*/aptos-move/framework*'
  echo "AptosFramework cached in $CACHE_DIR"
EOF
