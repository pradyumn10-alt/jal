/**
 * Speech helpers. Groq Whisper when a key is set, otherwise a local Whisper server.
 * Spoken replies use the operating system voice in the window.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { redact } = require("./providers");

async function transcribe(cfg, bytes, mime, fetchImpl) {
  const fetchFn = fetchImpl || fetch;
  const type = mime || "audio/webm";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: type }), type.includes("wav") ? "speech.wav" : "speech.webm");
  form.append("model", cfg.groqWhisperModel || "whisper-large-v3-turbo");
  let url;
  const headers = {};
  if (cfg.keys && cfg.keys.groq) {
    url = "https://api.groq.com/openai/v1/audio/transcriptions";
    headers.authorization = "Bearer " + cfg.keys.groq;
  } else if (cfg.whisperUrl) {
    url = cfg.whisperUrl;
    form.set("model", "whisper");
  } else {
    const error = new Error("No speech engine. Set GROQ_API_KEY or run a local Whisper server, or type instead.");
    error.code = "no_stt";
    throw error;
  }
  const response = await fetchFn(url, { method: "POST", headers: headers, body: form });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error("transcription failed: " + redact(text).slice(0, 180));
    error.code = "stt_failed";
    throw error;
  }
  const payload = JSON.parse(text);
  return String(payload.text || "").trim();
}

module.exports = { transcribe: transcribe };
