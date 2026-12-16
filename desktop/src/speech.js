/**
 * Speech transcription.
 * Gemini when GEMINI_API_KEY is set (the same key planning uses),
 * otherwise Groq Whisper, otherwise a local Whisper server.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { redact } = require("./providers");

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

function geminiTranscriptRequest(cfg, bytes, mime) {
  const model = cfg.geminiModel || "gemini-2.0-flash";
  const data = Buffer.from(bytes).toString("base64");
  return {
    url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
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

async function readError(response) {
  const text = await response.text();
  let detail = text;
  try {
    const payload = JSON.parse(text);
    if (payload.error && payload.error.message) detail = payload.error.message;
    else if (payload.error && payload.error.error && payload.error.error.message) detail = payload.error.error.message;
  } catch (err) {
    detail = text;
  }
  return redact(detail).replace(/\s+/g, " ").trim().slice(0, 180);
}

async function transcribeGemini(cfg, bytes, mime, fetchFn) {
  const request = geminiTranscriptRequest(cfg, bytes, mime);
  if (request.url.indexOf("key=") !== -1) throw fail("Gemini transcription refused an unsafe URL.", "stt_failed");
  let response;
  try {
    response = await fetchFn(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
    });
  } catch (err) {
    throw fail("Gemini transcription didn't connect. Check the network, or type instead.", "stt_unreachable");
  }
  if (!response.ok) {
    const detail = await readError(response);
    throw fail("Gemini transcription failed" + (detail ? ": " + detail : "."), "stt_failed");
  }
  let payload;
  try {
    payload = JSON.parse(await response.text());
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

async function transcribe(cfg, bytes, mime, fetchImpl) {
  const fetchFn = fetchImpl || fetch;
  if (!bytes || !Buffer.byteLength(bytes)) {
    throw fail("The recording was empty. Hold Talk a little longer, or type instead.", "stt_empty");
  }
  if (Buffer.byteLength(bytes) > MAX_AUDIO_BYTES) {
    throw fail("That recording is too long. Hold Talk for a shorter phrase.", "stt_too_big");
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
