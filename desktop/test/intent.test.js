const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { fallbackIntent, resolveIntent, resolveApp, listStartMenuShortcuts, acceptModelText } = require("../src/intent");
const { parseLocalCommand } = require("../src/actions");
const { buildInvocation } = require("../src/executor");
const { runSession } = require("../src/session");
const { RecordingExecutor } = require("../src/executor");

function names(intent) {
  return (intent.actions || []).map(function (action) {
    if (action.op === "open") return "open:" + action.name;
    if (action.op === "type") return "type:" + action.text;
    return action.op;
  });
}

test("Open Notepad and then open Calculator is two app steps", () => {
  const intent = fallbackIntent("Open Notepad and then open Calculator");
  assert.deepEqual(names(intent), ["open:Notepad", "open:Calculator"]);
  const plan = parseLocalCommand("Open Notepad and then open Calculator");
  assert.deepEqual(plan.actions.map(function (action) { return action.name; }), ["Notepad", "Calculator"]);
  plan.actions.forEach(function (action) {
    const invocation = buildInvocation(action, "win32", 1);
    assert.doesNotMatch(invocation.args.join(" "), /and then/i);
    assert.doesNotMatch(invocation.args.join(" "), /Notepad and/i);
  });
  assert.match(buildInvocation(plan.actions[0], "win32", 1).args.at(-1), /notepad/);
  assert.match(buildInvocation(plan.actions[1], "win32", 1).args.at(-1), /calc/);
});

test("open notepad, type hello, then open calculator keeps the order", () => {
  const intent = fallbackIntent("open notepad, type hello, then open calculator");
  assert.deepEqual(names(intent), ["open:notepad", "type:hello", "open:calculator"]);
});

test("Open Notepad and type: Hello from Jal types the words after the colon", () => {
  const intent = fallbackIntent("Open Notepad and type: Hello from Jal");
  assert.deepEqual(names(intent), ["open:Notepad", "type:Hello from Jal"]);
  assert.throws(function () {
    buildInvocation({ op: "open", name: "Notepad and type: Hello from Jal" }, "win32", 1);
  });
});

test("a sentence is not an app, and a Start Menu shortcut can be", () => {
  assert.equal(resolveApp("Notepad and then open Calculator", "win32", []), null);
  assert.equal(resolveApp("Notepad", "win32", []).target, "notepad");
  assert.equal(resolveApp("calculator", "win32", []).target, "calc");
  const menu = resolveApp("Widget", "win32", [
    { name: "Widget", target: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Widget.lnk" },
  ]);
  assert.equal(menu.via, "start-menu");
  assert.match(menu.target, /Widget\.lnk/);
  assert.equal(resolveApp("Widget", "win32", []), null);
});

test("start menu lookup reads shortcut names, not the user's sentence", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jal-menu-"));
  const programs = path.join(root, "Programs");
  fs.mkdirSync(programs);
  fs.writeFileSync(path.join(programs, "Notepad.lnk"), "");
  const listed = listStartMenuShortcuts(fs, [root]);
  assert.deepEqual(listed.map(function (item) { return item.name; }), ["Notepad"]);
  fs.rmSync(root, { recursive: true, force: true });
});

test("known open and type steps do not wait on a model", async () => {
  let called = false;
  const local = await resolveIntent("Open Notepad and then open Calculator", {
    platform: "win32",
    intend: async function () {
      called = true;
      return new Promise(function () {});
    },
  });
  assert.equal(called, false);
  assert.equal(local.source, "local");
  assert.deepEqual(names(local), ["open:Notepad", "open:Calculator"]);

  const typed = await resolveIntent("open notepad, type hello, then open calculator", {
    platform: "win32",
    intend: async function () {
      called = true;
      throw new Error("should not run");
    },
  });
  assert.equal(called, false);
  assert.deepEqual(names(typed), ["open:notepad", "type:hello", "open:calculator"]);
});

test("a click still asks the model, and a model error is shown when nothing local matches", async () => {
  let called = false;
  const fromModel = await resolveIntent("what time is it", {
    intend: async function () {
      called = true;
      return { say: "Hello", steps: [{ op: "say", text: "Hello" }] };
    },
  });
  assert.equal(called, true);
  assert.equal(fromModel.source, "model");

  await assert.rejects(function () {
    return resolveIntent("mark the save button", {
      intend: async function () {
        throw new Error("CUDA error: device kernel image is invalid");
      },
    });
  }, /kernel image is invalid/);
});

