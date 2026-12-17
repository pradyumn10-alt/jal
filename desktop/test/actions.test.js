const test = require("node:test");
const assert = require("node:assert/strict");
const { parsePlan, parseLocalCommand, parseKey, describeAction, normalizeAction } = require("../src/actions");

test("parses a fenced JSON plan and clamps coordinates", () => {
  const plan = parsePlan('```json\n{"say":"Saving","actions":[{"op":"click","x":1500,"y":-4,"label":"Save"}]}\n```');
  assert.equal(plan.say, "Saving");
  assert.equal(plan.actions[0].op, "click");
  assert.equal(plan.actions[0].x, 1000);
  assert.equal(plan.actions[0].y, 0);
  assert.equal(plan.actions[0].label, "Save");
});

test("rejects a plan with no actions", () => {
  assert.throws(() => parsePlan('{"say":"hi","actions":[]}'), /no actions/);
});

test("local commands skip the model grammar", () => {
  const point = parseLocalCommand("please point 500 400");
  assert.equal(point.actions[0].op, "point");
  assert.equal(point.actions[0].x, 500);
  const typed = parseLocalCommand("type hello world");
  assert.equal(typed.actions[0].text, "hello world");
  const scroll = parseLocalCommand("Jal, scroll down.");
  assert.equal(scroll.actions[0].dy, -3);
  assert.equal(parseLocalCommand("please scroll the page"), null);
  assert.equal(parseLocalCommand("open calculator").actions[0].name, "calculator");
  assert.equal(parseLocalCommand("open https://example.com").actions[0].name, "https://example.com");
});

test("key chords keep modifiers", () => {
  const key = parseKey("Ctrl+Shift+A");
  assert.deepEqual(key.mods, ["ctrl", "shift"]);
  assert.equal(key.id, "a");
  assert.equal(describeAction({ op: "key", key: "a", mods: ["ctrl"] }), "Press ctrl+a");
});

test("normalizing a key chord twice keeps the modifiers", () => {
  function roundTrip(chord) {
    return normalizeAction(normalizeAction({ op: "key", key: chord }));
  }
  assert.deepEqual(roundTrip("ctrl+a"), { op: "key", key: "a", mods: ["ctrl"] });
  assert.deepEqual(roundTrip("ctrl+shift+s"), { op: "key", key: "s", mods: ["ctrl", "shift"] });
  assert.deepEqual(roundTrip("alt+tab"), { op: "key", key: "tab", mods: ["alt"] });
  assert.deepEqual(roundTrip("win+left"), { op: "key", key: "left", mods: ["super"] });
  const already = { op: "key", key: "a", mods: ["ctrl"] };
  assert.deepEqual(normalizeAction(already), already);
});
