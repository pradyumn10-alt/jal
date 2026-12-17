/**
 * Local safety gate. Risky desktop actions wait for a person.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * Categories follow the public safety notes of Freefall, localdive, and
 * OpenSkydive: send, delete, pay, and passwords. The rules here are original.
 */

const RULES = [
  { id: "send", re: /\b(send|submit|post|publish|e-?mail|reply-all)\b/i },
  { id: "delete", re: /\b(delete|remove|trash|erase|format|wipe|destroy|uninstall)\b/i },
  { id: "purchase", re: /\b(buy|purchase|pay|checkout|check\s*out|order|subscribe|donate|transfer|wire)\b/i },
  { id: "secret", re: /\b(password|passcode|passphrase|pin\b|secret|credential|ssn|social security|credit card|cvv|otp)\b/i },
];

function assessRisk(goal, actions, options) {
  const opts = options || {};
  const hits = [];
  const blob = [goal || ""].concat((actions || []).map(function (action) {
    return [action.op, action.text, action.name, action.label, action.key].filter(Boolean).join(" ");
  })).join("\n");
  RULES.forEach(function (rule) {
    if (rule.re.test(blob)) hits.push(rule.id);
  });
  if (opts.confirmAll) {
    const hasEffect = (actions || []).some(function (action) {
      return ["say", "point", "done", "wait", "highlight", "draw", "ellipse", "arrow", "path", "label"].indexOf(action.op) === -1;
    });
    if (hasEffect) hits.push("review");
  }
  const unique = hits.filter(function (id, index) { return hits.indexOf(id) === index; });
  return {
    risky: unique.length > 0,
    reasons: unique,
    summary: unique.length ? "Needs confirmation: " + unique.join(", ") : "",
  };
}

function confirmAnswer(text) {
  const line = String(text || "").trim().toLowerCase().replace(/[.!]+$/g, "");
  if (/^(yes|yeah|yep|ok|okay|allow|do it|go ahead|confirm)$/.test(line)) return true;
  if (/^(no|nope|nah|cancel|deny|don't)$/.test(line)) return false;
  return null;
}

function toGuide(actions) {
  const guided = [];
  (actions || []).forEach(function (action) {
    if (action.op === "click" || action.op === "double_click" || action.op === "right_click" || action.op === "move" || action.op === "drag") {
      guided.push({ op: "point", x: action.x, y: action.y, label: action.label || action.op });
      return;
    }
    if (action.op === "type") {
      guided.push({ op: "say", text: "Type this yourself: " + action.text });
      return;
    }
    if (action.op === "key" || action.op === "scroll" || action.op === "open") {
      guided.push({ op: "say", text: "Jal would " + action.op + (action.name ? " " + action.name : action.key ? " " + action.key : "") });
      return;
    }
    guided.push(action);
  });
  return guided;
}

module.exports = {
  RULES: RULES,
  assessRisk: assessRisk,
  confirmAnswer: confirmAnswer,
  toGuide: toGuide,
};
