/**
 * Turns grounded actions into OS input, or records them in tests.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * Windows uses SendInput through PowerShell for a click or key the user
 * already confirmed. It does not install a keyboard hook. Hotkeys are
 * Electron globalShortcut in main.js. macOS uses System Events, which
 * needs Accessibility. Linux uses xdotool when it is installed.
 */

const { spawn } = require("child_process");
const fs = require("fs");
const { toOsPoint } = require("./grounding");
const { resolveApp, listStartMenuShortcuts, windowsStartMenuRoots } = require("./intent");

const WINDOWS_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class JalInput {
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, int extra);
  [DllImport("user32.dll", SetLastError=true)] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
  // 40 bytes is the 64-bit INPUT size Windows expects. A shorter struct drops keystrokes.
  [StructLayout(LayoutKind.Explicit, Size = 40)]
  public struct INPUT {
    [FieldOffset(0)] public uint type;
    [FieldOffset(8)] public ushort wVk;
    [FieldOffset(10)] public ushort wScan;
    [FieldOffset(12)] public uint dwFlags;
    [FieldOffset(16)] public uint time;
    [FieldOffset(24)] public IntPtr extra;
  }
  public static void Move(int x, int y) { SetCursorPos(x, y); }
  public static void Click(int x, int y, uint down, uint up) {
    SetCursorPos(x, y);
    Thread.Sleep(30);
    mouse_event(down, 0, 0, 0, 0);
    mouse_event(up, 0, 0, 0, 0);
  }
  public static void Wheel(int amount) { mouse_event(0x0800, 0, 0, (uint)amount, 0); }
  public static void Key(ushort vk, bool down) {
    INPUT input = new INPUT();
    input.type = 1;
    input.wVk = vk;
    input.dwFlags = down ? 0u : 2u;
    INPUT[] list = new INPUT[] { input };
    SendInput(1, list, Marshal.SizeOf(typeof(INPUT)));
  }
  public static void TypeChar(char c) {
    INPUT down = new INPUT();
    down.type = 1;
    down.wScan = c;
    down.dwFlags = 4;
    INPUT up = down;
    up.dwFlags = 6;
    INPUT[] list = new INPUT[] { down, up };
    SendInput(2, list, Marshal.SizeOf(typeof(INPUT)));
  }
}
"@
function Move-To($x, $y) { [JalInput]::Move([int]$x, [int]$y) }
switch ($payload.op) {
  'move' { Move-To $payload.x $payload.y }
  'click' { [JalInput]::Click([int]$payload.x, [int]$payload.y, 0x0002, 0x0004) }
  'double_click' {
    [JalInput]::Click([int]$payload.x, [int]$payload.y, 0x0002, 0x0004)
    [JalInput]::Click([int]$payload.x, [int]$payload.y, 0x0002, 0x0004)
  }
  'right_click' { [JalInput]::Click([int]$payload.x, [int]$payload.y, 0x0008, 0x0010) }
  'drag' {
    Move-To $payload.x $payload.y
    [JalInput]::mouse_event(0x0002, 0, 0, 0, 0)
    Move-To $payload.x2 $payload.y2
    [JalInput]::mouse_event(0x0004, 0, 0, 0, 0)
  }
  'scroll' { [JalInput]::Wheel([int]($payload.dy * 120)) }
  'type' { foreach ($ch in $payload.text.ToCharArray()) { [JalInput]::TypeChar($ch) } }
  'key' {
    foreach ($vk in $payload.down) { [JalInput]::Key([uint16]$vk, $true) }
    foreach ($vk in $payload.up) { [JalInput]::Key([uint16]$vk, $false) }
  }
  'open' { Start-Process -FilePath $payload.name }
}
`;

const WIN_VK = {
  enter: 0x0d,
  tab: 0x09,
  escape: 0x1b,
  backspace: 0x08,
  up: 0x26,
  down: 0x28,
  left: 0x25,
  right: 0x27,
  space: 0x20,
  ctrl: 0x11,
  shift: 0x10,
  alt: 0x12,
  super: 0x5b,
};

function isSafeName(name) {
  return /^[A-Za-z0-9][A-Za-z0-9 ._+-]{0,80}$/.test(String(name || ""));
}

function isSafeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch (err) {
    return false;
  }
}

function winKeyCodes(action) {
  const mods = action.mods || [];
  const down = [];
  mods.forEach(function (mod) {
    if (mod === "ctrl" || mod === "cmd") down.push(WIN_VK.ctrl);
    if (mod === "shift") down.push(WIN_VK.shift);
    if (mod === "alt") down.push(WIN_VK.alt);
    if (mod === "super") down.push(WIN_VK.super);
  });
  const key = action.key || "";
  if (WIN_VK[key]) down.push(WIN_VK[key]);
  else if (/^[a-z0-9]$/.test(key)) down.push(key.toUpperCase().charCodeAt(0));
  else return null;
  return { down: down, up: down.slice().reverse() };
}

function macKeystroke(action) {
  const mods = action.mods || [];
  const using = [];
  if (mods.indexOf("cmd") !== -1 || mods.indexOf("ctrl") !== -1) using.push("command down");
  if (mods.indexOf("shift") !== -1) using.push("shift down");
  if (mods.indexOf("alt") !== -1) using.push("option down");
  const keyMap = {
    enter: "return",
    escape: "escape",
    tab: "tab",
    space: "space",
    up: "up arrow",
    down: "down arrow",
    left: "left arrow",
    right: "right arrow",
    backspace: "delete",
  };
  const key = keyMap[action.key] || action.key;
  if (!/^[a-z0-9 ]$/.test(key) && !keyMap[action.key]) return null;
  const quoted = JSON.stringify(key);
  const suffix = using.length ? " using {" + using.join(", ") + "}" : "";
  return 'tell application "System Events" to keystroke ' + quoted + suffix;
}

function payloadFor(action, platform, scaleFactor, origin) {
  const point = function (px, py) { return toOsPoint(px, py, platform, scaleFactor, origin); };
  const body = { op: action.op };
  if (action.px != null) {
    const p = point(action.px, action.py);
    body.x = p.x;
    body.y = p.y;
  }
  if (action.px2 != null) {
    const p2 = point(action.px2, action.py2);
    body.x2 = p2.x;
    body.y2 = p2.y;
  }
  if (action.op === "scroll") body.dy = action.dy || 0;
  if (action.op === "type") body.text = String(action.text || "");
  if (action.op === "key") {
    const codes = winKeyCodes(action);
    if (!codes) {
      const error = new Error("unsupported key");
      error.code = "bad_key";
      throw error;
    }
    body.down = codes.down;
    body.up = codes.up;
  }
  if (action.op === "open") body.name = action.name;
  return body;
}

function buildInvocation(action, platform, scaleFactor, origin, shortcuts) {
  const os = platform || process.platform;
  if (action.op === "screenshot") {
    const file = action.file && /^[A-Za-z0-9._/-]{1,180}$/.test(action.file) ? action.file : "jal-screen.png";
    if (os === "win32") {
      return { command: "powershell.exe", args: ["-NoProfile", "-Command", "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('%{PRTSC}')"], input: "" };
    }
    if (os === "darwin") return { command: "screencapture", args: ["-x", file], input: "" };
    return { command: "import", args: ["-window", "root", file], input: "" };
  }
  if (action.op === "open") {
    const launch = resolveApp(action.name || "", os, shortcuts);
    if (!launch) {
      const error = new Error("refusing to open that name");
      error.code = "unsafe_open";
      throw error;
    }
    const target = launch.target.replace(/'/g, "''");
    if (os === "win32") {
      return { command: "powershell.exe", args: ["-NoProfile", "-Command", "Start-Process -FilePath '" + target + "'"], input: "" };
    }
    if (isSafeUrl(launch.target)) {
      if (os === "darwin") return { command: "open", args: [launch.target], input: "" };
      return { command: "xdg-open", args: [launch.target], input: "" };
    }
    if (os === "darwin") return { command: "open", args: ["-a", launch.target], input: "" };
    return { command: launch.target, args: [], input: "", detach: true };
  }

  if (os === "win32") {
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-STA", "-Command", WINDOWS_SCRIPT],
      input: JSON.stringify(payloadFor(action, os, scaleFactor, origin)),
    };
  }

  if (os === "darwin") {
    const body = payloadFor(action, os, scaleFactor, origin);
    if (action.op === "move") {
      const script = 'ObjC.import("CoreGraphics"); var p = $.CGPointMake(' + body.x + ", " + body.y + "); var e = $.CGEventCreateMouseEvent(null, 5, p, 0); $.CGEventPost(0, e);";
      return { command: "osascript", args: ["-l", "JavaScript", "-e", script], input: "" };
    }
    let line = "";
    if (action.op === "click" || action.op === "double_click" || action.op === "right_click") {
      if (action.op === "double_click") {
        line = 'tell application "System Events" to click at {' + body.x + ", " + body.y + "}\n" +
          'tell application "System Events" to click at {' + body.x + ", " + body.y + "}";
      } else if (action.op === "right_click") {
        line = 'tell application "System Events" to right click at {' + body.x + ", " + body.y + "}";
      } else {
        line = 'tell application "System Events" to click at {' + body.x + ", " + body.y + "}";
      }
    } else if (action.op === "scroll") {
      const code = (action.dy || 0) >= 0 ? 126 : 125;
      const times = Math.min(6, Math.abs(action.dy || 1));
      const lines = [];
      for (let i = 0; i < times; i += 1) lines.push('tell application "System Events" to key code ' + code);
      line = lines.join("\n");
    } else if (action.op === "type") {
      line = 'tell application "System Events" to keystroke ' + JSON.stringify(String(action.text || ""));
    } else if (action.op === "key") {
      line = macKeystroke(action);
      if (!line) {
        const error = new Error("unsupported key");
        error.code = "bad_key";
        throw error;
      }
    } else if (action.op === "drag") {
      line = [
        'tell application "System Events"',
        "  mouse down at {" + body.x + ", " + body.y + "}",
        "  mouse up at {" + body.x2 + ", " + body.y2 + "}",
        "end tell",
      ].join("\n");
    }
    const args = [];
line.split("\n").filter(Boolean).forEach(function (item) { args.push("-e", item); });
return { command: "osascript", args: args, input: "" };
  }

  const body = payloadFor(action, os, scaleFactor, origin);
  if (action.op === "click") return { command: "xdotool", args: ["mousemove", String(body.x), String(body.y), "click", "1"], input: "" };
  if (action.op === "double_click") return { command: "xdotool", args: ["mousemove", String(body.x), String(body.y), "click", "--repeat", "2", "1"], input: "" };
  if (action.op === "right_click") return { command: "xdotool", args: ["mousemove", String(body.x), String(body.y), "click", "3"], input: "" };
  if (action.op === "move" || action.op === "point") return { command: "xdotool", args: ["mousemove", String(body.x), String(body.y)], input: "" };
  if (action.op === "type") return { command: "xdotool", args: ["type", "--", String(action.text || "")], input: "" };
  if (action.op === "key") return { command: "xdotool", args: ["key", "--clearmodifiers", (action.mods || []).concat(action.key).join("+")], input: "" };
  if (action.op === "scroll") {
    const button = (action.dy || 0) >= 0 ? "4" : "5";
    return { command: "xdotool", args: ["click", "--repeat", String(Math.min(6, Math.abs(action.dy || 1))), button], input: "" };
  }
  const error = new Error("this action is not available on " + os);
  error.code = "unsupported";
  throw error;
}

function runProcess(invocation, spawnImpl, signal) {
  return new Promise(function (resolve, reject) {
    const detached = Boolean(invocation.detach);
    const child = spawnImpl(invocation.command, invocation.args, {
      stdio: detached ? "ignore" : ["pipe", "pipe", "pipe"],
      detached: detached,
    });
    if (detached) {
      child.unref();
      resolve();
      return;
    }
    let stderr = "";
    const onAbort = function () { child.kill(); };
    if (signal) {
      if (signal.aborted) {
        child.kill();
        reject(Object.assign(new Error("stopped"), { code: "stopped" }));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    child.stderr.on("data", function (chunk) { stderr += chunk.toString(); });
    child.on("error", function (err) {
      if (signal) signal.removeEventListener("abort", onAbort);
      reject(err);
    });
    child.on("close", function (code) {
      if (signal) signal.removeEventListener("abort", onAbort);
      if (signal && signal.aborted) {
        reject(Object.assign(new Error("stopped"), { code: "stopped" }));
        return;
      }
      if (code !== 0) {
        reject(Object.assign(new Error(stderr.slice(0, 240) || ("exit " + code)), { code: "input_failed" }));
        return;
      }
      resolve();
    });
    if (invocation.input) child.stdin.end(invocation.input);
    else child.stdin.end();
  });
}

class RecordingExecutor {
  constructor() {
    this.calls = [];
  }
  async perform(action) {
    this.calls.push(action);
  }
}

class PlatformExecutor {
  constructor(options) {
    const opts = options || {};
    this.platform = opts.platform || process.platform;
    this.scaleFactor = opts.scaleFactor || 1;
    this.origin = opts.origin || null;
    this.spawn = opts.spawn || spawn;
    this.shortcuts = opts.shortcuts || null;
  }
  menuShortcuts() {
    if (this.shortcuts) return this.shortcuts;
    if (this.platform !== "win32") return [];
    if (!this.menuCache) this.menuCache = listStartMenuShortcuts(fs, windowsStartMenuRoots());
    return this.menuCache;
  }
  async perform(action, signal) {
    if (action.op === "point" || action.op === "say" || action.op === "done") return;
    if (action.op === "wait") {
      await new Promise(function (resolve) { setTimeout(resolve, action.ms || 0); });
      return;
    }
    const scale = typeof this.scaleFactor === "function" ? this.scaleFactor() : this.scaleFactor;
    const origin = typeof this.origin === "function" ? this.origin() : this.origin;
    const invocation = buildInvocation(action, this.platform, scale, origin, action.op === "open" ? this.menuShortcuts() : null);
    await runProcess(invocation, this.spawn, signal);
  }
}

module.exports = {
  WINDOWS_SCRIPT: WINDOWS_SCRIPT,
  RecordingExecutor: RecordingExecutor,
  PlatformExecutor: PlatformExecutor,
  buildInvocation: buildInvocation,
  isSafeName: isSafeName,
  isSafeUrl: isSafeUrl,
  payloadFor: payloadFor,
  winKeyCodes: winKeyCodes,
};
