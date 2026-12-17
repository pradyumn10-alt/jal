const canvas = document.getElementById("stage");
const marks = document.getElementById("marks");
const pointer = new JalPointerKit.JalPointer(canvas, { mode: "fly", scale: 0.7 });
const drawn = [];
pointer.hide(true);
pointer.start();

function paintMarks() {
  if (!marks) return;
  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  marks.width = Math.round(width * dpr);
  marks.height = Math.round(height * dpr);
  const ctx = marks.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  drawn.forEach(function (mark) {
    ctx.strokeStyle = "rgba(125, 211, 252, 0.95)";
    ctx.fillStyle = "rgba(125, 211, 252, 0.18)";
    ctx.lineWidth = mark.shape === "line" || mark.shape === "arrow" ? 4 : 3;
    ctx.font = "14px sans-serif";
    if (mark.shape === "path" && mark.points && mark.points.length) {
      ctx.beginPath();
      mark.points.forEach(function (point, index) {
        if (index === 0) ctx.moveTo(point[0], point[1]);
        else ctx.lineTo(point[0], point[1]);
      });
      ctx.stroke();
      return;
    }
    if (mark.shape === "label") {
      const text = mark.label || "";
      const box = ctx.measureText(text).width + 12;
      ctx.fillStyle = "rgba(8, 20, 32, 0.82)";
      ctx.fillRect(mark.x, mark.y - 18, box, 22);
      ctx.fillStyle = "rgba(224, 242, 254, 0.95)";
      ctx.fillText(text, mark.x + 6, mark.y);
      return;
    }
    const x2 = mark.x2 == null ? mark.x : mark.x2;
    const y2 = mark.y2 == null ? mark.y : mark.y2;
    if (mark.shape === "line") {
      ctx.beginPath();
      ctx.moveTo(mark.x, mark.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    } else if (mark.shape === "arrow") {
      ctx.beginPath();
      ctx.moveTo(mark.x, mark.y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      const angle = Math.atan2(y2 - mark.y, x2 - mark.x);
      const head = 14;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(angle - 0.45), y2 - head * Math.sin(angle - 0.45));
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(angle + 0.45), y2 - head * Math.sin(angle + 0.45));
      ctx.stroke();
    } else if (mark.shape === "ellipse") {
      const rx = Math.max(Math.abs(x2 - mark.x) / 2, 1);
      const ry = Math.max(Math.abs(y2 - mark.y) / 2, 1);
      ctx.beginPath();
      ctx.ellipse((mark.x + x2) / 2, (mark.y + y2) / 2, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      const x = Math.min(mark.x, x2);
      const y = Math.min(mark.y, y2);
      ctx.fillRect(x, y, Math.abs(x2 - mark.x), Math.abs(y2 - mark.y));
      ctx.strokeRect(x, y, Math.abs(x2 - mark.x), Math.abs(y2 - mark.y));
    }
    if (mark.label) {
      const x = Math.min(mark.x, x2);
      const y = Math.min(mark.y, y2);
      ctx.fillStyle = "rgba(224, 242, 254, 0.95)";
      ctx.fillText(mark.label, x + 6, y + 18);
    }
  });
}

window.addEventListener("resize", paintMarks);

window.jal.on("pointer", function (message) {
  if (!message || message.type === "hide") {
    drawn.length = 0;
    paintMarks();
    pointer.hide(true);
    pointer.label = "";
    return;
  }
  if (message.type === "mark") {
    message.born = performance.now();
    drawn.push(message);
    if (drawn.length > 8) drawn.shift();
    paintMarks();
    return;
  }
  pointer.hide(false);
  pointer.flyTo(message.x, message.y, { click: Boolean(message.click), label: message.label || "" });
});

const glow = document.getElementById("glow");
const bubbleCanvas = document.getElementById("bubble");
const allowBtn = document.getElementById("allow");
const denyBtn = document.getElementById("deny");
const bubbleApi = window.JalBubble;
let cursor = { x: 80, y: 80 };
let screenBox = { w: window.innerWidth, h: window.innerHeight };
let bubbleState = { status: "idle", text: "", partial: "", prompt: "Say Hey Jal", confirm: false };
let size = { w: 160, h: 64 };
let place = { x: 100, y: 100 };
let detached = false;
let drag = null;
let level = 0;

function fit(canvas) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(window.innerWidth * dpr);
  canvas.height = Math.round(window.innerHeight * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function blob(ctx, x, y, w, h, time, wobble) {
  const steps = 40;
  ctx.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const rx = (w / 2) * (1 + wobble * Math.sin(angle * 3 + time));
    const ry = (h / 2) * (1 + wobble * Math.cos(angle * 2 - time * 0.8));
    const px = x + w / 2 + Math.cos(angle) * rx;
    const py = y + h / 2 + Math.sin(angle) * ry;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function edgeGlow(g, width, height, alpha) {
  const depth = 88;
  const edge = "rgba(0, 246, 255, " + alpha + ")";
  const none = "rgba(0, 246, 255, 0)";
  function fade(x, y, w, h, x0, y0, x1, y1) {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, edge);
    grad.addColorStop(1, none);
    g.fillStyle = grad;
    g.fillRect(x, y, w, h);
  }
  fade(0, 0, width, depth, 0, 0, 0, depth);
  fade(0, height - depth, width, depth, 0, height, 0, height - depth);
  fade(0, 0, depth, height, 0, 0, depth, 0);
  fade(width - depth, 0, depth, height, width, 0, width - depth, 0);
}

function paintBubble(now) {
  if (!bubbleCanvas || !glow || !bubbleApi) return;
  const g = fit(glow);
  const ctx = fit(bubbleCanvas);
  const width = window.innerWidth;
  const height = window.innerHeight;
  g.clearRect(0, 0, width, height);
  ctx.clearRect(0, 0, width, height);
  const ask = document.getElementById("ask");
  if (!bubbleApi.shouldShow(bubbleState)) {
    if (ask) ask.hidden = true;
    if (allowBtn) allowBtn.hidden = true;
    if (denyBtn) denyBtn.hidden = true;
    pointer.hide(true);
    requestAnimationFrame(paintBubble);
    return;
  }
  const active = bubbleState.status === "listening" || bubbleState.status === "speaking" || bubbleState.status === "acting";
  if (active) {
    const pulse = 0.12 + (level || 0) * 0.35 + Math.sin(now / 320) * 0.04;
    edgeGlow(g, width, height, Math.max(0, Math.min(0.45, pulse)));
  }
  if (bubbleState.status === "listening" || bubbleState.status === "speaking") {
    const orb = g.createRadialGradient(cursor.x, cursor.y, 2, cursor.x, cursor.y, 22 + (level || 0) * 18);
    orb.addColorStop(0, "rgba(214, 250, 255, 0.55)");
    orb.addColorStop(0.45, "rgba(0, 194, 255, 0.18)");
    orb.addColorStop(1, "rgba(0, 194, 255, 0)");
    g.fillStyle = orb;
    g.beginPath();
    g.arc(cursor.x, cursor.y, 36, 0, Math.PI * 2);
    g.fill();
  }
  const spoken = bubbleState.text || bubbleState.prompt || "";
  const laid = bubbleApi.layoutText(spoken, screenBox.w, screenBox.h);
  const lines = laid.lines;
  const target = bubbleApi.measureSize(lines, bubbleState.partial, screenBox.h);
  size = {
    w: bubbleApi.spring(size.w, target.w, 16),
    h: bubbleApi.spring(size.h, target.h, 16),
  };
  if (!detached) place = bubbleApi.placeBubble(cursor, size, screenBox);
  ctx.save();
  blob(ctx, place.x, place.y, size.w, size.h, now / 900, 0.012);
  ctx.clip();
  const gradient = ctx.createRadialGradient(
    place.x + size.w * 0.38,
    place.y + size.h * 0.32,
    6,
    place.x + size.w / 2,
    place.y + size.h / 2,
    Math.max(size.w, size.h) * 0.72
  );
  bubbleApi.featherStops().forEach(function (stop) {
    gradient.addColorStop(stop.t, "rgba(210, 244, 255, " + stop.a + ")");
  });
  ctx.fillStyle = gradient;
  ctx.fillRect(place.x - 8, place.y - 8, size.w + 16, size.h + 16);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(place.x + 8, place.y + 8, Math.max(1, size.w - 16), Math.max(1, size.h - 16));
  ctx.clip();
  ctx.fillStyle = "#f4fbff";
  ctx.font = "15px Segoe UI, sans-serif";
  const fromRight = Boolean(place.flipX);
  const fromBottom = Boolean(place.flipY);
  ctx.textAlign = fromRight ? "right" : "left";
  const textX = fromRight ? place.x + size.w - 18 : place.x + 18;
  const startY = fromBottom ? place.y + size.h - 18 - Math.max(0, lines.length - 1) * 22 : place.y + 28;
  lines.forEach(function (line, index) {
    ctx.globalAlpha = index === lines.length - 1 && bubbleState.partial ? 0.55 : 0.96;
    ctx.fillText(line, textX, startY + index * 22);
  });
  if (bubbleState.partial) {
    ctx.globalAlpha = 0.45;
    ctx.fillText(bubbleState.partial, textX, startY + lines.length * 22);
  }
  ctx.restore();
  if (target.scroll) {
    const fade = ctx.createLinearGradient(0, place.y + size.h - 36, 0, place.y + size.h);
    fade.addColorStop(0, "rgba(8, 20, 32, 0)");
    fade.addColorStop(1, "rgba(8, 20, 32, 0.2)");
    ctx.fillStyle = fade;
    ctx.fillRect(place.x, place.y + size.h - 36, size.w, 36);
  }
  ctx.globalAlpha = 1;
  if (window.jal && window.jal.bubbleBox) {
    window.jal.bubbleBox({ x: place.x, y: place.y, w: size.w, h: size.h });
  }
  const showConfirm = Boolean(bubbleState.confirm);
  allowBtn.hidden = !showConfirm;
  denyBtn.hidden = !showConfirm;
  if (showConfirm) {
    allowBtn.style.left = (place.x + 16) + "px";
    allowBtn.style.top = (place.y + size.h - 40) + "px";
    denyBtn.style.left = (place.x + 96) + "px";
    denyBtn.style.top = (place.y + size.h - 40) + "px";
  }
  if (ask) {
    ask.hidden = !bubbleState.typing;
    if (bubbleState.typing) {
      ask.style.left = (place.x + 16) + "px";
      ask.style.top = (place.y + size.h - 36) + "px";
      ask.style.width = Math.max(80, size.w - 32) + "px";
      if (!ask.dataset.armed) {
        ask.dataset.armed = "1";
        ask.focus();
      }
    } else {
      delete ask.dataset.armed;
    }
  }
  requestAnimationFrame(paintBubble);
}

window.jal.on("cursor", function (message) {
  if (!message) return;
  cursor = { x: message.x, y: message.y };
  screenBox = { w: message.screenW || window.innerWidth, h: message.screenH || window.innerHeight };
  if (message.level) level = message.level;
});

window.jal.on("bubble", function (message) {
  bubbleState = message || bubbleState;
});

const askInput = document.getElementById("ask");
if (askInput) {
  askInput.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    const value = askInput.value.trim();
    askInput.value = "";
    if (value && window.jal && window.jal.submit) window.jal.submit(value);
  });
}
allowBtn.addEventListener("click", function () { window.jal.confirm(true); });
denyBtn.addEventListener("click", function () { window.jal.confirm(false); });
bubbleCanvas.addEventListener("pointerdown", function (event) {
  if (!bubbleApi.hitsBubble(event.clientX, event.clientY, { x: place.x, y: place.y, w: size.w, h: size.h })) return;
  detached = true;
  drag = { dx: event.clientX - place.x, dy: event.clientY - place.y };
});
window.addEventListener("pointermove", function (event) {
  if (!drag) return;
  place = { x: event.clientX - drag.dx, y: event.clientY - drag.dy };
});
window.addEventListener("pointerup", function () { drag = null; });
requestAnimationFrame(paintBubble);
