const test = require("node:test");
const assert = require("node:assert/strict");
const { assessRisk, toGuide, confirmAnswer } = require("../src/safety");

test("flags send, delete, purchase, and passwords", () => {
  assert.deepEqual(assessRisk("send the email", []).reasons, ["send"]);
  assert.ok(assessRisk("delete that file", []).reasons.includes("delete"));
  assert.ok(assessRisk("buy the camera", []).reasons.includes("purchase"));
  assert.ok(assessRisk("type my password", [{ op: "type", text: "hunter2" }]).reasons.includes("secret"));
  assert.equal(assessRisk("point at save", [{ op: "point", x: 1, y: 2 }]).risky, false);
});

test("review mode confirms every real action", () => {
  const risk = assessRisk("scroll a little", [{ op: "scroll", dy: -3 }], { confirmAll: true });
  assert.ok(risk.reasons.includes("review"));
  const safe = assessRisk("just talk", [{ op: "say", text: "hello" }], { confirmAll: true });
  assert.equal(safe.risky, false);
});

test("yes and no answer a confirmation and anything else does not", () => {
  assert.equal(confirmAnswer("yes"), true);
  assert.equal(confirmAnswer("go ahead"), true);
  assert.equal(confirmAnswer("no"), false);
  assert.equal(confirmAnswer("cancel"), false);
  assert.equal(confirmAnswer("open notepad"), null);
});

test("guide mode points instead of clicking or typing", () => {
  const guided = toGuide([
    { op: "click", x: 10, y: 20, label: "Save" },
    { op: "type", text: "notes" },
  ]);
  assert.equal(guided[0].op, "point");
  assert.equal(guided[0].label, "Save");
  assert.match(guided[1].text, /notes/);
});
