/**
 * electron-builder names the Windows zip Jal-<version>-win.zip.
 * The release name is Jal-<version>-win-x64.zip.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));

export function renameWinZip(distDir, version) {
  const wanted = path.join(distDir, `Jal-${version}-win-x64.zip`);
  if (fs.existsSync(wanted)) return wanted;
  const produced = path.join(distDir, `Jal-${version}-win.zip`);
  if (!fs.existsSync(produced)) {
    throw new Error("Windows zip was not produced: " + produced);
  }
  fs.renameSync(produced, wanted);
  return wanted;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pkg = require("../desktop/package.json");
  const dist = path.join(here, "../desktop/dist");
  console.log(renameWinZip(dist, pkg.version));
}
