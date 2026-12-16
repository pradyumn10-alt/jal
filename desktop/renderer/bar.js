const statusEl = document.getElementById("status");
const heardEl = document.getElementById("heard");
const planEl = document.getElementById("plan");
const form = document.getElementById("form");
const goal = document.getElementById("goal");
const confirmBox = document.getElementById("confirm");
const confirmText = document.getElementById("confirm-text");
const provider = document.getElementById("provider");
const dry = document.getElementById("dry");
const guide = document.getElementById("guide");
const review = document.getElementById("review");
const pair = document.getElementById("pair");
let listening = false;
let recognition = null;

function render(state) {
  if (!state) return;
  provider.value = state.provider;
  dry.checked = Boolean(state.dryRun);
  guide.checked = state.mode === "guide";
  review.checked = Boolean(state.confirmAll);
  pair.textContent = "Pairing code " + state.pairingCode + "  ·  ws://127.0.0.1:" + state.port;
  if (state.dryRun) statusEl.textContent = "Dry run is on";
  else if (state.mode === "guide") statusEl.textContent = "Guide only";
  else statusEl.textContent = "Live";
}

function showStatus(outcome) {
  if (!outcome) return;
  const labels = {
    dry_run: "Dry run",
    guide: "Guide",
    done: "Done",
    needs_confirmation: "Needs confirmation",
    stopped: "Stopped",
    cancelled: "Cancelled",
    error: "Error",
  };
  statusEl.textContent = labels[outcome.status] || outcome.status;
  const plan = outcome.plan || {};
  if (plan.say) planEl.textContent = plan.say;
  if (plan.lines && plan.lines.length) planEl.textContent = plan.lines.join("  ·  ");
  const risky = plan.risk && plan.risk.risky && outcome.status === "needs_confirmation";
  confirmBox.hidden = !risky;
  if (risky) confirmText.textContent = plan.risk.summary || "Allow this action?";
}

async function submit(text) {
  const value = text.trim();
  if (!value) return;
  heardEl.textContent = value;
  planEl.textContent = "Planning…";
  confirmBox.hidden = true;
  const outcome = await window.jal.submit(value);
  showStatus(outcome);
  goal.value = "";
}

form.addEventListener("submit", function (event) {
  event.preventDefault();
  submit(goal.value);
});

document.getElementById("stop").addEventListener("click", function () { window.jal.stop(); });
document.getElementById("allow").addEventListener("click", function () { window.jal.confirm(true); confirmBox.hidden = true; });
document.getElementById("cancel").addEventListener("click", function () { window.jal.confirm(false); confirmBox.hidden = true; });

async function save() {
  await window.jal.updateSettings({
    provider: provider.value,
    dryRun: dry.checked,
    mode: guide.checked ? "guide" : "act",
    confirmAll: review.checked,
  });
}
provider.addEventListener("change", save);
dry.addEventListener("change", save);
guide.addEventListener("change", save);
review.addEventListener("change", save);

function speak(text) {
  if (!text || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1;
  window.speechSynthesis.speak(utterance);
}

window.jal.on("status", showStatus);
window.jal.on("say", speak);
window.jal.on("state", render);
window.jal.on("talk-toggle", function () { toggleTalk(); });

function browserListen() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) return false;
  if (!recognition) {
    recognition = new Speech();
    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.onresult = function (event) {
      let text = "";
      for (let i = 0; i < event.results.length; i += 1) text += event.results[i][0].transcript;
      heardEl.textContent = text;
      if (event.results[event.results.length - 1].isFinal) submit(text);
    };
    recognition.onend = function () { listening = false; document.getElementById("talk").textContent = "Talk"; };
    recognition.onerror = function () { listening = false; };
  }
  recognition.start();
  return true;
}

async function recordOnce() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks = [];
  recorder.ondataavailable = function (event) { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise(function (resolve) { recorder.onstop = resolve; });
  recorder.start();
  await new Promise(function (resolve) { setTimeout(resolve, 4000); });
  recorder.stop();
  await stopped;
  stream.getTracks().forEach(function (track) { track.stop(); });
  const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
  const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
  const text = await window.jal.transcribe(bytes, blob.type || "audio/webm");
  if (text) submit(text);
  else heardEl.textContent = "I didn't catch that. Type it instead.";
}

async function toggleTalk() {
  if (listening && recognition) {
    recognition.stop();
    listening = false;
    return;
  }
  listening = true;
  document.getElementById("talk").textContent = "Listening";
  heardEl.textContent = "Listening…";
  if (browserListen()) return;
  try {
    await recordOnce();
  } catch (err) {
    heardEl.textContent = err.message || "Microphone unavailable. Type instead.";
  } finally {
    listening = false;
    document.getElementById("talk").textContent = "Talk";
  }
}

document.getElementById("talk").addEventListener("click", toggleTalk);
window.jal.state().then(render);
