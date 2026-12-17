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
  const draft = ask && bubbleState.typing ? ask.value : "";
  const spoken = bubbleApi.visibleText(bubbleState) || (bubbleState.typing ? "" : (bubbleState.prompt || ""));
  const body = [spoken, bubbleState.partial || "", draft].filter(Boolean).join("\n");
  const laid = bubbleApi.layoutText(body, screenBox.w || width, screenBox.h || height);
  const lines = bubbleState.typing ? bubbleApi.layoutText(spoken, screenBox.w || width, screenBox.h || height).lines : laid.lines;
  const target = laid.size;
  if (bubbleState.typing) target.h = Math.max(target.h, 72 + (ask ? ask.offsetHeight : 28));
  size = {
    w: bubbleApi.spring(size.w, target.w, 16),
    h: bubbleApi.spring(size.h, target.h, 16),
  };
  const next = bubbleApi.placeBubble(cursor, size, screenBox);
  if (!detached) {
    if (!place.ready) {
      place = next;
      place.ready = true;
    } else {
      place.x = bubbleApi.spring(place.x, next.x, 16);
      place.y = bubbleApi.spring(place.y, next.y, 16);
      place.flipX = next.flipX;
      place.flipY = next.flipY;
    }
  }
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
  gradient.addColorStop(0, "rgba(196, 176, 255, 0.5)");
  gradient.addColorStop(0.28, "rgba(150, 214, 255, 0.34)");
  gradient.addColorStop(0.62, "rgba(186, 230, 245, 0.1)");
  gradient.addColorStop(1, "rgba(186, 230, 245, 0)");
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
    ctx.globalAlpha = 0.96;
    ctx.fillText(line, textX, startY + index * 22);
  });
  if (bubbleState.partial && !bubbleState.typing) {
    ctx.globalAlpha = 0.45;
    ctx.fillText(bubbleState.partial, textX, startY + lines.length * 22);
  }
  if (bubbleState.status === "listening" && !bubbleState.typing) {
    const ring = 7 + (Math.sin(now / 280) + 1) * 3;
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = "rgba(190, 220, 255, 0.7)";
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(textX + (fromRight ? -14 : 8), startY - 8, ring, 0, Math.PI * 2);
    ctx.stroke();
  }
  if ((bubbleState.status === "acting" || bubbleState.status === "thinking") && /^working/i.test(String(bubbleState.text || ""))) {
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = "rgba(186, 176, 255, 0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(textX + (fromRight ? -16 : 10), startY - 6, 7, now / 180, now / 180 + 1.4);
    ctx.stroke();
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
      const fieldTop = lines.length ? place.y + 18 + lines.length * 22 : place.y + 16;
      ask.style.left = (place.x + 16) + "px";
      ask.style.top = fieldTop + "px";
      ask.style.width = Math.max(120, size.w - 32) + "px";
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
function growAsk() {
  if (!askInput) return;
  askInput.style.height = "0px";
  askInput.style.height = Math.min(askInput.scrollHeight, Math.round(window.innerHeight * 0.4)) + "px";
}
if (askInput) {
  askInput.addEventListener("input", growAsk);
  askInput.addEventListener("keydown", function (event) {
    if (event.key === "Escape") return;
    if (event.key !== "Enter" || event.shiftKey) return;
    event.preventDefault();
    const value = askInput.value.trim();
    askInput.value = "";
    growAsk();
    if (value && window.jal && window.jal.submit) window.jal.submit(value);
  });
}
function focusAsk() {
  if (!askInput || askInput.hidden) return;
  askInput.focus();
  const end = askInput.value.length;
  askInput.setSelectionRange(end, end);
}
window.jal.on("focus-ask", function () {
  if (askInput) askInput.hidden = false;
  focusAsk();
  setTimeout(focusAsk, 40);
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
