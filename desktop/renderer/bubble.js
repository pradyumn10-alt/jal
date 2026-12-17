/**
 * Cursor-anchored water bubble. Layout math is shared with tests.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.JalBubble = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MAX_W = 420;
  const OFFSET = 22;

  function spring(current, target, dt) {
    const frame = Math.max(1, dt || 16);
    const next = current + (target - current) * (1 - Math.exp(-frame / 90));
    return Math.abs(target - next) < 0.4 ? target : next;
  }

  function wrapText(text, maxWidth, measure) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let line = "";
    words.forEach(function (word) {
      const next = line ? line + " " + word : word;
      if (measure(next) > maxWidth && line) {
        lines.push(line);
        line = word;
      } else {
        line = next;
      }
    });
    if (line) lines.push(line);
    return lines.slice(0, 8);
  }

  function measureSize(lines, partial) {
    const count = Math.max(1, lines.length + (partial ? 1 : 0));
    const width = Math.min(MAX_W, Math.max(148, lines.reduce(function (wide, line) {
      return Math.max(wide, Math.min(MAX_W, 18 + line.length * 8));
    }, 148)));
    const height = 36 + count * 22;
    return { w: width, h: height };
  }

  function placeBubble(cursor, size, screen) {
    const margin = 12;
    const sw = screen && screen.w || 1280;
    const sh = screen && screen.h || 800;
    let x = cursor.x + OFFSET;
    let y = cursor.y + OFFSET;
    let flipX = false;
    let flipY = false;
    if (x + size.w > sw - margin) {
      x = cursor.x - size.w - OFFSET;
      flipX = true;
    }
    if (y + size.h > sh - margin) {
      y = cursor.y - size.h - OFFSET;
      flipY = true;
    }
    x = Math.max(margin, Math.min(sw - size.w - margin, x));
    y = Math.max(margin, Math.min(sh - size.h - margin, y));
    return { x: x, y: y, flipX: flipX, flipY: flipY };
  }

  function hitsBubble(px, py, box) {
    if (!box) return false;
    return px >= box.x && py >= box.y && px <= box.x + box.w && py <= box.y + box.h;
  }

  return {
    MAX_W: MAX_W,
    OFFSET: OFFSET,
    spring: spring,
    wrapText: wrapText,
    measureSize: measureSize,
    placeBubble: placeBubble,
    hitsBubble: hitsBubble,
  };
});
