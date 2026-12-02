ARG OS_VERSION=bookworm
ARG RUST_VERSION=1.90.0

FROM rust:$RUST_VERSION-$OS_VERSION AS build

ARG MOVEMENT_VERSION=3.5.0

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install clang libdw-dev libudev-dev lld
EOF

WORKDIR /src

RUN curl -fsSL https://github.com/movementlabsxyz/aptos-core/archive/refs/tags/movement-cli-v$MOVEMENT_VERSION.tar.gz | tar xz --strip-components 1
RUN cargo build --release --package movement

FROM debian:$OS_VERSION-slim

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install git libdw1
  apt-get -y clean
  rm -rf /var/lib/apt
EOF

COPY --from=build /src/target/release/movement /usr/local/bin

RUN movement --version
