/**
 * Jal desktop shell. Windows and macOS are equal targets.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer, systemPreferences, shell, session } = require("electron");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { loadConfig, publicConfig, configDir } = require("./config");
const { runSession } = require("./session");
const { planWithProvider } = require("./providers");
const { PlatformExecutor } = require("./executor");
const { startBridge, listen, pairingCode } = require("./bridge");
const { transcribe, audioMime, speechRoute } = require("./speech");
const { registerAppShortcuts, ACCELERATORS } = require("./shortcuts");
const { speak, resetSpeech } = require("./voice");
const {
  probeHardware,
  planLocal,
  createFrameRing,
  framesForModel,
  mouseShouldStop,
} = require("./hardware");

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
let showMarks = false;
const frameRing = createFrameRing(4);

function renderer(file) {
  return path.join(__dirname, "../renderer", file);
}

function send(win, channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function allowMicrophone(ses) {
  ses.setPermissionCheckHandler(function (_webContents, permission, _origin, details) {
    if (permission !== "media") return true;
    const types = details && details.mediaTypes;
    if (types && types.indexOf("video") !== -1 && types.indexOf("audio") === -1) return false;
    return true;
  });
  ses.setPermissionRequestHandler(function (_webContents, permission, callback, details) {
    if (permission !== "media") {
      callback(false);
      return;
    }
    const types = details && details.mediaTypes;
    callback(!types || types.indexOf("audio") !== -1);
  });
}

function publicState() {
  return Object.assign(publicConfig(cfg), { pairingCode: code, hardware: hardware, permissions: macPermissions() });
}

function broadcastState() {
  send(bar, "state", Object.assign(publicConfig(cfg), { pairingCode: code, hardware: hardware }));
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
  speak(text);
}

async function captureScreen() {
  const display = screen.getPrimaryDisplay();
  const ratio = display.size.height / Math.max(1, display.size.width);
  let thumbW = 1280;
  let thumbH = Math.max(1, Math.round(thumbW * ratio));
  if (thumbH > 1280) {
    thumbH = 1280;
    thumbW = Math.max(1, Math.round(thumbH / ratio));
  }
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
  };
}

function stopWatch() {
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = null;
}

async function watchOnce() {
  if (!parked) return;
  try {
    frameRing.push(await captureScreen());
  } catch (err) { /* the next tick tries again */ }
  if (showMarks && overlay && !overlay.isDestroyed()) overlay.showInactive();
}

function startWatch() {
  stopWatch();
  watchTimer = setInterval(watchOnce, 500);
}

function stopMouseGuard() {
  if (mouseTimer) clearInterval(mouseTimer);
  mouseTimer = null;
}

function startMouseGuard(signal) {
  stopMouseGuard();
  try { mouseAnchor = screen.getCursorScreenPoint(); } catch (err) { mouseAnchor = null; }
  mouseTimer = setInterval(function () {
    if (signal.aborted || !mouseAnchor) return;
    let current;
    try { current = screen.getCursorScreenPoint(); } catch (err) { return; }
    if (mouseShouldStop(mouseAnchor, current, ownMoveUntil, Date.now(), 24)) {
      stopAll("Stopped because the mouse moved.");
    }
  }, 100);
}

async function captureForTask() {
  parkChrome();
  await delay(80);
  const fresh = await captureScreen();
  frameRing.push(fresh);
  fresh.frames = framesForModel(frameRing.all());
  if (showMarks && overlay && !overlay.isDestroyed()) overlay.showInactive();
  return fresh;
}

