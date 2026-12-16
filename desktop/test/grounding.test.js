const test = require("node:test");
const assert = require("node:assert/strict");
const { groundAction, toOsPoint } = require("../src/grounding");

test("maps 0-1000 coordinates onto the screen", () => {
  const action = groundAction({ op: "click", x: 500, y: 250 }, { width: 1920, height: 1080 });
  assert.equal(action.px, 960);
  assert.equal(action.py, 270);
});

test("windows physical pixels follow the display scale", () => {
  assert.deepEqual(toOsPoint(100, 80, "win32", 1.5), { x: 150, y: 120 });
  assert.deepEqual(toOsPoint(100, 80, "darwin", 2), { x: 100, y: 80 });
});
