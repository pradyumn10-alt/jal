const test = require("node:test");
const assert = require("node:assert/strict");
const { ACCELERATORS, REPEAT_QUIET_MS, createTalkGate, registerAppShortcuts } = require("../src/shortcuts");

test("ctrl backtick is registered next to the existing shortcuts", function () {
  assert.equal(ACCELERATORS.openTalk, "Control+`");
  assert.equal(ACCELERATORS.show, "Control+Shift+J");
  assert.equal(ACCELERATORS.talk, "Control+Shift+Space");
  assert.equal(ACCELERATORS.stop, "Control+Shift+Escape");
  assert.equal(ACCELERATORS.stopFallback, "Control+Shift+Q");
});

test("a held talk shortcut does not toggle off on key repeat", function () {
  let t = 0;
  const gate = createTalkGate(function () { return t; });
  let fires = 0;
  assert.equal(gate(function () { fires += 1; }), true);
  for (let i = 1; i <= 20; i += 1) {
    t = i * 40;
    assert.equal(gate(function () { fires += 1; }), false);
  }
  t = (20 * 40) + REPEAT_QUIET_MS;
  assert.equal(gate(function () { fires += 1; }), true);
  assert.equal(fires, 2);
});

test("register reports a shortcut the operating system refused", function () {
  const seen = [];
  const failed = registerAppShortcuts({
    register: function (accelerator) {
      seen.push(accelerator);
      return accelerator !== "Control+`";
    },
  }, {
    show: function () {},
    talk: function () {},
    openTalk: function () {},
    stop: function () {},
  });
  assert.deepEqual(failed, ["Control+`"]);
  assert.deepEqual(seen, [
    "Control+Shift+J",
    "Control+Shift+Space",
    "Control+`",
    "Control+Shift+Escape",
    "Control+Shift+Q",
  ]);
});

test("talk chords share one press gate and the other chords do not", function () {
  let t = 1000;
  const counts = { show: 0, talk: 0, openTalk: 0, stop: 0 };
  const callbacks = {};
  const failed = registerAppShortcuts({
    register: function (accelerator, fn) {
      callbacks[accelerator] = fn;
      return true;
    },
  }, {
    show: function () { counts.show += 1; },
    talk: function () { counts.talk += 1; },
    openTalk: function () { counts.openTalk += 1; },
    stop: function () { counts.stop += 1; },
    now: function () { return t; },
  });
  assert.deepEqual(failed, []);
  callbacks["Control+`"]();
  callbacks["Control+`"]();
  callbacks["Control+Shift+Space"]();
  assert.equal(counts.openTalk, 1);
  assert.equal(counts.talk, 0);
  t = 1000 + REPEAT_QUIET_MS;
  callbacks["Control+Shift+Space"]();
  callbacks["Control+Shift+J"]();
  callbacks["Control+Shift+Escape"]();
  assert.equal(counts.talk, 1);
  assert.equal(counts.show, 1);
  assert.equal(counts.stop, 1);
});
