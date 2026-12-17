/**
 * Spoken stop, pause, and when a partial transcript is stable enough to act.
 * The idea of acting on a partial, and of treating pause/stop as control
 * words, comes from Valen-Team/open-skydive (Apache-2.0).
 * See desktop/third_party/open-skydive/LICENSE. This parser is Jal's.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function cleanPhrase(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(please\s+|hey jal[,:]?\s+)/i, "")
    .replace(/[.!?。！]+$/g, "")
    .trim();
}

function voiceCommand(text) {
  const phrase = cleanPhrase(text).toLowerCase().replace(/\s+(now|please|it)$/i, "");
  if (!phrase || phrase.length > 40) return "";
  if (/^(stop|cancel|abort|never mind|nevermind|停下|停止|停)$/.test(phrase)) return "stop";
  if (/^(pause|hold on|wait|暂停)$/.test(phrase)) return "pause";
  if (/^(resume|continue|go on|go ahead|继续)$/.test(phrase)) return "resume";
  return "";
}

function unfinished(text) {
  const phrase = cleanPhrase(text);
  if (!phrase) return true;
  if (/[，,、]$|\.{3}$/.test(String(text || "").trim())) return true;
  if (/\b(then|and|click|open|type|press)\s*$/i.test(phrase)) return true;
  if (/(然后|接着|点击|打开|输入|按下)$/.test(phrase)) return true;
  return false;
}

function createPartialState() {
  return { last: "", lastAt: 0, sent: "" };
}

function partialDecision(state, text, now, options) {
  const current = state || createPartialState();
  const clean = cleanPhrase(text);
  const opts = typeof options === "number" ? { holdMs: options } : (options || {});
  const hold = opts.holdMs || 450;
  if (!clean || clean.length > 400) return { action: "wait", state: current };
  const command = voiceCommand(clean);
  if (command) return { action: command, text: clean, state: createPartialState() };
  if (unfinished(clean)) {
    return { action: "wait", state: { last: clean, lastAt: now, sent: current.sent } };
  }
  if (opts.final && clean !== current.sent && clean.length >= 2) {
    return { action: "act", text: clean, state: { last: clean, lastAt: now, sent: clean } };
  }
  const same = clean === current.last;
  const stable = same && now - current.lastAt >= hold && clean !== current.sent && clean.length >= 2;
  if (stable) {
    return { action: "act", text: clean, state: { last: clean, lastAt: now, sent: clean } };
  }
  if (same) return { action: "wait", state: current };
  return { action: "wait", state: { last: clean, lastAt: now, sent: current.sent } };
}

function applyHeard(note, partial, heardText, isFinal, now) {
  const decision = partialDecision(partial, heardText, now, { final: Boolean(isFinal) });
  let nextNote = note;
  let nextPartial = decision.state;
  const clean = cleanPhrase(heardText);
  const command = decision.action === "stop" || decision.action === "pause" || decision.action === "resume";
  const finished = command || (Boolean(isFinal) && (decision.action === "act" || (nextPartial.sent && clean === nextPartial.sent)));
  if (finished) {
    nextNote = { segment: note && note.segment != null ? note.segment : -1, live: "", committed: "" };
    nextPartial = createPartialState();
  }
  return { action: decision.action, text: decision.text || "", note: nextNote, partial: nextPartial };
}

module.exports = {
  voiceCommand: voiceCommand,
  unfinished: unfinished,
  createPartialState: createPartialState,
  partialDecision: partialDecision,
  cleanPhrase: cleanPhrase,
  applyHeard: applyHeard,
};
