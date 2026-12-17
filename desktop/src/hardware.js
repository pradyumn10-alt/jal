/**
 * Local model choice and the Ollama chat call for the laptop GPU.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * Checked on the laptop with ollama show, 16 Dec 2026:
 * lfm3-omni sees, hears, and has spoken voices. lfm3-audio hears and speaks
 * but does not see. gemma4:12b sees and hears, and it thinks.
 * Ollama's chat API does not accept a video stream. Recent JPEGs are the
 * closest input that API actually runs. WAV is sent in the images field
 * because the audio field is ignored. The reply is text; the system voice
 * speaks it. The model's own speech channel is not a live duplex stream.
 */

const { plannerPrompt } = require("./prompt");
const { parsePlan } = require("./actions");

const REALTIME_BYTES = 12 * 1024 * 1024 * 1024;
const PLAN_TIMEOUT_MS = 8000;

const KNOWN = [
  { match: "lfm3-omni", sees: true, hears: true },
  { match: "lfm3-audio", sees: false, hears: true },
  { match: "qwen3.5:4b", sees: true, hears: false },
  { match: "gemma4:12b", sees: true, hears: true },
];

function nameMatches(name, match) {
  const value = String(name || "").toLowerCase();
  const wanted = String(match || "").toLowerCase();
  return value === wanted || value.startsWith(wanted + ":") || value.startsWith(wanted + "-");
}

function fits(model) {
  const size = Number(model && model.size) || 0;
  return size === 0 || size <= REALTIME_BYTES;
}

function pickHardware(models) {
  const installed = (models || []).filter(fits);
  let plan = null;
  let hear = null;
  KNOWN.forEach(function (spec) {
    const found = installed.find(function (item) { return nameMatches(item.name, spec.match); });
    if (!found) return;
    if (spec.sees && !plan) plan = found.name;
    if (spec.hears && !hear) hear = found.name;
  });
  if (!plan && !hear) return null;
  let note = "No installed vision model fits in 12 GB.";
  if (plan && nameMatches(plan, "gemma4:12b")) {
    note = "Local gemma4:12b sees and hears. It thinks before it answers, so it is slower than lfm3-omni. Ollama still does not accept a live video stream.";
  } else if (plan) {
    note = "Local " + plan + " looks at recent screenshots. Ollama does not accept a live video stream from this model.";
  }
  return { plan: plan, hear: hear, note: note };
}

function ollamaOrigin(base) {
  const url = new URL(base || "http://127.0.0.1:11434/v1");
  return url.origin;
}

function bareBase64(value) {
  const text = String(value || "");
  const comma = text.indexOf(",");
  if (text.slice(0, 5) === "data:" && comma >= 0) return text.slice(comma + 1);
  return text;
}

function framesForModel(shots) {
  const list = (shots || []).filter(function (shot) { return shot && shot.jpegBase64; });
  if (!list.length) return [];
  const newest = list[list.length - 1];
  let older = list.length >= 3 ? list[list.length - 3] : list[0];
  if (newest.at) {
    const target = newest.at - 800;
    for (let i = list.length - 2; i >= 0; i -= 1) {
      if (list[i].at && list[i].at <= target) {
        older = list[i];
        break;
      }
    }
  }
  if (older === newest || older.jpegBase64 === newest.jpegBase64) return [newest.jpegBase64];
  return [older.jpegBase64, newest.jpegBase64];
}

function createFrameRing(limit) {
  const frames = [];
  const cap = limit || 12;
  return {
    push: function (shot) {
      if (!shot) return;
      frames.push(shot);
      while (frames.length > cap) frames.shift();
    },
    all: function () { return frames.slice(); },
  };
}

function mouseShouldStop(anchor, current, ownUntil, now, threshold) {
  if (!anchor || !current) return false;
  if (now < ownUntil) return false;
  const dx = Number(current.x) - Number(anchor.x);
  const dy = Number(current.y) - Number(anchor.y);
  return Math.hypot(dx, dy) >= (threshold || 24);
}

function deliberateMouseMove(previous, current, ownUntil, now, threshold, windowMs) {
  if (!previous || !current) return false;
  if (ownUntil && now < ownUntil) return false;
  const dt = now - Number(previous.at || 0);
  const limit = windowMs || 150;
  if (!(dt > 0 && dt <= limit)) return false;
  const dx = Number(current.x) - Number(previous.x);
  const dy = Number(current.y) - Number(previous.y);
  return Math.hypot(dx, dy) >= (threshold || 24);
}

function activeEngine(cfg, hardware) {
  if (hardware && hardware.plan) {
    const saved = cfg && cfg.provider ? cfg.provider : "";
    return {
      provider: "ollama",
      model: hardware.plan,
      fallback: saved && saved !== "ollama" ? saved : "",
    };
  }
  return {
    provider: (cfg && cfg.provider) || "gemini",
    model: "",
    fallback: "",
  };
}

