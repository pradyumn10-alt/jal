/**
 * Jal desktop shell. Windows and macOS are equal targets.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer, nativeImage, systemPreferences, shell, session, Tray, Menu } = require("electron");
const crypto = require("crypto");
const { execFile } = require("child_process");
const fs = require("fs");
const net = require("net");
const path = require("path");
const { loadConfig, publicConfig, configDir } = require("./config");
const { runSession } = require("./session");
const { planWithProvider } = require("./providers");
const { PlatformExecutor } = require("./executor");
const { startBridge, listen, pairingCode } = require("./bridge");
const { transcribe, audioMime, speechRoute } = require("./speech");
const { registerAppShortcuts, ACCELERATORS } = require("./shortcuts");
const { speak, resetSpeech, isSpeaking } = require("./voice");
const {
  probeHardware,
  planLocal,
  createFrameRing,
  framesForModel,
  activeEngine,
  deliberateMouseMove,
  ollamaChat,
  ollamaOrigin,
  reconcileOllamaModel,
} = require("./hardware");
const { intentPrompt, acceptModelText } = require("./intent");
const { nextCaptureDelay } = require("./capture-pace");
const { voiceCommand, applyHeard, createPartialState } = require("./voice-control");
const { prepareSpeechPack, startSherpaServer, noteSherpa } = require("./sherpa");
const { hearPhrase, SESSION_MS } = require("./attention");
const { decideSpeaker, voiceprint, loadProfile, saveProfile, deleteProfile, enrollPrints } = require("./speaker");
const { normPoint, resolvePointing, cropRect, rememberStill } = require("./pointing");
const { claimInstance, describeListenError } = require("./instance");
const { captureLayout } = require("./grounding");
const { displayForPoint, wantedFrame, sameFrame, localCursor } = require("./overlay-frame");
const { noteEsc } = require("./kill-switch");
const { confirmAnswer } = require("./safety");

let cfg = loadConfig();
let code = pairingCode();
let bar = null;
let talkArmed = false;
let overlay = null;
let permissions = null;
let bridge = null;
let controller = null;
let pendingConfirm = null;
let busy = false;
let taskGeneration = 0;
let parked = null;
let displayScale = 1;
let displayOrigin = { x: 0, y: 0 };
let hardware = null;
let hardwareAt = 0;
let followUp = null;
let ownMoveUntil = 0;
let mouseAnchor = null;
let mouseTimer = null;
let watchTimer = null;
let watching = false;
let capturing = false;
let captureDelay = 100;
let lastWatchHash = "";
let showMarks = false;
let paused = false;
let partialState = createPartialState();
let sherpaNote = null;
let sherpaChild = null;
let sherpaPort = 0;
let sherpaStatus = "off";
let sherpaDetail = "";
let sherpaStarting = null;
let held = false;
let holdController = new AbortController();
let attentionSession = { until: 0 };
let voiceProfile = null;
let lastGoal = "";
let activeGoal = "";
let lastMouse = null;
let pointMemory = null;
let lastCursorPoint = null;
let bubbleText = "";
let bubblePartial = "";
let bubbleBox = null;
let tray = null;
let invoked = false;
let typingMode = false;
let dismissTimer = null;
let escArmed = false;
let escState = { at: 0 };
const DISMISS_MS = 2000;
let cursorTimer = null;
let awakeChimed = false;
const frameRing = createFrameRing(12);
const instanceLock = claimInstance(app);

function renderer(file) {
  return path.join(__dirname, "../renderer", file);
}

function send(win, channel, payload) {
  if (!win || win.isDestroyed()) return;
  let contents;
  try { contents = win.webContents; } catch (err) { return; }
  if (!contents || contents.isDestroyed()) return;
  try {
    const frame = contents.mainFrame;
    if (!frame || frame.isDestroyed()) return;
  } catch (err) {
    return;
  }
  try { contents.send(channel, payload); } catch (err) { /* frame already gone */ }
}

function allowMicrophone(ses) {
  ses.setPermissionCheckHandler(function (_webContents, permission, _origin, details) {
    if (permission !== "media") return true;
    const types = details && details.mediaTypes;
    if (types && types.indexOf("video") !== -1 && !(cfg && cfg.webcam)) return false;
    return true;
  });
  ses.setPermissionRequestHandler(function (_webContents, permission, callback, details) {
    if (permission !== "media") {
      callback(false);
      return;
    }
    const types = details && details.mediaTypes;
    callback((!types || types.indexOf("audio") !== -1) && !(types && types.indexOf("video") !== -1 && !(cfg && cfg.webcam)));
  });
}

function speechState() {
  const engine = activeEngine(cfg, hardware);
  return {
    sherpaPort: sherpaPort,
    sherpaStatus: sherpaStatus,
    sherpaDetail: sherpaDetail,
    speaking: isSpeaking(),
    busy: busy,
    held: held,
    awake: attentionSession.until > Date.now(),
    enrolled: Boolean(voiceProfile),
    needsOnboarding: !cfg.onboarded,
    activeProvider: engine.provider,
    activeModel: engine.model,
    activeFallback: engine.fallback,
    stopKey: "Ctrl+Shift+Q",
  };
}

function publicState() {
  return Object.assign(publicConfig(cfg), { pairingCode: code, hardware: hardware, permissions: macPermissions() }, speechState());
}

function broadcastState() {
  send(bar, "state", Object.assign(publicConfig(cfg), { pairingCode: code, hardware: hardware }, speechState()));
}

