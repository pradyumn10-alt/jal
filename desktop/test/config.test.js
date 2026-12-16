const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig, publicConfig } = require("../src/config");

test("keys come from the environment and are not echoed", () => {
  const cfg = loadConfig({
    isolated: true,
    env: { GEMINI_API_KEY: "super-secret-gemini", JAL_PROVIDER: "groq", JAL_DRY_RUN: "0" },
  });
  assert.equal(cfg.provider, "groq");
  assert.equal(cfg.dryRun, false);
  assert.equal(cfg.keys.gemini, "super-secret-gemini");
  const printed = JSON.stringify(publicConfig(cfg));
  assert.equal(printed.includes("super-secret-gemini"), false);
  assert.match(printed, /"gemini":true/);
});
