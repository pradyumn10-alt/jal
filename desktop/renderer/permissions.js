function paint(permissions) {
  if (!permissions) return;
  document.getElementById("screen").textContent = "Screen Recording: " + permissions.screen;
  document.getElementById("mic").textContent = "Microphone: " + permissions.microphone;
  document.getElementById("access").textContent = permissions.accessibility ? "Accessibility: allowed" : "Accessibility: not allowed yet";
}

document.getElementById("open-screen").addEventListener("click", function () { window.jal.openPrivacy("screen"); });
document.getElementById("open-access").addEventListener("click", async function () {
  const result = await window.jal.requestAccessibility();
  paint(result.permissions);
});
document.getElementById("open-mic").addEventListener("click", async function () {
  const result = await window.jal.requestMic();
  paint(result.permissions);
});

window.jal.state().then(function (state) { paint(state.permissions); });
