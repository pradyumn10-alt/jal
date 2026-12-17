/**
 * One turn: local command or model, safety gate, then actions.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { parsePlan, parseLocalCommand, describeAction, normalizeAction } = require("./actions");
const { assessRisk, toGuide } = require("./safety");
const { groundPlan } = require("./grounding");

function limitActions(actions, max) {
  const cap = max || 8;
  const kept = actions.slice(0, cap);
  const truncated = actions.length > kept.length;
  return { actions: kept, truncated: truncated };
}

async function runTurn(options) {
  const opts = options || {};
  const signal = opts.signal;
  if (signal && signal.aborted) return { status: "stopped", executed: [], plan: null };

  const screen = opts.screen || { width: 1920, height: 1080 };
  const goal = String(opts.goal || "").trim();
  if (!goal) {
    const error = new Error("missing goal");
    error.code = "no_goal";
    throw error;
  }

  let parsed = opts.prepared || parseLocalCommand(goal);
  let source = opts.planSource || (opts.prepared ? "replay" : "local");
  if (!parsed) {
    if (!opts.model || typeof opts.model.plan !== "function") {
      const error = new Error("no model configured for that request");
      error.code = "no_model";
      throw error;
    }
    if (signal && signal.aborted) return { status: "stopped", executed: [], plan: null };
    const raw = await opts.model.plan({
      goal: goal,
      screen: screen,
      history: opts.history || [],
      unchanged: Boolean(opts.unchanged),
    });
    parsed = typeof raw === "string" ? parsePlan(raw) : raw;
    if (!parsed || !Array.isArray(parsed.actions)) {
      const error = new Error("model returned no plan");
      error.code = "bad_plan";
      throw error;
    }
    source = "model";
  }

  const normalized = (parsed.actions || []).map(normalizeAction).filter(Boolean);
  if (!normalized.length) {
    const error = new Error("plan had no actions");
    error.code = "empty_actions";
    throw error;
  }
  parsed = { say: parsed.say || "", actions: normalized };

  const limited = limitActions(parsed.actions, opts.maxActions || 8);
  const risk = assessRisk(goal, limited.actions, { confirmAll: opts.confirmAll });
  let actions = limited.actions;
  const mode = opts.mode === "guide" ? "guide" : "act";
  if (mode === "guide") actions = toGuide(actions);
  const grounded = groundPlan(actions, screen);

  const preview = {
    say: parsed.say || "",
    source: source,
    mode: mode,
    dryRun: Boolean(opts.dryRun),
    truncated: limited.truncated,
    risk: risk,
    actions: grounded,
    lines: grounded.map(describeAction),
  };

  if (mode === "act" && !opts.dryRun && risk.risky && !opts.confirm) {
    return { status: "needs_confirmation", plan: preview, executed: [] };
  }

  const executed = [];
  for (let i = 0; i < grounded.length; i += 1) {
    if (signal && signal.aborted) {
      return { status: "stopped", plan: preview, executed: executed };
    }
    const action = grounded[i];
    if (opts.onAction) await opts.onAction(action, { index: i, plan: preview });
    if (signal && signal.aborted) {
      return { status: "stopped", plan: preview, executed: executed };
    }
    const visual = action.op === "point" || action.op === "say" || action.op === "done" || action.op === "highlight" || action.op === "draw" || action.op === "ellipse" || action.op === "arrow" || action.op === "path" || action.op === "label";
    if (!opts.dryRun && !visual && opts.executor) {
      await opts.executor.perform(action, signal);
    }
    executed.push(action);
  }

  return {
    status: opts.dryRun ? "dry_run" : mode === "guide" ? "guide" : "done",
    plan: preview,
    executed: executed,
  };
}

module.exports = {
  runTurn: runTurn,
  limitActions: limitActions,
};
