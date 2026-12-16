/**
 * Action schema, local commands, and plan parsing.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The 0–1000 coordinate space and the one-command-per-line idea follow
 * Opendive and Freefall. This parser is original.
 */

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
  const op = String(raw.op || raw.type || "").trim().toLowerCase();
  if (!OPS.has(op)) return null;
  const action = { op: op };
  if (POINT_OPS.has(op) || op === "drag") {
    const x = clampCoord(raw.x);
    const y = clampCoord(raw.y);
    if (x == null || y == null) return null;
    action.x = x;
    action.y = y;
  }
  if (op === "drag" || op === "highlight" || op === "draw") {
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
    action.key = parsed.id;
    action.mods = parsed.mods;
  }
  if (op === "wait") {
    const ms = Number(raw.ms || raw.duration || 200);
    action.ms = Math.max(0, Math.min(2000, Math.round(Number.isFinite(ms) ? ms : 200)));
  }
  if (op === "open") {
    action.name = String(raw.name || raw.text || raw.url || "").trim().slice(0, 200);
    if (!action.name) return null;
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
    if (part === "ctrl" || part === "control" || part === "cmd" || part === "command" || part === "meta" || part === "alt" || part === "option" || part === "shift") {
      const name = part === "control" ? "ctrl" : part === "command" || part === "meta" ? "cmd" : part === "option" ? "alt" : part;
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

function normalizeCommand(input) {
  return String(input || "")
    .trim()
    .replace(/[.!]+$/g, "")
    .replace(/^(please\s+)+/i, "")
    .replace(/^(hey\s+)?jal[,:]?\s+/i, "")
    .trim();
}

function parseLocalCommand(input) {
  const text = normalizeCommand(input);
  if (!text) return null;
  let match;
  if (/^scroll\s+down\b/i.test(text)) return plan("Scrolling down", [{ op: "scroll", dy: -3 }]);
  if (/^scroll\s+up\b/i.test(text)) return plan("Scrolling up", [{ op: "scroll", dy: 3 }]);
  if ((match = text.match(/^(point|move|click|double click|double_click|right click|right_click)\s+(\d{1,4})\s+(\d{1,4})$/i))) {
    const op = match[1].toLowerCase().replace(" ", "_");
    const action = normalizeAction({ op: op === "double_click" ? "double_click" : op, x: match[2], y: match[3] });
    if (!action) return null;
    const verb = action.op === "point" ? "Pointing" : "Clicking";
    return plan(verb + " at " + action.x + ", " + action.y, [action]);
  }
  if ((match = text.match(/^type\s+([\s\S]+)$/i))) {
    return plan("Typing", [{ op: "type", text: match[1] }]);
  }
  if ((match = text.match(/^press\s+([a-z0-9+]+)$/i))) {
    const action = normalizeAction({ op: "key", key: match[1] });
    if (!action) return null;
    return plan("Pressing " + action.key, [action]);
  }
  if ((match = text.match(/^say\s+([\s\S]+)$/i))) {
    return plan(match[1], [{ op: "say", text: match[1] }, { op: "done" }]);
  }
  if ((match = text.match(/^open\s+(.+)$/i))) {
    return plan("Opening " + match[1].trim(), [{ op: "open", name: match[1].trim() }]);
  }
  if (/^stop$/i.test(text)) return plan("Stopping", [{ op: "done" }]);
  return null;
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

function describeAction(action) {
  if (!action) return "";
  if (action.op === "type") return "Type “" + action.text.slice(0, 80) + "”";
  if (action.op === "say") return action.text;
  if (action.op === "key") return "Press " + (action.mods || []).concat(action.key).join("+");
  if (action.op === "scroll") return action.dy < 0 ? "Scroll down" : "Scroll up";
  if (action.op === "open") return "Open " + action.name;
  if (action.op === "wait") return "Wait " + action.ms + " ms";
  if (action.op === "done") return "Done";
  if (action.op === "highlight") return "Highlight" + (action.label ? " " + action.label : "");
  if (action.op === "draw") return "Draw on the screen";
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
  plan: plan,
};
