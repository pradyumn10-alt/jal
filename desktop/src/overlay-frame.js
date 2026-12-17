/**
 * Where the overlay window sits, and where the cursor is inside it.
 * The window manager can move a just-shown window, so the frame is
 * read back after setBounds and the cursor is measured from that.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function displayForPoint(point, displays) {
  const list = displays || [];
  const x = point && point.x || 0;
  const y = point && point.y || 0;
  for (let i = 0; i < list.length; i += 1) {
    const bounds = list[i].bounds || list[i];
    if (x >= bounds.x && y >= bounds.y && x < bounds.x + bounds.width && y < bounds.y + bounds.height) {
      return list[i];
    }
  }
  return list[0] || null;
}

function wantedFrame(display) {
  const area = (display && (display.workArea || display.bounds)) || { x: 0, y: 0, width: 1280, height: 800 };
  return {
    x: Math.round(area.x),
    y: Math.round(area.y),
    width: Math.max(1, Math.round(area.width)),
    height: Math.max(1, Math.round(area.height)),
  };
}

function sameFrame(current, wanted) {
  if (!current || !wanted) return false;
  return current.x === wanted.x && current.y === wanted.y && current.width === wanted.width && current.height === wanted.height;
}

function localCursor(cursor, frame) {
  const box = frame || { x: 0, y: 0 };
  return {
    x: Math.round((cursor && cursor.x || 0) - box.x),
    y: Math.round((cursor && cursor.y || 0) - box.y),
  };
}

module.exports = {
  displayForPoint: displayForPoint,
  wantedFrame: wantedFrame,
  sameFrame: sameFrame,
  localCursor: localCursor,
};
