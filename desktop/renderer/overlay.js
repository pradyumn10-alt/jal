const canvas = document.getElementById("stage");
const pointer = new JalPointerKit.JalPointer(canvas, { mode: "fly", scale: 0.7 });
pointer.start();

window.jal.on("pointer", function (message) {
  if (!message || message.type === "hide") {
    pointer.hide(true);
    pointer.label = "";
    return;
  }
  pointer.hide(false);
  pointer.flyTo(message.x, message.y, { click: Boolean(message.click), label: message.label || "" });
});
