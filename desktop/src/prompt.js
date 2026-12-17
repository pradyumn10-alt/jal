/**
 * Planner prompt. One JSON object, coordinates from 0 to 1000.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

function plannerPrompt(goal, context) {
  const extra = context || {};
  const lines = [
    "You are Jal, a desktop assistant looking at the current screenshot.",
    "Jal's own window is hidden, so do not look for it and do not click it.",
    "The person asked:",
    goal,
  ];
  const history = extra.history || [];
  if (history.length) {
    lines.push("", "Already done:");
    history.slice(-8).forEach(function (line) { lines.push("- " + line); });
  }
  if (extra.unchanged) {
    lines.push("", "The previous action did not change the screen. Choose a different control, or finish.");
  }
  if (extra.frames > 1) {
    lines.push("", extra.crop
      ? "The attached images are the screen, oldest first. The last image is a zoom around the pointer. Act on that spot when the person says this, that, or here."
      : "The attached images are the same screen a moment apart, oldest first. Act on the newest one.");
  }
  if (extra.point && extra.point.x != null) {
    lines.push("", "The pointer is at " + extra.point.x + ", " + extra.point.y + " in this 0–1000 frame. this, that, and here mean that spot.");
    if (extra.point.x2 != null) lines.push("there is " + extra.point.x2 + ", " + extra.point.y2 + ". from here to there uses those two spots.");
  }
  lines.push(
    "",
    "Reply with one JSON object and nothing else:",
    '{"say":"short spoken line","actions":[{"op":"click","x":500,"y":400,"label":"Save"}]}',
    "Return only the next action. Jal will look at the screen again after it.",
    "x and y are integers from 0 to 1000. (0,0) is the top-left of the image and (1000,1000) is the bottom-right.",
    "Allowed op values: point, move, click, double_click, right_click, drag, scroll, type, key, wait, open, say, done, highlight, draw, ellipse, arrow, path, label, screenshot.",
    "Bold is key ctrl+b, underline is ctrl+u, select-all is ctrl+a. Snap a window with key super+left or super+right. screenshot grabs the screen so the next step can paste it.",
    "One action per look, unless the person asked for a fast batch of keys you are already sure about.",
    "drag, highlight, draw, ellipse, and arrow use x,y,x2,y2. highlight draws a box, draw draws a line, ellipse draws a circle, and arrow draws an arrow.",
    "path uses points as pairs of 0–1000 coordinates. label uses x, y, and text. highlight, draw, ellipse, arrow, path, and label never click.",
    "scroll uses dy (negative means down). type uses text. key uses key such as enter or ctrl+a. open uses name or an https URL. wait uses ms, at most 2000.",
    "If the person wants to hear an answer, use say. If they want it written into an app, use type. You can switch on a later look.",
    "Point at a control in the same step as clicking it so the pointer can be seen.",
    "Do not invent passwords or payment details. If the task would send, delete, pay, or type a password, still include the action. A local check asks the person before it runs.",
    "When the task is finished, or you only need to answer, use say and done."
  );
  return lines.join("\n");
}

module.exports = { plannerPrompt: plannerPrompt };