function delay(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function parkChrome() {
  if (parked) return;
  const barVisible = Boolean(bar && !bar.isDestroyed() && bar.isVisible());
  if (barVisible) bar.hide();
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.hide();
  parked = function () {
    parked = null;
    if (overlay && !overlay.isDestroyed()) overlay.showInactive();
    if (barVisible && bar && !bar.isDestroyed()) bar.showInactive();
  };
}

function restoreChrome() {
  if (parked) parked();
}

function say(text) {
  if (!text) return;
  send(bar, "say", text);
  if (cfg.tts === "off") return;
  speak(text, process.platform, {
    voice: cfg.ttsVoice,
    speed: cfg.ttsSpeed,
    mode: cfg.tts === "system" ? "system" : "auto",
  });
}

async function captureScreen() {
  const display = screen.getPrimaryDisplay();
  const layout = captureLayout(display.size.width, display.size.height);
  const thumbW = layout.thumbW;
  const thumbH = layout.thumbH;
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: thumbW, height: thumbH },
  });
  const source = sources.find(function (item) { return String(item.display_id) === String(display.id); }) || sources[0];
  const jpeg = source ? source.thumbnail.toJPEG(70) : Buffer.alloc(0);
  displayScale = display.scaleFactor || 1;
  displayOrigin = { x: display.bounds.x, y: display.bounds.y };
  return {
    width: display.size.width,
    height: display.size.height,
    scaleFactor: display.scaleFactor || 1,
    originX: display.bounds.x,
    originY: display.bounds.y,
    jpegBase64: jpeg.length ? jpeg.toString("base64") : "",
    fingerprint: jpeg.length ? crypto.createHash("sha256").update(jpeg).digest("hex") : "",
    at: Date.now(),
  };
}

function stopWatch() {
  watching = false;
  if (watchTimer) clearTimeout(watchTimer);
  watchTimer = null;
}

function scheduleWatch() {
  if (!watching) return;
  if (watchTimer) clearTimeout(watchTimer);
  watchTimer = setTimeout(watchOnce, captureDelay);
}

async function watchOnce() {
  if (!watching) return;
  if (capturing || !parked) {
    scheduleWatch();
    return;
  }
  capturing = true;
  try {
    const shot = await captureScreen();
    const same = Boolean(shot.fingerprint && shot.fingerprint === lastWatchHash);
    if (shot.fingerprint) lastWatchHash = shot.fingerprint;
    captureDelay = nextCaptureDelay(same, captureDelay);
    frameRing.push(shot);
  } catch (err) {
    captureDelay = 800;
  } finally {
    capturing = false;
  }
  if (showMarks && overlay && !overlay.isDestroyed()) overlay.showInactive();
  scheduleWatch();
}

function startWatch() {
  stopWatch();
  watching = true;
  captureDelay = 100;
  scheduleWatch();
}

function stopMouseGuard() {
  if (mouseTimer) clearInterval(mouseTimer);
  mouseTimer = null;
}

function startMouseGuard(signal) {
  stopMouseGuard();
  lastMouse = null;
  try {
    const cursor = screen.getCursorScreenPoint();
    lastMouse = { x: cursor.x, y: cursor.y, at: Date.now() };
  } catch (err) { lastMouse = null; }
  mouseTimer = setInterval(function () {
    if (signal.aborted) return;
    let current;
    try { current = screen.getCursorScreenPoint(); } catch (err) { return; }
    const now = Date.now();
    const sample = { x: current.x, y: current.y, at: now };
    if (deliberateMouseMove(lastMouse, sample, ownMoveUntil, now, 24, 150)) {
      stopAll("Stopped because the mouse moved. Say continue to go on.");
      return;
    }
    lastMouse = sample;
  }, 50);
}

