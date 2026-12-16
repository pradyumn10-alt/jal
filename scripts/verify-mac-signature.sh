#!/bin/bash
# Mount the built disk image and log codesign plus spctl.
# codesign must succeed. spctl rejects ad-hoc signatures; its output is still logged.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DMG="$(find "$ROOT/desktop/dist" -name '*.dmg' -type f | head -1)"
if [ -z "${DMG}" ]; then
  echo "No disk image under desktop/dist" >&2
  exit 1
fi
echo "Verifying ${DMG}"
PLIST="$(mktemp)"
hdiutil attach "$DMG" -nobrowse -readonly -plist > "$PLIST"
MOUNT="$(python3 - "$PLIST" << 'PY'
import plistlib, sys
with open(sys.argv[1], "rb") as handle:
    data = plistlib.load(handle)
for entity in data.get("system-entities", []):
    mount = entity.get("mount-point")
    if mount:
        print(mount)
        break
else:
    sys.exit("no mount point")
PY
)"
rm -f "$PLIST"
cleanup() {
  hdiutil detach "$MOUNT" >/dev/null || true
}
trap cleanup EXIT
APP="${MOUNT}/Jal.app"
SCRIPT="${MOUNT}/Fix Jal if blocked.command"
test -d "$APP"
test -f "$SCRIPT"
test -x "$SCRIPT"
echo "===== codesign --verify --deep --strict --verbose=4 ====="
codesign --verify --deep --strict --verbose=4 "$APP"
echo "===== codesign -dv --verbose=4 ====="
codesign -dv --verbose=4 "$APP" 2>&1 || true
echo "===== codesign entitlements ====="
codesign -d --entitlements :- "$APP" 2>&1 || true
echo "===== spctl -a -vv ====="
set +e
spctl -a -vv "$APP"
status=$?
set -e
echo "spctl_exit=${status}"
echo "spctl rejects an ad-hoc signature because there is no Developer ID. codesign --verify is the seal check."
