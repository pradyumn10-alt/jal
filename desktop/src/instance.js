/**
 * A second launch focuses the Jal that is already running.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function claimInstance(app) {
  if (!app || typeof app.requestSingleInstanceLock !== "function") return { ok: true };
  const ok = app.requestSingleInstanceLock();
  return { ok: Boolean(ok) };
}

function describeListenError(err) {
  const code = err && (err.code || err.message) || "";
  if (String(code).indexOf("EADDRINUSE") !== -1) {
    return "Jal is already running, so this window stayed closed.";
  }
  return "Jal could not open its local pairing port.";
}

module.exports = {
  claimInstance: claimInstance,
  describeListenError: describeListenError,
};