function withTimeout(promise, ms) {
  return new Promise(function (resolve, reject) {
    const timer = setTimeout(function () {
      const error = new Error("screen capture timed out");
      error.code = "capture_timeout";
      reject(error);
    }, ms);
    promise.then(function (value) {
      clearTimeout(timer);
      resolve(value);
    }, function (err) {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function captureForTask() {
  capturing = true;
  try {
    parkChrome();
    await delay(80);
    let fresh;
    try {
      fresh = await withTimeout(captureScreen(), 2500);
    } catch (err) {
      const display = screen.getPrimaryDisplay();
      fresh = {
        width: display.size.width,
        height: display.size.height,
        scaleFactor: display.scaleFactor || 1,
        originX: display.bounds.x,
        originY: display.bounds.y,
        jpegBase64: "",
        fingerprint: "",
        at: Date.now(),
        frames: [],
      };
    }
    const same = Boolean(fresh.fingerprint && fresh.fingerprint === lastWatchHash);
    if (fresh.fingerprint) lastWatchHash = fresh.fingerprint;
    captureDelay = nextCaptureDelay(same, captureDelay);
    frameRing.push(fresh);
    fresh.frames = framesForModel(frameRing.all());
    const pointed = resolvePointing(activeGoal, pointMemory && pointMemory.here, pointMemory && pointMemory.there);
    if (pointed.used) {
      fresh.point = pointed.point;
      fresh.crop = cropShot(fresh, pointed.point);
    }
    if (showMarks && overlay && !overlay.isDestroyed()) overlay.showInactive();
    return fresh;
  } finally {
    capturing = false;
  }
}

async function ensureHardware() {
  if (hardware && (hardware.plan || hardware.hear)) return hardware;
  if (Date.now() - hardwareAt < 30000) return hardware;
  hardwareAt = Date.now();
  try {
    hardware = await probeHardware(cfg);
    if (hardware && hardware.plan) {
      const picked = reconcileOllamaModel(cfg.ollamaModel, hardware.installed, hardware.plan);
      if (picked && picked !== cfg.ollamaModel) {
        cfg.ollamaModel = picked;
        try { saveSettings(); } catch (err) { /* keep the picked name in memory */ }
      }
    }
  } catch (err) {
    hardware = null;
  }
  broadcastState();
  return hardware;
}

function createOverlay() {
  const display = screen.getPrimaryDisplay();
  overlay = new BrowserWindow({
    x: display.bounds.x,
    y: display.bounds.y,
    width: display.size.width,
    height: display.size.height,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    fullscreenable: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  overlay.setIgnoreMouseEvents(true, { forward: true });
  overlay.setAlwaysOnTop(true, "screen-saver");
  overlay.loadFile(renderer("overlay.html"));
}

function createBar() {
  const display = screen.getPrimaryDisplay();
  bar = new BrowserWindow({
    width: 460,
    height: 360,
    x: Math.round(display.bounds.x + (display.size.width - 460) / 2),
    y: display.bounds.y + 24,
    transparent: true,
    frame: false,
    alwaysOnTop: false,
    resizable: false,
    show: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  bar.loadFile(renderer("bar.html"));
  bar.on("closed", function () {
    bar = null;
    talkArmed = false;
  });
}

function macPermissions() {
  if (process.platform !== "darwin") return { microphone: "unknown", screen: "unknown", accessibility: true };
  return {
    microphone: systemPreferences.getMediaAccessStatus("microphone"),
    screen: systemPreferences.getMediaAccessStatus("screen"),
    accessibility: systemPreferences.isTrustedAccessibilityClient(false),
  };
}

function createPermissions() {
  if (process.platform !== "darwin") return;
  const status = macPermissions();
  if (status.microphone === "granted" && status.screen === "granted" && status.accessibility) return;
  permissions = new BrowserWindow({
    width: 520,
    height: 560,
    title: "Jal permissions",
    backgroundColor: "#050914",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  permissions.loadFile(renderer("permissions.html"));
}

function saveSettings() {
  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "config.json");
  let current = {};
  if (fs.existsSync(file)) {
    try { current = JSON.parse(fs.readFileSync(file, "utf8")); } catch (err) { current = {}; }
  }
  ["provider", "dryRun", "alwaysOnMic", "onlyMyVoice", "onboarded", "mode", "confirmAll", "geminiModel", "groqModel", "ollamaBase", "ollamaModel", "lmstudioBase", "lmstudioModel", "openaiBase", "openaiModel", "tts", "ttsVoice", "ttsSpeed", "pace", "webcam"].forEach(function (key) {
    current[key] = key === "geminiModel" && !cfg.geminiModelPin ? "auto" : cfg[key];
  });
  fs.writeFileSync(file, JSON.stringify(current, null, 2));
}

function stopAll(message) {
  followUp = null;
  paused = false;
  showMarks = false;
  if (controller) controller.abort();
  if (pendingConfirm) {
    pendingConfirm(false);
    pendingConfirm = null;
  }
  send(overlay, "pointer", { type: "hide" });
  send(bar, "talk-cancel", {});
  const line = message || "Stopped.";
  bubbleText = line;
  present("acting");
  send(bar, "status", { status: "stopped", plan: { say: line, lines: [line], risk: { risky: false, reasons: [] } } });
  if (message) say(message);
  scheduleDismiss();
}

function queueUtterance(text) {
  const goal = String(text || "").trim();
  if (!goal) return;
  if (pendingConfirm) {
    const answer = confirmAnswer(goal);
    if (answer !== null) {
      pendingConfirm(answer);
      pendingConfirm = null;
      return;
    }
  }
  const command = voiceCommand(goal);
  if (command === "stop") {
    stopAll("Stopped.");
    return;
  }
  if (command === "pause") {
    paused = true;
    say("Paused.");
    send(bar, "status", { status: "acting", plan: { say: "Paused.", lines: ["Paused."], risk: { risky: false, reasons: [] } } });
    return;
  }
  if (command === "resume") {
    paused = false;
    releaseHold();
    if (!busy && lastGoal) {
      handleGoal(lastGoal, { follow: true });
      return;
    }
    say("Continuing.");
    return;
  }
  paused = false;
  if (busy && controller) {
    followUp = goal;
    controller.abort();
    if (pendingConfirm) {
      pendingConfirm(false);
      pendingConfirm = null;
    }
    return;
  }
  handleGoal(goal);
}

function openSettings() {
  if (!bar || bar.isDestroyed()) createBar();
  if (bar.isMinimized()) bar.restore();
  bar.setAlwaysOnTop(false);
  bar.show();
  bar.focus();
  return bar;
}

function armEsc() {
  if (escArmed) return;
  try { escArmed = globalShortcut.register("Escape", onEscape); } catch (err) { escArmed = false; }
}

function disarmEsc() {
  if (escArmed) {
    try { globalShortcut.unregister("Escape"); } catch (err) { /* already gone */ }
  }
  escArmed = false;
  escState = { at: 0 };
}

function onEscape() {
  const noted = noteEsc(escState, Date.now());
  escState = noted.state;
  if (noted.kill) stopAll("Stopped.");
}

function syncOverlayFrame(cursor) {
  if (!overlay || overlay.isDestroyed()) return null;
  let display = null;
  try {
    const displays = screen.getAllDisplays();
    display = displayForPoint(cursor || screen.getCursorScreenPoint(), displays) || screen.getPrimaryDisplay();
  } catch (err) {
    return null;
  }
  const wanted = wantedFrame(display);
  let current = wanted;
  try { current = overlay.getContentBounds(); } catch (err) { current = wanted; }
  if (!sameFrame(current, wanted)) {
    try { overlay.setBounds(wanted); } catch (err) { /* window manager */ }
    try { current = overlay.getContentBounds(); } catch (err) { current = wanted; }
  }
  return current;
}

function activateOverlay() {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.focus();
  try { overlay.webContents.focus(); } catch (err) { /* frame not ready */ }
  send(overlay, "focus-ask", {});
  if (process.platform !== "linux") return;
  let id = 0;
  try { id = overlay.getNativeWindowHandle().readUInt32LE(0); } catch (err) { id = 0; }
  if (!id) return;
  const tool = fs.existsSync("/usr/bin/xdotool") ? "/usr/bin/xdotool" : "xdotool";
  execFile(tool, ["windowfocus", String(id)], { timeout: 400 }, function (err) {
    if (err) console.error("Jal could not focus the bubble: " + err.message);
    if (!typingMode || !overlay || overlay.isDestroyed()) return;
    try { overlay.focus(); overlay.webContents.focus(); } catch (err2) { /* gone */ }
    send(overlay, "focus-ask", {});
  });
}

function focusTyping() {
  if (!overlay || overlay.isDestroyed()) return;
  overlay.setFocusable(true);
  try {
    overlay.setAlwaysOnTop(true, process.platform === "win32" ? "screen-saver" : "floating");
  } catch (err) { /* level unsupported */ }
  if (!overlay.isVisible()) overlay.show();
  try { overlay.moveTop(); } catch (err) { /* already on top */ }
  activateOverlay();
  setTimeout(function () {
    if (!typingMode || !overlay || overlay.isDestroyed()) return;
    activateOverlay();
  }, 60);
}

function present(kind) {
  invoked = true;
  typingMode = kind === "typing";
  if (kind === "listening" && !String(bubbleText || "").trim()) bubbleText = "Listening";
  if (typingMode && /^listening$/i.test(String(bubbleText || "").trim())) bubbleText = "";
  if (dismissTimer) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
  if (!overlay || overlay.isDestroyed()) return;
  syncOverlayFrame();
  armEsc();
  if (typingMode) {
    focusTyping();
  } else {
    overlay.setFocusable(false);
    try { overlay.setAlwaysOnTop(true, "screen-saver"); } catch (err) { /* keep current level */ }
    overlay.showInactive();
  }
  sendBubble();
}

function scheduleDismiss() {
  if (dismissTimer) clearTimeout(dismissTimer);
  dismissTimer = setTimeout(function () {
    dismissTimer = null;
    if (busy || held || pendingConfirm) {
      scheduleDismiss();
      return;
    }
    invoked = false;
    typingMode = false;
    bubbleText = "";
    bubblePartial = "";
    disarmEsc();
    if (overlay && !overlay.isDestroyed()) {
      try { overlay.setFocusable(false); } catch (err) { /* already gone */ }
      overlay.hide();
    }
  }, DISMISS_MS);
}

function armTalk(win) {
  if (!win || win.isDestroyed() || talkArmed) return;
  talkArmed = true;
  const deliver = function () {
    talkArmed = false;
    if (!win.isDestroyed()) send(win, "talk-toggle", {});
  };
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", deliver);
    win.webContents.once("did-fail-load", function () { talkArmed = false; });
  } else {
    deliver();
  }
}

function showAndTalk() {
  present("typing");
  if (!bar || bar.isDestroyed()) createBar();
  armTalk(bar);
}

function createTray() {
  if (tray) return tray;
  const image = nativeImage.createFromDataURL("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAnElEQVR4nL2TsQ2EMBRDmYQ+TQagoqO7jg3SZgcGuAVYgRE8ANN4B58iuUIITvrcFW4s/5f/k58OVBdRqPgK0INKoLKV7H0FaOEB1ATqZU320h2gBUZQM6gCqlrF3niEHNseHGxFC6i3tdibnenPAMmtFhesoDZrtVecSWeA7HmrT22Fu7XZq87knwDCI4QvMfyMjyzSI6v839/4AZNGz5d8+25KAAAAAElFTkSuQmCC");
  try {
    tray = new Tray(image);
  } catch (err) {
    tray = null;
    return null;
  }
  tray.setToolTip("Jal");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Listen", click: function () { present("listening"); } },
    { label: "Settings", click: openSettings },
    { label: "Stop", click: function () { stopAll("Stopped."); } },
    { label: "Quit", click: function () { app.quit(); } },
  ]));
  tray.on("click", function () { present("listening"); });
  return tray;
}

function waitForConfirm(outcome) {
  send(bar, "status", outcome);
  return new Promise(function (resolve) { pendingConfirm = resolve; });
}

async function handleGoal(goal, extra) {
  const opts = extra || {};
  if (!opts.follow) followUp = null;
  paused = false;
  releaseHold();
  activeGoal = goal;
  lastGoal = goal;
  const mine = ++taskGeneration;
  if (controller) controller.abort();
  if (pendingConfirm) {
    pendingConfirm(false);
    pendingConfirm = null;
  }
  busy = true;
  showMarks = false;
  bubbleText = "Working…";
  present("acting");
  controller = new AbortController();
  const signal = controller.signal;
  resetSpeech();
  const dryRun = typeof opts.dryRun === "boolean" ? opts.dryRun : cfg.dryRun;
  const mode = opts.mode === "guide" || opts.mode === "act" ? opts.mode : cfg.mode;
  try {
    if (!opts.screen) {
      startWatch();
      startMouseGuard(signal);
    }
    const outcome = await runSession({
      goal: goal,
      dryRun: dryRun,
      mode: mode,
      confirmAll: cfg.confirmAll,
      pace: cfg.pace === "fast" ? "fast" : "careful",
      isPaused: function () { return paused; },
      isHeld: function () { return held; },
      holdSignal: function () { return holdController.signal; },
      signal: signal,
      screen: opts.screen,
      capture: opts.screen ? null : captureForTask,
      executor: new PlatformExecutor({
        platform: process.platform,
        scaleFactor: function () { return displayScale; },
        origin: function () { return displayOrigin; },
      }),
      model: {
        intend: async function (input) {
          const prompt = intentPrompt(input.goal);
          const hw = await ensureHardware();
          let modelError = "";
          if (hw && hw.plan) {
            try {
              const text = await ollamaChat(
                ollamaOrigin(cfg.ollamaBase),
                hw.plan,
                "Respond in text.\n" + prompt,
                [],
                fetch,
                input.signal || signal
              );
              const accepted = acceptModelText(text, input.goal);
              if (accepted) return accepted;
            } catch (err) {
              if (signal.aborted || (input.signal && input.signal.aborted) || (err && err.name === "AbortError")) throw err;
              modelError = (err && err.message) || "Ollama failed";
            }
          }
          if (cfg.keys && cfg.keys.gemini) {
            try {
              const modelCfg = Object.assign({}, cfg);
              if (hw && hw.plan) modelCfg.ollamaModel = hw.plan;
              const text = await planWithProvider(modelCfg, {
                goal: input.goal,
                prompt: prompt,
                jpegBase64: "",
                history: [],
                raw: true,
              });
              return acceptModelText(text, input.goal);
            } catch (err) {
              if (signal.aborted || (err && err.name === "AbortError")) throw err;
              modelError = (err && err.message) || modelError;
            }
          }
          return modelError ? { error: modelError } : null;
        },
        plan: async function (input) {
          const shot = input.screen || {};
          const hw = await ensureHardware();
          if (hw && hw.plan) {
            try {
              return await planLocal(cfg, hw, {
                goal: input.goal,
                history: input.history || [],
                unchanged: Boolean(input.unchanged),
                signal: input.signal || signal,
                point: input.point || shot.point || null,
                screen: shot,
              });
            } catch (err) {
              if (signal.aborted || (input.signal && input.signal.aborted) || err.name === "AbortError") throw err;
              if (!(cfg.keys && cfg.keys.gemini)) throw err;
            }
          }
          const modelCfg = Object.assign({}, cfg);
          if (hw && hw.plan) modelCfg.ollamaModel = hw.plan;
          return planWithProvider(modelCfg, {
            goal: input.goal,
            jpegBase64: shot.jpegBase64 || (shot.frames && shot.frames[shot.frames.length - 1]) || "",
            history: input.history || [],
            unchanged: Boolean(input.unchanged),
          });
        },
      },
      onAction: async function (action) {
        if (action.op === "say") say(action.text);
        if (overlay && !overlay.isDestroyed() && action.op !== "say" && action.op !== "done") {
          try { overlay.setFocusable(false); overlay.blur(); } catch (err) { /* already gone */ }
        }
        if (action.op === "key") {
          try { globalShortcut.unregisterAll(); escArmed = false; } catch (err) { /* keep going */ }
        }
        const marks = { highlight: "box", ellipse: "ellipse", arrow: "arrow", draw: "line", path: "path", label: "label" };
        if (marks[action.op]) {
          showMarks = true;
          if (overlay && !overlay.isDestroyed()) {
            overlay.showInactive();
            send(overlay, "pointer", {
              type: "mark",
              shape: marks[action.op],
              x: action.px,
              y: action.py,
              x2: action.px2,
              y2: action.py2,
              points: action.points || [],
              label: action.label || action.text || "",
            });
          }
          return;
        }
        if (action.px != null) {
          ownMoveUntil = Date.now() + 800;
          const endX = action.op === "drag" && action.px2 != null ? action.px2 : action.px;
          const endY = action.op === "drag" && action.py2 != null ? action.py2 : action.py;
          mouseAnchor = { x: displayOrigin.x + endX, y: displayOrigin.y + endY };
        }
        if (overlay && !overlay.isDestroyed() && action.px != null) {
          overlay.showInactive();
          send(overlay, "pointer", {
            type: "fly",
            x: action.px,
            y: action.py,
            click: action.op === "click" || action.op === "double_click" || action.op === "right_click",
            label: action.label || "",
          });
          await delay(180);
          if (!overlay.isDestroyed() && !showMarks) overlay.showInactive();
        }
      },
      confirmRisk: async function (pending) {
        restoreChrome();
        const allowed = await waitForConfirm(pending);
        pendingConfirm = null;
        if (allowed && !signal.aborted) {
          parkChrome();
          await delay(80);
        }
        return allowed;
      },
      onProgress: function (update) {
        if (mine !== taskGeneration) return;
        send(bar, "status", update);
        const lines = update && update.plan && update.plan.lines;
        if (lines && lines.length) {
          bubbleText = lines.join("\n");
          if (overlay && !overlay.isDestroyed()) {
            overlay.showInactive();
            sendBubble();
          }
        }
      },
    });
    if (mine !== taskGeneration || signal.aborted) return outcome;
    if (outcome.plan && outcome.plan.lines && outcome.plan.lines.length) {
      bubbleText = outcome.plan.lines.join("\n");
      if (outcome.plan.note) bubbleText += "\n" + outcome.plan.note;
      present("acting");
    }
    send(bar, "status", outcome);
    if (outcome.plan && outcome.plan.say) say(outcome.plan.say);
    return outcome;
  } catch (err) {
    if (signal.aborted || err.name === "AbortError") {
      return { status: "stopped", plan: { say: "Stopped.", lines: [], risk: { risky: false, reasons: [] } } };
    }
    const failure = { status: "error", plan: { say: err.message, lines: [err.message], risk: { risky: false, reasons: [] } } };
    if (mine === taskGeneration) {
      bubbleText = err.message || "Something went wrong.";
      present("acting");
      send(bar, "status", failure);
    }
    return failure;
  } finally {
    if (mine === taskGeneration) {
      stopWatch();
      stopMouseGuard();
      registerShortcuts();
      if (invoked) armEsc();
      busy = false;
      const next = followUp;
      followUp = null;
      if (next) {
        handleGoal(next, { follow: true });
      } else {
        showMarks = false;
        restoreChrome();
        send(overlay, "pointer", { type: "hide" });
        scheduleDismiss();
      }
    }
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  escArmed = false;
  const failed = registerAppShortcuts(globalShortcut, {
    show: function () { present("listening"); },
    talk: showAndTalk,
    openTalk: showAndTalk,
    stop: stopAll,
  });
  if (failed.length) console.error("Jal could not register shortcuts: " + failed.join(", "));
  return failed;
}

let xPointer = null;
let xPointerBusy = false;

function pollXPointer() {
  if (process.platform !== "linux" || xPointerBusy) return;
  xPointerBusy = true;
  const tool = fs.existsSync("/usr/bin/xdotool") ? "/usr/bin/xdotool" : "xdotool";
  execFile(tool, ["getmouselocation", "--shell"], { timeout: 300 }, function (err, stdout) {
    xPointerBusy = false;
    if (err || !stdout) return;
    const xm = /X=(\d+)/.exec(stdout);
    const ym = /Y=(\d+)/.exec(stdout);
    if (!xm || !ym) return;
    xPointer = { x: Number(xm[1]), y: Number(ym[1]), at: Date.now() };
  });
}

function watchCursor() {
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = setInterval(function () {
    if (!overlay || overlay.isDestroyed() || !invoked) return;
    pollXPointer();
    let cursor;
    let display;
    try {
      cursor = xPointer && Date.now() - xPointer.at < 500 ? { x: xPointer.x, y: xPointer.y } : screen.getCursorScreenPoint();
      display = displayForPoint(cursor, screen.getAllDisplays()) || screen.getPrimaryDisplay();
    } catch (err) {
      return;
    }
    const frame = syncOverlayFrame(cursor);
    if (!frame) return;
    const local = localCursor(cursor, frame);
    send(overlay, "cursor", { x: local.x, y: local.y, screenW: frame.width, screenH: frame.height, level: 0 });
    const point = normPoint(cursor, {
      width: display.size.width,
      height: display.size.height,
      originX: display.bounds.x,
      originY: display.bounds.y,
    });
    if (point) {
      const moved = lastCursorPoint ? Math.hypot(point.x - lastCursorPoint.x, point.y - lastCursorPoint.y) : 99;
      pointMemory = rememberStill(pointMemory, point, Date.now(), moved);
      lastCursorPoint = point;
    }
    if (bubbleBox && local.x >= bubbleBox.x && local.y >= bubbleBox.y && local.x <= bubbleBox.x + bubbleBox.w && local.y <= bubbleBox.y + bubbleBox.h) {
      overlay.setIgnoreMouseEvents(false);
    } else {
      overlay.setIgnoreMouseEvents(true, { forward: true });
    }
  }, 32);
}

if (instanceLock.ok) app.on("second-instance", function () { present("listening"); });

app.whenReady().then(async function () {
  if (!instanceLock.ok) {
    app.quit();
    return;
  }
  try { voiceProfile = loadProfile(configDir()); } catch (err) { voiceProfile = null; }
  allowMicrophone(session.defaultSession);
  createOverlay();
  createBar();
  createTray();
  createPermissions();
  const failedShortcuts = registerShortcuts();
  bridge = startBridge({
    port: cfg.port || 47321,
    code: code,
    dryRun: cfg.dryRun,
    onTask: function (message) {
      return handleGoal(message.goal || "", { mode: message.mode, dryRun: message.dryRun }).then(function (result) {
        return {
          status: result.status,
          say: result.plan && result.plan.say,
          lines: result.plan && result.plan.lines,
          risk: result.plan && result.plan.risk,
        };
      });
    },
    onStop: stopAll,
    onConfirm: function (message) {
      if (pendingConfirm) {
        pendingConfirm(Boolean(message.allow));
        pendingConfirm = null;
      }
    },
  });
  try {
    await listen(bridge);
  } catch (err) {
    console.error(describeListenError(err));
    send(bar, "status", {
      status: "error",
      plan: { say: describeListenError(err), lines: [], risk: { risky: false, reasons: [] } },
    });
  }
  watchCursor();
  broadcastState();
  ensureHardware();
  if (cfg.alwaysOnMic) ensureSherpa();
  if (failedShortcuts.indexOf(ACCELERATORS.stop) !== -1 && bar) {
    const stopNote = function () {
      send(bar, "status", {
        status: "error",
        plan: { say: "Ctrl+Shift+Esc is reserved. Ctrl+Shift+Q stops Jal. You can also say stop.", lines: [], risk: { risky: false, reasons: [] } },
      });
    };
    if (bar.webContents.isLoading()) bar.webContents.once("did-finish-load", stopNote);
    else stopNote();
  }
  if (failedShortcuts.indexOf(ACCELERATORS.openTalk) !== -1 && bar) {
    const note = function () {
      send(bar, "status", {
        status: "error",
        plan: { say: "Ctrl+` did not register. Ctrl+Shift+J still opens Jal.", lines: [], risk: { risky: false, reasons: [] } },
      });
    };
    if (bar.webContents.isLoading()) bar.webContents.once("did-finish-load", note);
    else note();
  }
});

function stopSherpa() {
  sherpaPort = 0;
  sherpaStatus = cfg.alwaysOnMic ? sherpaStatus : "off";
  if (!cfg.alwaysOnMic) sherpaDetail = "";
  if (sherpaChild) {
    try { sherpaChild.kill(); } catch (err) { /* already gone */ }
    sherpaChild = null;
  }
}

function waitForPort(port, timeout) {
  const started = Date.now();
  return new Promise(function (resolve, reject) {
    function attempt() {
      const socket = net.connect({ port: port, host: "127.0.0.1" });
      const finish = function (ok) {
        socket.removeAllListeners();
        socket.destroy();
        if (ok) resolve();
        else if (Date.now() - started > timeout) reject(new Error("Local speech recognition did not open its port."));
        else setTimeout(attempt, 300);
      };
      socket.on("connect", function () { finish(true); });
      socket.on("error", function () { finish(false); });
    }
    attempt();
  });
}

async function ensureSherpa() {
  if (sherpaChild && sherpaPort) return;
  if (sherpaStarting) return sherpaStarting;
  sherpaStarting = (async function () {
    sherpaStatus = "downloading";
    sherpaDetail = "Downloading on-device speech recognition. It stays on this computer.";
    broadcastState();
    try {
      const pack = await prepareSpeechPack(configDir(), process.platform);
      sherpaStatus = "starting";
      sherpaDetail = "Starting on-device speech recognition on the CPU.";
      broadcastState();
      const port = await new Promise(function (resolve, reject) {
        const probe = net.createServer();
        probe.listen(0, "127.0.0.1", function () {
          const chosen = probe.address().port;
          probe.close(function () { resolve(chosen); });
        });
        probe.on("error", reject);
      });
      const child = startSherpaServer(pack, port);
      sherpaChild = child;
      let stderr = "";
      if (child.stderr) {
        child.stderr.on("data", function (chunk) {
          stderr = (stderr + chunk.toString()).slice(-500);
        });
      }
      child.on("exit", function () {
        if (sherpaChild === child) {
          sherpaChild = null;
          sherpaPort = 0;
          if (cfg.alwaysOnMic && sherpaStatus === "ready") {
            sherpaStatus = "error";
            sherpaDetail = "On-device speech recognition stopped.";
            broadcastState();
          }
        }
      });
      await waitForPort(port, 90000);
      if (!cfg.alwaysOnMic) {
        stopSherpa();
        return;
      }
      sherpaPort = port;
      sherpaStatus = "ready";
      sherpaDetail = "";
    } catch (err) {
      stopSherpa();
      sherpaStatus = "error";
      sherpaDetail = err.message || "Local speech recognition did not start.";
    }
    broadcastState();
  })();
  try {
    await sherpaStarting;
  } finally {
    sherpaStarting = null;
  }
}

function cropShot(shot, point) {
  if (!shot || !shot.jpegBase64 || !point) return "";
  try {
    const image = nativeImage.createFromBuffer(Buffer.from(shot.jpegBase64, "base64"));
    const size = image.getSize();
    const rect = cropRect(point, size.width, size.height, Math.max(32, Math.round(size.width * 0.28)));
    if (rect.width < 8 || rect.height < 8) return "";
    return image.crop(rect).toJPEG(70).toString("base64");
  } catch (err) {
    return "";
  }
}

function releaseHold() {
  held = false;
  holdController = new AbortController();
}

function bargeIn() {
  held = true;
  resetSpeech();
  try { holdController.abort(); } catch (err) { /* already aborted */ }
  sendBubble();
}

function sendBubble() {
  const awake = attentionSession.until > Date.now();
  send(overlay, "bubble", {
    status: held ? "listening" : busy ? (isSpeaking() ? "speaking" : "acting") : (awake || invoked) ? "listening" : "idle",
    text: bubbleText,
    partial: bubblePartial,
    prompt: typingMode || voiceProfile ? "" : "Say Hey Jal",
    confirm: Boolean(pendingConfirm),
    enrolled: Boolean(voiceProfile),
    typing: typingMode,
  });
}

function ownerAllows(samples) {
  if (!voiceProfile || cfg.onlyMyVoice === false) return true;
  if (!samples || !samples.length) return false;
  const print = voiceprint(samples, 16000);
  return decideSpeaker({
    enrolled: true,
    onlyMine: true,
    print: print,
    embedding: voiceProfile.embedding,
  }).allow;
}

function handleIncomingSpeech(raw) {
  const payload = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : { text: raw };
  const transcript = payload.text != null ? payload.text : raw;
  const samples = payload.samples;
  if (voiceProfile && samples && samples.length && !ownerAllows(samples)) {
    return { action: "ignore", reason: "other-voice" };
  }
  const noted = noteSherpa(sherpaNote, transcript);
  if (!noted.text && !noted.final) {
    sherpaNote = noted.state;
    bubblePartial = "";
    return { action: "wait" };
  }
  const now = Date.now();
  const early = hearPhrase(attentionSession, noted.text, now, SESSION_MS);
  if (early.action === "wake") {
    attentionSession = early.session;
    if (!awakeChimed) {
      awakeChimed = true;
      send(bar, "chime", {});
    }
    bubbleText = "Listening";
    present("listening");
    return { action: "wake" };
  }
  awakeChimed = false;
  const heard = applyHeard(noted.state, partialState, noted.text, noted.final || early.action === "stop", now);
  sherpaNote = heard.note;
  partialState = heard.partial;
  bubblePartial = heard.action === "wait" ? noted.text : "";
  if (heard.action === "wait" && early.action !== "stop" && early.action !== "pause") {
    sendBubble();
    return { action: "wait" };
  }
  const phrase = hearPhrase(attentionSession, heard.text || noted.text, now, SESSION_MS);
  if (phrase.action === "ignore") return { action: "ignore" };
  attentionSession = phrase.session;
  bubbleText = phrase.text || bubbleText;
  if (phrase.action === "stop" || phrase.action === "bye") {
    attentionSession = { until: 0 };
    stopAll(phrase.action === "bye" ? "Bye." : "Stopped.");
    return { action: "stop" };
  }
  if (phrase.action === "pause") {
    paused = true;
    bargeIn();
    say("Paused.");
    return { action: "pause" };
  }
  if (phrase.action === "resume") {
    releaseHold();
    paused = false;
    if (!busy && lastGoal) handleGoal(lastGoal, { follow: true });
    else say("Continuing.");
    return { action: "resume" };
  }
  if (phrase.action === "question" && busy) {
    bargeIn();
    answerAside(phrase.text);
    return { action: "question" };
  }
  if (phrase.action === "command" || phrase.action === "question") {
    if (busy || isSpeaking()) bargeIn();
    queueUtterance(phrase.text);
    return { action: phrase.action };
  }
  return { action: "wait" };
}

async function answerAside(text) {
  const hw = await ensureHardware();
  const question = "The person asked this during a task, and the task is still: " + (activeGoal || lastGoal || "the current task") + ". Question: " + text + ". Answer in one spoken sentence. Use say and done. Do not click.";
  try {
    let plan = null;
    if (hw && hw.plan) {
      plan = await planLocal(cfg, hw, { goal: question, history: [], screen: {} });
    } else if (cfg.keys && cfg.keys.gemini) {
      const raw = await planWithProvider(cfg, { goal: question, jpegBase64: "", history: [] });
      plan = raw;
    }
    const line = (plan && plan.say) || "I'm still on it.";
    say(line);
    bubbleText = line;
    present("acting");
  } catch (err) {
    bubbleText = (err && err.message) || "I'm still on it.";
    present("acting");
    say("I'm still on it.");
  } finally {
    releaseHold();
    sendBubble();
    scheduleDismiss();
  }
}

app.on("will-quit", function () {
  globalShortcut.unregisterAll();
  stopSherpa();
  if (bridge) bridge.close();
});

ipcMain.handle("state", function () {
  return publicState();
});

ipcMain.handle("submit", function (_event, goal) {
  return handleGoal(String(goal || "")).then(function (result) {
    return { status: result.status, say: result.plan && result.plan.say, lines: result.plan && result.plan.lines, risk: result.plan && result.plan.risk };
  });
});

ipcMain.handle("confirm", function (_event, allow) {
  if (pendingConfirm) {
    pendingConfirm(Boolean(allow));
    pendingConfirm = null;
  }
  return { ok: true };
});

ipcMain.handle("stop", function () {
  stopAll();
  return { ok: true };
});

ipcMain.handle("utter", function (_event, text) {
  queueUtterance(text);
  return { ok: true };
});

ipcMain.handle("partial", function (_event, text) {
  return handleIncomingSpeech(text);
});

ipcMain.handle("barge", function () {
  bargeIn();
  return { ok: true };
});

ipcMain.on("bubble-box", function (_event, box) {
  bubbleBox = box;
});

ipcMain.handle("enroll-voice", function (_event, clips) {
  const prints = (clips || []).map(function (clip) { return voiceprint(clip, 16000); });
  const embedding = enrollPrints(prints);
  voiceProfile = saveProfile(configDir(), embedding);
  cfg.onlyMyVoice = true;
  broadcastState();
  return { ok: true };
});

ipcMain.handle("forget-voice", function () {
  deleteProfile(configDir());
  voiceProfile = null;
  broadcastState();
  return { ok: true };
});

ipcMain.handle("transcribe", async function (_event, bytes, mime) {
  const data = Buffer.from(bytes);
  const hw = await ensureHardware();
  if (hw && hw.hear && audioMime(mime) === "audio/wav") {
    try {
      return await transcribe(cfg, data, mime, fetch, hw);
    } catch (err) {
      if (!speechRoute(cfg)) throw err;
    }
  }
  return transcribe(cfg, data, mime);
});

ipcMain.handle("settings", function (_event, patch) {
  const next = patch || {};
  const providers = { gemini: 1, groq: 1, ollama: 1, lmstudio: 1, openai: 1, mock: 1 };
  if (next.provider && providers[next.provider]) cfg.provider = next.provider;
  if (typeof next.dryRun === "boolean") cfg.dryRun = next.dryRun;
  if (next.mode === "guide" || next.mode === "act") cfg.mode = next.mode;
  if (typeof next.confirmAll === "boolean") cfg.confirmAll = next.confirmAll;
  if (typeof next.alwaysOnMic === "boolean") cfg.alwaysOnMic = next.alwaysOnMic;
  if (typeof next.onlyMyVoice === "boolean") cfg.onlyMyVoice = next.onlyMyVoice;
  if (next.onboarded === true) cfg.onboarded = true;
  if (typeof next.ttsVoice === "string" && /^(af_heart|af_bella|am_michael|am_adam)$/.test(next.ttsVoice)) cfg.ttsVoice = next.ttsVoice;
  if (typeof next.ttsSpeed === "number" && next.ttsSpeed >= 0.7 && next.ttsSpeed <= 1.4) cfg.ttsSpeed = next.ttsSpeed;
  if (next.pace === "fast" || next.pace === "careful") cfg.pace = next.pace;
  if (typeof next.webcam === "boolean") cfg.webcam = next.webcam;
  if (typeof next.geminiModel === "string" && next.geminiModel.trim()) {
    const model = next.geminiModel.trim();
    cfg.geminiModel = model === "auto" || model === "gemini-2.0-flash" ? "auto" : model;
    cfg.geminiModelPin = cfg.geminiModel !== "auto";
    cfg.geminiResolved = cfg.geminiModelPin ? cfg.geminiModel : "";
  }
  ["groqModel", "ollamaModel", "lmstudioModel", "openaiModel"].forEach(function (key) {
    if (typeof next[key] === "string" && /^[A-Za-z0-9_.:-]{1,80}$/.test(next[key].trim())) cfg[key] = next[key].trim();
  });
  ["ollamaBase", "lmstudioBase", "openaiBase"].forEach(function (key) {
    if (typeof next[key] === "string" && /^https?:\/\/[^\s]{1,200}$/.test(next[key].trim())) cfg[key] = next[key].trim();
  });
  saveSettings();
  if (cfg.alwaysOnMic) ensureSherpa();
  else {
    stopSherpa();
    sherpaStatus = "off";
    sherpaDetail = "";
  }
  broadcastState();
  return publicState();
});

ipcMain.handle("open-privacy", function (_event, kind) {
  const urls = {
    screen: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
    microphone: "x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone",
    accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
  };
  if (process.platform === "darwin" && urls[kind]) return shell.openExternal(urls[kind]);
  return false;
});

ipcMain.handle("request-mic", async function () {
  if (process.platform !== "darwin") return { ok: true };
  const granted = await systemPreferences.askForMediaAccess("microphone");
  return { ok: granted, permissions: macPermissions() };
});

ipcMain.handle("request-accessibility", function () {
  if (process.platform !== "darwin") return { ok: true };
  const trusted = systemPreferences.isTrustedAccessibilityClient(true);
  return { ok: trusted, permissions: macPermissions() };
});
