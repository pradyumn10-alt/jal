const test = require("node:test");
const assert = require("node:assert/strict");
const { buildRequest, redact, planWithProvider } = require("../src/providers");

const cfg = {
  provider: "gemini",
  geminiModel: "gemini-2.0-flash",
  groqModel: "llama-3.3-70b-versatile",
  ollamaBase: "http://127.0.0.1:11434/v1",
  ollamaModel: "qwen2.5vl:7b",
  lmstudioBase: "http://127.0.0.1:1234/v1",
  lmstudioModel: "local-model",
  openaiBase: "http://127.0.0.1:8080/v1",
  openaiModel: "local",
  keys: { gemini: "AIzaTESTKEY1234567890", groq: "gsk_test", openai: "sk-test" },
};

test("gemini keeps the key in a header, not the URL", () => {
  const request = buildRequest(cfg, { goal: "point at save", jpegBase64: Buffer.from("jpeg").toString("base64") });
  assert.equal(request.url.includes("key="), false);
  assert.equal(request.headers["x-goog-api-key"], cfg.keys.gemini);
  assert.equal(request.body.contents[0].parts[1].inline_data.mime_type, "image/jpeg");
  assert.match(redact("failed key=" + cfg.keys.gemini + " Bearer " + cfg.keys.groq), /REDACTED/);
  assert.doesNotMatch(redact(cfg.keys.gemini), /AIzaTEST/);
});

test("ollama, lm studio, groq, and openai use chat completions", () => {
  const ollama = buildRequest(Object.assign({}, cfg, { provider: "ollama" }), { goal: "hi" });
  assert.equal(ollama.url, "http://127.0.0.1:11434/v1/chat/completions");
  assert.equal(ollama.headers.authorization, undefined);
  const studio = buildRequest(Object.assign({}, cfg, { provider: "lmstudio" }), { goal: "hi" });
  assert.equal(studio.url, "http://127.0.0.1:1234/v1/chat/completions");
  const groq = buildRequest(Object.assign({}, cfg, { provider: "groq" }), { goal: "hi" });
  assert.equal(groq.url, "https://api.groq.com/openai/v1/chat/completions");
  assert.match(groq.headers.authorization, /^Bearer /);
  const openai = buildRequest(Object.assign({}, cfg, { provider: "openai" }), { goal: "hi" });
  assert.equal(openai.url, "http://127.0.0.1:8080/v1/chat/completions");
});

test("mock provider plans without a network", async () => {
  const plan = await planWithProvider({ provider: "mock", keys: {} }, { goal: "where is save" });
  assert.equal(plan.actions[0].op, "point");
});

test("refuses a non-http model base", () => {
  assert.throws(() => buildRequest({
    provider: "ollama",
    ollamaBase: "file:///tmp/model",
    ollamaModel: "qwen2.5vl:7b",
    keys: {},
  }, { goal: "hi" }));
});
