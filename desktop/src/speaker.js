/**
 * On-device voice match. The print is a CPU spectral embedding of about
 * one second of audio. It stays in the Jal config folder and is never uploaded.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const fs = require("fs");
const path = require("path");

const BANDS = 24;
const DEFAULT_THRESHOLD = 0.72;

function cosine(left, right) {
  if (!left || !right || left.length !== right.length || !left.length) return 0;
  let dot = 0;
  let a = 0;
  let b = 0;
  for (let i = 0; i < left.length; i += 1) {
    dot += left[i] * right[i];
    a += left[i] * left[i];
    b += right[i] * right[i];
  }
  if (a === 0 || b === 0) return 0;
  return dot / Math.sqrt(a * b);
}

function averagePrints(prints) {
  const list = (prints || []).filter(function (item) { return item && item.length === BANDS; });
  if (!list.length) return [];
  const mean = new Array(BANDS).fill(0);
  list.forEach(function (print) {
    for (let i = 0; i < BANDS; i += 1) mean[i] += print[i];
  });
  for (let i = 0; i < BANDS; i += 1) mean[i] /= list.length;
  return normalize(mean);
}

function normalize(values) {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i] * values[i];
  const scale = Math.sqrt(sum) || 1;
  return values.map(function (value) { return value / scale; });
}

function voiceprint(samples, sampleRate) {
  const data = samples || [];
  const rate = sampleRate || 16000;
  const frame = Math.round(rate * 0.025);
  const hop = Math.round(rate * 0.01);
  const bands = new Float64Array(BANDS);
  let frames = 0;
  const use = Math.min(data.length, rate);
  for (let start = 0; start + frame < use; start += hop) {
    frames += 1;
    for (let band = 0; band < BANDS; band += 1) {
      const freq = 80 * Math.pow(2, band / 4);
      const omega = (2 * Math.PI * freq) / rate;
      let real = 0;
      let imag = 0;
      for (let n = 0; n < frame; n += 4) {
        const sample = data[start + n] || 0;
        real += sample * Math.cos(omega * n);
        imag -= sample * Math.sin(omega * n);
      }
      bands[band] += Math.log(1 + Math.sqrt(real * real + imag * imag));
    }
  }
  if (!frames) return new Array(BANDS).fill(0);
  const mean = [];
  for (let i = 0; i < BANDS; i += 1) mean.push(bands[i] / frames);
  return normalize(mean);
}

function matchOwner(print, profile, threshold) {
  const score = cosine(print, profile && profile.embedding);
  const limit = threshold == null ? DEFAULT_THRESHOLD : threshold;
  return { match: score >= limit, score: score, threshold: limit };
}

function decideSpeaker(input) {
  const opts = input || {};
  if (!opts.enrolled) return { allow: true, reason: "not-enrolled" };
  if (opts.onlyMine === false) return { allow: true, reason: "open" };
  if (!opts.print) return { allow: false, reason: "no-voice" };
  const result = matchOwner(opts.print, { embedding: opts.embedding }, opts.threshold);
  return { allow: result.match, reason: result.match ? "match" : "other-voice", score: result.score };
}

function voicePath(dir) {
  return path.join(dir, "voiceprint.json");
}

function loadProfile(dir) {
  const file = voicePath(dir);
  if (!file || !fs.existsSync(file)) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!data || !Array.isArray(data.embedding) || data.embedding.length !== BANDS) return null;
    return data;
  } catch (err) {
    return null;
  }
}

function saveProfile(dir, embedding) {
  const file = voicePath(dir);
  fs.mkdirSync(dir, { recursive: true });
  const body = {
    version: 1,
    embedding: embedding,
    enrolledAt: new Date().toISOString(),
  };
  const temp = file + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(body));
  fs.renameSync(temp, file);
  return body;
}

function deleteProfile(dir) {
  const file = voicePath(dir);
  if (fs.existsSync(file)) fs.rmSync(file);
}

function enrollPrints(prints) {
  const embedding = averagePrints(prints);
  if (!embedding.length) {
    const error = new Error("Jal didn't hear enough to learn this voice.");
    error.code = "short_enrollment";
    throw error;
  }
  return embedding;
}

module.exports = {
  BANDS: BANDS,
  DEFAULT_THRESHOLD: DEFAULT_THRESHOLD,
  cosine: cosine,
  voiceprint: voiceprint,
  averagePrints: averagePrints,
  matchOwner: matchOwner,
  decideSpeaker: decideSpeaker,
  enrollPrints: enrollPrints,
  loadProfile: loadProfile,
  saveProfile: saveProfile,
  deleteProfile: deleteProfile,
  voicePath: voicePath,
};
