ARG OS_VERSION=bookworm

FROM debian:$OS_VERSION-slim AS build

ARG INITIAD_VERSION=0.6.3

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install curl
EOF

WORKDIR /src

RUN curl -fsSL https://github.com/initia-labs/initia/releases/download/v$INITIAD_VERSION/initia_v${INITIAD_VERSION}_Linux_$(uname -m).tar.gz | tar xz

FROM debian:$OS_VERSION-slim

RUN <<-EOF
  set -e
  apt-get -y update --fix-missing
  apt-get -y install git
  apt-get -y clean
  rm -rf /var/lib/apt
EOF

COPY --from=build /src/initiad /usr/local/bin
COPY --from=build /src/*.so /usr/lib

RUN initiad version
