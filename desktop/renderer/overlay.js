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
    ctx.lineWidth = mark.shape === "line" ? 4 : 3;
    const x = Math.min(mark.x, mark.x2);
    const y = Math.min(mark.y, mark.y2);
    const w = Math.abs(mark.x2 - mark.x);
    const h = Math.abs(mark.y2 - mark.y);
    if (mark.shape === "line") {
      ctx.beginPath();
      ctx.moveTo(mark.x, mark.y);
      ctx.lineTo(mark.x2, mark.y2);
      ctx.stroke();
    } else {
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }
    if (mark.label) {
      ctx.font = "14px sans-serif";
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
    drawn.push(message);
    if (drawn.length > 8) drawn.shift();
    paintMarks();
    return;
  }
  pointer.hide(false);
  pointer.flyTo(message.x, message.y, { click: Boolean(message.click), label: message.label || "" });
});
