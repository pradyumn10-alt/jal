/**
 * Point and chat. "this", "that", and "here" mean the spot under the pointer.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function normPoint(cursor, display) {
  if (!cursor || !display || !display.width || !display.height) return null;
  const originX = display.originX || 0;
  const originY = display.originY || 0;
  const x = Math.round(((cursor.x - originX) / display.width) * 1000);
  const y = Math.round(((cursor.y - originY) / display.height) * 1000);
  return {
    x: Math.max(0, Math.min(1000, x)),
    y: Math.max(0, Math.min(1000, y)),
  };
}

function resolvePointing(text, here, there) {
  const phrase = String(text || "");
  const two = /\bfrom here\b/i.test(phrase) && /\bto there\b/i.test(phrase);
  const deictic = /\b(this|that|here|there)\b/i.test(phrase);
  if (!deictic || !here) return { used: false };
  const point = { x: here.x, y: here.y };
  if (two && there) {
    point.x2 = there.x;
    point.y2 = there.y;
  }
  return { used: true, point: point, two: Boolean(two && there) };
}

function cropRect(point, width, height, box) {
  const w = Math.max(1, width || 1);
  const h = Math.max(1, height || 1);
  const size = Math.min(box || 280, w, h);
  const tall = Math.min(Math.round(size * 0.7), h);
  const wide = Math.min(size, w);
  let x = Math.round(((point.x || 0) / 1000) * w - wide / 2);
  let y = Math.round(((point.y || 0) / 1000) * h - tall / 2);
  x = Math.max(0, Math.min(w - wide, x));
  y = Math.max(0, Math.min(h - tall, y));
  return { x: x, y: y, width: wide, height: tall };
}

function rememberStill(previous, point, now, movedPx) {
  const still = !previous || (now - previous.at >= 350 && (movedPx == null || movedPx < 8));
  if (!still) return { here: previous && previous.here, there: previous && previous.there, at: now, fresh: false };
  const here = point;
  const there = previous && previous.here && (previous.here.x !== point.x || previous.here.y !== point.y) ? previous.here : (previous && previous.there);
  return { here: here, there: there, at: now, fresh: true };
}

module.exports = {
  normPoint: normPoint,
  resolvePointing: resolvePointing,
  cropRect: cropRect,
  rememberStill: rememberStill,
};