async function ensureHardware() {
  if (hardware && (hardware.plan || hardware.hear)) return hardware;
  if (Date.now() - hardwareAt < 30000) return hardware;
  hardwareAt = Date.now();
  try {
    hardware = await probeHardware(cfg);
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
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: false,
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
  ["provider", "dryRun", "mode", "confirmAll", "geminiModel", "groqModel", "ollamaBase", "ollamaModel", "lmstudioBase", "lmstudioModel", "openaiBase", "openaiModel", "tts"].forEach(function (key) {
    current[key] = key === "geminiModel" && !cfg.geminiModelPin ? "auto" : cfg[key];
  });
  fs.writeFileSync(file, JSON.stringify(current, null, 2));
}

function stopAll(message) {
  followUp = null;
  showMarks = false;
  if (controller) controller.abort();
  if (pendingConfirm) {
    pendingConfirm(false);
    pendingConfirm = null;
  }
  send(overlay, "pointer", { type: "hide" });
  send(bar, "talk-cancel", {});
  const line = message || "Stopped.";
  send(bar, "status", { status: "stopped", plan: { say: line, lines: [line], risk: { risky: false, reasons: [] } } });
  if (message) say(message);
}

function queueUtterance(text) {
  const goal = String(text || "").trim();
  if (!goal) return;
  if (/^(stop|cancel|never mind|nevermind)$/i.test(goal)) {
    stopAll("Stopped.");
    return;
  }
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

function showBar() {
  if (!bar || bar.isDestroyed()) createBar();
  if (bar.isMinimized()) bar.restore();
  bar.show();
  bar.focus();
  return bar;
}

function showAndTalk() {
  const win = showBar();
  if (talkArmed) return;
  talkArmed = true;
  const deliver = function () {
    talkArmed = false;
    if (!win.isDestroyed()) send(win, "talk-toggle", {});
  };
  if (win.isDestroyed()) {
    talkArmed = false;
    return;
  }
  if (win.webContents.isLoading()) {
    win.webContents.once("did-finish-load", deliver);
    win.webContents.once("did-fail-load", function () { talkArmed = false; });
    win.once("closed", function () { talkArmed = false; });
  } else {
    deliver();
  }
}

function waitForConfirm(outcome) {
  send(bar, "status", outcome);
  return new Promise(function (resolve) { pendingConfirm = resolve; });
}

async function handleGoal(goal, extra) {
  const opts = extra || {};
  if (!opts.follow) followUp = null;
  const mine = ++taskGeneration;
  if (controller) controller.abort();
  if (pendingConfirm) {
    pendingConfirm(false);
    pendingConfirm = null;
  }
  busy = true;
  showMarks = false;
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
      signal: signal,
      screen: opts.screen,
      capture: opts.screen ? null : captureForTask,
      executor: new PlatformExecutor({
        platform: process.platform,
        scaleFactor: function () { return displayScale; },
      }),
      model: {
        plan: async function (input) {
          const shot = input.screen || {};
          const hw = await ensureHardware();
          if (hw && hw.plan) {
            try {
              return await planLocal(cfg, hw, {
                goal: input.goal,
                history: input.history || [],
                unchanged: Boolean(input.unchanged),
                signal: signal,
                screen: shot,
              });
            } catch (err) {
              if (signal.aborted || err.name === "AbortError") throw err;
              if (!(cfg.keys && cfg.keys.gemini)) throw err;
            }
          }
          return planWithProvider(cfg, {
            goal: input.goal,
            jpegBase64: shot.jpegBase64 || (shot.frames && shot.frames[shot.frames.length - 1]) || "",
            history: input.history || [],
            unchanged: Boolean(input.unchanged),
          });
        },
      },
      onAction: async function (action) {
        if (action.op === "say") say(action.text);
        if (action.op === "highlight" || action.op === "draw") {
          showMarks = true;
          if (overlay && !overlay.isDestroyed()) {
            overlay.showInactive();
            send(overlay, "pointer", {
              type: "mark",
              shape: action.op === "draw" ? "line" : "box",
              x: action.px,
              y: action.py,
              x2: action.px2,
              y2: action.py2,
              label: action.label || "",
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
          if (!overlay.isDestroyed() && !showMarks) overlay.hide();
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
        if (mine === taskGeneration) send(bar, "status", update);
      },
    });
    if (mine !== taskGeneration || signal.aborted) return outcome;
    send(bar, "status", outcome);
    if (outcome.plan && outcome.plan.say) say(outcome.plan.say);
    return outcome;
  } catch (err) {
    if (signal.aborted || err.name === "AbortError") {
      return { status: "stopped", plan: { say: "Stopped.", lines: [], risk: { risky: false, reasons: [] } } };
    }
    const failure = { status: "error", plan: { say: err.message, lines: [], risk: { risky: false, reasons: [] } } };
    if (mine === taskGeneration) send(bar, "status", failure);
    return failure;
  } finally {
    if (mine === taskGeneration) {
      stopWatch();
      stopMouseGuard();
      busy = false;
      const next = followUp;
      followUp = null;
      if (next) {
        handleGoal(next, { follow: true });
      } else {
        showMarks = false;
        restoreChrome();
        send(overlay, "pointer", { type: "hide" });
      }
    }
  }
}

function registerShortcuts() {
  globalShortcut.unregisterAll();
  const failed = registerAppShortcuts(globalShortcut, {
    show: showBar,
    talk: showAndTalk,
    openTalk: showAndTalk,
    stop: stopAll,
  });
  if (failed.length) console.error("Jal could not register shortcuts: " + failed.join(", "));
  return failed;
}

app.whenReady().then(async function () {
  allowMicrophone(session.defaultSession);
  createOverlay();
  createBar();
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
  await listen(bridge);
  broadcastState();
  ensureHardware();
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

app.on("will-quit", function () {
  globalShortcut.unregisterAll();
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
  if (next.provider) cfg.provider = next.provider;
  if (typeof next.dryRun === "boolean") cfg.dryRun = next.dryRun;
  if (next.mode === "guide" || next.mode === "act") cfg.mode = next.mode;
  if (typeof next.confirmAll === "boolean") cfg.confirmAll = next.confirmAll;
  if (typeof next.geminiModel === "string" && next.geminiModel.trim()) {
    const model = next.geminiModel.trim();
    cfg.geminiModel = model === "auto" || model === "gemini-2.0-flash" ? "auto" : model;
    cfg.geminiModelPin = cfg.geminiModel !== "auto";
    cfg.geminiResolved = cfg.geminiModelPin ? cfg.geminiModel : "";
  }
  ["groqModel", "ollamaModel", "lmstudioModel", "openaiModel", "ollamaBase", "lmstudioBase", "openaiBase"].forEach(function (key) {
    if (typeof next[key] === "string" && next[key].trim()) cfg[key] = next[key].trim();
  });
  saveSettings();
  broadcastState();
  return publicConfig(cfg);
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
