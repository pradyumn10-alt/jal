/**
 * Pick a Gemini model that exists now, including names this build has never seen.
 * A saved name is used until Gemini says that model is gone.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { rememberGeminiModel } = require("./config");

const AUTO_GEMINI_MODEL = "auto";
const RETIRED_GEMINI_DEFAULT = "gemini-2.0-flash";
const MODEL_ID = /^[A-Za-z0-9_.:/+-]{1,160}$/;

function redact(text) {
  return String(text || "")
    .replace(/key=[^&\s]+/gi, "key=REDACTED")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer REDACTED")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "REDACTED");
}

function geminiError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function cleanModelId(id) {
  const name = String(id || "").trim().replace(/^models\//, "").replace(/[.,);:\]]+$/, "");
  if (!MODEL_ID.test(name) || name === AUTO_GEMINI_MODEL) return "";
  return name;
}

function isPinned(cfg) {
  if (cfg && cfg.geminiModelPin === true) return true;
  if (cfg && cfg.geminiModelPin === false) return false;
  const name = cleanModelId(cfg && cfg.geminiModel);
  return Boolean(name) && name !== RETIRED_GEMINI_DEFAULT;
}

function errorMessage(body) {
  const text = String(body || "");
  try {
    const payload = JSON.parse(text);
    if (payload.error && payload.error.message) return String(payload.error.message);
  } catch (err) {
    return text;
  }
  return text;
}

function replacementFromError(body, failedId) {
  const message = errorMessage(body);
  const failed = cleanModelId(failedId);
  const directed = message.match(/use\s+models\/([A-Za-z0-9][A-Za-z0-9._-]*)/i);
  if (directed) {
    const named = cleanModelId(directed[1]);
    if (named && named !== failed) return named;
  }
  const re = /models\/([A-Za-z0-9][A-Za-z0-9._-]*)/g;
  let match;
  while ((match = re.exec(message))) {
    const named = cleanModelId(match[1]);
    if (named && named !== failed) return named;
  }
  return "";
}

function modelIdOf(model) {
  if (!model) return "";
  if (typeof model === "string") return cleanModelId(model);
  return cleanModelId(model.name || model.baseModelId || "");
}

function supportsGenerate(model) {
  if (typeof model === "string") return true;
  const methods = model.supportedGenerationMethods || model.supportedActions || [];
  if (!methods.length) return true;
  return methods.some(function (method) {
    return String(method).toLowerCase().replace(/_/g, "") === "generatecontent";
  });
}

function blockedKind(id) {
  return /embedding|imagen|aqa|\bveo\b|text-to-speech|\btts\b/.test(String(id).toLowerCase());
}

function versionParts(id) {
  const parts = String(id).match(/\d+/g);
  if (!parts) return [];
  const numbers = parts.map(Number);
  if (numbers.length >= 3 && /-\d+$/.test(id)) numbers.pop();
  return numbers;
}

function compareVersion(a, b) {
  const av = versionParts(a);
  const bv = versionParts(b);
  const length = Math.max(av.length, bv.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (av[i] || 0) - (bv[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

function tier(id) {
  const lower = String(id).toLowerCase();
  const flash = lower.indexOf("flash") !== -1;
  const lite = lower.indexOf("lite") !== -1;
  const preview = /preview|experimental|-exp|exp\d/.test(lower);
  if (flash && !lite && !preview) return 3;
  if (flash && !lite) return 2;
  if (flash) return 1;
  return 0;
}

function pickGeminiModel(models, exclude) {
  const skip = {};
  (exclude || []).forEach(function (id) {
    const clean = cleanModelId(id);
    if (clean) skip[clean] = true;
  });
  const candidates = [];
  (models || []).forEach(function (model) {
    const id = modelIdOf(model);
    if (!id || skip[id] || blockedKind(id) || !supportsGenerate(model)) return;
    candidates.push(id);
  });
  candidates.sort(function (a, b) {
    const tierDiff = tier(b) - tier(a);
    if (tierDiff) return tierDiff;
    const versionDiff = compareVersion(b, a);
    if (versionDiff) return versionDiff;
    return a.length - b.length;
  });
  return candidates[0] || "";
}

async function listGeminiModels(apiKey, fetchFn) {
  const models = [];
  let pageToken = "";
  for (let page = 0; page < 5; page += 1) {
    let url = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100";
    if (pageToken) url += "&pageToken=" + encodeURIComponent(pageToken);
    if (url.indexOf("key=") !== -1) throw geminiError("Gemini model list refused an unsafe URL.", "gemini_url");
    let response;
    try {
      response = await fetchFn(url, { method: "GET", headers: { "x-goog-api-key": apiKey } });
    } catch (err) {
      throw geminiError("Couldn't list Gemini models. " + redact(err && err.message), "network");
    }
    const raw = await response.text();
    if (!response.ok) {
      throw geminiError("Couldn't list Gemini models: " + redact(raw).slice(0, 180), "gemini_list");
    }
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch (err) {
      throw geminiError("Gemini model list was not JSON.", "gemini_list");
    }
    (payload.models || []).forEach(function (model) { models.push(model); });
    pageToken = payload.nextPageToken || "";
    if (!pageToken) break;
  }
  return models;
}

async function discoverGeminiModel(cfg, fetchFn, exclude) {
  const key = cfg && cfg.keys && cfg.keys.gemini;
  if (!key) throw geminiError("gemini needs an API key in the environment or a gitignored config file", "no_key");
  const models = await listGeminiModels(key, fetchFn);
  const picked = pickGeminiModel(models, exclude);
  if (!picked) throw geminiError("Gemini did not list a model that can generate content.", "gemini_model");
  return picked;
}

async function resolveGeminiModel(cfg, fetchFn) {
  if (isPinned(cfg)) return cleanModelId(cfg.geminiModel);
  if (cfg.geminiResolved) return cfg.geminiResolved;
  const found = await discoverGeminiModel(cfg, fetchFn, []);
  cfg.geminiResolved = found;
  return found;
}

async function postGemini(cfg, fetchImpl, makeRequest) {
  const fetchFn = fetchImpl || fetch;
  let model = await resolveGeminiModel(cfg, fetchFn);
  const tried = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    tried.push(model);
    const request = makeRequest(model);
    if (!request || String(request.url || "").indexOf("key=") !== -1) {
      throw geminiError("Gemini refused an unsafe URL.", "gemini_url");
    }
    let response;
    try {
      response = await fetchFn(request.url, {
        method: request.method || "POST",
        headers: request.headers,
        body: request.body == null || typeof request.body === "string" ? request.body : JSON.stringify(request.body),
      });
    } catch (err) {
      throw geminiError("gemini request failed: " + redact(err && err.message), "network");
    }
    const raw = await response.text();
    if (response.ok) return raw;
    let next = "";
    if (response.status === 429) {
      throw geminiError("Gemini is rate limiting requests. Jal will keep trying a local model when Ollama is up.", "rate_limit");
    }
    if (response.status === 404) {
      const named = replacementFromError(raw, model);
      if (named && tried.indexOf(named) === -1) next = named;
      if (!next) next = await discoverGeminiModel(cfg, fetchFn, tried);
    }
    if (!next || tried.indexOf(next) !== -1) {
      throw geminiError("gemini returned " + response.status + ": " + redact(raw).slice(0, 240), "provider_status");
    }
    rememberGeminiModel(cfg, next);
    model = next;
  }
  throw geminiError("Gemini model could not be resolved.", "gemini_model");
}

module.exports = {
  AUTO_GEMINI_MODEL: AUTO_GEMINI_MODEL,
  RETIRED_GEMINI_DEFAULT: RETIRED_GEMINI_DEFAULT,
  isPinned: isPinned,
  replacementFromError: replacementFromError,
  pickGeminiModel: pickGeminiModel,
  postGemini: postGemini,
  resolveGeminiModel: resolveGeminiModel,
};
