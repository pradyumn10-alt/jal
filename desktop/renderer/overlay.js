const canvas = document.getElementById("stage");
const marks = document.getElementById("marks");
const pointer = new JalPointerKit.JalPointer(canvas, { mode: "fly", scale: 0.7 });
const drawn = [];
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

function paintBubble(now) {
  if (!bubbleCanvas || !glow || !bubbleApi) return;
  const g = fit(glow);
  const ctx = fit(bubbleCanvas);
  const width = window.innerWidth;
  const height = window.innerHeight;
  g.clearRect(0, 0, width, height);
  ctx.clearRect(0, 0, width, height);
  const listening = bubbleState.status === "listening" || bubbleState.status === "speaking";
  if (listening) {
    const pulse = 0.25 + (level || 0) * 0.5 + Math.sin(now / 280) * 0.08;
    const edge = g.createLinearGradient(0, 0, 0, 28);
    edge.addColorStop(0, "rgba(0, 246, 255, " + pulse + ")");
    edge.addColorStop(1, "rgba(0, 246, 255, 0)");
    g.fillStyle = edge;
    g.fillRect(0, 0, width, 36);
    g.fillRect(0, height - 36, width, 36);
  }
  const lines = bubbleApi.wrapText(bubbleState.text || bubbleState.prompt || "", bubbleApi.MAX_W - 36, function (line) {
    return line.length * 7.4;
  });
  const target = bubbleApi.measureSize(lines, bubbleState.partial);
  size = {
    w: bubbleApi.spring(size.w, target.w, 16),
    h: bubbleApi.spring(size.h, target.h, 16),
  };
  if (!detached) place = bubbleApi.placeBubble(cursor, size, screenBox);
  const wobble = bubbleState.status === "thinking" ? 0.045 : 0.02 + (level || 0) * 0.04;
  const gradient = ctx.createRadialGradient(place.x + size.w * 0.35, place.y + size.h * 0.3, 8, place.x + size.w / 2, place.y + size.h / 2, size.w * 0.7);
  gradient.addColorStop(0, "rgba(214, 250, 255, 0.55)");
  gradient.addColorStop(0.45, "rgba(10, 40, 78, 0.72)");
  gradient.addColorStop(1, "rgba(4, 12, 28, 0.78)");
  blob(ctx, place.x, place.y, size.w, size.h, now / 700, wobble);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = bubbleState.status === "thinking" ? "rgba(255, 214, 120, 0.9)" : "rgba(180, 250, 255, 0.85)";
  ctx.stroke();
  ctx.fillStyle = "#f4fbff";
  ctx.font = "15px Segoe UI, sans-serif";
  lines.forEach(function (line, index) {
    ctx.globalAlpha = index === lines.length - 1 && bubbleState.partial ? 0.55 : 1;
    ctx.fillText(line, place.x + 18, place.y + 28 + index * 22);
  });
  if (bubbleState.partial) {
    ctx.globalAlpha = 0.45;
    ctx.fillText(bubbleState.partial, place.x + 18, place.y + 28 + lines.length * 22);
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
    allowBtn.style.top = (place.y + size.h - 36) + "px";
    denyBtn.style.left = (place.x + 96) + "px";
    denyBtn.style.top = (place.y + size.h - 36) + "px";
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
