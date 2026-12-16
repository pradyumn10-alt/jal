# Microsoft Store listing draft for Jal

Do not submit this. The Partner Center identity in `desktop/package.json` is a placeholder. The `store` job in `.github/workflows/release.yml` runs only when someone starts the workflow by hand. It uploads `Jal-<version>-store.appx` and a copy with the `.msix` extension as a workflow artifact. A tag build does not produce that package and does not attach it to the public GitHub release.

## Identity still to replace

These three values are marked TODO until Partner Center assigns them. They are not a real publisher identity.

| Field | Placeholder |
| --- | --- |
| `appx.identityName` | `Jal.TODO.PartnerCenter` |
| `appx.publisher` | `CN=TODO-FROM-PARTNER-CENTER` |
| `appx.publisherDisplayName` | `TODO from Partner Center` |

`applicationId` is `Jal`. The package version’s fourth part is 0 (`setBuildNumber` is false, so 0.1.3 becomes 0.1.3.0). electron-builder’s appx schema has no capabilities list, so `desktop/build/appx-manifest.js` adds `internetClient` and `microphone` next to the template’s `runFullTrust`.

TODO: the repo has no contact address. The privacy page uses `privacy@shunyabots.com` as the placeholder until a real mailbox exists. Do not replace it with any other address that is not in this repo.

## Description

Jal is a free, open-source voice and screen assistant for Windows. You talk or type. Jal looks at one screenshot, moves a pointer, and can click or type. It asks before it sends, deletes, pays, or types a password. You bring your own Gemini or Groq key, or you point it at Ollama or LM Studio on your PC. Dry run is the default, so Jal shows the plan and does not touch the other apps until you turn that off. Ctrl+Shift+Esc stops it.

## Feature bullets

- Talk or type, and Jal plans the next clicks from one screenshot
- Water pointer so you can see where it is about to act
- Dry run by default, with a confirmation step before risky actions
- Emergency stop: Ctrl+Shift+Esc
- Gemini, Groq, or a local Ollama / LM Studio model
- Voice in through Gemini when a Gemini key is set, otherwise Groq Whisper or a local Whisper server
- No account, no telemetry, and no administrator install

## Generative AI disclosure

Jal uses generative AI. The user chooses the provider. A request can include one screenshot of the desktop and the user’s words. That content is sent to Google Gemini or Groq when those providers are selected, or to a model running on the user’s own computer (Ollama or LM Studio). Voice audio is sent to Gemini when a Gemini key is set. If there is no Gemini key, it goes to Groq Whisper when a Groq key is set, otherwise to a local Whisper server. Jal does not train a model of its own. Replies can be wrong. Risky actions wait for confirmation, and Ctrl+Shift+Esc aborts the turn. Inappropriate output can be reported at https://github.com/pradyumn10-alt/jal/issues

## Notes for certification

Jal is a Win32 Electron app, so the package requests `runFullTrust`. A sandboxed UWP process cannot register the global emergency stop, capture the screen, or start the helper that clicks and types.

Clicks and typing on Windows are done by starting `powershell.exe` with `-NoProfile -STA -Command` and a short script that calls `SendInput`. The script is part of the app. It is not downloaded. It runs only after the user asks Jal to act, and only when dry run is off. It does not install a keyboard hook and it does not record keystrokes. Hotkeys use the normal global-shortcut API.

Dry run defaults to on (`dryRun: true` in the app config). In dry run, Jal shows the plan and does not call the input helper. The user can turn dry run off. Send, delete, pay, and password actions still ask for confirmation before they run.

Ctrl+Shift+Esc is the emergency stop. It aborts the current turn and does not perform the remaining actions.

`internetClient` is for the user’s chosen cloud model. `microphone` is for push-to-talk. The package is not signed for Store submission until the Partner Center publisher and certificate replace the TODO values above.

## MSIX compatibility

Settings. Jal writes `%APPDATA%\Jal\config.json` through the normal Windows path (`process.env.APPDATA`, then `Jal`). It does not use HKLM. Inside an MSIX full-trust package, Windows virtualizes that AppData write into the package folder (`%LOCALAPPDATA%\Packages\<package family>\LocalCache\Roaming\Jal`). The same path in the app still works, and the file stays on the PC for that installation. Uninstalling the package removes that virtualized copy. An unpackaged install (the NSIS exe or the zip) uses the real `%APPDATA%\Jal` and does not share the file with the Store package. API keys are not written by the settings saver. They are read from the environment or from a config file the user already has, and they stay on the PC.

PowerShell. `powershell.exe` is a normal Windows executable. A `runFullTrust` desktop-bridge process can start it. The command does not change execution policy and does not load a script file from the internet. Store review will see the process start; the reason is the click and type helper described above. If dry run is on, that process is not started for the planned actions.

Local bridge. Jal listens on `127.0.0.1:47321` only. The entry point is `Windows.FullTrustApplication` with `runFullTrust`, so the process is not an AppContainer. It can bind that loopback port without the UWP loopback exemption that sandboxed apps need. The page at https://jal.shunyabots.com may still refuse `ws://127.0.0.1:47321` as mixed content. The Jal window does not need the socket. This was checked from the source. The Store package itself was not installed on a PC in this change.
