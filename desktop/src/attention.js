/**
 * Wake word, conversation window, directed speech, and barge-in.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { voiceCommand } = require("./voice-control");

const WAKE_RE = /\b(?:hey|hi)[, ]+jaa+l\b|\b(?:hey|hi)[, ]+jal\b/i;
const SESSION_MS = 20000;
const VERB_RE = /^(?:please\s+|can you\s+|could you\s+|would you\s+)?(open|click|double click|right click|type|scroll|press|show|close|move|delete|send|summarize|highlight|search|find|copy|paste|select|drag|point|switch|play|save|write|read|stop|pause|resume|continue)\b/i;
const CHATTER_RE = /^(yeah|yes|yep|no|nope|ok|okay|uh huh|uh-huh|haha|lol|mm+|hmm+|right|sure|cool|nice|thanks|thank you|huh)[.!?]?$/i;

function wakeSpan(text) {
  const match = String(text || "").match(WAKE_RE);
  if (!match) return null;
  return { index: match.index, word: match[0] };
}

function stripWake(text) {
  return String(text || "").replace(WAKE_RE, " ").replace(/\s+/g, " ").replace(/^[, ]+|[, ]+$/g, "").trim();
}

function isBye(text) {
  return /^(bye|goodbye|good bye|that'?s all|that is all)$/i.test(String(text || "").trim());
}

function isQuestion(text) {
  const phrase = String(text || "").trim();
  return /^(what|what's|whats|why|how|who|when|where|which|is |are |can |could |would |tell me|do you|did )\b/i.test(phrase) || /\?\s*$/.test(phrase);
}

function isChatter(text) {
  return CHATTER_RE.test(String(text || "").trim());
}

function isDirected(text) {
  const phrase = String(text || "").trim();
  if (!phrase || isChatter(phrase)) return false;
  if (wakeSpan(phrase)) return true;
  if (VERB_RE.test(phrase)) return true;
  if (isQuestion(phrase) && /\b(this|that|here|there|screen|window)\b/i.test(phrase)) return true;
  if (/^(what'?s|what is) (this|that)\b/i.test(phrase)) return true;
  return false;
}

function hearPhrase(session, text, now, windowMs) {
  const limit = windowMs || SESSION_MS;
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  const untilNow = session && session.until > now ? session.until : 0;
  const awake = Boolean(untilNow);
  if (!raw) return { action: "wait", text: "", session: { until: untilNow } };
  const wake = wakeSpan(raw);
  const body = stripWake(raw);
  const command = voiceCommand(body || raw);
  if (command === "stop" || isBye(body || raw)) {
    return { action: command === "stop" ? "stop" : "bye", text: raw, session: { until: 0 } };
  }
  if (command === "pause" || command === "resume") {
    return { action: command, text: body || raw, session: { until: untilNow } };
  }
  if (wake && !body) {
    return { action: "wake", text: "", session: { until: now + limit } };
  }
  if (!wake && !awake && !isDirected(body || raw)) {
    return { action: "ignore", text: "", session: { until: 0 } };
  }
  if (isChatter(body || raw) && !wake) {
    return { action: "ignore", text: "", session: { until: untilNow } };
  }
  const spoken = body || raw;
  const kind = isQuestion(spoken) ? "question" : "command";
  return { action: kind, text: spoken, session: { until: now + limit } };
}

function shouldBarge(input) {
  const opts = input || {};
  const rms = Number(opts.rms) || 0;
  if (opts.wake) return true;
  if (opts.speaking) return rms >= (opts.speakThreshold == null ? 0.045 : opts.speakThreshold);
  return rms >= (opts.threshold == null ? 0.02 : opts.threshold);
}

module.exports = {
  SESSION_MS: SESSION_MS,
  wakeSpan: wakeSpan,
  stripWake: stripWake,
  isQuestion: isQuestion,
  isDirected: isDirected,
  isChatter: isChatter,
  hearPhrase: hearPhrase,
  shouldBarge: shouldBarge,
};