async function probeHardware(cfg, fetchImpl) {
  if (process.env.JAL_LOCAL === "0") return null;
  const fetchFn = fetchImpl || fetch;
  const origin = ollamaOrigin(cfg && cfg.ollamaBase);
  let response;
  try {
    response = await fetchFn(origin + "/api/tags", { method: "GET" });
  } catch (err) {
    return null;
  }
  if (!response || !response.ok) return null;
  let payload;
  try {
    payload = typeof response.json === "function" ? await response.json() : JSON.parse(await response.text());
  } catch (err) {
    return null;
  }
  const models = (payload && payload.models || []).map(function (item) {
    return { name: item.name || item.model || "", size: Number(item.size) || 0 };
  });
  const choice = pickHardware(models);
  if (!choice) return null;
  choice.installed = models.map(function (item) { return item.name; });
  return choice;
}

function reconcileOllamaModel(saved, installed, picked) {
  if (!picked) return "";
  const names = installed || [];
  const wanted = String(saved || "").trim();
  if (!wanted) return picked;
  const hit = names.some(function (name) {
    const value = String(name || "");
    return value === wanted || value.split(":")[0] === wanted.split(":")[0];
  });
  return hit ? "" : picked;
}

function ollamaLoadError(status, raw) {
  const text = String(raw || "").replace(/\s+/g, " ").trim();
  const broken = status >= 500 || /CUDA error|kernel image is invalid|llama-server|unable to load model/i.test(text);
  if (!broken) return null;
  const error = new Error(text.slice(0, 280) || ("Ollama returned " + status));
  error.code = "ollama_load";
  return error;
}

function chatBody(model, content, images) {
  const message = { role: "user", content: content };
  if (images && images.length) message.images = images;
  return {
    model: model,
    stream: false,
    messages: [message],
    options: { temperature: 0, num_predict: 600 },
  };
}

async function ollamaChat(origin, model, content, images, fetchFn, signal, timeoutMs) {
  let response;
  const limit = timeoutMs || PLAN_TIMEOUT_MS;
  try {
    const timeout = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(limit) : null;
    const linked = signal && timeout && AbortSignal.any ? AbortSignal.any([signal, timeout]) : (signal || timeout);
    response = await fetchFn(origin + "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(chatBody(model, content, images)),
      signal: linked || undefined,
    });
  } catch (err) {
    if (err && (err.name === "AbortError" || err.name === "TimeoutError")) {
      if (signal && signal.aborted) throw err;
      const error = new Error("Ollama took too long (" + Math.round(limit / 1000) + "s), so Jal stopped waiting. Gemini can still answer if a key is set.");
      error.code = "timeout";
      throw error;
    }
    const error = new Error("Ollama didn't connect at " + origin + ".");
    error.code = "network";
    throw error;
  }
  const raw = await response.text();
  const loaded = ollamaLoadError(response.status, raw);
  if (loaded) throw loaded;
  if (!response.ok) {
    const error = new Error("Ollama returned " + response.status + ": " + String(raw || "").slice(0, 180));
    error.code = "provider_status";
    throw error;
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    const error = new Error("Ollama returned something Jal couldn't read.");
    error.code = "provider_body";
    throw error;
  }
  const message = payload && payload.message;
  return message && message.content ? String(message.content) : "";
}

async function planLocal(cfg, hardware, input, fetchImpl) {
  if (!hardware || !hardware.plan) {
    const error = new Error("no local vision model");
    error.code = "no_model";
    throw error;
  }
  const shot = input && input.screen || {};
  const listed = (shot.frames && shot.frames.length) ? shot.frames : (shot.jpegBase64 ? [shot.jpegBase64] : []);
  const images = listed.map(bareBase64).filter(Boolean).slice(0, 2);
  if (shot.crop) images.push(bareBase64(shot.crop));
  const prompt = "Respond in text.\n" + plannerPrompt(input.goal, {
    history: input.history || [],
    unchanged: Boolean(input.unchanged),
    frames: images.length,
    point: input.point || shot.point || null,
    crop: Boolean(shot.crop),
  });
  const text = await ollamaChat(
    ollamaOrigin(cfg && cfg.ollamaBase),
    hardware.plan,
    prompt,
    images,
    fetchImpl || fetch,
    input && input.signal
  );
  return parsePlan(text);
}

module.exports = {
  REALTIME_BYTES: REALTIME_BYTES,
  PLAN_TIMEOUT_MS: PLAN_TIMEOUT_MS,
  reconcileOllamaModel: reconcileOllamaModel,
  ollamaLoadError: ollamaLoadError,
  pickHardware: pickHardware,
  ollamaOrigin: ollamaOrigin,
  framesForModel: framesForModel,
  createFrameRing: createFrameRing,
  mouseShouldStop: mouseShouldStop,
  deliberateMouseMove: deliberateMouseMove,
  activeEngine: activeEngine,
  probeHardware: probeHardware,
  chatBody: chatBody,
  planLocal: planLocal,
  ollamaChat: ollamaChat,
  bareBase64: bareBase64,
};
