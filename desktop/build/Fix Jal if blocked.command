#!/bin/bash
# Remove the download quarantine flag that makes macOS call Jal "damaged", then open it.
# If macOS blocks this script, right-click it and choose Open.
set -u
opened=0
for app in "/Applications/Jal.app" "$HOME/Applications/Jal.app"; do
  if [ -d "$app" ]; then
    xattr -cr "$app"
    echo "Cleared quarantine on $app"
    if [ "$opened" -eq 0 ]; then
      open "$app"
      opened=1
    fi
  fi
done
if [ "$opened" -eq 0 ]; then
  echo "Jal.app was not found in /Applications or in your home Applications folder."
  echo "Drag Jal to Applications, then run this again."
  exit 1
fi
