const test = require("node:test");
const assert = require("node:assert/strict");
const bubble = require("../renderer/bubble");

test("the bubble is hidden while idle and feathered to nothing at the edge", () => {
  assert.equal(bubble.shouldShow({ status: "idle", text: "" }), false);
  assert.equal(bubble.shouldShow({ status: "listening", text: "Listening" }), true);
  assert.equal(bubble.shouldShow({ status: "idle", typing: true }), true);
  const stops = bubble.featherStops();
  assert.equal(stops[stops.length - 1].a, 0);
  assert.ok(stops[0].a > stops[stops.length - 1].a);
});

test("long text grows the bubble and only scrolls past most of the screen", () => {
  const short = bubble.layoutText("Hi", 1280, 800);
  const medium = bubble.layoutText("Open Notepad and then open Calculator. Jal lists both steps before it touches anything.", 1280, 800);
  const long = bubble.layoutText(new Array(80).fill("Open the next window and type a full sentence about the weather.").join(" "), 1280, 800);
  assert.ok(medium.size.w >= short.size.w);
  assert.ok(medium.size.h >= short.size.h);
  assert.ok(long.size.w <= 480);
  assert.equal(long.size.scroll, true);
  assert.ok(long.size.h <= Math.round(800 * bubble.SCROLL_FRACTION));
  const steps = bubble.layoutText("Open Notepad\nOpen Calculator", 1280, 800);
  assert.equal(steps.lines[0], "Open Notepad");
  assert.equal(steps.lines[1], "Open Calculator");
  const place = bubble.placeBubble({ x: 100, y: 120 }, medium.size, { w: 1280, h: 800 });
  assert.ok(place.x > 100);
  assert.ok(place.y > 120);
  const wrapped = bubble.layoutText("abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz", 200, 800);
  assert.ok(wrapped.lines.length > 1);
  assert.equal(bubble.visibleText({ typing: true, text: "Listening" }), "");
  assert.equal(bubble.visibleText({ typing: false, text: "Listening" }), "Listening");
});
