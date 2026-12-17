const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { Readable } = require("stream");

const { nextCaptureDelay, MOVING_MS, IDLE_MS } = require("../src/capture-pace");
const { voiceCommand, partialDecision, createPartialState, applyHeard, unfinished } = require("../src/voice-control");
const { noteSherpa, serverArgs, downloadVerified, prepareSpeechPack, speechEnv, ensureLoopbackPreload, MODEL, RUNTIMES, SPEECH_HOST } = require("../src/sherpa");
const { normalizeAction } = require("../src/actions");
const { runTurn } = require("../src/planner");
const { runSession } = require("../src/session");
const { assessRisk } = require("../src/safety");
const { loadConfig, DEFAULTS } = require("../src/config");
const { plannerPrompt } = require("../src/prompt");
const { framesForModel } = require("../src/hardware");
const { resampleLinear, pcmBytes } = require("../renderer/live-audio");

test("capture speeds up when the screen changes and slows when it is still", () => {
  assert.equal(nextCaptureDelay(false, 800), MOVING_MS);
  assert.equal(MOVING_MS, 100);
  assert.equal(nextCaptureDelay(true, 100), 200);
  assert.equal(nextCaptureDelay(true, 400), IDLE_MS);
  assert.equal(nextCaptureDelay(true, 800), IDLE_MS);
});

test("a frame about a second earlier is kept when timestamps exist", () => {
  const shots = [];
  for (let i = 0; i < 12; i += 1) shots.push({ jpegBase64: "f" + i, at: i * 100 });
  assert.deepEqual(framesForModel(shots), ["f3", "f11"]);
});

test("spoken stop and pause are the whole utterance", () => {
  assert.equal(voiceCommand("stop"), "stop");
  assert.equal(voiceCommand("please pause"), "pause");
  assert.equal(voiceCommand("hold on"), "pause");
  assert.equal(voiceCommand("go on"), "resume");
  assert.equal(voiceCommand("停止"), "stop");
  assert.equal(voiceCommand("stop clicking that button"), "");
  assert.equal(unfinished("click"), true);
  assert.equal(unfinished("open notes"), false);
});

test("a stable partial can start a task and a later one can correct it", () => {
  let state = createPartialState();
  let decision = partialDecision(state, "open", 0);
  assert.equal(decision.action, "wait");
  state = decision.state;
  decision = partialDecision(state, "open notes", 200);
  assert.equal(decision.action, "wait");
  state = decision.state;
  decision = partialDecision(state, "open notes", 700);
  assert.equal(decision.action, "act");
  assert.equal(decision.text, "open notes");
  state = decision.state;
  decision = partialDecision(state, "open notes", 1200);
  assert.equal(decision.action, "wait");
  decision = partialDecision(state, "open notes and type hi", 1300);
  assert.equal(decision.action, "wait");
  decision = partialDecision(decision.state, "open notes and type hi", 1800);
  assert.equal(decision.action, "act");
  assert.equal(decision.text, "open notes and type hi");
});

test("stop is immediate and an unfinished clause waits, even on a final", () => {
  const stop = partialDecision(createPartialState(), "stop", 0);
  assert.equal(stop.action, "stop");
  const hanging = partialDecision(createPartialState(), "click", 0, { final: true });
  assert.equal(hanging.action, "wait");
  const done = partialDecision(createPartialState(), "open notes", 0, { final: true });
  assert.equal(done.action, "act");
});

test("sherpa segments accumulate and a finished sentence does not stick to the next one", () => {
  let note = null;
  let partial = createPartialState();
  let heard = noteSherpa(note, JSON.stringify({ text: "open notes", segment: 0, is_final: false }));
  let applied = applyHeard(heard.state, partial, heard.text, heard.final, 0);
  partial = applied.partial;
  applied = applyHeard(applied.note, partial, heard.text, false, 500);
  assert.equal(applied.action, "act");
  assert.equal(applied.text, "open notes");
  heard = noteSherpa(applied.note, JSON.stringify({ text: "open notes", segment: 0, is_final: true }));
  applied = applyHeard(heard.state, applied.partial, heard.text, heard.final, 800);
  assert.equal(applied.note.committed, "");
  heard = noteSherpa(applied.note, JSON.stringify({ text: "type hi", segment: 1, is_final: true }));
  applied = applyHeard(heard.state, applied.partial, heard.text, true, 900);
  assert.equal(applied.action, "act");
  assert.equal(applied.text, "type hi");
});

