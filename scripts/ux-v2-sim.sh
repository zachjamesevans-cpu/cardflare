#!/bin/zsh
# Point the booted iOS simulator's CardFlare development build at the
# original build or the UX v2 experiment, then relaunch it.
#
#   scripts/ux-v2-sim.sh experimental   # Metro on 8090 from this worktree
#   scripts/ux-v2-sim.sh original       # Metro on 8081 from ~/cardflare
#
# Each side needs its own Metro running (see docs/UX_V2_EXPERIMENT.md);
# this only tells the app which one to load. Nothing here touches git,
# a server or a database.
set -e
APP=gg.cardflare.app
case "$1" in
  experimental)
    xcrun simctl spawn booted defaults write "$APP" RCT_jsLocation "localhost:8090"
    ;;
  original)
    xcrun simctl spawn booted defaults delete "$APP" RCT_jsLocation 2>/dev/null || true
    ;;
  *)
    echo "usage: $0 experimental|original" >&2
    exit 1
    ;;
esac
xcrun simctl terminate booted "$APP" 2>/dev/null || true
xcrun simctl launch booted "$APP" >/dev/null
echo "CardFlare relaunched on the $1 build."
