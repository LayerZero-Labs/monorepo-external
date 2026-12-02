#!/bin/bash
set -e

# Dynamic UID/GID entrypoint script.
# Creates a user matching the host user's UID/GID to prevent permission issues
# with bind-mounted directories and named volumes used by the IOTA Move toolchain.

umask 0022

APP_HOME="/home/app"
CACHE_MOVE="$APP_HOME/.move"
CACHE_IOTA="$APP_HOME/.iota"

mkdir -p "$APP_HOME" "$CACHE_MOVE" "$CACHE_IOTA"

# If UID/GID not provided (e.g., Windows), run as root.
# Point HOME at the app home so the IOTA CLI resolves $HOME/.iota/iota_config/
# (pre-baked at image build time) and the named volume at /home/app/.move is
# actually used. Otherwise root would look at /root/* and miss everything.
if [ -z "${LOCAL_UID}" ] || [ -z "${LOCAL_GID}" ] || [ "${LOCAL_UID}" = "0" ] || [ "${LOCAL_GID}" = "0" ]; then
    echo "ℹ️  LOCAL_UID/LOCAL_GID not set, running as root"
    export HOME="$APP_HOME"
    exec "$@"
fi

USER_ID="${LOCAL_UID}"
GROUP_ID="${LOCAL_GID}"

# Create the app group and user matching the host UID/GID. The host GID can
# collide with a system group already present in the image — most notably
# macOS hosts have GID 20 ('staff'), which is 'dialout' in Debian, so
# `groupadd -g 20` fails. In that case we fall back to the existing group;
# `useradd -g $GROUP_ID` still places the user in the right primary group,
# and `chown` below uses the numeric UID/GID. Pattern matches vm-tooling-stellar.
groupadd -g "$GROUP_ID" app 2>/dev/null || true
useradd -u "$USER_ID" -g "$GROUP_ID" -d "$APP_HOME" -s /bin/bash app 2>/dev/null || true

# Transfer ownership only where it matters:
#   - $APP_HOME and the volume mount points themselves, so the app user can
#     create entries inside them (Docker mounts named volumes as root:root).
#   - The pre-baked iota_config subdir, which Docker initializes the .iota
#     volume from on first mount with root-owned content.
# We deliberately do NOT `chown -R "$CACHE_MOVE"`: it's a Move dependency
# cache that grows over time, and any file the app user creates inside it
# already lands app-owned — so a recursive chown there is just wasted work
# repeated on every container start. Real failures abort via `set -e`.
chown "$USER_ID:$GROUP_ID" "$APP_HOME" "$CACHE_MOVE" "$CACHE_IOTA"
chown -R "$USER_ID:$GROUP_ID" "$CACHE_IOTA/iota_config"

# Run command as the app user
exec gosu app "$@"
