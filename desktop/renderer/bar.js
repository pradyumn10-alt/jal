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
const HINT = "Hold Talk to speak. Ctrl+` starts; press it again to send. Dry run plans only until you turn it off.";
let phase = "idle";
let session = 0;
let holding = false;
let recorder = null;
let streamRef = null;
let stopWait = null;
let chunks = [];
let capTimer = null;
let localHear = false;
let pcmEar = null;
let pcmCtx = null;
let pcmSource = null;
let pcmProc = null;
let pcmSink = null;
let lastUttered = "";
let sendingAudio = false;
let pendingClip = null;

function render(state) {
  if (!state) return;
  provider.value = state.provider;
  dry.checked = Boolean(state.dryRun);
  guide.checked = state.mode === "guide";
  review.checked = Boolean(state.confirmAll);
  pair.textContent = "Pairing code " + state.pairingCode + "  ·  ws://127.0.0.1:" + state.port;
  localHear = Boolean(state.hardware && state.hardware.hear);
  const localNote = state.hardware && state.hardware.plan ? " Local model " + state.hardware.plan + "." : "";
  if (state.dryRun) statusEl.textContent = "Dry run is on. Jal will not click." + localNote;
  else if (state.mode === "guide") statusEl.textContent = "Guide only." + localNote;
  else statusEl.textContent = "Live. Jal will click and type." + localNote;
  if (phase === "idle" && localHear && heardEl.textContent === HINT) {
    heardEl.textContent = HINT + " Jal can act on a phrase before you finish, and a new phrase interrupts.";
  }
}

function showStatus(outcome) {
  if (!outcome) return;
  const labels = {
    dry_run: "Dry run",
    guide: "Guide",
    acting: "Working",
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
  if (plan.note) planEl.textContent = (planEl.textContent ? planEl.textContent + " " : "") + plan.note;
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

window.jal.on("status", showStatus);
window.jal.on("say", function (text) {
  if (text) planEl.textContent = text;
});
window.jal.on("state", render);

function visibleError(err) {
  const raw = (err && err.message) || "Transcription failed. Type it instead.";
  return raw.replace(/^Error invoking remote method '[^']+': /, "") || "Transcription failed. Type it instead.";
}

function micMessage(err) {
  const name = err && err.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Microphone blocked. Allow Jal to use the microphone, or type instead.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No microphone found. Plug one in, or type instead.";
  }
  return (err && err.message) || "Microphone unavailable. Type instead.";
}

function setTalking(on) {
  const button = document.getElementById("talk");
  button.textContent = on ? "Listening" : "Talk";
  button.setAttribute("aria-pressed", on ? "true" : "false");
}

function clearCap() {
  if (capTimer) clearTimeout(capTimer);
  capTimer = null;
}

function stopPcm() {
  if (pcmProc) {
    try { pcmProc.onaudioprocess = null; } catch (err) { /* already disconnected */ }
    try { pcmProc.disconnect(); } catch (err) { /* already disconnected */ }
  }
  if (pcmSource) {
    try { pcmSource.disconnect(); } catch (err) { /* already disconnected */ }
  }
  if (pcmSink) {
    try { pcmSink.disconnect(); } catch (err) { /* already disconnected */ }
  }
  if (pcmCtx) {
    try { pcmCtx.close(); } catch (err) { /* already closed */ }
  }
  pcmProc = null;
  pcmSource = null;
  pcmSink = null;
  pcmCtx = null;
  pcmEar = null;
}

function startPcm(stream, id) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !window.JalLive) throw new Error("no pcm");
  try {
    pcmCtx = new AudioCtx({ sampleRate: 16000 });
  } catch (err) {
    pcmCtx = new AudioCtx();
  }
  const rate = pcmCtx.sampleRate || 16000;
  pcmEar = window.JalLive.createPhraseEar({ sampleRate: rate });
  pcmSource = pcmCtx.createMediaStreamSource(stream);
  pcmProc = pcmCtx.createScriptProcessor(4096, 1, 1);
  pcmSink = pcmCtx.createGain();
  pcmSink.gain.value = 0;
  pcmProc.onaudioprocess = function (event) {
    if (id !== session || phase !== "recording" || !pcmEar) return;
    const channel = event.inputBuffer.getChannelData(0);
    const copy = new Float32Array(channel.length);
    copy.set(channel);
    const events = pcmEar.push(copy, Date.now());
    events.forEach(function (item) { sendClip(item.wav, item.type, id); });
  };
  pcmSource.connect(pcmProc);
  pcmProc.connect(pcmSink);
  pcmSink.connect(pcmCtx.destination);
  streamRef = stream;
  phase = "recording";
  clearCap();
  capTimer = setTimeout(function () { finishTalk(false); }, 20000);
}

async function sendClip(wav, kind, id) {
  if (wav) pendingClip = { wav: wav, kind: kind, id: id };
  if (sendingAudio) return;
  sendingAudio = true;
  try {
    while (pendingClip) {
      const job = pendingClip;
      pendingClip = null;
      let text = "";
      try {
        text = await window.jal.transcribe(Array.from(job.wav), "audio/wav");
      } catch (err) {
        if (job.id === session) heardEl.textContent = visibleError(err);
        continue;
      }
      if (job.id !== session || !text || text.length < 2 || text === lastUttered) continue;
      lastUttered = text;
      heardEl.textContent = text;
      if (job.kind === "final") await submit(text);
      else await window.jal.utter(text);
    }
  } finally {
    sendingAudio = false;
    if (pendingClip) sendClip(null, null, id);
  }
}

