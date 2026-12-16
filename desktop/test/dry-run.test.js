const test = require("node:test");
const assert = require("node:assert/strict");
const { runTurn } = require("../src/planner");
const { RecordingExecutor } = require("../src/executor");

function screen() {
  return { width: 1920, height: 1080, jpegBase64: "" };
}

test("dry-run end to end with a mock model and mock screen", async () => {
  const executor = new RecordingExecutor();
  let seen = 0;
  const result = await runTurn({
    goal: "click the Save button",
    screen: screen(),
    dryRun: true,
    executor: executor,
    onAction: async () => { seen += 1; },
    model: {
      async plan() {
        return {
          say: "Clicking Save",
          actions: [{ op: "click", x: 500, y: 200, label: "Save" }],
        };
      },
    },
  });
  assert.equal(result.status, "dry_run");
  assert.equal(result.plan.say, "Clicking Save");
  assert.equal(result.executed[0].px, 960);
  assert.equal(result.executed[0].py, 216);
  assert.equal(executor.calls.length, 0);
  assert.equal(seen, 1);
});

test("a live mock executor records the click and a local command skips the model", async () => {
  const executor = new RecordingExecutor();
  const result = await runTurn({
    goal: "click 250 500",
    screen: screen(),
    dryRun: false,
    confirm: true,
    executor: executor,
    model: { plan: async () => { throw new Error("model should not run"); } },
  });
  assert.equal(result.status, "done");
  assert.equal(result.plan.source, "local");
  assert.equal(executor.calls.length, 1);
  assert.equal(executor.calls[0].px, 480);
  assert.equal(executor.calls[0].py, 540);
});

test("risky actions wait for confirmation", async () => {
  const executor = new RecordingExecutor();
  const blocked = await runTurn({
    goal: "delete the draft",
    screen: screen(),
    dryRun: false,
    executor: executor,
    model: { async plan() { return { say: "Deleting", actions: [{ op: "click", x: 10, y: 10, label: "Delete" }] }; } },
  });
  assert.equal(blocked.status, "needs_confirmation");
  assert.equal(executor.calls.length, 0);
  assert.ok(blocked.plan.risk.reasons.includes("delete"));

  const allowed = await runTurn({
    goal: "delete the draft",
    screen: screen(),
    dryRun: false,
    confirm: true,
    executor: executor,
    model: { async plan() { return { say: "Deleting", actions: [{ op: "click", x: 10, y: 10, label: "Delete" }] }; } },
  });
  assert.equal(allowed.status, "done");
  assert.equal(executor.calls.length, 1);
});

test("dry-run still reports risk without clicking", async () => {
  const executor = new RecordingExecutor();
  const result = await runTurn({
    goal: "buy this camera",
    screen: screen(),
    dryRun: true,
    executor: executor,
    model: { async plan() { return { say: "Buying", actions: [{ op: "click", x: 800, y: 700, label: "Pay" }] }; } },
  });
  assert.equal(result.status, "dry_run");
  assert.equal(result.plan.risk.risky, true);
  assert.equal(executor.calls.length, 0);
});

test("guide mode shows the target and does not click", async () => {
  const executor = new RecordingExecutor();
  const result = await runTurn({
    goal: "click save",
    screen: screen(),
    dryRun: false,
    mode: "guide",
    executor: executor,
    model: { async plan() { return { say: "Here", actions: [{ op: "click", x: 100, y: 100, label: "Save" }] }; } },
  });
  assert.equal(result.status, "guide");
  assert.equal(result.executed[0].op, "point");
  assert.equal(executor.calls.length, 0);
});

test("emergency stop aborts the rest of the plan", async () => {
  const executor = new RecordingExecutor();
  const controller = new AbortController();
  const result = await runTurn({
    goal: "click around",
    screen: screen(),
    dryRun: false,
    confirm: true,
    signal: controller.signal,
    executor: executor,
    onAction: async () => { controller.abort(); },
    model: {
      async plan() {
        return {
          say: "Several clicks",
          actions: [
            { op: "click", x: 100, y: 100 },
            { op: "click", x: 200, y: 200 },
            { op: "click", x: 300, y: 300 },
          ],
        };
      },
    },
  });
  assert.equal(result.status, "stopped");
  assert.equal(executor.calls.length, 0);
});

test("action cap drops extras", async () => {
  const actions = [];
  for (let i = 0; i < 12; i += 1) actions.push({ op: "point", x: i * 10, y: 10 });
  const result = await runTurn({
    goal: "mark them",
    screen: screen(),
    dryRun: true,
    maxActions: 8,
    model: { async plan() { return { say: "Marking", actions: actions }; } },
  });
  assert.equal(result.executed.length, 8);
  assert.equal(result.plan.truncated, true);
});
