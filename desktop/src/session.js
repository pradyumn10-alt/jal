/**
 * One request: a local command runs once. A model task looks, acts once,
 * then looks again. Dry run and guide stay a single look.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { parsePlan, normalizeAction, describeAction, checklistLine } = require("./actions");
const { resolveIntent } = require("./intent");
const { runTurn } = require("./planner");

const EFFECT = new Set(["click", "double_click", "right_click", "drag", "scroll", "type", "key", "open", "screenshot"]);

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

function preview(say, lines, executed, dryRun, source) {
  return {
    say: say || "",
    source: source || "model",
    mode: "act",
    dryRun: Boolean(dryRun),
    truncated: false,
    risk: { risky: false, reasons: [], summary: "" },
    actions: executed,
    lines: lines,
  };
}

function stepLines(steps, notes) {
  return steps.map(function (action, index) {
    const note = notes && notes[index] ? " " + notes[index] : "";
    return (index + 1) + ". " + checklistLine(action) + note;
  });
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
  const dryRun = Boolean(opts.dryRun);
  const mode = opts.mode === "guide" ? "guide" : "act";
  let intent = null;
  if (prepared && Array.isArray(prepared.actions) && prepared.actions.length) {
    intent = { source: "local", say: prepared.say || "", actions: prepared.actions };
  } else {
    intent = await resolveIntent(goal, {
      intend: opts.model && opts.model.intend,
      signal: signal,
      platform: opts.platform || process.platform,
    });
  }
  const hasSteps = Boolean(intent && intent.actions && intent.actions.length);
  const canSequence = hasSteps && !dryRun && mode === "act" && typeof opts.capture === "function";

  async function screenOf() {
    if (typeof opts.capture === "function") return opts.capture();
    return opts.screen || { width: 1920, height: 1080 };
  }

  if (canSequence) return runListedSteps(goal, intent, opts, screenOf);

  const live = !hasSteps && !dryRun && mode === "act" && typeof opts.capture === "function";

  if (!live) {
    const screen = await screenOf();
    const result = await runTurn(Object.assign({}, opts, {
      goal: goal,
      screen: screen,
      prepared: hasSteps ? { say: intent.say, actions: intent.actions } : undefined,
      planSource: hasSteps ? (intent.source || "local") : undefined,
      maxActions: opts.maxActions || 8,
    }));
    if (hasSteps && intent.note && result.plan) result.plan.note = intent.note;
    if (dryRun && result.plan) {
      result.plan.note = (result.plan.note ? result.plan.note + " " : "") + "Dry run is on, so Jal did not click or type. Turn dry run off to let Jal act.";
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
    while (opts.isPaused && opts.isPaused() && !(signal && signal.aborted)) {
      await wait(200);
    }
    while (opts.isHeld && opts.isHeld() && !(signal && signal.aborted)) {
      await wait(40);
    }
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
    const holdSignal = typeof opts.holdSignal === "function" ? opts.holdSignal() : opts.holdSignal;
    const stepAbort = new AbortController();
    const onStop = function () { stepAbort.abort(); };
    if (signal) signal.addEventListener("abort", onStop);
    if (holdSignal) {
      if (holdSignal.aborted) stepAbort.abort();
      else holdSignal.addEventListener("abort", onStop);
    }
    if (stepAbort.signal.aborted && opts.isHeld && opts.isHeld()) {
      if (signal) signal.removeEventListener("abort", onStop);
      if (holdSignal) holdSignal.removeEventListener("abort", onStop);
      while (opts.isHeld() && !(signal && signal.aborted)) await wait(40);
      if (signal && signal.aborted) {
        return { status: "stopped", plan: preview(say || "Stopped.", lines, executed, false), executed: executed };
      }
      step -= 1;
      continue;
    }
    let raw;
    try {
      raw = await opts.model.plan({
        goal: goal,
        screen: screen,
        history: lines.slice(),
        unchanged: unchanged,
        step: step,
        signal: stepAbort.signal,
        point: screen.point || null,
      });
    } catch (err) {
      if (signal && signal.aborted) {
        return { status: "stopped", plan: preview(say || "Stopped.", lines, executed, false), executed: executed };
      }
      if (opts.isHeld && opts.isHeld()) {
        while (opts.isHeld() && !(signal && signal.aborted)) await wait(40);
        if (signal && signal.aborted) {
          return { status: "stopped", plan: preview(say || "Stopped.", lines, executed, false), executed: executed };
        }
        step -= 1;
        continue;
      }
      throw err;
    } finally {
      if (signal) signal.removeEventListener("abort", onStop);
      if (holdSignal) holdSignal.removeEventListener("abort", onStop);
    }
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
      const line = checklistLine(action, unchanged ? "screen unchanged" : "screen updated");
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

async function runListedSteps(goal, intent, opts, screenOf) {
  const signal = opts.signal;
  const wait = opts.wait || function (ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  };
  const limited = (intent.actions || []).slice(0, opts.maxSteps || 8);
  const steps = limited.map(normalizeAction);
  if (!steps.length || steps.some(function (step) { return !step; })) {
    const error = new Error("that request did not become steps Jal can run");
    error.code = "bad_plan";
    throw error;
  }
  const source = intent.source === "model" ? "model" : "local";
  const notes = [];
  const executed = [];
  const fast = opts.pace === "fast";
  let cachedScreen = null;
  let say = intent.say || stepLines(steps, notes).join(", then ");

  for (let i = 0; i < steps.length; i += 1) {
    while (opts.isPaused && opts.isPaused() && !(signal && signal.aborted)) await wait(200);
    while (opts.isHeld && opts.isHeld() && !(signal && signal.aborted)) await wait(40);
    if (signal && signal.aborted) {
      return { status: "stopped", plan: preview(say || "Stopped.", stepLines(steps, notes), executed, false, source), executed: executed };
    }
    const before = fast && cachedScreen ? cachedScreen : await screenOf();
    if (!cachedScreen) cachedScreen = before;
    const lines = stepLines(steps, notes);
    if (opts.onProgress) {
      await opts.onProgress({ status: "acting", plan: preview(say, lines, executed, false, source), executed: executed });
    }
    const turn = {
      goal: goal,
      screen: before,
      dryRun: false,
      mode: "act",
      confirmAll: opts.confirmAll,
      signal: signal,
      executor: opts.executor,
      onAction: opts.onAction,
      maxActions: 1,
      planSource: source,
      prepared: { say: describeAction(steps[i]), actions: [steps[i]] },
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
    if (!fast) {
      const after = await screenOf();
      if (EFFECT.has(steps[i].op) && before.fingerprint && after && after.fingerprint === before.fingerprint) {
        notes[i] = "(screen unchanged)";
      }
    }
    if (outcome.status === "stopped") {
      return { status: "stopped", plan: preview(say || "Stopped.", stepLines(steps, notes), executed, false, source), executed: executed };
    }
    if (i < steps.length - 1) {
      const pause = steps[i].op === "open" ? 1200 : steps[i].op === "type" ? 200 : 400;
      await wait(pause);
    }
  }

  const lines = stepLines(steps, notes);
  say = intent.say || lines.join(", then ");
  const plan = preview(say, lines, executed, false, source);
  return { status: "done", plan: plan, executed: executed };
}

module.exports = {
  runSession: runSession,
  firstStep: firstStep,
};
