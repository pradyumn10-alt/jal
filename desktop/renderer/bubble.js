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
  const MAX_W = 460;
  const OFFSET = 22;
  const SCROLL_FRACTION = 0.6;

  function featherStops() {
    return [
      { t: 0, a: 0.46 },
      { t: 0.42, a: 0.28 },
      { t: 0.72, a: 0.08 },
      { t: 1, a: 0 },
    ];
  }

  function visibleText(state) {
    const text = String(state && state.text || "");
    if (state && state.typing && /^listening$/i.test(text.trim())) return "";
    return text;
  }

  function shouldShow(state) {
    if (!state) return false;
    if (state.confirm || state.typing) return true;
    if (state.status && state.status !== "idle") return true;
    if (String(state.text || "").trim() || String(state.partial || "").trim()) return true;
    return false;
  }

  function spring(current, target, dt) {
    const frame = Math.max(1, dt || 16);
    const next = current + (target - current) * (1 - Math.exp(-frame / 90));
    return Math.abs(target - next) < 0.4 ? target : next;
  }

  function wrapText(text, maxWidth, measure) {
    const lines = [];
    String(text || "").split(/\n/).forEach(function (block) {
      const words = block.split(/\s+/).filter(Boolean);
      let line = "";
      words.forEach(function (word) {
        const pieces = [];
        if (measure(word) > maxWidth) {
          let buf = "";
          String(word).split("").forEach(function (ch) {
            const next = buf + ch;
            if (measure(next) > maxWidth && buf) {
              pieces.push(buf);
              buf = ch;
            } else {
              buf = next;
            }
          });
          if (buf) pieces.push(buf);
        } else {
          pieces.push(word);
        }
        pieces.forEach(function (piece) {
          const next = line ? line + " " + piece : piece;
          if (measure(next) > maxWidth && line) {
            lines.push(line);
            line = piece;
          } else {
            line = next;
          }
        });
      });
      if (line) lines.push(line);
    });
    if (!lines.length && text) lines.push(String(text).slice(0, 80));
    return lines;
  }

  function measureSize(lines, partial, screenH) {
    const count = Math.max(1, (lines || []).length + (partial ? 1 : 0));
    const width = Math.min(MAX_W, Math.max(160, (lines || []).reduce(function (wide, line) {
      return Math.max(wide, Math.min(MAX_W, 36 + String(line).length * 7.6));
    }, 160)));
    const full = 32 + count * 22;
    const cap = Math.max(120, Math.round((screenH || 900) * SCROLL_FRACTION));
    return { w: width, h: Math.min(full, cap), full: full, scroll: full > cap };
  }

  function layoutText(text, screenW, screenH) {
    const maxW = Math.min(MAX_W, Math.max(180, (screenW || 1280) - 64));
    const lines = wrapText(text, maxW - 40, function (line) { return String(line).length * 7.6; });
    return { lines: lines, size: measureSize(lines, "", screenH || 900) };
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
    SCROLL_FRACTION: SCROLL_FRACTION,
    featherStops: featherStops,
    visibleText: visibleText,
    shouldShow: shouldShow,
    spring: spring,
    wrapText: wrapText,
    measureSize: measureSize,
    layoutText: layoutText,
    placeBubble: placeBubble,
    hitsBubble: hitsBubble,
  };
});
