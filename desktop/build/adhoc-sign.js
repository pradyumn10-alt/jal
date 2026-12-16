/**
 * Ad-hoc sign a packed Jal.app, inside out, before the disk image is built.
 * electron-builder 25 treats mac.identity "-" as a keychain search, so it does
 * not ad-hoc sign when no Apple certificate is installed. This hook does.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ENTITLEMENTS = path.join(__dirname, "entitlements.mac.plist");

const MACHO_MAGICS = new Set([
  0xfeedface, 0xcefaedfe, 0xfeedfacf, 0xcffaedfe,
  0xcafebabe, 0xbebafeca, 0xcafebabf, 0xbfbafeca,
]);

function isMachO(file) {
  let fd = null;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size < 4) return false;
    fd = fs.openSync(file, "r");
    const buf = Buffer.alloc(4);
    if (fs.readSync(fd, buf, 0, 4, 0) < 4) return false;
    return MACHO_MAGICS.has(buf.readUInt32BE(0)) || MACHO_MAGICS.has(buf.readUInt32LE(0));
  } catch (err) {
    return false;
  } finally {
    if (fd != null) fs.closeSync(fd);
  }
}

function collect(dir, acc) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  entries.forEach(function (entry) {
    if (entry.isSymbolicLink()) return;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collect(full, acc);
      const ext = path.extname(entry.name);
      if (ext === ".app" || ext === ".framework") acc.push(full);
      return;
    }
    if (entry.isFile() && isMachO(full)) acc.push(full);
  });
}

function collectSignPaths(appPath) {
  const acc = [];
  collect(appPath, acc);
  acc.push(appPath);
  acc.sort(function (a, b) {
    const depthA = a.split(path.sep).length;
    const depthB = b.split(path.sep).length;
    return depthB - depthA || b.length - a.length;
  });
  return acc;
}

function signPath(target) {
  execFileSync("/usr/bin/codesign", [
    "--force",
    "--sign", "-",
    "--options", "runtime",
    "--entitlements", ENTITLEMENTS,
    target,
  ], { stdio: "inherit" });
}

async function afterPack(context) {
  if (!context || context.electronPlatformName !== "darwin") return;
  const product = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, product + ".app");
  execFileSync("/usr/bin/xattr", ["-cr", appPath], { stdio: "inherit" });
  const targets = collectSignPaths(appPath);
  console.log("Ad-hoc signing " + targets.length + " code items in " + appPath);
  targets.forEach(signPath);
  execFileSync("/usr/bin/codesign", [
    "--verify", "--deep", "--strict", "--verbose=2", appPath,
  ], { stdio: "inherit" });
}

module.exports = afterPack;
module.exports.afterPack = afterPack;
module.exports.collectSignPaths = collectSignPaths;
