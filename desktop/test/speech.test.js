const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { transcribe, speechRoute, audioMime, MAX_AUDIO_BYTES } = require("../src/speech");

const GEMINI_KEY = "AIzaTESTKEY1234567890";

function jsonResponse(payload, ok) {
  return {
    ok: ok !== false,
    status: ok === false ? 400 : 200,
    text: async function () { return JSON.stringify(payload); },
  };
}

test("a gemini key transcribes audio and is not sent to groq", async function () {
  let called;
  const text = await transcribe({
    geminiModel: "gemini-2.0-flash",
    geminiModelPin: true,
    keys: { gemini: GEMINI_KEY, groq: "gsk_test" },
    whisperUrl: "http://127.0.0.1:8178/v1/audio/transcriptions",
  }, Buffer.from("abc"), "audio/webm;codecs=opus", async function (url, options) {
    called = { url: url, options: options };
    return jsonResponse({ candidates: [{ content: { parts: [{ text: "Transcript: \"open notes\"" }] } }] });
  });
  assert.equal(text, "open notes");
  assert.equal(speechRoute({ keys: { gemini: GEMINI_KEY, groq: "gsk_test" } }), "gemini");
  assert.match(called.url, /\/models\/gemini-2\.0-flash:generateContent$/);
  assert.equal(called.url.includes("key="), false);
  assert.equal(called.options.headers["x-goog-api-key"], GEMINI_KEY);
  assert.equal(called.options.body.includes(GEMINI_KEY), false);
  const body = JSON.parse(called.options.body);
  assert.equal(body.contents[0].parts[1].inline_data.mime_type, "audio/webm");
  assert.equal(body.contents[0].parts[1].inline_data.data, Buffer.from("abc").toString("base64"));
  assert.equal(audioMime("audio/webm;codecs=opus"), "audio/webm");
});

test("gemini errors are shown and the key is redacted", async function () {
  await assert.rejects(
    () => transcribe({
      geminiModel: "gemini-2.0-flash",
      geminiModelPin: true,
      keys: { gemini: GEMINI_KEY },
    }, Buffer.from("abc"), "audio/webm", async function () {
      return jsonResponse({ error: { message: "bad audio " + GEMINI_KEY } }, false);
    }),
    function (err) {
      assert.equal(err.code, "stt_failed");
      assert.match(err.message, /gemini returned 400/);
      assert.match(err.message, /REDACTED/);
      assert.doesNotMatch(err.message, /AIzaTEST/);
      return true;
    }
  );
});

test("groq is the fallback only when no gemini key is set", async function () {
  let called;
  const text = await transcribe({
    keys: { groq: "gsk_test", gemini: "" },
    groqWhisperModel: "whisper-large-v3-turbo",
    whisperUrl: "http://127.0.0.1:8178/v1/audio/transcriptions",
  }, Buffer.from("abc"), "audio/wav", async function (url, options) {
    called = { url: url, options: options };
    return jsonResponse({ text: "hello" });
  });
  assert.equal(text, "hello");
  assert.equal(called.url, "https://api.groq.com/openai/v1/audio/transcriptions");
  assert.equal(called.options.headers.authorization, "Bearer gsk_test");
});

test("a missing local whisper server names the keys it needs", async function () {
  const secretUrl = "http://127.0.0.1:8178/v1/audio/transcriptions?key=" + GEMINI_KEY;
  await assert.rejects(
    () => transcribe({
      keys: {},
      whisperUrl: secretUrl,
    }, Buffer.from("abc"), "audio/webm", async function () {
      throw new Error("connect ECONNREFUSED");
    }),
    function (err) {
      assert.equal(err.code, "stt_unreachable");
      assert.match(err.message, /GEMINI_API_KEY/);
      assert.match(err.message, /GROQ_API_KEY/);
      assert.match(err.message, /REDACTED/);
      assert.doesNotMatch(err.message, /AIzaTEST/);
      assert.doesNotMatch(err.message, /ECONNREFUSED/);
      return true;
    }
  );
});

test("empty and oversized recordings fail before a request", async function () {
  let called = false;
  const fetchImpl = async function () { called = true; };
  const cfg = { keys: { gemini: GEMINI_KEY }, geminiModel: "gemini-2.0-flash" };
  await assert.rejects(() => transcribe(cfg, Buffer.alloc(0), "audio/webm", fetchImpl), /empty/);
  await assert.rejects(() => transcribe(cfg, Buffer.alloc(MAX_AUDIO_BYTES + 1), "audio/webm", fetchImpl), /too long/);
  assert.equal(called, false);
});

test("a local wav goes to Ollama in the images field, not to Gemini", async function () {
  let body;
  const text = await transcribe({
    ollamaBase: "http://127.0.0.1:11434/v1",
    geminiModel: "gemini-2.0-flash",
    geminiModelPin: true,
    keys: { gemini: GEMINI_KEY },
  }, Buffer.from("RIFF"), "audio/wav", async function (url, options) {
    assert.equal(url, "http://127.0.0.1:11434/api/chat");
    body = JSON.parse(options.body);
    return jsonResponse({ message: { content: "open notes" } });
  }, { hear: "lfm3-omni:latest", plan: "lfm3-omni:latest" });
  assert.equal(text, "open notes");
  assert.equal(body.model, "lfm3-omni:latest");
  assert.equal(body.messages[0].images[0], Buffer.from("RIFF").toString("base64"));
  assert.equal(Object.prototype.hasOwnProperty.call(body.messages[0], "audio"), false);
  assert.match(body.messages[0].content, /Perform ASR in English/);
});

test("the desktop bar records the microphone and shows failures", function () {
  const bar = fs.readFileSync(path.join(__dirname, "../renderer/bar.js"), "utf8");
  const html = fs.readFileSync(path.join(__dirname, "../renderer/bar.html"), "utf8");
  const preload = fs.readFileSync(path.join(__dirname, "../src/preload.js"), "utf8");
  assert.equal(bar.includes("SpeechRecognition"), false);
  assert.equal(bar.includes("webkitSpeechRecognition"), false);
  assert.match(bar, /press the shortcut again to send/);
  assert.match(bar, /pointerdown/);
  assert.match(bar, /pointerup/);
  assert.match(bar, /getUserMedia/);
  assert.match(bar, /talk-cancel/);
  assert.match(html, /Hold Talk to speak/);
  assert.match(html, /Ctrl\+`/);
  assert.match(preload, /talk-cancel/);
  assert.match(preload, /utter/);
  assert.match(bar, /sendClip/);
  assert.match(html, /live-audio.js/);
});
