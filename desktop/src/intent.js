/**
 * One intent parser for typed and spoken requests.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The local model (or Gemini) splits a request into ordered steps.
 * This file's splitter is only the offline fallback. It understands
 * "and", "then", and commas when the next piece is a command.
 * An app name is never a sentence: open_app resolves through an
 * allowlist or a Start Menu shortcut, and nowhere else.
 */

const path = require("path");

const VERBS = "open|type|press|hotkey|click|double click|double_click|right click|right_click|scroll|say|point|move";

const APPS = {
  notepad: { win32: "notepad", darwin: "TextEdit", linux: "gedit" },
  mousepad: { win32: "notepad", darwin: "TextEdit", linux: "mousepad" },
  notes: { win32: "notepad", darwin: "Notes", linux: "gedit" },
  calculator: { win32: "calc", darwin: "Calculator", linux: "gnome-calculator" },
  calc: { win32: "calc", darwin: "Calculator", linux: "gnome-calculator" },
  edge: { win32: "msedge", darwin: "Microsoft Edge", linux: "microsoft-edge" },
  "microsoft edge": { win32: "msedge", darwin: "Microsoft Edge", linux: "microsoft-edge" },
  chrome: { win32: "chrome", darwin: "Google Chrome", linux: "google-chrome" },
  "google chrome": { win32: "chrome", darwin: "Google Chrome", linux: "google-chrome" },
  files: { win32: "explorer", darwin: "Finder", linux: "nautilus" },
  explorer: { win32: "explorer", darwin: "Finder", linux: "nautilus" },
  "file explorer": { win32: "explorer", darwin: "Finder", linux: "nautilus" },
  settings: { win32: "ms-settings:", darwin: "System Settings", linux: "gnome-control-center" },
};

const POINTER = new Set(["click", "double_click", "right_click", "point", "move", "drag"]);

function stripLead(input) {
  return String(input || "")
    .trim()
    .replace(/[.!]+$/g, "")
    .replace(/^(please\s+)+/i, "")
    .replace(/^(hey\s+)?jal[,:]?\s+/i, "")
    .trim();
}

function isAppToken(name) {
  const text = String(name || "").trim();
  if (!text || text.length > 60) return false;
  if (/[,:;]/.test(text)) return false;
  if (/\b(and|then)\b/i.test(text)) return false;
  const words = text.split(/\s+/);
  if (words.length > 4) return false;
  return words.every(function (word) {
    return /^[A-Za-z0-9][A-Za-z0-9.+_-]*$/.test(word);
  });
}

function isHttpUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return (url.protocol === "http:" || url.protocol === "https:") && !/[\r\n'"`]/.test(String(value || ""));
  } catch (err) {
    return false;
  }
}