async function finishPcm(cancel, id, started) {
  clearCap();
  setTalking(false);
  const wav = pcmEar ? pcmEar.flush() : null;
  const live = streamRef;
  stopPcm();
  streamRef = null;
  recorder = null;
  stopWait = null;
  if (live) live.getTracks().forEach(function (track) { track.stop(); });
  if (started === "starting" || cancel) {
    pendingClip = null;
    if (started === "starting") session += 1;
    if (id === session) {
      phase = "idle";
      heardEl.textContent = cancel || started === "starting" ? (cancel ? "Stopped." : HINT) : "Stopped.";
    }
    return;
  }
  phase = "transcribing";
  try {
    if (wav) await sendClip(wav, "final", id);
    else if (id === session && !lastUttered) {
      heardEl.textContent = "I didn't hear anything. Hold Talk a little longer, or type it.";
    }
  } finally {
    if (id === session) phase = "idle";
  }
}

async function startTalk(viaShortcut) {
  if (phase !== "idle") return;
  const id = session + 1;
  session = id;
  lastUttered = "";
  pendingClip = null;
  phase = "starting";
  setTalking(true);
  heardEl.textContent = viaShortcut ? "Listening… press the shortcut again to send." : "Listening… release to send.";
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    if (id !== session) return;
    phase = "idle";
    setTalking(false);
    heardEl.textContent = micMessage(err);
    return;
  }
  if (id !== session || phase !== "starting") {
    stream.getTracks().forEach(function (track) { track.stop(); });
    return;
  }
  if (localHear && window.JalLive) {
    try {
      startPcm(stream, id);
      return;
    } catch (err) {
      stopPcm();
    }
  }
  let rec;
  try {
    const preferred = "audio/webm;codecs=opus";
    const mime = window.MediaRecorder && MediaRecorder.isTypeSupported(preferred) ? preferred : "";
    rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch (err) {
    stream.getTracks().forEach(function (track) { track.stop(); });
    if (id !== session) return;
    phase = "idle";
    setTalking(false);
    heardEl.textContent = "This app can't record audio. Type instead.";
    return;
  }
  chunks = [];
  rec.ondataavailable = function (event) {
    if (event.data && event.data.size) chunks.push(event.data);
  };
  stopWait = new Promise(function (resolve) { rec.onstop = resolve; });
  rec.start(250);
  recorder = rec;
  streamRef = stream;
  phase = "recording";
  clearCap();
  capTimer = setTimeout(function () { finishTalk(false); }, 20000);
}

async function finishTalk(cancel) {
  if (phase === "idle" || phase === "transcribing") return;
  const started = phase;
  const id = session;
  if (pcmEar || pcmCtx) {
    await finishPcm(cancel, id, started);
    return;
  }
  const rec = recorder;
  const live = streamRef;
  const wait = stopWait;
  recorder = null;
  streamRef = null;
  stopWait = null;
  clearCap();
  setTalking(false);
  if (started === "starting") {
    session += 1;
    chunks = [];
    phase = "idle";
    heardEl.textContent = cancel ? "Stopped." : HINT;
    return;
  }
  phase = "transcribing";
  if (rec && rec.state !== "inactive") {
    try { rec.stop(); } catch (err) { /* stop can throw if the recorder already ended */ }
  }
  if (wait) {
    try { await wait; } catch (err) { /* the recorder already reported its bytes */ }
  }
  const pending = chunks.slice();
  chunks = [];
  if (live) live.getTracks().forEach(function (track) { track.stop(); });
  if (cancel) {
    if (id === session) {
      phase = "idle";
      heardEl.textContent = "Stopped.";
    }
    return;
  }
  const type = (rec && rec.mimeType) || "audio/webm";
  const blob = new Blob(pending, { type: type });
  if (!blob.size) {
    if (id === session) {
      phase = "idle";
      heardEl.textContent = "I didn't hear anything. Hold Talk a little longer, or type it.";
    }
    return;
  }
  heardEl.textContent = "Transcribing…";
  try {
    const bytes = Array.from(new Uint8Array(await blob.arrayBuffer()));
    const text = await window.jal.transcribe(bytes, type);
    if (id !== session) return;
    if (!text) {
      heardEl.textContent = "I didn't catch that. Type it instead.";
      return;
    }
    await submit(text);
  } catch (err) {
    if (id !== session) return;
    heardEl.textContent = visibleError(err);
  } finally {
    if (id === session) phase = "idle";
  }
}

function toggleTalk() {
  if (phase === "idle") startTalk(true);
  else finishTalk(false);
}

const talk = document.getElementById("talk");

function releaseHold(event) {
  if (!holding) return;
  holding = false;
  if (event && typeof talk.hasPointerCapture === "function" && talk.hasPointerCapture(event.pointerId)) {
    try { talk.releasePointerCapture(event.pointerId); } catch (err) { /* capture already released */ }
  }
  finishTalk(false);
}

talk.addEventListener("pointerdown", function (event) {
  if (event.button !== 0) return;
  event.preventDefault();
  holding = true;
  try { talk.setPointerCapture(event.pointerId); } catch (err) { /* pointer capture is optional */ }
  startTalk();
});
talk.addEventListener("pointerup", releaseHold);
talk.addEventListener("pointercancel", releaseHold);
talk.addEventListener("lostpointercapture", function () {
  if (!holding) return;
  holding = false;
  finishTalk(false);
});
talk.addEventListener("keydown", function (event) {
  if (event.repeat) return;
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  holding = true;
  startTalk();
});
talk.addEventListener("keyup", function (event) {
  if (event.key !== " " && event.key !== "Enter") return;
  event.preventDefault();
  releaseHold();
});
talk.addEventListener("blur", function () {
  if (!holding) return;
  holding = false;
  finishTalk(false);
});

window.jal.on("talk-toggle", toggleTalk);
window.jal.on("talk-cancel", function () {
  holding = false;
  finishTalk(true);
});
window.jal.state().then(render);
