#!/bin/sh
# Run on macOS before a local disk-image build. GitHub Actions runs the same steps.
set -eu
SRC="${1:-desktop/build/icon.png}"
SET="desktop/build/icon.iconset"
rm -rf "$SET"
mkdir -p "$SET"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$SRC" --out "$SET/icon_${size}x${size}.png"
  sips -z $((size * 2)) $((size * 2)) "$SRC" --out "$SET/icon_${size}x${size}@2x.png"
done
iconutil -c icns "$SET" -o desktop/build/icon.icns