function isShortcutTarget(target) {
  const text = String(target || "");
  if (!text || /[\r\n'"`$|&;<>]/.test(text)) return false;
  if (!/\.(lnk|exe|app)$/i.test(text)) return false;
  return /^[A-Za-z]:\\/.test(text) || text.startsWith("/") || text.startsWith("\\\\");
}

function splitClauses(input) {
  const raw = stripLead(input);
  if (!raw) return [];
  const splitter = new RegExp(
    "\\s*,?\\s*\\band then\\b\\s+|\\s*,?\\s*\\bthen\\b\\s+|\\s+\\band\\b\\s+(?=(?:" + VERBS + ")\\b)|\\s*,\\s*(?=(?:" + VERBS + ")\\b)",
    "ig"
  );
  return raw.split(splitter).map(function (part) {
    return part.replace(/^(?:and then|and|then)\s+/i, "").trim();
  }).filter(Boolean);
}

function parseClause(clause) {
  const text = String(clause || "").trim();
  let match;
  if (/^scroll\s+(down|up)$/i.test(text)) {
    return { op: "scroll", dy: /^scroll\s+down$/i.test(text) ? -3 : 3 };
  }
  if ((match = text.match(/^(point|move|click|double click|double_click|right click|right_click)\s+(\d{1,4})\s+(\d{1,4})$/i))) {
    const op = match[1].toLowerCase().replace(/\s+/g, "_");
    return { op: op, x: Number(match[2]), y: Number(match[3]) };
  }
  if ((match = text.match(/^type[:\s]+([\s\S]+)$/i))) {
    const typed = match[1].trim();
    if (!typed) return null;
    return { op: "type", text: typed };
  }
  if ((match = text.match(/^(?:press|hotkey)\s+(\S+)$/i))) {
    return { op: "key", key: match[1].trim() };
  }
  if ((match = text.match(/^say\s+([\s\S]+)$/i))) {
    const spoken = match[1].trim();
    if (!spoken) return null;
    return { op: "say", text: spoken };
  }
  if ((match = text.match(/^open\s+(.+)$/i))) {
    const name = match[1].trim();
    if (isHttpUrl(name)) return { op: "open", name: name };
    if (!isAppToken(name)) return null;
    return { op: "open", name: name };
  }
  if (/^stop$/i.test(text)) return { op: "done" };
  return null;
}

function stepLabel(action) {
  if (!action) return "";
  if (action.op === "open") return "Open " + action.name;
  if (action.op === "type") return "Type " + action.text;
  if (action.op === "key") return "Press " + action.key;
  if (action.op === "scroll") return action.dy < 0 ? "Scroll down" : "Scroll up";
  if (action.op === "say") return action.text;
  if (action.op === "done") return "Done";
  if (action.x != null) return action.op + " at " + action.x + ", " + action.y;
  return action.op;
}

function fallbackIntent(input) {
  const clauses = splitClauses(input);
  if (!clauses.length) return null;
  const actions = [];
  for (let i = 0; i < clauses.length; i += 1) {
    const step = parseClause(clauses[i]);
    if (!step) return null;
    actions.push(step);
  }
  return {
    say: actions.map(stepLabel).join(", then "),
    actions: actions,
    source: "local",
  };
}

function aliasOp(op) {
  const name = String(op || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (name === "open_app") return "open";
  if (name === "hotkey" || name === "hot_key") return "key";
  return name;
}

function canonicalStep(item) {
  if (!item || typeof item !== "object") return null;
  const op = aliasOp(item.op || item.type);
  if (op === "open") {
    const name = String(item.name || item.text || "").trim();
    if (isHttpUrl(name)) return { op: "open", name: name };
    if (!isAppToken(name)) return null;
    return { op: "open", name: name };
  }
  if (op === "type" || op === "say") {
    const text = String(item.text || item.say || "").trim();
    if (!text || text.length > 500) return null;
    return { op: op, text: text };
  }
  if (op === "key") {
    const key = String(item.key || item.text || "").trim();
    if (!key || key.length > 40 || /\s/.test(key)) return null;
    return { op: "key", key: key };
  }
  if (op === "scroll") {
    const dy = Number(item.dy);
    return { op: "scroll", dy: Number.isFinite(dy) ? Math.max(-12, Math.min(12, Math.round(dy))) : -3 };
  }
  if (POINTER.has(op) && op !== "drag") {
    const x = Number(item.x);
    const y = Number(item.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { op: op, x: Math.max(0, Math.min(1000, Math.round(x))), y: Math.max(0, Math.min(1000, Math.round(y))) };
  }
  if (op === "done") return { op: "done" };
  return null;
}

function inventedPointer(goal, actions) {
  const text = String(goal || "");
  return (actions || []).some(function (action) {
    if (!POINTER.has(action.op)) return false;
    return text.indexOf(String(action.x)) === -1 || text.indexOf(String(action.y)) === -1;
  });
}

function acceptModelIntent(raw, goal) {
  if (!raw) return null;
  if (typeof raw === "string") return acceptModelText(raw, goal);
  const list = Array.isArray(raw.steps) ? raw.steps : raw.actions;
  if (!Array.isArray(list) || !list.length) return null;
  const actions = [];
  for (let i = 0; i < list.length; i += 1) {
    const step = canonicalStep(list[i]);
    if (!step) return null;
    actions.push(step);
  }
  if (inventedPointer(goal, actions)) return null;
  return {
    say: String(raw.say || actions.map(stepLabel).join(", then ")),
    actions: actions,
    source: "model",
  };
}

function acceptModelText(text, goal) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  let jsonText = raw;
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) jsonText = fence[1];
  const start = jsonText.indexOf("{");
  const end = jsonText.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let data;
  try {
    data = JSON.parse(jsonText.slice(start, end + 1));
  } catch (err) {
    return null;
  }
  return acceptModelIntent(data, goal);
}

function isImmediatePlan(intent, platform) {
  if (!intent || !Array.isArray(intent.actions) || !intent.actions.length) return false;
  const os = platform || "win32";
  return intent.actions.every(function (action) {
    if (action.op === "type") return Boolean(String(action.text || "").trim());
    if (action.op === "open") return Boolean(resolveApp(action.name, os));
    if (action.op === "key") return Boolean(action.key);
    return false;
  });
}

async function resolveIntent(goal, opts) {
  const options = opts || {};
  const local = fallbackIntent(goal);
  if (isImmediatePlan(local, options.platform || "win32")) return local;
  let modelError = "";
  if (typeof options.intend === "function") {
    try {
      const raw = await options.intend({ goal: goal, signal: options.signal });
      if (raw && raw.error && !raw.actions && !raw.steps) modelError = String(raw.error);
      const accepted = acceptModelIntent(raw, goal);
      if (accepted) return accepted;
    } catch (err) {
      if (options.signal && options.signal.aborted) throw err;
      if (err && err.name === "AbortError") throw err;
      modelError = err && err.message ? err.message : "";
    }
  }
  if (local) {
    if (modelError) local.note = modelError;
    return local;
  }
  if (modelError) throw new Error(modelError);
  return null;
}

function intentPrompt(goal) {
  return [
    "Split this request into an ordered list of steps.",
    "Reply with JSON only: {\"say\":\"short line\",\"steps\":[...]}.",
    "Each step is one action:",
    "{\"op\":\"open_app\",\"name\":\"Notepad\"} — the name is a single app, never a sentence,",
    "{\"op\":\"type\",\"text\":\"exact text\"},",
    "{\"op\":\"hotkey\",\"key\":\"ctrl+s\"},",
    "{\"op\":\"scroll\",\"dy\":-3},",
    "{\"op\":\"say\",\"text\":\"spoken reply\"}.",
    "Split on and, then, and commas.",
    "If a step needs a place on the screen, reply {\"say\":\"\",\"steps\":[]} and do not invent coordinates.",
    "Request: " + String(goal || "").slice(0, 500),
  ].join("\n");
}

function resolveApp(name, platform, shortcuts) {
  const raw = String(name || "").trim();
  if (!raw) return null;
  if (isHttpUrl(raw)) return { target: raw, via: "url" };
  if (!isAppToken(raw)) return null;
  const key = raw.toLowerCase();
  const os = platform === "win32" || platform === "darwin" ? platform : "linux";
  const row = APPS[key];
  if (row && row[os]) return { target: row[os], via: "allowlist" };
  const hit = (shortcuts || []).find(function (item) {
    return String(item && item.name || "").trim().toLowerCase() === key;
  });
  if (!hit || !isShortcutTarget(hit.target)) return null;
  return { target: String(hit.target), via: "start-menu" };
}

function listStartMenuShortcuts(fsImpl, roots) {
  const found = [];
  function walk(dir, depth) {
    if (!dir || depth > 6) return;
    let names;
    try {
      names = fsImpl.readdirSync(dir);
    } catch (err) {
      return;
    }
    names.forEach(function (name) {
      const full = path.join(dir, name);
      let stat;
      try {
        stat = fsImpl.statSync(full);
      } catch (err) {
        return;
      }
      if (stat.isDirectory()) walk(full, depth + 1);
      else if (/\.lnk$/i.test(name)) found.push({ name: name.replace(/\.lnk$/i, ""), target: full });
    });
  }
  (roots || []).forEach(function (root) { walk(root, 0); });
  return found;
}

function windowsStartMenuRoots() {
  const roots = [];
  if (process.env.APPDATA) roots.push(path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu"));
  if (process.env.ProgramData) roots.push(path.join(process.env.ProgramData, "Microsoft", "Windows", "Start Menu"));
  return roots;
}

module.exports = {
  APPS: APPS,
  stripLead: stripLead,
  isAppToken: isAppToken,
  isHttpUrl: isHttpUrl,
  splitClauses: splitClauses,
  fallbackIntent: fallbackIntent,
  acceptModelIntent: acceptModelIntent,
  acceptModelText: acceptModelText,
  isImmediatePlan: isImmediatePlan,
  resolveIntent: resolveIntent,
  intentPrompt: intentPrompt,
  resolveApp: resolveApp,
  listStartMenuShortcuts: listStartMenuShortcuts,
  windowsStartMenuRoots: windowsStartMenuRoots,
  aliasOp: aliasOp,
};
