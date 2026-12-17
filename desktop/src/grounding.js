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
  if (Array.isArray(action.points)) {
    next.points = action.points.map(function (pair) {
      return [Math.round((pair[0] / 1000) * width), Math.round((pair[1] / 1000) * height)];
    });
  }
  return next;
}

function groundPlan(actions, screen) {
  return (actions || []).map(function (action) { return groundAction(action, screen); });
}

function toOsPoint(px, py, platform, scaleFactor, origin) {
  const scale = platform === "win32" ? (scaleFactor || 1) : 1;
  const ox = origin && origin.x ? Number(origin.x) : 0;
  const oy = origin && origin.y ? Number(origin.y) : 0;
  if (platform === "win32") {
    return {
      x: Math.round((ox + px) * scale),
      y: Math.round((oy + py) * scale),
    };
  }
  return {
    x: Math.round(ox + px),
    y: Math.round(oy + py),
  };
}

function captureLayout(width, height) {
  const w = Math.max(1, Number(width) || 1);
  const h = Math.max(1, Number(height) || 1);
  const ratio = h / w;
  let thumbW = 1280;
  let thumbH = Math.max(1, Math.round(thumbW * ratio));
  if (thumbH > 1280) {
    thumbH = 1280;
    thumbW = Math.max(1, Math.round(thumbH / ratio));
  }
  return { width: w, height: h, thumbW: thumbW, thumbH: thumbH };
}

function physicalClick(normX, normY, screen) {
  const width = screen && screen.width ? screen.width : 1;
  const height = screen && screen.height ? screen.height : 1;
  const px = Math.round((normX / 1000) * width);
  const py = Math.round((normY / 1000) * height);
  return toOsPoint(px, py, screen && screen.platform || "win32", screen && screen.scaleFactor, {
    x: screen && screen.originX || 0,
    y: screen && screen.originY || 0,
  });
}

module.exports = {
  groundAction: groundAction,
  groundPlan: groundPlan,
  toOsPoint: toOsPoint,
  captureLayout: captureLayout,
  physicalClick: physicalClick,
};
