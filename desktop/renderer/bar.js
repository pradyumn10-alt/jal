const statusEl = document.getElementById("status");
const heardEl = document.getElementById("heard");
const planEl = document.getElementById("plan");
const form = document.getElementById("form");
const goal = document.getElementById("goal");
const confirmBox = document.getElementById("confirm");
const confirmText = document.getElementById("confirm-text");
const provider = document.getElementById("provider");
const dry = document.getElementById("dry");
const always = document.getElementById("always");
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
let alwaysOn = false;
let sherpaPort = 0;
let sherpaStatus = "off";
let alwaysSocket = null;
let alwaysStream = null;
let alwaysCtx = null;
let alwaysProc = null;
let alwaysSource = null;
let alwaysSink = null;
let alwaysStarting = false;
let jalBusy = false;
let bargeAt = 0;
const recentVoice = [];

function render(state) {
  if (!state) return;
  provider.value = state.provider;
  dry.checked = Boolean(state.dryRun);
  if (always) always.checked = state.alwaysOnMic !== false;
  alwaysOn = state.alwaysOnMic !== false;
  jalBusy = Boolean(state.speaking || state.busy);
  const mic = document.getElementById("mic");
  if (mic) mic.className = alwaysOn ? "mic on" : "mic";
  const mine = document.getElementById("mine");
  if (mine && typeof state.onlyMyVoice === "boolean") mine.checked = state.onlyMyVoice;
  sherpaPort = state.sherpaPort || 0;
  sherpaStatus = state.sherpaStatus || "off";
  const voicePick = document.getElementById("tts-voice");
  if (voicePick && state.ttsVoice) voicePick.value = state.ttsVoice;
  const speedPick = document.getElementById("tts-speed");
  if (speedPick && state.ttsSpeed) speedPick.value = String(state.ttsSpeed);
  const fastBox = document.getElementById("fast");
  if (fastBox) fastBox.checked = state.pace === "fast";
  const camBox = document.getElementById("webcam");
  if (camBox) camBox.checked = state.webcam === true;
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
  if (phase === "idle" && alwaysOn && sherpaStatus !== "ready" && state.sherpaDetail) {
    heardEl.textContent = state.sherpaDetail;
  } else if (phase === "idle" && alwaysOn && sherpaStatus === "ready" && /^(Hold Talk|Always listening|Downloading|Starting|Preparing)/.test(heardEl.textContent)) {
    heardEl.textContent = "Always listening on this computer. Say stop or pause while Jal works. Hold Talk still works.";
  }
  syncAlways();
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
  if (plan.lines && plan.lines.length) {
    planEl.textContent = plan.lines.length > 1 ? plan.lines.join("   ") : plan.lines[0];
  }
  if (plan.note) planEl.textContent = (planEl.textContent ? planEl.textContent + " " : "") + plan.note;
  const risky = plan.risk && plan.risk.risky && outcome.status === "needs_confirmation";
  confirmBox.hidden = !risky;
  if (risky) confirmText.textContent = plan.risk.summary || "Allow this action?";
}

async function submit(text) {
  const value = text.trim();
  if (!value) return;
  heardEl.textContent = value;
  planEl.textContent = value;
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
    alwaysOnMic: Boolean(always && always.checked),
    onlyMyVoice: Boolean(document.getElementById("mine") && document.getElementById("mine").checked),
    onboarded: true,
    mode: guide.checked ? "guide" : "act",
    confirmAll: review.checked,
    ttsVoice: document.getElementById("tts-voice") ? document.getElementById("tts-voice").value : "af_heart",
    ttsSpeed: document.getElementById("tts-speed") ? Number(document.getElementById("tts-speed").value) : 1,
    pace: document.getElementById("fast") && document.getElementById("fast").checked ? "fast" : "careful",
    webcam: Boolean(document.getElementById("webcam") && document.getElementById("webcam").checked),
  });
}
provider.addEventListener("change", save);
dry.addEventListener("change", save);
if (always) always.addEventListener("change", save);
const mineBox = document.getElementById("mine");
if (mineBox) mineBox.addEventListener("change", save);
guide.addEventListener("change", save);
review.addEventListener("change", save);
const voicePickEl = document.getElementById("tts-voice");
if (voicePickEl) voicePickEl.addEventListener("change", save);
const speedPickEl = document.getElementById("tts-speed");
if (speedPickEl) speedPickEl.addEventListener("change", save);
const fastEl = document.getElementById("fast");
if (fastEl) fastEl.addEventListener("change", save);
const camEl = document.getElementById("webcam");
if (camEl) camEl.addEventListener("change", save);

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
  stopAlways();
  const id = session + 1;
  session = id;
  lastUttered = "";
  pendingClip = null;
  phase = "starting";
  setTalking(true);
  heardEl.textContent = viaShortcut ? "Listening… press the shortcut again to send." : "Listening… release to send.";
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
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

function stopAlways() {
  alwaysStarting = false;
  if (alwaysSocket) {
    try { if (alwaysSocket.readyState === 1) alwaysSocket.send("Done"); } catch (err) { /* the socket is already closed */ }
    try { alwaysSocket.close(); } catch (err) { /* already closed */ }
    alwaysSocket = null;
  }
  if (alwaysProc) { try { alwaysProc.disconnect(); } catch (err) { /* already disconnected */ } alwaysProc = null; }
  if (alwaysSource) { try { alwaysSource.disconnect(); } catch (err) { /* already disconnected */ } alwaysSource = null; }
  if (alwaysSink) { try { alwaysSink.disconnect(); } catch (err) { /* already disconnected */ } alwaysSink = null; }
  if (alwaysCtx) { alwaysCtx.close(); alwaysCtx = null; }
  if (alwaysStream) {
    alwaysStream.getTracks().forEach(function (track) { track.stop(); });
    alwaysStream = null;
  }
}

