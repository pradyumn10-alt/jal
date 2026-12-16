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
  const shortcuts = fs.readFileSync(path.join(__dirname, "../src/shortcuts.js"), "utf8");
  const executor = fs.readFileSync(path.join(__dirname, "../src/executor.js"), "utf8");
  const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
  assert.match(main, /registerAppShortcuts\(globalShortcut/);
  assert.match(shortcuts, /Control\+Shift\+J/);
  assert.match(shortcuts, /Control\+`/);
  assert.equal(main.includes("SetWindowsHookEx"), false);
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

test("store package is a manual appx build with placeholder identity", function () {
  const appx = pkg.build.appx;
  assert.equal(appx.applicationId, "Jal");
  assert.equal(appx.setBuildNumber, false);
  assert.match(appx.identityName, /TODO/);
  assert.match(appx.publisher, /TODO/);
  assert.match(appx.publisherDisplayName, /TODO/);
  assert.equal(pkg.build.win.target.some(function (target) { return target.target === "appx"; }), false);
  assert.match(pkg.scripts["dist:store"], /--win appx/);
  const hook = fs.readFileSync(path.join(__dirname, "../build/appx-manifest.js"), "utf8");
  assert.match(hook, /runFullTrust/);
  assert.match(hook, /internetClient/);
  assert.match(hook, /microphone/);
  const { appxManifestCreated } = require("../build/appx-manifest");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "jal-appx-"));
  const manifest = path.join(dir, "AppxManifest.xml");
  fs.writeFileSync(manifest, "<Package><Capabilities>\n    <rescap:Capability Name=\"runFullTrust\"/>\n  </Capabilities></Package>");
  appxManifestCreated(manifest);
  const xml = fs.readFileSync(manifest, "utf8");
  assert.match(xml, /Capability Name="internetClient"/);
  assert.match(xml, /DeviceCapability Name="microphone"/);
  assert.match(xml, /runFullTrust/);
  const release = fs.readFileSync(path.join(__dirname, "../../.github/workflows/release.yml"), "utf8");
  assert.match(release, /name: store/);
  assert.match(release, /github\.event_name == 'workflow_dispatch'/);
  assert.match(release, /dist:store/);
  assert.equal(release.includes("desktop/dist/*.appx"), true);
  const tiles = {
    "StoreLogo.png": [50, 50],
    "Square44x44Logo.png": [44, 44],
    "Square150x150Logo.png": [150, 150],
    "Wide310x150Logo.png": [310, 150],
    "StoreTile300x300.png": [300, 300],
  };
  Object.keys(tiles).forEach(function (name) {
    const buf = fs.readFileSync(path.join(__dirname, "../build/appx", name));
    assert.equal(buf.readUInt32BE(16), tiles[name][0], name);
    assert.equal(buf.readUInt32BE(20), tiles[name][1], name);
  });
  const privacy = fs.readFileSync(path.join(__dirname, "../../web/public/privacy.html"), "utf8");
  const home = fs.readFileSync(path.join(__dirname, "../../web/src/index.html"), "utf8");
  assert.match(home, /href="\/privacy"/);
  assert.match(privacy, /Gemini/);
  assert.match(privacy, /Groq/);
  assert.match(privacy, /Ollama/);
  assert.match(privacy, /LM Studio/);
  assert.match(privacy, /Whisper/);
  assert.match(privacy, /127\.0\.0\.1:47321/);
  assert.match(privacy, /telemetry/);
  assert.match(privacy, /privacy@shunyabots\.com/);
  assert.match(privacy, /github\.com\/pradyumn10-alt\/jal\/issues/);
  assert.equal(privacy.includes("mail.grokbot.com"), false);
  assert.equal(home.includes("mail.grokbot.com"), false);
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
