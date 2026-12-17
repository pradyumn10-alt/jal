/**
 * Speak a short reply with the operating system voice.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The bar does not use the browser speech synthesizer. Electron often has
 * no voices there. Text is an argument or stdin, never a shell substitution.
 */

const { spawn } = require("child_process");
const { selectTts, splitSentences, clampSpeed } = require("./tts");

const WINDOWS_SPEAK = String.raw`
Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
$match = $voice.GetInstalledVoices() | Where-Object {
  $_.Enabled -and $_.VoiceInfo.Culture -and $_.VoiceInfo.Culture.Name -like 'en-US*' -and $_.VoiceInfo.Name -match 'Natural|Aria|Jenny|Guy|Ana'
} | Select-Object -First 1
if (-not $match) {
  $match = $voice.GetInstalledVoices() | Where-Object {
    $_.Enabled -and $_.VoiceInfo.Culture -and $_.VoiceInfo.Culture.Name -like 'en-US*'
  } | Select-Object -First 1
}
if ($match) { $voice.SelectVoice($match.VoiceInfo.Name) }
$voice.Rate = [int]$env:JAL_TTS_RATE
$voice.Speak([Console]::In.ReadToEnd())
`;

let current = null;
let last = "";
let queue = [];

function resetSpeech() {
  last = "";
  queue = [];
  if (current) {
    try { current.kill(); } catch (err) { /* already gone */ }
    current = null;
  }
}

function rateFor(speed) {
  return String(Math.round(((speed || 1) - 1) * 8));
}

function speakSentence(clean, platform, choice) {
  const os = platform || process.platform;
  const speed = (choice && choice.speed) || 1;
  if (choice && choice.engine === "kokoro" && choice.bin) {
    return spawn(choice.bin, ["--text", clean, "--speed", String(speed)], { stdio: "ignore" });
  }
  if (os === "win32") {
    const env = Object.assign({}, process.env, { JAL_TTS_RATE: rateFor(speed) });
    const child = spawn("powershell.exe", ["-NoProfile", "-Command", WINDOWS_SPEAK], { stdio: ["pipe", "ignore", "ignore"], env: env });
    child.stdin.end(clean);
    return child;
  }
  if (os === "darwin") {
    return spawn("say", ["-v", "Samantha", "-r", String(Math.round(175 * speed)), clean], { stdio: "ignore" });
  }
  return spawn("espeak-ng", ["-v", "en-us", "-s", String(Math.round(150 * speed)), clean], { stdio: "ignore" });
}

function playNext(platform, choice) {
  const next = queue.shift();
  if (!next) return;
  const child = speakSentence(next, platform, choice);
  current = child;
  child.on("error", function () {
    if (current === child) current = null;
    if ((platform || process.platform) === "linux") {
      const fallback = spawn("spd-say", ["-l", "en-US", "--", next], { stdio: "ignore" });
      fallback.on("error", function () {});
    }
  });
  child.on("close", function () {
    if (current !== child) return;
    current = null;
    playNext(platform, choice);
  });
}

function speak(text, platform, options) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 800);
  if (!clean || clean === last) return false;
  resetSpeech();
  last = clean;
  const choice = selectTts(Object.assign({ mode: "auto" }, options || {}));
  if (choice.engine === "off") return false;
  if (options && options.bin) choice.bin = options.bin;
  queue = splitSentences(clean);
  playNext(platform, choice);
  return Boolean(current);
}

function isSpeaking() {
  return Boolean(current);
}

module.exports = {
  speak: speak,
  resetSpeech: resetSpeech,
  isSpeaking: isSpeaking,
  WINDOWS_SPEAK: WINDOWS_SPEAK,
  selectTts: selectTts,
  splitSentences: splitSentences,
  clampSpeed: clampSpeed,
};
