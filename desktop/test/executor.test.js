const test = require("node:test");
const assert = require("node:assert/strict");
const { buildInvocation, isSafeName, isSafeUrl, WINDOWS_SCRIPT } = require("../src/executor");

test("windows click script receives scaled coordinates and does not run", () => {
  const invocation = buildInvocation(
    { op: "click", px: 100, py: 40 },
    "win32",
    2
  );
  assert.equal(invocation.command, "powershell.exe");
  assert.match(WINDOWS_SCRIPT, /SetCursorPos/);
  assert.match(WINDOWS_SCRIPT, /Size = 40/);
  assert.match(WINDOWS_SCRIPT, /wScan/);
  assert.match(invocation.args.join("\n"), /SetCursorPos/);
  assert.deepEqual(JSON.parse(invocation.input), { op: "click", x: 200, y: 80 });
});

test("mac click uses System Events and stays in point space", () => {
  const invocation = buildInvocation({ op: "click", px: 320, py: 240 }, "darwin", 2);
  assert.equal(invocation.command, "osascript");
  assert.match(invocation.args.join(" "), /click at \{320, 240\}/);
});

test("open rejects shell metacharacters and allows a normal app", () => {
  assert.equal(isSafeName("calc & del"), false);
  assert.equal(isSafeName("Notepad"), true);
  assert.equal(isSafeUrl("https://example.com/docs"), true);
  assert.equal(isSafeUrl("file:///etc/passwd"), false);
  const app = buildInvocation({ op: "open", name: "Notepad" }, "win32", 1);
  assert.match(app.args.at(-1), /Start-Process -FilePath 'notepad'/);
  assert.doesNotMatch(app.args.join(" "), /and then/);
  assert.throws(() => buildInvocation({ op: "open", name: "calc & del" }, "win32", 1));
  assert.throws(() => buildInvocation({ op: "open", name: "Notepad and then open Calculator" }, "win32", 1));
  const settings = buildInvocation({ op: "open", name: "settings" }, "win32", 1);
  assert.match(settings.args.at(-1), /Start-Process -FilePath 'ms-settings:'/);
  const calc = buildInvocation({ op: "open", name: "calculator" }, "win32", 1);
  assert.match(calc.args.at(-1), /Start-Process -FilePath 'calc'/);
  const menu = buildInvocation({ op: "open", name: "Widget" }, "win32", 1, null, [
    { name: "Widget", target: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Widget.lnk" },
  ]);
  assert.match(menu.args.at(-1), /Widget\.lnk/);
  assert.throws(() => buildInvocation({ op: "open", name: "Widget" }, "win32", 1, null, []));
  const mac = buildInvocation({ op: "open", name: "calculator" }, "darwin", 1);
  assert.deepEqual(mac.args, ["-a", "Calculator"]);
});

test("a screenshot is a capture command and a window snap is a super key", () => {
  const shot = buildInvocation({ op: "screenshot" }, "linux", 1);
  assert.equal(shot.command, "import");
  const win = buildInvocation({ op: "screenshot" }, "win32", 1);
  assert.match(win.args.join(" "), /PRTSC/);
  const snap = buildInvocation({ op: "key", key: "left", mods: ["super"] }, "linux", 1);
  assert.deepEqual(snap.args.slice(1), ["--clearmodifiers", "super+left"]);
});

test("typing is passed as data, not interpolated into the command line", () => {
  const invocation = buildInvocation({ op: "type", text: "hello $(rm)" }, "win32", 1);
  assert.equal(JSON.parse(invocation.input).text, "hello $(rm)");
  assert.doesNotMatch(invocation.args.join(" "), /\$\(rm\)/);
});
