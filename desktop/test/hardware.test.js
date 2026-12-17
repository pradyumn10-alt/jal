const test = require("node:test");
const assert = require("node:assert/strict");
const { runTurn } = require("../src/planner");
const { RecordingExecutor } = require("../src/executor");
const { encodeWav, createPhraseEar } = require("../renderer/live-audio");
const {
  pickHardware,
  framesForModel,
  mouseShouldStop,
  chatBody,
  planLocal,
  ollamaChat,
  ollamaLoadError,
  reconcileOllamaModel,
  PLAN_TIMEOUT_MS,
  REALTIME_BYTES,
} = require("../src/hardware");

const GB = 1024 * 1024 * 1024;

test("the laptop's installed models pick lfm3-omni and skip anything over 12 GB", () => {
  const choice = pickHardware([
    { name: "lfm3-omni:latest", size: 2 * GB },
    { name: "lfm3-audio:latest", size: 1.7 * GB },
    { name: "gemma4:12b", size: 8 * GB },
    { name: "qwen3.5:4b", size: 3.3 * GB },
    { name: "gemma4:31b", size: 20 * GB },
    { name: "qwen3.8:27b", size: 17 * GB },
    { name: "qwen3-coder:latest", size: 18 * GB },
    { name: "nemotron-3.5-lightning:latest", size: 25 * GB },
  ]);
  assert.equal(choice.plan, "lfm3-omni:latest");
  assert.equal(choice.hear, "lfm3-omni:latest");
  assert.ok(choice.note.includes("does not accept a live video stream"));
  assert.ok(20 * GB > REALTIME_BYTES);
});

test("without omni, the next vision model under 12 GB is used and audio stays separate", () => {
  const choice = pickHardware([
    { name: "lfm3-audio:latest", size: 1.7 * GB },
    { name: "gemma4:12b", size: 8 * GB },
    { name: "qwen3.5:4b", size: 3.3 * GB },
  ]);
  assert.equal(choice.plan, "qwen3.5:4b");
  assert.equal(choice.hear, "lfm3-audio:latest");
});

test("gemma4:12b can see and hear when it is the only model that fits", () => {
  const choice = pickHardware([{ name: "gemma4:12b", size: 8 * GB }]);
  assert.equal(choice.plan, "gemma4:12b");
  assert.equal(choice.hear, "gemma4:12b");
  assert.match(choice.note, /thinks/);
});

test("an unknown model is not assumed to see or hear", () => {
  assert.equal(pickHardware([{ name: "some-text-model:7b", size: 4 * GB }]), null);
});

test("two frames a second apart are the older one and the newest", () => {
  const shots = [1, 2, 3, 4].map(function (id) {
    return { jpegBase64: "frame-" + id };
  });
  assert.deepEqual(framesForModel(shots), ["frame-2", "frame-4"]);
  assert.deepEqual(framesForModel([{ jpegBase64: "only" }]), ["only"]);
});

test("the physical mouse stops the task, and Jal's own move does not", () => {
  const anchor = { x: 100, y: 100 };
  assert.equal(mouseShouldStop(anchor, { x: 140, y: 100 }, 0, 1000, 24), true);
  assert.equal(mouseShouldStop(anchor, { x: 110, y: 100 }, 0, 1000, 24), false);
  assert.equal(mouseShouldStop(anchor, { x: 400, y: 400 }, 5000, 1000, 24), false);
});

test("a local plan sends recent screenshots to Ollama and does not use an audio field", async () => {
  let body;
  const plan = await planLocal({ ollamaBase: "http://127.0.0.1:11434/v1" }, { plan: "lfm3-omni:latest" }, {
    goal: "click save",
    history: ["Point at Save"],
    screen: { frames: ["aaaa", "bbbb"] },
  }, async function (url, options) {
    assert.equal(url, "http://127.0.0.1:11434/api/chat");
    body = JSON.parse(options.body);
    return {
      ok: true,
      text: async function () {
        return JSON.stringify({
          message: { content: '{"say":"Clicking Save","actions":[{"op":"click","x":10,"y":20,"label":"Save"}]}' },
        });
      },
    };
  });
  assert.equal(body.model, "lfm3-omni:latest");
  assert.equal(body.stream, false);
  assert.deepEqual(body.messages[0].images, ["aaaa", "bbbb"]);
  assert.equal(Object.prototype.hasOwnProperty.call(body.messages[0], "audio"), false);
  assert.match(body.messages[0].content, /Respond in text/);
  assert.match(body.messages[0].content, /oldest first/);
  assert.equal(plan.actions[0].op, "click");
  const shaped = chatBody("lfm3-omni:latest", "hello", ["wav"]);
  assert.deepEqual(shaped.messages[0].images, ["wav"]);
});

