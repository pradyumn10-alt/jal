/**
 * How long to wait before the next screenshot.
 * The 100 ms / 800 ms pace is the one in Valen-Team/open-skydive
 * (Apache-2.0). See desktop/third_party/open-skydive/LICENSE.
 * This function is Jal's.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const MOVING_MS = 100;
const IDLE_MS = 800;

function nextCaptureDelay(unchanged, previous) {
  if (!unchanged) return MOVING_MS;
  const last = Number(previous) || MOVING_MS;
  return Math.min(IDLE_MS, last * 2);
}

module.exports = {
  MOVING_MS: MOVING_MS,
  IDLE_MS: IDLE_MS,
  nextCaptureDelay: nextCaptureDelay,
};
