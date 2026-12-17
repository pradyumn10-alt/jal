/**
 * Pluggable model backends. Keys stay in environment or a gitignored file.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { plannerPrompt } = require("./prompt");
const { parsePlan } = require("./actions");
const { postGemini } = require("./gemini-model");

const MODEL_ID = /^[A-Za-z0-9_.:/+-]{1,160}$/;

function assertModel(id) {
  if (!MODEL_ID.test(String(id || ""))) {
    const error = new Error("model id is not allowed");
    error.code = "bad_model";
    throw error;
  }
  return id;
}

function assertHttpBase(base) {
  let url;
  try {
    url = new URL(base);
  } catch (err) {
    const error = new Error("model base URL is invalid");
    error.code = "bad_base";
    throw error;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    const error = new Error("model base URL must be http or https");
    error.code = "bad_base";
    throw error;
  }
  return base.replace(/\/$/, "");
}

function redact(text) {
  return String(text || "")
    .replace(/key=[^&\s]+/gi, "key=REDACTED")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer REDACTED")
    .replace(/AIza[0-9A-Za-z\-_]{10,}/g, "REDACTED");
}

function imagePart(jpegBase64) {
  if (!jpegBase64) return null;
  const data = String(jpegBase64).replace(/^data:image\/jpeg;base64,/, "");
  if (!/^[A-Za-z0-9+/=]+$/.test(data) || data.length > 4_000_000) return null;
  return data;
}

function buildRequest(cfg, input) {
  const provider = cfg.provider;
  const goal = input.goal || "";
  const prompt = input.prompt || plannerPrompt(goal, input);
  const jpeg = imagePart(input.jpegBase64);
  if (provider === "mock") {
    return { provider: "mock", mock: true };
  }
  if (provider === "gemini") {
    if (!cfg.geminiModel || cfg.geminiModel === "auto") {
      const error = new Error("gemini model is not resolved");
      error.code = "gemini_model";
      throw error;
    }
    const model = assertModel(cfg.geminiModel);
    const parts = [{ text: prompt }];
    if (jpeg) parts.push({ inline_data: { mime_type: "image/jpeg", data: jpeg } });
    return {
      provider: "gemini",
      url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": cfg.keys && cfg.keys.gemini ? cfg.keys.gemini : "",
      },
      body: {
        contents: [{ role: "user", parts: parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 800, responseMimeType: "application/json" },
      },
    };
  }
  if (provider === "groq" || provider === "ollama" || provider === "lmstudio" || provider === "openai") {
    let base;
    let model;
    let key = "";
    if (provider === "groq") {
      base = "https://api.groq.com/openai/v1";
      model = assertModel(cfg.groqModel || "llama-3.3-70b-versatile");
      key = cfg.keys && cfg.keys.groq ? cfg.keys.groq : "";
    } else if (provider === "ollama") {
      base = assertHttpBase(cfg.ollamaBase || "http://127.0.0.1:11434/v1");
      model = assertModel(cfg.ollamaModel || "lfm3-omni");
    } else if (provider === "lmstudio") {
      base = assertHttpBase(cfg.lmstudioBase || "http://127.0.0.1:1234/v1");
      model = assertModel(cfg.lmstudioModel || "local-model");
    } else {
      base = assertHttpBase(cfg.openaiBase || "https://api.openai.com/v1");
      model = assertModel(cfg.openaiModel || "gpt-4o-mini");
      key = cfg.keys && cfg.keys.openai ? cfg.keys.openai : "";
    }
    const content = [{ type: "text", text: prompt }];
    if (jpeg) content.push({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + jpeg } });
    const headers = { "content-type": "application/json" };
    if (key) headers.authorization = "Bearer " + key;
    return {
      provider: provider,
      url: base + "/chat/completions",
      headers: headers,
      body: {
        model: model,
        temperature: 0.2,
        max_tokens: 800,
        messages: [{ role: "user", content: content }],
      },
    };
  }
  const error = new Error("unknown provider " + provider);
  error.code = "bad_provider";
  throw error;
}

function mockPlan(goal) {
  return {
    say: "Dry demo. I would look at the screen and point near the middle.",
    actions: [{ op: "point", x: 500, y: 400, label: String(goal || "target").slice(0, 40) }],
  };
}

function textFromResponse(provider, payload) {
  if (provider === "gemini") {
    const parts = payload && payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts;
    if (!parts) return "";
    return parts.map(function (part) { return part.text || ""; }).join("");
  }
  const message = payload && payload.choices && payload.choices[0] && payload.choices[0].message;
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  if (Array.isArray(message.content)) {
    return message.content.map(function (part) { return part.text || ""; }).join("");
  }
  return "";
}

async function planWithProvider(cfg, input) {
  if (cfg.provider === "mock") return mockPlan(input.goal);
  const inputOpts = input || {};
  const fetchFn = inputOpts.fetchImpl || fetch;
  if (cfg.provider === "gemini") {
    if (!(cfg.keys && cfg.keys.gemini)) {
      const error = new Error("gemini needs an API key in the environment or a gitignored config file");
      error.code = "no_key";
      throw error;
    }
    const rawText = await postGemini(cfg, fetchFn, function (model) {
      return buildRequest(Object.assign({}, cfg, { geminiModel: model }), inputOpts);
    });
    let geminiPayload;
    try {
      geminiPayload = JSON.parse(rawText);
    } catch (err) {
      const error = new Error("gemini returned non-JSON");
      error.code = "provider_body";
      throw error;
    }
    const text = textFromResponse("gemini", geminiPayload);
    if (inputOpts.raw) return text;
    return parsePlan(text);
  }
  const request = buildRequest(cfg, inputOpts);
  if ((cfg.provider === "groq" && !(cfg.keys && cfg.keys.groq)) ||
      (cfg.provider === "openai" && !(cfg.keys && cfg.keys.openai))) {
    const error = new Error(cfg.provider + " needs an API key in the environment or a gitignored config file");
    error.code = "no_key";
    throw error;
  }
  let response;
  try {
    response = await fetchFn(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
    });
  } catch (err) {
    const error = new Error(cfg.provider + " request failed: " + redact(err.message));
    error.code = "network";
    throw error;
  }
  const rawText = await response.text();
  if (!response.ok) {
    const error = new Error(cfg.provider + " returned " + response.status + ": " + redact(rawText).slice(0, 240));
    error.code = "provider_status";
    throw error;
  }
  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch (err) {
    const error = new Error(cfg.provider + " returned non-JSON");
    error.code = "provider_body";
    throw error;
  }
  const text = textFromResponse(cfg.provider, payload);
  if (inputOpts.raw) return text;
  return parsePlan(text);
}

module.exports = {
  buildRequest: buildRequest,
  planWithProvider: planWithProvider,
  mockPlan: mockPlan,
  textFromResponse: textFromResponse,
  redact: redact,
  assertModel: assertModel,
};
