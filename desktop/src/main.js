/**
 * Jal desktop shell. Windows and macOS are equal targets.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { app, BrowserWindow, globalShortcut, ipcMain, screen, desktopCapturer, systemPreferences, shell, session } = require("electron");
const fs = require("fs");
const path = require("path");
const { loadConfig, publicConfig, configDir } = require("./config");
const { runTurn } = require("./planner");
const { planWithProvider } = require("./providers");
const { PlatformExecutor } = require("./executor");
const { startBridge, listen, pairingCode } = require("./bridge");
const { transcribe } = require("./speech");
const { registerAppShortcuts, ACCELERATORS } = require("./shortcuts");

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

function broadcastState() {
  send(bar, "state", Object.assign(publicConfig(cfg), { pairingCode: code }));
}

async function captureScreen() {
  const display = screen.getPrimaryDisplay();
  const sources = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: 1280, height: 720 },
  });
  const source = sources[0];
  const jpeg = source ? source.thumbnail.toJPEG(70) : Buffer.alloc(0);
  return {
    width: display.size.width,
    height: display.size.height,
    scaleFactor: display.scaleFactor || 1,
    originX: display.bounds.x,
    originY: display.bounds.y,
    jpegBase64: jpeg.length ? jpeg.toString("base64") : "",
  };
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

function stopAll() {
  if (controller) controller.abort();
  if (pendingConfirm) {
    pendingConfirm(false);
    pendingConfirm = null;
  }
  send(overlay, "pointer", { type: "hide" });
  send(bar, "talk-cancel", {});
  send(bar, "status", { status: "stopped", plan: { say: "Stopped.", lines: [], risk: { risky: false, reasons: [] } } });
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
  if (busy) stopAll();
  busy = true;
  controller = new AbortController();
  const signal = controller.signal;
  try {
    const shot = opts.screen || await captureScreen();
    const dryRun = typeof opts.dryRun === "boolean" ? opts.dryRun : cfg.dryRun;
    const mode = opts.mode === "guide" || opts.mode === "act" ? opts.mode : cfg.mode;
    const turn = {
      goal: goal,
      screen: shot,
      dryRun: dryRun,
      mode: mode,
      confirmAll: cfg.confirmAll,
      signal: signal,
      executor: new PlatformExecutor({ platform: process.platform, scaleFactor: shot.scaleFactor || 1 }),
      model: {
        plan: function (input) {
          return planWithProvider(cfg, { goal: input.goal, jpegBase64: shot.jpegBase64 });
        },
      },
      onAction: async function (action) {
        if (action.op === "say") send(bar, "say", action.text);
        if (overlay && action.px != null) {
          send(overlay, "pointer", {
            type: "fly",
            x: action.px - (shot.originX || 0),
            y: action.py - (shot.originY || 0),
            click: action.op === "click" || action.op === "double_click" || action.op === "right_click",
            label: action.label || "",
          });
          await new Promise(function (resolve) { setTimeout(resolve, 180); });
        }
      },
    };
    let outcome = await runTurn(turn);
    if (outcome.status === "needs_confirmation") {
      const allowed = await waitForConfirm(outcome);
      pendingConfirm = null;
      if (!allowed || signal.aborted) return { status: "cancelled", plan: outcome.plan, executed: [] };
      outcome = await runTurn(Object.assign({}, turn, {
        confirm: true,
        prepared: { say: outcome.plan.say, actions: outcome.plan.actions },
      }));
    }
    send(bar, "status", outcome);
    if (outcome.plan && outcome.plan.say) send(bar, "say", outcome.plan.say);
    return outcome;
  } catch (err) {
    const failure = { status: "error", plan: { say: err.message, lines: [], risk: { risky: false, reasons: [] } } };
    send(bar, "status", failure);
    return failure;
  } finally {
    busy = false;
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
  return Object.assign(publicConfig(cfg), { pairingCode: code, permissions: macPermissions() });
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

ipcMain.handle("transcribe", function (_event, bytes, mime) {
  const data = Buffer.from(bytes);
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
