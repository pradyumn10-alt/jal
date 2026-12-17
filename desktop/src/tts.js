/**
 * On-device US English speech. Kokoro-82M is preferred. Piper en_US is
 * the fallback. Windows natural voices are used only when neither model
 * is on disk. Models download into the Jal voices folder on first use.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const path = require("path");

const DEFAULT_VOICE = "af_heart";
const DEFAULT_SPEED = 1;

const KOKORO_VOICES = [
  { id: "af_heart", label: "Heart", locale: "en-US", gender: "female" },
  { id: "af_bella", label: "Bella", locale: "en-US", gender: "female" },
  { id: "am_michael", label: "Michael", locale: "en-US", gender: "male" },
  { id: "am_adam", label: "Adam", locale: "en-US", gender: "male" },
];

const PIPER_VOICES = [
  { id: "en_US-lessac-high", label: "Lessac", locale: "en-US", gender: "female" },
  { id: "en_US-ryan-high", label: "Ryan", locale: "en-US", gender: "male" },
];

const KOKORO = {
  name: "kokoro-en-v0_19",
  url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2",
};

function voicesDir(configDir) {
  return path.join(configDir, "voices");
}

function clampSpeed(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_SPEED;
  return Math.max(0.7, Math.min(1.4, Math.round(n * 20) / 20));
}

function knownVoice(id) {
  const key = String(id || "").trim();
  return KOKORO_VOICES.concat(PIPER_VOICES).some(function (voice) { return voice.id === key; });
}

function piperFor(voiceId) {
  return String(voiceId || "").indexOf("am_") === 0 ? "en_US-ryan-high" : "en_US-lessac-high";
}

function selectTts(options) {
  const opts = options || {};
  const speed = clampSpeed(opts.speed);
  const requested = knownVoice(opts.voice) ? opts.voice : DEFAULT_VOICE;
  if (opts.mode === "off") return { engine: "off", voice: requested, speed: speed };
  if (opts.mode === "system") return { engine: "system", voice: "en-US", speed: speed, natural: true };
  if (opts.kokoroReady) return { engine: "kokoro", voice: requested, speed: speed };
  if (opts.piperReady) return { engine: "piper", voice: piperFor(requested), speed: speed };
  return { engine: "system", voice: "en-US", speed: speed, natural: true };
}

function splitSentences(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const parts = clean.split(/(?<=[.!?])\s+/).map(function (part) { return part.trim(); }).filter(Boolean);
  return parts.length ? parts : [clean];
}

module.exports = {
  DEFAULT_VOICE: DEFAULT_VOICE,
  DEFAULT_SPEED: DEFAULT_SPEED,
  KOKORO_VOICES: KOKORO_VOICES,
  PIPER_VOICES: PIPER_VOICES,
  KOKORO: KOKORO,
  voicesDir: voicesDir,
  clampSpeed: clampSpeed,
  selectTts: selectTts,
  splitSentences: splitSentences,
  piperFor: piperFor,
};
