/**
 * Deterministic 48 second explainer. The same function renders the MP4 and the
 * on-page fallback. Coordinates are designed at 1920×1080 and scaled.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.JalStory = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DURATION = 48;

  function clamp(n, a, b) { return Math.max(a, Math.min(b, n)); }
  function ease(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  const CUES = [
    { at: 0, text: "Jal, by Shunya Bots. Talk, and it can use the computer." },
    { at: 5, text: "You speak." },
    { at: 9, text: "Jal listens, on this computer or with your own free key." },
    { at: 14, text: "Jal sees the screen you share, or the desktop it is allowed to view." },
    { at: 19, text: "A model plans the next steps." },
    { at: 24, text: "The water pointer moves, clicks, and types." },
    { at: 33, text: "Jal asks before sending, deleting, paying, or typing a password." },
    { at: 38, text: "Jal talks back." },
    { at: 42, text: "Windows and macOS. Offline with Ollama, or your own Gemini or Groq key." },
  ];

  function caption(time) {
    let text = CUES[0].text;
    for (let i = 0; i < CUES.length; i += 1) if (time >= CUES[i].at) text = CUES[i].text;
    return text;
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function grid(ctx, w, h) {
    ctx.fillStyle = "#050914";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(88, 166, 255, 0.08)";
    ctx.lineWidth = 1;
    const step = Math.max(28, w / 34);
    for (let x = 0; x <= w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  function desktop(ctx, s, time) {
    const x = 250 * s;
    const y = 130 * s;
    const w = 1040 * s;
    const h = 640 * s;
    ctx.save();
    ctx.fillStyle = "rgba(8, 18, 42, 0.88)";
    ctx.strokeStyle = "rgba(0, 246, 255, 0.35)";
    ctx.lineWidth = 1.5 * s;
    roundRect(ctx, x, y, w, h, 28 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#00F6FF";
    ctx.beginPath();
    ctx.arc(x + 28 * s, y + 28 * s, 6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#58A6FF";
    ctx.font = "700 " + (28 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("notes", x + 48 * s, y + 36 * s);
    ctx.fillStyle = "#9eb4c9";
    ctx.font = "600 " + (22 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("Sunday ideas", x + 48 * s, y + 120 * s);
    const typed = time > 29 ? "meet at the lake" : "";
    ctx.fillStyle = "rgba(5, 9, 20, 0.8)";
    ctx.strokeStyle = "rgba(0, 194, 255, 0.4)";
    roundRect(ctx, x + 48 * s, y + 150 * s, 620 * s, 64 * s, 14 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 " + (24 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText(typed, x + 66 * s, y + 192 * s);
    const buttonX = x + 760 * s;
    const buttonY = y + 150 * s;
    const glow = time > 24 && time < 33 ? 0.45 : 0.15;
    ctx.fillStyle = "rgba(0, 246, 255, " + glow + ")";
    roundRect(ctx, buttonX, buttonY, 180 * s, 64 * s, 18 * s);
    ctx.fill();
    ctx.strokeStyle = "#00F6FF";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText("Save", buttonX + 52 * s, buttonY + 42 * s);
    ctx.restore();
    return {
      save: { x: buttonX + 16 * s, y: buttonY + 8 * s },
      field: { x: x + 70 * s, y: y + 168 * s },
    };
  }

  function card(ctx, s, title, body, x, y) {
    ctx.save();
    ctx.fillStyle = "rgba(8, 20, 52, 0.82)";
    ctx.strokeStyle = "rgba(0, 246, 255, 0.45)";
    ctx.lineWidth = 1.5 * s;
    roundRect(ctx, x, y, 460 * s, 150 * s, 22 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 " + (26 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText(title, x + 24 * s, y + 48 * s);
    ctx.fillStyle = "#9eb4c9";
    ctx.font = "600 " + (20 * s) + "px Nunito, Segoe UI, sans-serif";
    wrap(ctx, body, x + 24 * s, y + 86 * s, 410 * s, 28 * s);
    ctx.restore();
  }

  function wrap(ctx, text, x, y, width, line) {
    const words = text.split(" ");
    let row = "";
    let yy = y;
    words.forEach(function (word) {
      const next = row ? row + " " + word : word;
      if (ctx.measureText(next).width > width) {
        ctx.fillText(row, x, yy);
        row = word;
        yy += line;
      } else row = next;
    });
    if (row) ctx.fillText(row, x, yy);
  }

  function confirm(ctx, s) {
    const x = 1180 * s;
    const y = 250 * s;
    ctx.save();
    ctx.fillStyle = "rgba(8, 18, 40, 0.92)";
    ctx.strokeStyle = "rgba(255, 176, 32, 0.85)";
    ctx.lineWidth = 1.5 * s;
    roundRect(ctx, x, y, 520 * s, 220 * s, 24 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 " + (28 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("Send this note?", x + 28 * s, y + 64 * s);
    ctx.fillStyle = "#9eb4c9";
    ctx.font = "600 " + (20 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("Jal waits. Nothing is sent until you allow it.", x + 28 * s, y + 104 * s);
    ctx.fillStyle = "#00F6FF";
    roundRect(ctx, x + 28 * s, y + 140 * s, 160 * s, 46 * s, 23 * s);
    ctx.fill();
    ctx.fillStyle = "#050914";
    ctx.font = "800 " + (18 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("Allow once", x + 52 * s, y + 170 * s);
    ctx.restore();
  }

  function pointerAt(time, targets, s) {
    const home = { x: 640 * s, y: 860 * s };
    const save = targets.save;
    const field = targets.field;
    if (time < 24) return { x: home.x, y: home.y, stretch: 1, state: "idle", click: 0 };
    if (time < 27) {
      const t = ease((time - 24) / 3);
      const dx = save.x - home.x;
      const dy = save.y - home.y;
      const speed = Math.hypot(dx, dy) / 3000;
      return { x: lerp(home.x, save.x, t), y: lerp(home.y, save.y, t), stretch: 1 + Math.min(0.4, speed * 8), state: "velocity", click: 0, angle: Math.atan2(dy, dx) + Math.PI };
    }
    if (time < 29) return { x: save.x, y: save.y, stretch: 1, state: "click", click: (time - 27) * 1000, angle: Math.PI / 4 };
    if (time < 33) {
      const t = ease((time - 29) / 2);
      return { x: lerp(save.x, field.x, t), y: lerp(save.y, field.y, t), stretch: 1.2, state: "move", click: 0 };
    }
    return { x: field.x + 40 * s, y: field.y + 80 * s, stretch: 1, state: time < 38 ? "hover" : "idle", click: 0 };
  }

  function render(ctx, time) {
    const kit = (typeof JalPointerKit !== "undefined") ? JalPointerKit : null;
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;
    const s = w / 1920;
    const t = clamp(time, 0, DURATION);
    grid(ctx, w, h);
    if (kit) {
      kit.drawJalCursor(ctx, { x: 78 * s, y: 36 * s, angle: Math.PI / 2, stretch: 1, scale: 0.7 * s });
    }
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 " + (54 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("jal", 118 * s, 78 * s);
    ctx.fillStyle = "#58A6FF";
    ctx.font = "700 " + (18 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText("BY SHUNYA BOTS", 96 * s, 112 * s);

    const targets = desktop(ctx, s, t);
    if (t >= 19 && t < 24) {
      card(ctx, s, "Plan", "1  Point at Save.  2  Click.  3  Type the note.", 1320 * s, 180 * s);
    }
    if (t >= 33 && t < 42) confirm(ctx, s);
    if (t >= 42) {
      card(ctx, s, "Windows and macOS", "Your key stays on your machine. Ollama and LM Studio can run offline.", 1320 * s, 720 * s);
    }
    if (t < 5) {
      ctx.fillStyle = "#ffffff";
      ctx.font = "800 " + (64 * s) + "px Nunito, Segoe UI, sans-serif";
      ctx.fillText("Talk to your computer.", 250 * s, 860 * s);
    }

    const pointer = pointerAt(t, targets, s);
    if (kit) {
      const ripples = pointer.state === "click" ? [{ age: Math.min(179, pointer.click) }, { age: Math.min(179, pointer.click - 60) }].filter(function (r) { return r.age >= 0; }) : [];
      const trail = pointer.state === "velocity" || pointer.state === "move" ? [
        { x: pointer.x - 24 * s, y: pointer.y + 18 * s, angle: pointer.angle || Math.PI / 4 },
        { x: pointer.x - 46 * s, y: pointer.y + 34 * s, angle: pointer.angle || Math.PI / 4 },
      ] : [];
      kit.drawJalCursor(ctx, {
        x: pointer.x,
        y: pointer.y,
        angle: pointer.angle == null ? Math.PI / 4 : pointer.angle,
        stretch: pointer.stretch,
        scale: 0.85 * s,
        hoverAmount: pointer.state === "hover" ? 1 : 0,
        ripples: ripples,
        trail: trail,
        spray: pointer.state === "velocity" ? [
          { x: pointer.x + 30 * s, y: pointer.y + 20 * s, r: 2.4 * s },
          { x: pointer.x + 48 * s, y: pointer.y + 8 * s, r: 1.8 * s },
          { x: pointer.x + 40 * s, y: pointer.y + 36 * s, r: 2 * s },
        ] : [],
        label: pointer.state === "click" ? "Save" : "",
      });
    }

    ctx.fillStyle = "rgba(5, 9, 20, 0.82)";
    ctx.strokeStyle = "rgba(0, 246, 255, 0.4)";
    roundRect(ctx, 180 * s, 960 * s, 1560 * s, 78 * s, 18 * s);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 " + (26 * s) + "px Nunito, Segoe UI, sans-serif";
    ctx.fillText(caption(t), 210 * s, 1008 * s);
  }

  return { DURATION: DURATION, CUES: CUES, caption: caption, render: render };
});