test("highlight and draw mark the screen and do not click", async () => {
  const executor = new RecordingExecutor();
  const seen = [];
  const result = await runTurn({
    goal: "highlight the save button",
    dryRun: false,
    screen: { width: 1000, height: 500 },
    executor: executor,
    onAction: function (action) { seen.push(action); },
    prepared: {
      say: "Here",
      actions: [
        { op: "highlight", x: 100, y: 200, x2: 400, y2: 300, label: "Save" },
        { op: "draw", x: 0, y: 0, x2: 1000, y2: 500 },
      ],
    },
  });
  assert.equal(result.status, "done");
  assert.equal(executor.calls.length, 0);
  assert.equal(seen[0].op, "highlight");
  assert.equal(seen[0].px, 100);
  assert.equal(seen[0].py, 100);
  assert.equal(seen[0].px2, 400);
  assert.equal(seen[1].op, "draw");
});

test("a spoken phrase becomes a wav and a partial can fire while speech continues", () => {
  const ear = createPhraseEar({ sampleRate: 100, speechRms: 0.1, silenceMs: 50, partialMs: 30 });
  const loud = new Float32Array(40);
  loud.fill(0.5);
  const first = ear.push(loud, 0);
  assert.equal(first.length, 0);
  const partial = ear.push(loud, 40);
  assert.equal(partial.length, 1);
  assert.equal(partial[0].type, "partial");
  assert.equal(String.fromCharCode(partial[0].wav[0], partial[0].wav[1], partial[0].wav[2], partial[0].wav[3]), "RIFF");
  const quiet = new Float32Array(10);
  assert.equal(ear.push(quiet, 100).length, 0);
  const ended = ear.push(quiet, 160);
  assert.equal(ended[0].type, "phrase");
  const wav = encodeWav([0, 0.5, -0.5], 16000);
  assert.equal(wav.length, 44 + 6);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint32(24, true), 16000);
});

test("a missing saved Ollama name is replaced by the model that is installed", () => {
  assert.equal(PLAN_TIMEOUT_MS, 8000);
  assert.equal(reconcileOllamaModel("qwen2.5vl:7b", ["lfm3-omni:latest"], "lfm3-omni:latest"), "lfm3-omni:latest");
  assert.equal(reconcileOllamaModel("lfm3-omni:latest", ["lfm3-omni:latest"], "lfm3-omni:latest"), "");
  assert.equal(reconcileOllamaModel("lfm3-omni", ["lfm3-omni:latest"], "lfm3-omni:latest"), "");
});

test("an Ollama load failure is the server text, and a hung plan stops at the budget", async () => {
  const broken = ollamaLoadError(500, "CUDA error: device kernel image is invalid");
  assert.match(broken.message, /kernel image is invalid/);
  assert.equal(broken.code, "ollama_load");
  await assert.rejects(function () {
    return ollamaChat("http://127.0.0.1:9", "lfm3-omni:latest", "hi", [], async function () {
      return { ok: false, status: 500, text: async function () { return "CUDA error: device kernel image is invalid"; } };
    });
  }, /kernel image is invalid/);
  await assert.rejects(function () {
    return ollamaChat("http://127.0.0.1:9", "lfm3-omni:latest", "hi", [], function (_url, opts) {
      return new Promise(function (_resolve, reject) {
        const timer = setTimeout(function () { reject(new Error("hung")); }, 500);
        if (opts.signal) {
          opts.signal.addEventListener("abort", function () {
            clearTimeout(timer);
            const error = new Error("aborted");
            error.name = "TimeoutError";
            reject(error);
          });
        }
      });
    }, null, 40);
  }, /took too long \(0s\)/);
});
