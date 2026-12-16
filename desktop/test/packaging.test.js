const test = require("node:test");
const assert = require("node:assert/strict");
const pkg = require("../package.json");

test("windows install is per-user and does not request elevation", function () {
  assert.equal(pkg.build.win.requestedExecutionLevel, "asInvoker");
  const targets = pkg.build.win.target.map(function (target) { return target.target; });
  assert.deepEqual(targets, ["nsis", "portable"]);
  assert.equal(pkg.build.nsis.oneClick, true);
  assert.equal(pkg.build.nsis.perMachine, false);
  assert.equal(pkg.build.nsis.allowElevation, false);
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, false);
  assert.equal(pkg.build.nsis.createDesktopShortcut, true);
  assert.equal(pkg.build.nsis.createStartMenuShortcut, true);
  assert.equal(pkg.build.nsis.runAfterFinish, true);
  assert.equal(pkg.build.nsis.artifactName, "Jal-Setup-${version}-x64.${ext}");
  assert.equal(pkg.build.portable.artifactName, "Jal-${version}-portable-x64.${ext}");
  assert.match(pkg.scripts["dist:win"], /nsis portable/);
});

test("macOS ships a disk image and not a package", function () {
  assert.deepEqual(pkg.build.mac.target, ["dmg"]);
  assert.equal(pkg.build.mac.identity, null);
  assert.equal(pkg.build.pkg, undefined);
});
