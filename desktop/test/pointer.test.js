const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const kit = require("../../assets/pointer/jal-pointer.js");

test("pointer constants match the Option B spec", () => {
  assert.equal(kit.PALETTE.aquaApex, "#00F6FF");
  assert.equal(kit.PALETTE.jalCyan, "#00C2FF");
  assert.equal(kit.PALETTE.deepWater, "#004BFF");
  assert.equal(kit.PALETTE.seaGlass, "#58A6FF");
  assert.equal(kit.PALETTE.midnightCanvas, "#050914");
  assert.equal(kit.MOTION_MS, 180);
  assert.equal(kit.MAX_STRETCH, 1.4);
  assert.equal(kit.RIPPLE_RADIUS, 24);
  assert.ok(Math.abs(kit.TIP_ANGLE_DEG - 45) < 0.2);
  assert.ok(Math.abs(kit.REST_ANGLE - Math.PI / 4) < 0.001);
});

test("stretch clamps at 1.4 and states follow speed", () => {
  assert.equal(kit.stretchForSpeed(0), 1);
  assert.equal(kit.stretchForSpeed(1.6), 1.4);
  assert.equal(kit.stretchForSpeed(9), 1.4);
  assert.equal(kit.stateForSpeed(0, {}), "idle");
  assert.equal(kit.stateForSpeed(0, { hover: true }), "hover");
  assert.equal(kit.stateForSpeed(0.2, {}), "move");
  assert.equal(kit.stateForSpeed(1.2, {}), "velocity");
  assert.equal(kit.stateForSpeed(0.01, { clicking: true }), "click");
});

test("theme stylesheet uses the same palette", () => {
  const css = fs.readFileSync(path.join(__dirname, "../../assets/brand/theme.css"), "utf8");
  Object.values(kit.PALETTE).forEach((hex) => {
    assert.match(css, new RegExp(hex, "i"));
  });
  assert.match(css, /180ms/);
  assert.match(css, /ease-out/);
});

test("ease-out finishes at 1 and starts at 0", () => {
  assert.equal(kit.easeOut(0), 0);
  assert.equal(kit.easeOut(1), 1);
  assert.ok(kit.easeOut(0.5) > 0.5);
});