async function startAlways() {
  if (alwaysSocket || alwaysStarting || phase !== "idle" || !alwaysOn || !sherpaPort || sherpaStatus !== "ready") return;
  alwaysStarting = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (err) {
    alwaysStarting = false;
    if (phase === "idle") heardEl.textContent = micMessage(err);
    return;
  }
  if (phase !== "idle" || !alwaysOn || !alwaysStarting) {
    stream.getTracks().forEach(function (track) { track.stop(); });
    alwaysStarting = false;
    return;
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx || !window.JalLive) {
    stream.getTracks().forEach(function (track) { track.stop(); });
    alwaysStarting = false;
    return;
  }
  alwaysStream = stream;
  try {
    alwaysCtx = new AudioCtx({ sampleRate: 16000 });
  } catch (err) {
    alwaysCtx = new AudioCtx();
  }
  const socket = new WebSocket("ws://127.0.0.1:" + sherpaPort);
  alwaysSocket = socket;
  socket.onmessage = function (event) {
    if (typeof event.data !== "string") return;
    window.jal.partial({ text: event.data, samples: recentVoice.slice(-16000) });
  };
  socket.onclose = function () {
    if (alwaysSocket !== socket) return;
    stopAlways();
    if (alwaysOn && phase === "idle") setTimeout(syncAlways, 600);
  };
  const rate = alwaysCtx.sampleRate || 16000;
  alwaysSource = alwaysCtx.createMediaStreamSource(stream);
  alwaysProc = alwaysCtx.createScriptProcessor(4096, 1, 1);
  alwaysSink = alwaysCtx.createGain();
  alwaysSink.gain.value = 0;
  alwaysProc.onaudioprocess = function (event) {
    const channel = event.inputBuffer.getChannelData(0);
    const samples = window.JalLive.resampleLinear(channel, rate, 16000);
    for (let i = 0; i < samples.length; i += 1) recentVoice.push(samples[i]);
    while (recentVoice.length > 16000) recentVoice.shift();
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
    const rms = Math.sqrt(sum / Math.max(1, samples.length));
    if (jalBusy && rms >= 0.045 && Date.now() - bargeAt > 500) {
      bargeAt = Date.now();
      window.jal.barge();
    }
    if (!alwaysSocket || alwaysSocket.readyState !== 1 || phase !== "idle") return;
    const heard = rms >= 0.02 ? samples : new Float32Array(samples.length);
    alwaysSocket.send(window.JalLive.pcmBytes(heard));
  };
  alwaysSource.connect(alwaysProc);
  alwaysProc.connect(alwaysSink);
  alwaysSink.connect(alwaysCtx.destination);
  alwaysStarting = false;
}

function syncAlways() {
  if (phase !== "idle" || !alwaysOn) {
    if (alwaysSocket || alwaysStream) stopAlways();
    return;
  }
  if (sherpaStatus === "ready" && sherpaPort && !alwaysSocket && !alwaysStarting) startAlways();
}

window.jal.on("chime", function () {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = alwaysCtx || (Ctx ? new Ctx() : null);
  if (!ctx) return;
  const tone = ctx.createOscillator();
  const gain = ctx.createGain();
  tone.frequency.value = 660;
  gain.gain.setValueAtTime(0.04, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
  tone.connect(gain);
  gain.connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + 0.18);
});

const enroll = document.getElementById("enroll");
if (enroll) enroll.addEventListener("click", async function () {
  heardEl.textContent = "Read five short lines. Jal keeps this voice on this computer.";
  const phrases = ["Hey Jal", "open notes", "what's this", "scroll down", "stop"];
  const clips = [];
  for (let i = 0; i < phrases.length; i += 1) {
    heardEl.textContent = "Say: " + phrases[i];
    const clip = await recordEnrollment();
    if (clip) clips.push(clip);
  }
  if (clips.length >= 3) {
    await window.jal.enrollVoice(clips);
    heardEl.textContent = "Jal will answer this voice.";
  }
});
const forget = document.getElementById("forget");
if (forget) forget.addEventListener("click", function () { window.jal.forgetVoice(); });

function recordEnrollment() {
  return new Promise(function (resolve) {
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then(function (stream) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx({ sampleRate: 16000 });
      const source = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const samples = [];
      proc.onaudioprocess = function (event) {
        samples.push.apply(samples, event.inputBuffer.getChannelData(0));
      };
      source.connect(proc);
      proc.connect(ctx.destination);
      setTimeout(function () {
        proc.disconnect();
        source.disconnect();
        stream.getTracks().forEach(function (track) { track.stop(); });
        ctx.close();
        resolve(Array.from(samples).slice(0, 16000));
      }, 1600);
    }).catch(function () { resolve(null); });
  });
}

window.jal.on("talk-toggle", toggleTalk);
window.jal.on("talk-cancel", function () {
  holding = false;
  finishTalk(true);
});
window.jal.state().then(render);
setInterval(syncAlways, 500);
