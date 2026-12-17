const test = require("node:test");
const assert = require("node:assert/strict");
const { noteEsc } = require("../src/kill-switch");
const { displayForPoint, wantedFrame, sameFrame, localCursor } = require("../src/overlay-frame");
const { englishUtterance, noteSherpa } = require("../src/sherpa");

test("a second escape within a second stops and a later one does not", () => {
  const first = noteEsc({ at: 0 }, 1000);
  assert.equal(first.kill, false);
  const second = noteEsc(first.state, 1800);
  assert.equal(second.kill, true);
  const later = noteEsc({ at: 1000 }, 2500);
  assert.equal(later.kill, false);
});

test("the overlay uses the cursor display work area and the window the manager actually gave it", () => {
  const displays = [
    { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 32, width: 1920, height: 1048 } },
    { bounds: { x: 1920, y: 0, width: 1280, height: 800 }, workArea: { x: 1920, y: 0, width: 1280, height: 760 } },
  ];
  const display = displayForPoint({ x: 2100, y: 40 }, displays);
  const wanted = wantedFrame(display);
  assert.equal(wanted.x, 1920);
  assert.equal(wanted.height, 760);
  assert.equal(sameFrame({ x: 0, y: 0, width: 1920, height: 1080 }, wanted), false);
  const shifted = { x: 600, y: 400, width: 1920, height: 1080 };
  assert.deepEqual(localCursor({ x: 700, y: 500 }, shifted), { x: 100, y: 100 });
});

test("silence and chinese noise are not treated as speech", () => {
  assert.equal(englishUtterance("open notes"), "open notes");
  assert.equal(englishUtterance("你好"), "");
  assert.equal(englishUtterance("。。。"), "");
  const noted = noteSherpa({ live: "", finals: "" }, "你好世界");
  assert.equal(noted.text, "");
});
