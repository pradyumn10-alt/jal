#!/usr/bin/env node
/**
 * Headless Jal commands: doctor and dry-run.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { loadConfig, publicConfig } = require("./config");
const { runSession } = require("./session");
const { planWithProvider } = require("./providers");
const { RecordingExecutor } = require("./executor");

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index === -1) return fallback;
  return process.argv[index + 1];
}

function has(flag) {
  return process.argv.indexOf(flag) !== -1;
}

async function main() {
  const command = process.argv[2] || "doctor";
  const cfg = loadConfig();
  if (has("--mock")) cfg.provider = "mock";
  if (has("--dry-run")) cfg.dryRun = true;
  if (has("--live")) cfg.dryRun = false;
  if (has("--guide")) cfg.mode = "guide";

  if (command === "doctor") {
    console.log(JSON.stringify(publicConfig(cfg), null, 2));
    return;
  }

  if (command === "run") {
    const goal = arg("--task", "");
    const result = await runSession({
      goal: goal,
      screen: { width: 1920, height: 1080 },
      model: {
        plan: function (input) {
          const shot = input.screen || {};
          return planWithProvider(cfg, {
            goal: input.goal,
            jpegBase64: shot.jpegBase64 || "",
            history: input.history || [],
            unchanged: Boolean(input.unchanged),
          });
        },
      },
      dryRun: cfg.dryRun || cfg.provider === "mock",
      mode: cfg.mode,
      confirmAll: cfg.confirmAll,
      executor: new RecordingExecutor(),
    });
    console.log(JSON.stringify({
      status: result.status,
      say: result.plan && result.plan.say,
      lines: result.plan && result.plan.lines,
      risk: result.plan && result.plan.risk,
    }, null, 2));
    return;
  }

  console.error("Usage: node src/cli.js doctor | run --task \"point 500 400\" [--mock] [--dry-run|--live] [--guide]");
  process.exitCode = 2;
}

main().catch(function (err) {
  console.error(err.message);
  process.exitCode = 1;
});