test("a bad model open falls back offline for a step the splitter understands", async () => {
  const fallen = await resolveIntent("press ctrl+s and then type hello", {
    intend: async function () {
      return { steps: [{ op: "open_app", name: "press ctrl+s and then type hello" }] };
    },
  });
  assert.equal(fallen.source, "local");
  assert.equal(fallen.actions[0].op, "key");
  assert.equal(fallen.actions[1].text, "hello");

  const text = acceptModelText('{"say":"ok","steps":[{"op":"open_app","name":"Notepad"},{"op":"type","text":"Hello from Jal"}]}', "Open Notepad and type: Hello from Jal");
  assert.equal(text.actions[1].text, "Hello from Jal");
});

test("listed steps run one at a time and the bubble list is the whole plan", async () => {
  const executor = new RecordingExecutor();
  const seen = [];
  let looks = 0;
  const result = await runSession({
    goal: "Open Notepad and then open Calculator",
    dryRun: false,
    wait: async function () {},
    capture: async function () {
      looks += 1;
      const id = "frame-" + looks;
      return { width: 1000, height: 1000, jpegBase64: id, fingerprint: id };
    },
    executor: executor,
    onProgress: function (update) { seen.push((update.plan.lines || []).join("|")); },
    model: {
      intend: async function () {
        return { steps: [{ op: "open_app", name: "Notepad" }, { op: "open_app", name: "Calculator" }] };
      },
      plan: async function () { throw new Error("vision planner should not run"); },
    },
  });
  assert.equal(result.status, "done");
  assert.deepEqual(executor.calls.map(function (call) { return call.name; }), ["Notepad", "Calculator"]);
  assert.ok(looks >= 3);
  assert.match(result.plan.lines.join(" "), /Open Notepad/);
  assert.match(result.plan.lines.join(" "), /Open Calculator/);
  assert.ok(seen.some(function (line) { return /Open Notepad/.test(line) && /Open Calculator/.test(line); }));
});

test("typed hello then calculator looks between the steps", async () => {
  const executor = new RecordingExecutor();
  let looks = 0;
  const result = await runSession({
    goal: "open notepad, type hello, then open calculator",
    dryRun: false,
    wait: async function () {},
    capture: async function () {
      looks += 1;
      return { width: 800, height: 600, jpegBase64: "s" + looks, fingerprint: "s" + looks };
    },
    executor: executor,
    model: { plan: async function () { throw new Error("offline fallback should be enough"); } },
  });
  assert.equal(result.status, "done");
  assert.deepEqual(executor.calls.map(function (call) { return call.op + ":" + (call.name || call.text || ""); }), [
    "open:notepad",
    "type:hello",
    "open:calculator",
  ]);
  assert.ok(looks >= 4);
  assert.equal(result.plan.lines.length, 3);
});

test("fast mode runs a certain plan without looking between every step", async () => {
  const executor = new RecordingExecutor();
  let looks = 0;
  const result = await runSession({
    goal: "open notepad, type hello, then open calculator",
    dryRun: false,
    pace: "fast",
    wait: async function () {},
    capture: async function () {
      looks += 1;
      return { width: 800, height: 600, jpegBase64: "s" + looks, fingerprint: "s" + looks };
    },
    executor: executor,
    model: { plan: async function () { throw new Error("offline fallback should be enough"); } },
  });
  assert.equal(result.status, "done");
  assert.equal(looks, 1);
  assert.equal(executor.calls.length, 3);
});

test("an unchanged screen is noted after a step and the next step still runs", async () => {
  const executor = new RecordingExecutor();
  const result = await runSession({
    goal: "Open Notepad and type: Hello from Jal",
    dryRun: false,
    wait: async function () {},
    capture: async function () {
      return { width: 800, height: 600, jpegBase64: "same", fingerprint: "same" };
    },
    executor: executor,
    model: { plan: async function () { throw new Error("should not ask the vision model"); } },
  });
  assert.equal(result.status, "done");
  assert.equal(executor.calls[0].name, "Notepad");
  assert.equal(executor.calls[1].text, "Hello from Jal");
  assert.match(result.plan.lines.join(" "), /screen unchanged/);
});
