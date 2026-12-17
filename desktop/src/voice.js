/**
 * Speak a short reply with the operating system voice.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The bar does not use the browser speech synthesizer. Electron often has
 * no voices there. Text is an argument or stdin, never a shell substitution.
 */

const { spawn } = require("child_process");

const WINDOWS_SPEAK = String.raw`
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice.Rate = 0
$voice.Speak([Console]::In.ReadToEnd())
`;

let current = null;
let last = "";

function resetSpeech() {
  last = "";
  if (current) {
    try { current.kill(); } catch (err) { /* already gone */ }
    current = null;
  }
}

function speak(text, platform) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 280);
  if (!clean || clean === last) return false;
  last = clean;
  if (current) {
    try { current.kill(); } catch (err) { /* already gone */ }
  }
  const os = platform || process.platform;
  let child = null;
  if (os === "win32") {
    child = spawn("powershell.exe", ["-NoProfile", "-Command", WINDOWS_SPEAK], { stdio: ["pipe", "ignore", "ignore"] });
    child.stdin.end(clean);
  } else if (os === "darwin") {
    child = spawn("say", [clean], { stdio: "ignore" });
  } else {
    child = spawn("espeak-ng", [clean], { stdio: "ignore" });
  }
  child.on("error", function () {
    if (current === child) current = null;
    if (os === "linux") {
      const fallback = spawn("spd-say", ["--", clean], { stdio: "ignore" });
      fallback.on("error", function () {});
    }
  });
  child.on("close", function () {
    if (current === child) current = null;
  });
  current = child;
  return true;
}

function isSpeaking() {
  return Boolean(current);
}

module.exports = {
  speak: speak,
  resetSpeech: resetSpeech,
  isSpeaking: isSpeaking,
  WINDOWS_SPEAK: WINDOWS_SPEAK,
};
