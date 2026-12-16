const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const pkg = require("../package.json");
const { collectSignPaths, afterPack } = require("../build/adhoc-sign");

test("windows install is per-user and does not request elevation", function () {
  assert.equal(pkg.build.win.requestedExecutionLevel, "asInvoker");
  assert.equal(pkg.author.name, "Trust Gem (Shunya Bots)");
  assert.equal(pkg.description, "Jal voice and screen desktop agent");
  assert.equal(pkg.build.copyright, "Copyright © 2026 Trust Gem (Shunya Bots)");
  assert.equal(pkg.build.compression, "normal");
  assert.equal(pkg.build.nsis.packElevateHelper, false);
  assert.equal(/upx/i.test(pkg.scripts["dist:win"]), false);
  const targets = pkg.build.win.target.map(function (target) { return target.target; });
  assert.deepEqual(targets, ["nsis", "portable", "zip"]);
  assert.equal(pkg.build.nsis.oneClick, true);
  assert.equal(pkg.build.nsis.perMachine, false);
  assert.equal(pkg.build.nsis.allowElevation, false);
  assert.equal(pkg.build.nsis.allowToChangeInstallationDirectory, false);
  assert.equal(pkg.build.nsis.createDesktopShortcut, true);
  assert.equal(pkg.build.nsis.createStartMenuShortcut, true);
  assert.equal(pkg.build.nsis.runAfterFinish, true);
  assert.equal(pkg.build.nsis.artifactName, "Jal-Setup-${version}-x64.${ext}");
  assert.equal(pkg.build.portable.artifactName, "Jal-${version}-portable-x64.${ext}");
  assert.equal(pkg.build.zip, undefined);
  assert.match(pkg.scripts["dist:win"], /nsis portable zip/);
  assert.match(pkg.scripts["dist:win"], /rename-win-zip/);
});

test("windows input is not a native key hook", function () {
  const main = fs.readFileSync(path.join(__dirname, "../src/main.js"), "utf8");
  const executor = fs.readFileSync(path.join(__dirname, "../src/executor.js"), "utf8");
  const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
  assert.match(main, /globalShortcut\.register\("Control\+Shift\+J"/);
  assert.equal(executor.includes("SetWindowsHookEx"), false);
  assert.equal(executor.includes("uiohook"), false);
  assert.equal(executor.includes("robotjs"), false);
  for (const name of ["uiohook-napi", "robotjs", "@nut-tree/nut-js", "nut.js"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(deps, name), false, name);
  }
});

test("windows zip is renamed to the release filename", async function () {
  const { renameWinZip } = await import("../../scripts/rename-win-zip.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jal-zip-"));
  fs.writeFileSync(path.join(dir, "Jal-0.1.2-win.zip"), "zip");
  const renamed = renameWinZip(dir, "0.1.2");
  assert.equal(path.basename(renamed), "Jal-0.1.2-win-x64.zip");
  assert.equal(fs.existsSync(path.join(dir, "Jal-0.1.2-win.zip")), false);
  assert.equal(renameWinZip(dir, "0.1.2"), renamed);
});

test("macOS ships an ad-hoc signed disk image and not a package", function () {
  assert.deepEqual(pkg.build.mac.target, ["dmg"]);
  assert.equal(pkg.build.mac.identity, "-");
  assert.equal(pkg.build.mac.hardenedRuntime, true);
  assert.equal(pkg.build.mac.gatekeeperAssess, false);
  assert.equal(pkg.build.mac.entitlements, "build/entitlements.mac.plist");
  assert.equal(pkg.build.mac.entitlementsInherit, "build/entitlements.mac.plist");
  assert.equal(pkg.build.afterPack, "build/adhoc-sign.js");
  assert.equal(pkg.build.pkg, undefined);
  const script = pkg.build.dmg.contents.find(function (item) { return item.path === "Fix Jal if blocked.command"; });
  assert.equal(script.type, "file");
  const entitlements = fs.readFileSync(path.join(__dirname, "../build/entitlements.mac.plist"), "utf8");
  assert.match(entitlements, /com\.apple\.security\.cs\.allow-jit/);
  assert.match(entitlements, /com\.apple\.security\.cs\.allow-unsigned-executable-memory/);
  assert.match(entitlements, /com\.apple\.security\.cs\.disable-library-validation/);
  const fix = fs.readFileSync(path.join(__dirname, "../build/Fix Jal if blocked.command"), "utf8");
  assert.equal(fix.includes("\r"), false);
  assert.match(fix, /xattr -cr "\$app"/);
  assert.match(fix, /\/Applications\/Jal\.app/);
  assert.match(fix, /\$HOME\/Applications\/Jal\.app/);
  assert.match(fix, /open "\$app"/);
});

test("ad-hoc sign order is inside out and skips non-code", function () {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jal-sign-"));
  const app = path.join(root, "Jal.app");
  const helperBin = path.join(app, "Contents", "Frameworks", "Jal Helper.app", "Contents", "MacOS", "Jal Helper");
  const frameworkBin = path.join(app, "Contents", "Frameworks", "Electron Framework.framework", "Versions", "A", "Electron Framework");
  const mainBin = path.join(app, "Contents", "MacOS", "Jal");
  fs.mkdirSync(path.dirname(helperBin), { recursive: true });
  fs.mkdirSync(path.dirname(frameworkBin), { recursive: true });
  fs.mkdirSync(path.dirname(mainBin), { recursive: true });
  const magic = Buffer.from([0xcf, 0xfa, 0xed, 0xfe]);
  fs.writeFileSync(helperBin, magic);
  fs.writeFileSync(frameworkBin, magic);
  fs.writeFileSync(mainBin, magic);
  fs.writeFileSync(path.join(app, "Contents", "Info.plist"), "<plist/>");
  fs.symlinkSync("A", path.join(app, "Contents", "Frameworks", "Electron Framework.framework", "Versions", "Current"));
  const signed = collectSignPaths(app);
  function at(suffix) {
    const index = signed.findIndex(function (item) { return item.endsWith(suffix); });
    assert.notEqual(index, -1, suffix);
    return index;
  }
  assert.ok(at("/Jal Helper") < at("/Jal Helper.app"));
  assert.ok(at("/Electron Framework") < at("/Electron Framework.framework"));
  assert.ok(at("/MacOS/Jal") < at("/Jal.app"));
  assert.equal(signed.at(-1), app);
  assert.equal(signed.some(function (item) { return item.endsWith("Info.plist") || item.endsWith("Current"); }), false);
});

test("releases record Defender scans and SHA-256 sums", function () {
  const root = path.join(__dirname, "../..");
  const release = fs.readFileSync(path.join(root, ".github/workflows/release.yml"), "utf8");
  const scan = fs.readFileSync(path.join(root, "scripts/defender-scan.ps1"), "utf8");
  assert.match(release, /SHA256SUMS\.txt/);
  assert.match(release, /defender-scan\.ps1/);
  assert.match(release, /RequireOneClean/);
  assert.match(scan, /SignatureUpdate/);
  assert.match(scan, /-Scan -ScanType 3 -File/);
  assert.match(scan, /DisableRemediation/);
});

test("ad-hoc sign hook does nothing off macOS", async function () {
  await afterPack({ electronPlatformName: "win32", appOutDir: "/tmp/jal-not-packed" });
});
