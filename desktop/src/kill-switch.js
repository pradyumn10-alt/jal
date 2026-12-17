/**
 * Double-tap Escape within one second stops Jal.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const ESC_WINDOW_MS = 1000;

function noteEsc(state, now) {
  const at = state && state.at || 0;
  const t = now || 0;
  if (at && t - at <= ESC_WINDOW_MS && t >= at) {
    return { kill: true, state: { at: 0 } };
  }
  return { kill: false, state: { at: t } };
}

module.exports = {
  ESC_WINDOW_MS: ESC_WINDOW_MS,
  noteEsc: noteEsc,
};