test("annotation ops are accepted and never click", async () => {
  const ellipse = normalizeAction({ op: "ellipse", x: 10, y: 20, x2: 30, y2: 40, label: "Save" });
  const arrow = normalizeAction({ op: "arrow", x: 0, y: 0, x2: 1000, y2: 1000 });
  const path = normalizeAction({ op: "path", points: [[0, 0], [100, 200], [300, 400]] });
  const label = normalizeAction({ op: "label", x: 10, y: 20, text: "Save" });
  assert.equal(ellipse.op, "ellipse");
  assert.equal(path.points.length, 3);
  assert.equal(label.text, "Save");
  assert.equal(normalizeAction({ op: "path", points: [[1, 2]] }), null);
  const executor = { perform: async function () { throw new Error("clicked"); } };
  const result = await runTurn({
    goal: "mark the save button",
    dryRun: false,
    screen: { width: 1000, height: 500 },
    executor: executor,
    prepared: { say: "Here", actions: [ellipse, arrow, path, label, { op: "done" }] },
  });
  assert.equal(result.status, "done");
  assert.equal(result.executed.length, 5);
  assert.equal(assessRisk("mark it", [ellipse, label], { confirmAll: true }).risky, false);
  assert.equal(assessRisk("click it", [{ op: "click", x: 1, y: 1 }], { confirmAll: true }).risky, true);
});

test("pause holds the next look and stop still aborts", async () => {
  let checks = 0;
  let plans = 0;
  const result = await runSession({
    goal: "mark the save button",
    dryRun: false,
    mode: "act",
    maxSteps: 2,
    isPaused: function () { checks += 1; return checks < 3; },
    wait: function () { return Promise.resolve(); },
    capture: async function () { return { width: 100, height: 100, fingerprint: "a", jpegBase64: "aa" }; },
    model: { plan: async function () { plans += 1; return { say: "done", actions: [{ op: "done" }] }; } },
    executor: { perform: async function () { throw new Error("clicked"); } },
  });
  assert.equal(result.status, "done");
  assert.equal(plans, 1);
  assert.ok(checks >= 3);

  const { AbortController } = global;
  const controller = new AbortController();
  let pausedChecks = 0;
  const stopped = await runSession({
    goal: "mark the save button",
    dryRun: false,
    mode: "act",
    signal: controller.signal,
    isPaused: function () {
      pausedChecks += 1;
      if (pausedChecks === 2) controller.abort();
      return true;
    },
    wait: function () { return Promise.resolve(); },
    capture: async function () { throw new Error("should not capture while paused"); },
    model: { plan: async function () { throw new Error("should not plan"); } },
  });
  assert.equal(stopped.status, "stopped");
});

test("always-on defaults on and dry run stays on", () => {
  assert.equal(DEFAULTS.alwaysOnMic, true);
  assert.equal(DEFAULTS.dryRun, true);
  const cfg = loadConfig({ isolated: true, env: {} });
  assert.equal(cfg.alwaysOnMic, true);
  assert.equal(cfg.dryRun, true);
  const off = loadConfig({ isolated: true, env: { JAL_ALWAYS_ON: "0" } });
  assert.equal(off.alwaysOnMic, false);
  assert.equal(off.dryRun, true);
});

test("the planner can mark with an ellipse, arrow, path, and label", () => {
  const prompt = plannerPrompt("circle the save button", { frames: 2 });
  assert.match(prompt, /ellipse/);
  assert.match(prompt, /never click/);
});

