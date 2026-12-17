/**
 * Action schema, local commands, and plan parsing.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The 0–1000 coordinate space and the one-command-per-line idea follow
 * Opendive and Freefall. This parser is original.
 */

const { fallbackIntent, isAppToken, isHttpUrl, aliasOp } = require("./intent");

const OPS = new Set([
  "point",
  "move",
  "click",
  "double_click",
  "right_click",
  "drag",
  "scroll",
  "type",
  "key",
  "wait",
  "open",
  "say",
  "done",
  "highlight",
  "draw",
  "ellipse",
  "arrow",
  "path",
  "label",
  "screenshot",
]);

const POINT_OPS = new Set(["point", "move", "click", "double_click", "right_click"]);

function plan(say, actions) {
  return { say: say || "", actions: actions || [] };
}

function clampCoord(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(1000, Math.round(n)));
}

function normalizeAction(raw) {
  if (!raw || typeof raw !== "object") return null;
  const op = aliasOp(raw.op || raw.type);
  if (!OPS.has(op)) return null;
  const action = { op: op };
  if (POINT_OPS.has(op) || op === "drag") {
    const x = clampCoord(raw.x);
    const y = clampCoord(raw.y);
    if (x == null || y == null) return null;
    action.x = x;
    action.y = y;
  }
  if (op === "path") {
    const rawPoints = Array.isArray(raw.points) ? raw.points.slice(0, 32) : [];
    const points = [];
    rawPoints.forEach(function (pair) {
      if (!Array.isArray(pair) || pair.length < 2) return;
      const x = clampCoord(pair[0]);
      const y = clampCoord(pair[1]);
      if (x == null || y == null) return;
      points.push([x, y]);
    });
    if (points.length < 2) return null;
    action.points = points;
  }
  if (op === "label") {
    const x = clampCoord(raw.x);
    const y = clampCoord(raw.y);
    action.text = String(raw.text || raw.label || "").slice(0, 80);
    if (x == null || y == null || !action.text) return null;
    action.x = x;
    action.y = y;
    action.label = action.text;
  }
  if (op === "drag" || op === "highlight" || op === "draw" || op === "ellipse" || op === "arrow") {
    const x = clampCoord(raw.x);
    const y = clampCoord(raw.y);
    const x2 = clampCoord(raw.x2);
    const y2 = clampCoord(raw.y2);
    if (x == null || y == null || x2 == null || y2 == null) return null;
    action.x = x;
    action.y = y;
    action.x2 = x2;
    action.y2 = y2;
  }
  if (op === "scroll") {
    const dy = Number(raw.dy);
    const dx = Number(raw.dx || 0);
    action.dy = Number.isFinite(dy) ? Math.max(-12, Math.min(12, Math.round(dy))) : -3;
    action.dx = Number.isFinite(dx) ? Math.max(-12, Math.min(12, Math.round(dx))) : 0;
  }
  if (op === "type" || op === "say") {
    action.text = String(raw.text || raw.say || "").slice(0, 500);
    if (!action.text) return null;
  }
  if (op === "key") {
    const parsed = parseKey(raw.key || raw.text || "");
    if (!parsed) return null;
    const mods = [];
    function addMod(part) {
      const name = part === "control" ? "ctrl" : part === "command" || part === "meta" ? "cmd" : part === "option" ? "alt" : part === "win" ? "super" : part;
      if (["ctrl", "cmd", "alt", "shift", "super"].indexOf(name) === -1) return;
      if (mods.indexOf(name) === -1) mods.push(name);
    }
    (Array.isArray(raw.mods) ? raw.mods : []).forEach(function (part) {
      addMod(String(part || "").trim().toLowerCase());
    });
    parsed.mods.forEach(addMod);
    action.key = parsed.id;
    action.mods = mods;
  }
  if (op === "wait") {
    const ms = Number(raw.ms || raw.duration || 200);
    action.ms = Math.max(0, Math.min(2000, Math.round(Number.isFinite(ms) ? ms : 200)));
  }
  if (op === "screenshot") {
    action.file = String(raw.file || raw.text || "").slice(0, 180);
  }
  if (op === "open") {
    action.name = String(raw.name || raw.text || raw.url || "").trim().slice(0, 200);
    if (!action.name || (!isAppToken(action.name) && !isHttpUrl(action.name))) return null;
  }
  if (raw.label) action.label = String(raw.label).slice(0, 80);
  return action;
}

