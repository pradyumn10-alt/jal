/**
 * Map 0–1000 model coordinates onto a screen, then into OS pixels.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function groundAction(action, screen) {
  const next = Object.assign({}, action);
  const width = screen && screen.width ? screen.width : 1;
  const height = screen && screen.height ? screen.height : 1;
  if (action.x != null) next.px = Math.round((action.x / 1000) * width);
  if (action.y != null) next.py = Math.round((action.y / 1000) * height);
  if (action.x2 != null) next.px2 = Math.round((action.x2 / 1000) * width);
  if (action.y2 != null) next.py2 = Math.round((action.y2 / 1000) * height);
  return next;
}

function groundPlan(actions, screen) {
  return (actions || []).map(function (action) { return groundAction(action, screen); });
}

function toOsPoint(px, py, platform, scaleFactor) {
  const scale = platform === "win32" ? (scaleFactor || 1) : 1;
  return {
    x: Math.round(px * scale),
    y: Math.round(py * scale),
  };
}

module.exports = {
  groundAction: groundAction,
  groundPlan: groundPlan,
  toOsPoint: toOsPoint,
};
