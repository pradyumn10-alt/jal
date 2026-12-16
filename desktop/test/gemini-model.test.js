const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { loadConfig, publicConfig, rememberGeminiModel } = require("../src/config");
const { planWithProvider } = require("../src/providers");
const { transcribe } = require("../src/speech");
const { pickGeminiModel, replacementFromError } = require("../src/gemini-model");

const KEY = "AIzaTESTKEY1234567890";
const RETIRED = "This model models/gemini-2.0-flash is no longer available. Please update your code to use models/gemini-future-x ...";

function model(name, methods) {
  return { name: "models/" + name, supportedGenerationMethods: methods || ["generateContent"] };
}

function listed() {
  return {
    models: [
      model("gemini-2.0-flash"),
      model("gemini-3.8-flash"),
      model("gemini-11.2-flash-lite"),
      model("gemini-9-flash-preview"),
      model("gemini-11.2-flash"),
      model("text-embedding-004", ["embedContent"]),
      model("gemini-future-x"),
    ],
  };
}

function jsonResponse(payload, ok, status) {
  return {
    ok: ok !== false,
    status: status || (ok === false ? 400 : 200),
    text: async function () { return JSON.stringify(payload); },
  };
}

test("the picker chooses the newest stable flash name, including one this build has never seen", function () {
  assert.equal(pickGeminiModel(listed().models, []), "gemini-11.2-flash");
  assert.equal(pickGeminiModel(listed().models, ["gemini-11.2-flash"]), "gemini-3.8-flash");
  assert.equal(replacementFromError(JSON.stringify({ error: { message: RETIRED } }), "gemini-2.0-flash"), "gemini-future-x");
});

test("auto asks Gemini which model exists and does not call the retired default", async function () {
  const urls = [];
  const cfg = {
    provider: "gemini",
    geminiModel: "auto",
    geminiModelPin: false,
    keys: { gemini: KEY },
  };
  const plan = await planWithProvider(cfg, {
    goal: "say hello",
    fetchImpl: async function (url, options) {
      urls.push(url);
      assert.equal(url.includes("key="), false);
      assert.equal(options.headers["x-goog-api-key"], KEY);
      assert.equal(JSON.stringify(options.body || "").includes(KEY), false);
      if (url.indexOf("/models?") !== -1) return jsonResponse(listed());
      assert.match(url, /\/models\/gemini-11\.2-flash:generateContent$/);
      return jsonResponse({
        candidates: [{ content: { parts: [{ text: "{\"say\":\"hello\",\"actions\":[{\"op\":\"say\",\"text\":\"hello\"}]}" }] } }],
      });
    },
  });
  assert.equal(plan.say, "hello");
  assert.equal(urls.length, 2);
  assert.equal(urls.some(function (url) { return url.indexOf("gemini-2.0-flash") !== -1; }), false);
  assert.equal(cfg.geminiModel, "auto");
});

test("a saved model is kept until Gemini says it is gone, then the named replacement is saved", async function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jal-gemini-"));
  const file = path.join(dir, "config.json");
  fs.writeFileSync(file, JSON.stringify({
    GEMINI_API_KEY: KEY,
    geminiModel: "gemini-3.8-flash",
    dryRun: true,
  }, null, 2));
  const cfg = loadConfig({ files: [file], env: {} });
  assert.equal(cfg.geminiModelPin, true);
  assert.equal(cfg.geminiModel, "gemini-3.8-flash");
  assert.equal(cfg.dryRun, true);
  assert.equal(publicConfig(cfg).geminiModel, "gemini-3.8-flash");
  assert.equal(JSON.stringify(publicConfig(cfg)).includes(KEY), false);

  let calls = 0;
  const text = await transcribe(cfg, Buffer.from("abc"), "audio/webm", async function (url) {
    calls += 1;
    assert.equal(url.includes("key="), false);
    if (calls === 1) {
      assert.match(url, /gemini-3\.8-flash:generateContent$/);
      return jsonResponse({ error: { message: "This model models/gemini-3.8-flash is no longer available. Please update your code to use models/gemini-future-x" } }, false, 404);
    }
    assert.match(url, /gemini-future-x:generateContent$/);
    return jsonResponse({ candidates: [{ content: { parts: [{ text: "open notes" }] } }] });
  });
  assert.equal(text, "open notes");
  assert.equal(calls, 2);
  const saved = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.equal(saved.geminiModel, "gemini-future-x");
  assert.equal(saved.GEMINI_API_KEY, KEY);
  assert.equal(saved.dryRun, true);
  assert.equal(cfg.geminiModel, "gemini-future-x");
});

test("a retired name with no suggestion is replaced from the live model list", async function () {
  const cfg = {
    provider: "gemini",
    geminiModel: "gemini-retired-custom",
    geminiModelPin: true,
    keys: { gemini: KEY },
  };
  const urls = [];
  await assert.rejects(
    () => planWithProvider(cfg, {
      goal: "hello",
      fetchImpl: async function (url) {
        urls.push(url);
        if (url.indexOf("/models?") !== -1) return jsonResponse({ models: [model("text-embedding-004", ["embedContent"])] });
        return jsonResponse({ error: { message: "models/gemini-retired-custom is not found " + KEY } }, false, 404);
      },
    }),
    function (err) {
      assert.match(err.message, /did not list a model/);
      assert.doesNotMatch(err.message, /AIzaTEST/);
      return true;
    }
  );
  assert.equal(urls.filter(function (url) { return url.indexOf(":generateContent") !== -1; }).length, 1);
});

test("the old built-in default is not treated as a user pin", function () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jal-gemini-old-"));
  const file = path.join(dir, "config.json");
  fs.writeFileSync(file, JSON.stringify({ geminiModel: "gemini-2.0-flash", dryRun: true }));
  const cfg = loadConfig({ files: [file], env: { JAL_DRY_RUN: "1" } });
  assert.equal(cfg.geminiModel, "auto");
  assert.equal(cfg.geminiModelPin, false);
  assert.equal(cfg.dryRun, true);
  const pinned = loadConfig({ isolated: true, env: { JAL_MODEL: "gemini-3.8-flash", JAL_PROVIDER: "gemini" } });
  assert.equal(pinned.geminiModelPin, true);
  assert.equal(pinned.geminiModel, "gemini-3.8-flash");
  assert.equal(pinned.configFile, "");
  rememberGeminiModel(pinned, "gemini-future-x");
  assert.equal(pinned.geminiModel, "gemini-future-x");
});
