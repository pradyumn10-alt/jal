const test = require("node:test");
const assert = require("node:assert/strict");
const { runSession, firstStep } = require("../src/session");
const { RecordingExecutor } = require("../src/executor");
const { plannerPrompt } = require("../src/prompt");

function screen(id) {
  return { width: 1000, height: 1000, jpegBase64: id, fingerprint: id };
}

test("a step keeps the pointer and the first real action only", () => {
  const step = firstStep([
    { op: "point", x: 10, y: 10 },
    { op: "click", x: 10, y: 10, label: "Save" },
    { op: "type", text: "later" },
  ]);
  assert.deepEqual(step.map(function (action) { return action.op; }), ["point", "click"]);
});

test("the prompt asks for the next action and remembers what already happened", () => {
  const prompt = plannerPrompt("open notes", { history: ["Open notepad"], unchanged: true });
  assert.match(prompt, /next action/);
  assert.match(prompt, /Open notepad/);
  assert.match(prompt, /did not change the screen/);
  assert.match(prompt, /Jal's own window is hidden/);
});

test("dry run looks once, plans, and does not click", async () => {
  const executor = new RecordingExecutor();
  let looks = 0;
  const result = await runSession({
    goal: "click save",
    dryRun: true,
    wait: async function () {},
    capture: async function () {
      looks += 1;
      return screen("a");
    },
    executor: executor,
    model: {
      async plan() {
        return { say: "I would click Save", actions: [{ op: "click", x: 500, y: 200, label: "Save" }, { op: "type", text: "no" }] };
      },
    },
  });
  assert.equal(result.status, "dry_run");
  assert.equal(looks, 1);
  assert.equal(executor.calls.length, 0);
  assert.match(result.plan.note, /did not click/);
  assert.equal(result.executed.length, 2);
});

test("a live task looks again after each click and stops when the model is done", async () => {
  const executor = new RecordingExecutor();
  const seen = [];
  let call = 0;
  const result = await runSession({
    goal: "save the note",
    dryRun: false,
    wait: async function () {},
    capture: async function () {
      return screen("frame-" + seen.length);
    },
    executor: executor,
    model: {
      async plan(input) {
        seen.push(input.screen.fingerprint);
        call += 1;
        if (call === 1) {
          return {
            say: "Clicking Save",
            actions: [
              { op: "click", x: 100, y: 100, label: "Save" },
              { op: "type", text: "too soon" },
            ],
          };
        }
        assert.ok(input.history.join(" ").includes("click"));
        return { say: "Saved", actions: [{ op: "say", text: "Saved" }, { op: "done" }] };
      },
    },
  });
  assert.equal(result.status, "done");
  assert.deepEqual(seen, ["frame-0", "frame-1"]);
  assert.equal(executor.calls.length, 1);
  assert.equal(executor.calls[0].op, "click");
  assert.equal(result.plan.say, "Saved");
});

test("a repeated click on an unchanged screen stops", async () => {
  const executor = new RecordingExecutor();
  let call = 0;
  const result = await runSession({
    goal: "press the button",
    dryRun: false,
    wait: async function () {},
    capture: async function () { return screen("same"); },
    executor: executor,
    model: {
      async plan() {
        call += 1;
        return { say: "Clicking", actions: [{ op: "click", x: 20, y: 20 }] };
      },
    },
  });
  assert.equal(result.status, "done");
  assert.equal(executor.calls.length, 1);
  assert.equal(call, 2);
  assert.match(result.plan.say, /did not change/);
});

test("send, delete, pay, and passwords still wait, and stop aborts the loop", async () => {
  const executor = new RecordingExecutor();
  let confirmed = 0;
  const blocked = await runSession({
    goal: "delete the file",
    dryRun: false,
    wait: async function () {},
    capture: async function () { return screen("d"); },
    executor: executor,
    confirmRisk: async function () { return false; },
    model: { async plan() { return { say: "Deleting", actions: [{ op: "click", x: 10, y: 10, label: "Delete" }] }; } },
  });
  assert.equal(blocked.status, "cancelled");
  assert.equal(executor.calls.length, 0);

  const controller = new AbortController();
  const stopped = await runSession({
    goal: "pay the invoice",
    dryRun: false,
    signal: controller.signal,
    wait: async function () {},
    capture: async function () { return screen("p"); },
    executor: executor,
    confirmRisk: async function () {
      confirmed += 1;
      controller.abort();
      return true;
    },
    model: { async plan() { return { say: "Paying", actions: [{ op: "click", x: 10, y: 10, label: "Pay" }] }; } },
  });
  assert.equal(stopped.status, "stopped");
  assert.equal(confirmed, 1);
  assert.equal(executor.calls.length, 0);
});

test("a local command does not ask the model", async () => {
  const executor = new RecordingExecutor();
  const result = await runSession({
    goal: "open calculator",
    dryRun: false,
    screen: { width: 1000, height: 1000 },
    executor: executor,
    model: { plan: async function () { throw new Error("model should not run"); } },
  });
  assert.equal(result.status, "done");
  assert.equal(result.plan.source, "local");
  assert.equal(executor.calls[0].op, "open");
  assert.equal(executor.calls[0].name, "calculator");
});
