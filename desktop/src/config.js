/**
 * Config from the environment and optional gitignored JSON.
 * API keys are never printed back.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const DEFAULTS = {
  provider: "gemini",
  geminiModel: "auto",
  groqModel: "llama-3.3-70b-versatile",
  groqWhisperModel: "whisper-large-v3-turbo",
  ollamaBase: "http://127.0.0.1:11434/v1",
  ollamaModel: "lfm3-omni",
  lmstudioBase: "http://127.0.0.1:1234/v1",
  lmstudioModel: "local-model",
  openaiBase: "https://api.openai.com/v1",
  openaiModel: "gpt-4o-mini",
  dryRun: true,
  alwaysOnMic: true,
  mode: "act",
  confirmAll: false,
  whisperUrl: "http://127.0.0.1:8178/v1/audio/transcriptions",
  port: 47321,
  maxActions: 8,
  tts: "auto",
  ttsVoice: "af_heart",
  ttsSpeed: 1,
  pace: "careful",
  webcam: false,
};

function configDir() {
  if (process.platform === "win32") {
    return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Jal");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "Jal");
  }
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"), "jal");
}

function readJson(file) {
  if (!file || !fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function loadConfig(options) {
  const opts = options || {};
  const env = opts.env || process.env;
  const files = opts.files || (opts.isolated ? [] : [
    path.join(configDir(), "config.json"),
    path.resolve(opts.cwd || process.cwd(), "jal.config.json"),
  ]);
  let merged = Object.assign({}, DEFAULTS);
  let configFile = "";
  files.forEach(function (file) {
    if (fs.existsSync(file)) configFile = file;
    merged = Object.assign(merged, readJson(file));
  });
  if (!opts.isolated && !configFile) configFile = path.join(configDir(), "config.json");
  if (env.JAL_PROVIDER) merged.provider = env.JAL_PROVIDER;
  if (env.JAL_MODEL) {
    if (merged.provider === "gemini") merged.geminiModel = env.JAL_MODEL;
    if (merged.provider === "groq") merged.groqModel = env.JAL_MODEL;
    if (merged.provider === "ollama") merged.ollamaModel = env.JAL_MODEL;
    if (merged.provider === "lmstudio") merged.lmstudioModel = env.JAL_MODEL;
    if (merged.provider === "openai") merged.openaiModel = env.JAL_MODEL;
  }
  if (env.JAL_DRY_RUN === "0") merged.dryRun = false;
  if (env.JAL_DRY_RUN === "1") merged.dryRun = true;
  if (env.JAL_ALWAYS_ON === "1") merged.alwaysOnMic = true;
  if (env.JAL_ALWAYS_ON === "0") merged.alwaysOnMic = false;
  merged.alwaysOnMic = merged.alwaysOnMic === true;
  if (env.JAL_MODE === "guide" || env.JAL_MODE === "act") merged.mode = env.JAL_MODE;
  if (env.OLLAMA_BASE) merged.ollamaBase = env.OLLAMA_BASE;
  if (env.LMSTUDIO_BASE) merged.lmstudioBase = env.LMSTUDIO_BASE;
  if (env.OPENAI_BASE_URL) merged.openaiBase = env.OPENAI_BASE_URL;
  if (env.JAL_WHISPER_URL) merged.whisperUrl = env.JAL_WHISPER_URL;
  merged.keys = {
    gemini: env.GEMINI_API_KEY || merged.GEMINI_API_KEY || "",
    groq: env.GROQ_API_KEY || merged.GROQ_API_KEY || "",
    openai: env.OPENAI_API_KEY || merged.OPENAI_API_KEY || "",
  };
  delete merged.GEMINI_API_KEY;
  delete merged.GROQ_API_KEY;
  delete merged.OPENAI_API_KEY;
  const fromEnv = Boolean(env.JAL_MODEL) && merged.provider === "gemini";
  const requested = String(merged.geminiModel || "auto").trim() || "auto";
  const legacyDefault = !fromEnv && requested === "gemini-2.0-flash";
  if (fromEnv && requested !== "auto") {
    merged.geminiModel = requested;
    merged.geminiModelPin = true;
    merged.geminiResolved = requested;
  } else if (legacyDefault || requested === "auto") {
    merged.geminiModel = "auto";
    merged.geminiModelPin = false;
    merged.geminiResolved = "";
  } else {
    merged.geminiModel = requested;
    merged.geminiModelPin = true;
    merged.geminiResolved = requested;
  }
  merged.configFile = opts.isolated ? "" : configFile;
  return merged;
}

function rememberGeminiModel(cfg, modelId) {
  const id = String(modelId || "").trim();
  if (!id || !cfg) return;
  cfg.geminiResolved = id;
  if (!cfg.geminiModelPin) return;
  cfg.geminiModel = id;
  if (!cfg.configFile) return;
  let current = {};
  if (fs.existsSync(cfg.configFile)) {
    try { current = JSON.parse(fs.readFileSync(cfg.configFile, "utf8")); } catch (err) { current = {}; }
  }
  if (current.geminiModel === id) return;
  current.geminiModel = id;
  fs.mkdirSync(path.dirname(cfg.configFile), { recursive: true });
  const temp = cfg.configFile + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(current, null, 2));
  fs.renameSync(temp, cfg.configFile);
}

function publicConfig(cfg) {
  return {
    provider: cfg.provider,
    geminiModel: cfg.geminiModelPin ? cfg.geminiModel : (cfg.geminiResolved || "auto"),
    groqModel: cfg.groqModel,
    ollamaBase: cfg.ollamaBase,
    ollamaModel: cfg.ollamaModel,
    lmstudioBase: cfg.lmstudioBase,
    lmstudioModel: cfg.lmstudioModel,
    openaiBase: cfg.openaiBase,
    openaiModel: cfg.openaiModel,
    dryRun: cfg.dryRun,
    alwaysOnMic: cfg.alwaysOnMic === true,
    onlyMyVoice: cfg.onlyMyVoice !== false,
    onboarded: cfg.onboarded === true,
    mode: cfg.mode,
    confirmAll: cfg.confirmAll,
    port: cfg.port,
    tts: cfg.tts,
    ttsVoice: cfg.ttsVoice || "af_heart",
    ttsSpeed: cfg.ttsSpeed || 1,
    pace: cfg.pace === "fast" ? "fast" : "careful",
    webcam: cfg.webcam === true,
    keys: {
      gemini: Boolean(cfg.keys && cfg.keys.gemini),
      groq: Boolean(cfg.keys && cfg.keys.groq),
      openai: Boolean(cfg.keys && cfg.keys.openai),
    },
  };
}

module.exports = {
  DEFAULTS: DEFAULTS,
  configDir: configDir,
  loadConfig: loadConfig,
  publicConfig: publicConfig,
  rememberGeminiModel: rememberGeminiModel,
};