function parseKey(input) {
  const text = String(input || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!text) return null;
  const parts = text.split("+").filter(Boolean);
  const mods = [];
  let key = "";
  parts.forEach(function (part) {
    if (part === "ctrl" || part === "control" || part === "cmd" || part === "command" || part === "meta" || part === "alt" || part === "option" || part === "shift" || part === "win" || part === "super") {
      const name = part === "control" ? "ctrl" : part === "command" || part === "meta" ? "cmd" : part === "option" ? "alt" : part === "win" ? "super" : part;
      if (mods.indexOf(name) === -1) mods.push(name);
    } else {
      key = part;
    }
  });
  if (!/^[a-z0-9]$/.test(key) && ["enter", "return", "tab", "escape", "esc", "backspace", "up", "down", "left", "right", "space"].indexOf(key) === -1) {
    return null;
  }
  if (key === "return") key = "enter";
  if (key === "esc") key = "escape";
  return { id: key, mods: mods };
}

function parseLocalCommand(input) {
  const intent = fallbackIntent(input);
  if (!intent) return null;
  const actions = intent.actions.map(normalizeAction).filter(Boolean);
  if (actions.length !== intent.actions.length) return null;
  return plan(intent.say, actions);
}

function parsePlan(text) {
  const raw = String(text || "").trim();
  if (!raw) {
    const error = new Error("empty plan");
    error.code = "empty_plan";
    throw error;
  }
  const localFirst = parseLocalCommand(raw);
  if (localFirst && !raw.startsWith("{") && raw.indexOf("```") === -1) return localFirst;

  let jsonText = raw;
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) jsonText = fence[1];
  const start = jsonText.indexOf("{");
  const end = jsonText.lastIndexOf("}");
  if (start >= 0 && end > start) jsonText = jsonText.slice(start, end + 1);
  let data;
  try {
    data = JSON.parse(jsonText);
  } catch (err) {
    if (localFirst) return localFirst;
    const error = new Error("plan was not JSON");
    error.code = "bad_plan";
    throw error;
  }
  const list = Array.isArray(data.actions) ? data.actions : [];
  const actions = [];
  list.forEach(function (item) {
    const action = normalizeAction(item);
    if (action) actions.push(action);
  });
  if (!actions.length) {
    const error = new Error("plan had no actions");
    error.code = "empty_actions";
    throw error;
  }
  return plan(String(data.say || data.reply || ""), actions);
}

function checklistLine(action, saw) {
  if (!action) return "";
  let line = describeAction(action);
  if (action.op === "click") line = "Clicked" + (action.label ? " " + action.label : (action.x != null ? " at " + action.x + ", " + action.y : ""));
  else if (action.op === "double_click") line = "Double-clicked" + (action.label ? " " + action.label : "");
  else if (action.op === "right_click") line = "Right-clicked" + (action.label ? " " + action.label : "");
  else if (action.op === "drag") line = "Dragged" + (action.label ? " " + action.label : "");
  else if (action.op === "type") line = "Typed " + String(action.text || "").slice(0, 80);
  else if (action.op === "key") line = "Pressed " + (action.mods || []).concat([action.key]).filter(Boolean).join("+");
  else if (action.op === "screenshot") line = "Took a screenshot";
  if (saw) line += " — " + saw;
  return line;
}

function describeAction(action) {
  if (!action) return "";
  if (action.op === "type") return "Type “" + action.text.slice(0, 80) + "”";
  if (action.op === "say") return action.text;
  if (action.op === "key") return "Press " + (action.mods || []).concat(action.key).join("+");
  if (action.op === "scroll") return action.dy < 0 ? "Scroll down" : "Scroll up";
  if (action.op === "open") return "Open " + action.name;
  if (action.op === "wait") return "Wait " + action.ms + " ms";
  if (action.op === "done") return "Done";
  if (action.op === "screenshot") return "Took a screenshot";
  if (action.op === "highlight") return "Highlight" + (action.label ? " " + action.label : "");
  if (action.op === "draw") return "Draw on the screen";
  if (action.op === "ellipse") return "Circle" + (action.label ? " " + action.label : "");
  if (action.op === "arrow") return "Arrow" + (action.label ? " " + action.label : "");
  if (action.op === "path") return "Draw a path";
  if (action.op === "label") return "Label " + (action.text || action.label || "");
  const where = action.x != null ? " at " + action.x + ", " + action.y : "";
  const label = action.label ? " (" + action.label + ")" : "";
  return action.op.replace("_", " ") + where + label;
}

module.exports = {
  OPS: OPS,
  parsePlan: parsePlan,
  parseLocalCommand: parseLocalCommand,
  parseKey: parseKey,
  normalizeAction: normalizeAction,
  describeAction: describeAction,
  checklistLine: checklistLine,
  plan: plan,
};
