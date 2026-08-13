#!/usr/bin/env bash
# Launches webOS Tide full-screen on a thin client: a minimal Wayland compositor (cage by
# default, or labwc) running Chromium in --kiosk mode with nothing else on screen. See
# kiosk/README.md for autostart (systemd) and exiting kiosk mode.
set -euo pipefail

WEBOS_KIOSK_URL="${WEBOS_KIOSK_URL:-http://localhost:4000}"
CHROMIUM_BIN="${CHROMIUM_BIN:-chromium}"
COMPOSITOR="${COMPOSITOR:-cage}" # cage | labwc

CHROMIUM_ARGS=(
  --kiosk
  --noerrdialogs
  --disable-infobars
  --disable-session-crashed-bubble
  --disable-pinch
  --overscroll-history-navigation=0
  --autoplay-policy=no-user-gesture-required
  --check-for-update-interval=31536000
  "$WEBOS_KIOSK_URL"
)

case "$COMPOSITOR" in
  cage)
    # cage runs exactly one client full-screen with no chrome, and exits as soon as that
    # client exits — that's also how "exit kiosk mode" ultimately works, see README.
    exec cage -- "$CHROMIUM_BIN" "${CHROMIUM_ARGS[@]}"
    ;;
  labwc)
    # labwc is a full wlroots compositor (unlike cage) — used here only when you need a
    # compositor-level exit keybind; see kiosk/labwc-rc.xml.
    export XDG_CONFIG_HOME="${XDG_CONFIG_HOME:-$HOME/.config}"
    mkdir -p "$XDG_CONFIG_HOME/labwc"
    cp -n "$(dirname "$0")/labwc-rc.xml" "$XDG_CONFIG_HOME/labwc/rc.xml" 2>/dev/null || true
    exec labwc -s "'$CHROMIUM_BIN' ${CHROMIUM_ARGS[*]@Q}"
    ;;
  *)
    echo "unknown COMPOSITOR: $COMPOSITOR (expected cage or labwc)" >&2
    exit 1
    ;;
esac
