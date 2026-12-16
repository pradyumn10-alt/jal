/**
 * Speech transcription.
 * Gemini when GEMINI_API_KEY is set (the same key planning uses),
 * otherwise Groq Whisper, otherwise a local Whisper server.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { redact } = require("./providers");
const { postGemini } = require("./gemini-model");
const { ollamaChat, ollamaOrigin } = require("./hardware");

const MAX_AUDIO_BYTES = 8_000_000;
const TRANSCRIBE_PROMPT = "Transcribe the spoken words in this audio exactly. Reply with only those words. If nobody is speaking, reply with nothing.";

function speechRoute(cfg) {
  const keys = cfg && cfg.keys || {};
  if (keys.gemini) return "gemini";
  if (keys.groq) return "groq";
  if (cfg && cfg.whisperUrl) return "whisper";
  return null;
}

function audioMime(mime) {
  const clean = String(mime || "audio/webm").split(";")[0].trim().toLowerCase();
  if (clean === "audio/wav" || clean === "audio/webm" || clean === "audio/ogg" || clean === "audio/mp4" || clean === "audio/mpeg" || clean === "audio/mp3" || clean === "audio/flac") {
    return clean;
  }
  return "audio/webm";
}

function cleanTranscript(text) {
  let value = String(text || "").replace(/\s+/g, " ").trim();
  value = value.replace(/^```[a-z]*\s*/i, "").replace(/\s*```$/, "").trim();
  value = value.replace(/^(transcript|transcription)\s*:\s*/i, "").trim();
  if (value.length >= 2) {
    const open = value[0];
    const close = value[value.length - 1];
    if ((open === "\"" && close === "\"") || (open === "'" && close === "'")) value = value.slice(1, -1).trim();
  }
  return value;
}

function geminiTranscriptRequest(cfg, bytes, mime, model) {
  const chosen = model || cfg.geminiModel;
  if (!chosen || chosen === "auto") {
    const error = new Error("gemini model is not resolved");
    error.code = "gemini_model";
    throw error;
  }
  const data = Buffer.from(bytes).toString("base64");
  return {
    url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(chosen) + ":generateContent",
    headers: {
      "content-type": "application/json",
      "x-goog-api-key": cfg.keys.gemini,
    },
    body: {
      contents: [{
        role: "user",
        parts: [
          { text: TRANSCRIBE_PROMPT },
          { inline_data: { mime_type: audioMime(mime), data: data } },
        ],
      }],
      generationConfig: { temperature: 0, maxOutputTokens: 400 },
    },
  };
}

function textFromGemini(payload) {
  const parts = payload && payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts;
  if (!parts) return "";
  return cleanTranscript(parts.map(function (part) { return part.text || ""; }).join(""));
}

function fail(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

async function transcribeGemini(cfg, bytes, mime, fetchFn) {
  let raw;
  try {
    raw = await postGemini(cfg, fetchFn, function (model) {
      const request = geminiTranscriptRequest(cfg, bytes, mime, model);
      return {
        url: request.url,
        headers: request.headers,
        body: JSON.stringify(request.body),
      };
    });
  } catch (err) {
    if (err.code === "network") throw fail("Gemini transcription didn't connect. Check the network, or type instead.", "stt_unreachable");
    throw fail(err.message || "Gemini transcription failed.", "stt_failed");
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    throw fail("Gemini transcription returned something Jal couldn't read.", "stt_failed");
  }
  return textFromGemini(payload);
}

async function transcribeWhisper(cfg, bytes, mime, fetchFn, route) {
  const type = audioMime(mime);
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: type }), type === "audio/wav" ? "speech.wav" : "speech.webm");
  const headers = {};
  let url;
  if (route === "groq") {
    form.append("model", cfg.groqWhisperModel || "whisper-large-v3-turbo");
    url = "https://api.groq.com/openai/v1/audio/transcriptions";
    headers.authorization = "Bearer " + cfg.keys.groq;
  } else {
    form.append("model", "whisper");
    url = cfg.whisperUrl;
  }
  let response;
  try {
    response = await fetchFn(url, { method: "POST", headers: headers, body: form });
  } catch (err) {
    if (route === "groq") throw fail("Groq transcription didn't connect. Check the network, or type instead.", "stt_unreachable");
    throw fail("Nothing is listening at " + redact(url) + ". Set GEMINI_API_KEY or GROQ_API_KEY, or type instead.", "stt_unreachable");
  }
  const text = await response.text();
  if (!response.ok) {
    const who = route === "groq" ? "Groq" : "Whisper";
    throw fail(who + " transcription failed: " + redact(text).slice(0, 180), "stt_failed");
  }
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (err) {
    throw fail("Whisper transcription returned something Jal couldn't read.", "stt_failed");
  }
  return cleanTranscript(payload.text || "");
}

async function transcribeLocal(cfg, model, bytes, fetchFn) {
  const text = await ollamaChat(
    ollamaOrigin(cfg && cfg.ollamaBase),
    model,
    "Perform ASR in English. Reply with only the spoken words. If nobody is speaking, reply with nothing.",
    [Buffer.from(bytes).toString("base64")],
    fetchFn
  );
  const spoken = cleanTranscript(text);
  if (/^(nothing|silence|no speech|n\/a)$/i.test(spoken)) return "";
  return spoken;
}

async function transcribe(cfg, bytes, mime, fetchImpl, hardware) {
  const fetchFn = fetchImpl || fetch;
  if (!bytes || !Buffer.byteLength(bytes)) {
    throw fail("The recording was empty. Hold Talk a little longer, or type instead.", "stt_empty");
  }
  if (Buffer.byteLength(bytes) > MAX_AUDIO_BYTES) {
    throw fail("That recording is too long. Hold Talk for a shorter phrase.", "stt_too_big");
  }
  if (hardware && hardware.hear && audioMime(mime) === "audio/wav") {
    return transcribeLocal(cfg, hardware.hear, bytes, fetchFn);
  }
  const route = speechRoute(cfg);
  if (!route) {
    throw fail("No speech engine. Set GEMINI_API_KEY or GROQ_API_KEY, or type instead.", "no_stt");
  }
  if (route === "gemini") return transcribeGemini(cfg, bytes, mime, fetchFn);
  return transcribeWhisper(cfg, bytes, mime, fetchFn, route);
}

module.exports = {
  transcribe: transcribe,
  speechRoute: speechRoute,
  audioMime: audioMime,
  MAX_AUDIO_BYTES: MAX_AUDIO_BYTES,
};
