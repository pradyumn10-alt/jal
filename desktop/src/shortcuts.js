/**
 * Global shortcuts. Electron's globalShortcut fires on key press and
 * cannot see a key release, so talk shortcuts toggle instead of holding.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const ACCELERATORS = {
  show: "Control+Shift+J",
  talk: "Control+Shift+Space",
  openTalk: "Control+`",
  stop: "Control+Shift+Escape",
  stopFallback: "Control+Shift+Q",
};

const REPEAT_QUIET_MS = 800;

function createTalkGate(now) {
  let quietUntil = 0;
  const clock = typeof now === "function" ? now : function () { return Date.now(); };
  return function (fire) {
    const t = clock();
    if (t < quietUntil) {
      quietUntil = t + REPEAT_QUIET_MS;
      return false;
    }
    quietUntil = t + REPEAT_QUIET_MS;
    fire();
    return true;
  };
}

function registerAppShortcuts(globalShortcut, handlers) {
  const gate = createTalkGate(handlers.now);
  const bindings = [
    [ACCELERATORS.show, function () { handlers.show(); }],
    [ACCELERATORS.talk, function () { gate(handlers.talk); }],
    [ACCELERATORS.openTalk, function () { gate(handlers.openTalk); }],
    [ACCELERATORS.stop, function () { handlers.stop(); }],
    [ACCELERATORS.stopFallback, function () { handlers.stop(); }],
  ];
  const failed = [];
  bindings.forEach(function (pair) {
    const accelerator = pair[0];
    let ok = false;
    try {
      ok = globalShortcut.register(accelerator, pair[1]) !== false;
    } catch (err) {
      ok = false;
    }
    if (!ok) failed.push(accelerator);
  });
  return failed;
}

module.exports = {
  ACCELERATORS: ACCELERATORS,
  REPEAT_QUIET_MS: REPEAT_QUIET_MS,
  createTalkGate: createTalkGate,
  registerAppShortcuts: registerAppShortcuts,
};
