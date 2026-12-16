/**
 * One request: a local command runs once. A model task looks, acts once,
 * then looks again. Dry run and guide stay a single look.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { parseLocalCommand, parsePlan, normalizeAction, describeAction } = require("./actions");
const { runTurn } = require("./planner");

const EFFECT = new Set(["click", "double_click", "right_click", "drag", "scroll", "type", "key", "open"]);

function firstStep(actions) {
  const step = [];
  (actions || []).forEach(function (action) {
    if (!step.length || (!step.some(function (item) { return EFFECT.has(item.op) || item.op === "done"; }))) {
      step.push(action);
    }
  });
  if (step.some(function (action) { return EFFECT.has(action.op); })) {
    return step.filter(function (action) { return action.op !== "done"; });
  }
  return step;
}

function signature(action) {
  if (!action) return "";
  return [action.op, action.x, action.y, action.x2, action.y2, action.text, action.key, action.name, action.dy].join("|");
}

function preview(say, lines, executed, dryRun) {
  return {
    say: say || "",
    source: "model",
    mode: "act",
    dryRun: Boolean(dryRun),
    truncated: false,
    risk: { risky: false, reasons: [], summary: "" },
    actions: executed,
    lines: lines,
  };
}

async function runSession(options) {
  const opts = options || {};
  const signal = opts.signal;
  const goal = String(opts.goal || "").trim();
  if (!goal) {
    const error = new Error("missing goal");
    error.code = "no_goal";
    throw error;
  }
  const prepared = opts.prepared || null;
  const local = prepared || parseLocalCommand(goal);
  const dryRun = Boolean(opts.dryRun);
  const mode = opts.mode === "guide" ? "guide" : "act";
  const live = !local && !dryRun && mode === "act" && typeof opts.capture === "function";

  async function screenOf() {
    if (typeof opts.capture === "function") return opts.capture();
    return opts.screen || { width: 1920, height: 1080 };
  }

  if (!live) {
    const screen = await screenOf();
    const result = await runTurn(Object.assign({}, opts, {
      goal: goal,
      screen: screen,
      prepared: prepared || undefined,
      maxActions: opts.maxActions || 6,
    }));
    if (dryRun && result.plan) {
      result.plan.note = "Dry run is on, so Jal did not click or type. Turn dry run off to let Jal act.";
    }
    return result;
  }

  const maxSteps = opts.maxSteps || 8;
  const executed = [];
  const lines = [];
  let say = "";
  let lastFingerprint = "";
  let lastSignature = "";
  const wait = opts.wait || function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };

  for (let step = 0; step < maxSteps; step += 1) {
    if (signal && signal.aborted) {
      return { status: "stopped", plan: preview(say || "Stopped.", lines, executed, false), executed: executed };
    }
    const screen = await screenOf();
    const unchanged = Boolean(screen.fingerprint && lastFingerprint && screen.fingerprint === lastFingerprint);
    if (screen.fingerprint) lastFingerprint = screen.fingerprint;
    if (!opts.model || typeof opts.model.plan !== "function") {
      const error = new Error("no model configured for that request");
      error.code = "no_model";
      throw error;
    }
    const raw = await opts.model.plan({
      goal: goal,
      screen: screen,
      history: lines.slice(),
      unchanged: unchanged,
      step: step,
    });
    const parsed = typeof raw === "string" ? parsePlan(raw) : raw;
    const normalized = firstStep((parsed && parsed.actions || []).map(normalizeAction).filter(Boolean));
    if (!normalized.length) {
      const error = new Error("model returned no plan");
      error.code = "bad_plan";
      throw error;
    }
    const effect = normalized.filter(function (action) { return EFFECT.has(action.op); })[0];
    const sig = signature(effect);
    if (effect && unchanged && sig && sig === lastSignature) {
      say = "That did not change the screen, so I stopped.";
      lines.push(say);
      return { status: "done", plan: preview(say, lines, executed, false), executed: executed };
    }

    const turn = {
      goal: goal,
      screen: screen,
      dryRun: false,
      mode: "act",
      confirmAll: opts.confirmAll,
      signal: signal,
      executor: opts.executor,
      onAction: opts.onAction,
      maxActions: normalized.length,
      prepared: { say: (parsed && parsed.say) || "", actions: normalized },
    };
    let outcome = await runTurn(turn);
    if (outcome.status === "needs_confirmation") {
      const allowed = opts.confirmRisk ? await opts.confirmRisk(outcome) : false;
      if (signal && signal.aborted) {
        return { status: "stopped", plan: outcome.plan, executed: executed };
      }
      if (!allowed) return { status: "cancelled", plan: outcome.plan, executed: executed };
      outcome = await runTurn(Object.assign({}, turn, {
        confirm: true,
        prepared: { say: outcome.plan.say, actions: outcome.plan.actions },
      }));
    }
    executed.push.apply(executed, outcome.executed || []);
    if (outcome.plan && outcome.plan.say) say = outcome.plan.say;
    (outcome.plan && outcome.plan.lines || []).forEach(function (line) { lines.push(line); });
    (outcome.executed || []).forEach(function (action) {
      const line = describeAction(action);
      if (line && lines[lines.length - 1] !== line) lines.push(line);
    });
    if (opts.onProgress) await opts.onProgress({ status: "acting", plan: preview(say, lines, executed, false), executed: executed });
    if (outcome.status === "stopped") {
      return { status: "stopped", plan: preview(say || "Stopped.", lines, executed, false), executed: executed };
    }
    if (!effect || normalized.some(function (action) { return action.op === "done"; })) {
      return { status: "done", plan: preview(say, lines, executed, false), executed: executed };
    }
    lastSignature = sig;
    const pause = effect.op === "open" ? 700 : effect.op === "type" ? 120 : 400;
    await wait(pause);
  }

  say = say || ("Stopped after " + maxSteps + " steps.");
  return { status: "done", plan: preview(say, lines, executed, false), executed: executed };
}

module.exports = {
  runSession: runSession,
  firstStep: firstStep,
};
