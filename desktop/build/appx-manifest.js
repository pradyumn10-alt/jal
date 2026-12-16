/**
 * Adds the Store capabilities electron-builder's appx schema cannot list.
 * The template already declares runFullTrust. internetClient and microphone
 * are required for the chosen model API and for speech.
 * Copyright 2026 Trust Gem (Shunya Bots)
 * SPDX-License-Identifier: Apache-2.0
 */

const fs = require("fs");

function appxManifestCreated(manifestPath) {
  const xml = fs.readFileSync(manifestPath, "utf8");
  if (!xml.includes('Name="runFullTrust"')) {
    throw new Error("AppX manifest is missing runFullTrust");
  }
  if (xml.includes('Name="internetClient"') && xml.includes('Name="microphone"')) {
    return;
  }
  const next = xml.replace(
    "<Capabilities>",
    "<Capabilities>\n    <Capability Name=\"internetClient\"/>\n    <DeviceCapability Name=\"microphone\"/>"
  );
  if (next === xml) throw new Error("AppX manifest has no Capabilities element");
  fs.writeFileSync(manifestPath, next);
}

module.exports = appxManifestCreated;
module.exports.appxManifestCreated = appxManifestCreated;
