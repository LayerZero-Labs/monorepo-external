ARG OS_VERSION=bookworm

FROM rust:1.92.0-$OS_VERSION AS build

ARG SUI_VERSION=1.72.5

RUN <<-EOF
  set -e
  apt-get update --fix-missing
  apt-get install -y libclang-dev
EOF

RUN cargo install --locked --git https://github.com/MystenLabs/sui.git --tag mainnet-v$SUI_VERSION sui --features tracing

FROM debian:$OS_VERSION-slim

RUN <<-EOF
  set -e
  apt-get update --fix-missing
  apt-get install -y --no-install-recommends ca-certificates git gosu
  apt-get clean
  rm -rf /var/lib/apt
EOF

# Pre-create app home so volume mount points and pre-baked config land in one place.
# Actual UID/GID is assigned at runtime by entrypoint.sh based on LOCAL_UID/LOCAL_GID.
RUN mkdir -p /home/app/.sui/sui_config /home/app/.move

COPY client.yaml /home/app/.sui/sui_config/
COPY sui.keystore /home/app/.sui/sui_config/
COPY --from=build /usr/local/cargo/bin/sui /usr/local/bin

# Set up dynamic UID/GID entrypoint
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

RUN sui --version

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
