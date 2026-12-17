const test = require("node:test");
const assert = require("node:assert/strict");
const { selectTts, splitSentences, DEFAULT_VOICE } = require("../src/tts");
const { WINDOWS_SPEAK } = require("../src/voice");

test("Kokoro is preferred, then Piper, then a US English system voice", () => {
  const kokoro = selectTts({ kokoroReady: true, piperReady: true, voice: "af_heart", speed: 1 });
  assert.equal(kokoro.engine, "kokoro");
  assert.equal(kokoro.voice, DEFAULT_VOICE);
  const male = selectTts({ kokoroReady: false, piperReady: true, voice: "am_michael" });
  assert.equal(male.engine, "piper");
  assert.equal(male.voice, "en_US-ryan-high");
  const system = selectTts({ kokoroReady: false, piperReady: false });
  assert.equal(system.engine, "system");
  assert.equal(system.voice, "en-US");
  assert.equal(system.natural, true);
  assert.equal(selectTts({ mode: "off" }).engine, "off");
});

test("speech is split into sentences and the Windows voice stays en-US", () => {
  assert.deepEqual(splitSentences("Open Notepad. Then open Calculator!"), ["Open Notepad.", "Then open Calculator!"]);
  assert.match(WINDOWS_SPEAK, /en-US/);
  assert.match(WINDOWS_SPEAK, /Natural\|Aria\|Jenny\|Guy/);
});