test("the speech server is pinned to the CPU and a bad download is refused", async () => {
  const args = serverArgs({
    tokens: "tokens.txt",
    encoder: "encoder.int8.onnx",
    decoder: "decoder.onnx",
    joiner: "joiner.int8.onnx",
  }, 18176);
  assert.equal(args.indexOf("--provider=cpu") >= 0, true);
  assert.equal(args.some(function (arg) { return arg.indexOf("http") === 0; }), false);
  assert.equal(SPEECH_HOST, "127.0.0.1");
  assert.equal(args.some(function (arg) { return arg.indexOf("0.0.0.0") !== -1; }), false);
  const env = speechEnv({ lib: "/opt/jal/lib" }, "/opt/jal/jal-loopback.so");
  assert.match(env.LD_PRELOAD, /jal-loopback\.so/);
  assert.match(env.LD_LIBRARY_PATH, /\/opt\/jal\/lib/);
  assert.equal(MODEL.sha256, "8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399");
  assert.equal(RUNTIMES.win32.bytes, 32427158);
  assert.match(RUNTIMES.win32.file, /win-x64/);
  const dest = path.join(os.tmpdir(), "jal-speech-bad-" + process.pid + ".bin");
  const body = Readable.toWeb(Readable.from([Buffer.from("not-the-model")]));
  await assert.rejects(function () {
    return downloadVerified("https://example.invalid/model.tar.bz2", dest, MODEL.sha256, async function () {
      return { ok: true, status: 200, body: body };
    });
  }, /checksum/);
  assert.equal(fs.existsSync(dest), false);
  await assert.rejects(function () {
    return prepareSpeechPack(path.join(os.tmpdir(), "jal-speech-none"), "darwin", {
      fetchImpl: async function () { throw new Error("should not download"); },
    });
  }, /Hold Talk/);
});

test("the bar keeps hold-to-talk and adds always listening", () => {
  const html = fs.readFileSync(path.join(__dirname, "../renderer/bar.html"), "utf8");
  const bar = fs.readFileSync(path.join(__dirname, "../renderer/bar.js"), "utf8");
  const preload = fs.readFileSync(path.join(__dirname, "../src/preload.js"), "utf8");
  const overlay = fs.readFileSync(path.join(__dirname, "../renderer/overlay.js"), "utf8");
  assert.match(html, /Hold Talk to speak/);
  assert.match(html, /Always listening/);
  assert.match(bar, /stopAlways/);
  assert.match(bar, /pointerdown/);
  assert.match(preload, /partial/);
  assert.match(overlay, /ellipse/);
  assert.match(overlay, /arrow/);
  const samples = resampleLinear(new Float32Array([0, 1, 0, -1]), 8000, 16000);
  assert.ok(samples.length >= 7);
  const bytes = pcmBytes(samples);
  assert.equal(bytes.byteLength, samples.length * 4);
});

test("a linux any-address bind is forced onto 127.0.0.1", () => {
  if (process.platform !== "linux") return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jal-loop-"));
  const library = ensureLoopbackPreload(dir);
  const script = "const net=require('net'); const s=net.createServer(); s.listen(0,'0.0.0.0',function(){ process.stdout.write(s.address().address); s.close(); });";
  const result = require("child_process").spawnSync(process.execPath, ["-e", script], {
    env: Object.assign({}, process.env, { LD_PRELOAD: library }),
    encoding: "utf8",
  });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), "127.0.0.1");
});

test("Valen-Team's Apache license is kept and named in the comparison", () => {
  const license = fs.readFileSync(path.join(__dirname, "../third_party/open-skydive/LICENSE"), "utf8");
  const comparison = fs.readFileSync(path.join(__dirname, "../../docs/comparison.md"), "utf8");
  const notice = fs.readFileSync(path.join(__dirname, "../../NOTICE"), "utf8");
  assert.match(license, /Apache License/);
  assert.match(comparison, /Valen-Team\/open-skydive/);
  assert.match(notice, /open-skydive/);
});
