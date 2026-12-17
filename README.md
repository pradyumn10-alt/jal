# Jal

Jal is a free, open-source alternative to OpenAI Skydive for Windows and macOS, by Shunya Bots. You talk or type. Jal looks at the screen, moves a water pointer, clicks and types, and speaks back. It asks before it sends, deletes, pays, or types a password.

The public source and the Windows and macOS installers are at [github.com/pradyumn10-alt/jal](https://github.com/pradyumn10-alt/jal). The site is meant to be served at [jal.shunyabots.com](https://jal.shunyabots.com). This repository does not deploy it and does not change DNS. The licence is Apache-2.0.

## Install

No administrator account is required.

**Windows.** No administrator account is required.

- `Jal-Setup-0.1.3-x64.exe` installs for the current user in `%LOCALAPPDATA%\Programs\Jal`, adds Desktop and Start menu shortcuts, and opens Jal when it finishes. It does not write HKLM, a firewall rule, a Windows service, or a startup entry. Hotkeys stay in your session. Settings stay in `%APPDATA%\Jal`.
- `Jal-0.1.3-portable-x64.exe` is the same app with nothing to install. Run that file.
- `Jal-0.1.3-win-x64.zip` is the portable app folder. Extract it and run `Jal.exe`.

If Edge says the file isn’t commonly downloaded, click **...**, then **Keep**, then **Show more**, then **Keep anyway**. SmartScreen then warns because the build is unsigned. Choose **More info**, then **Run anyway**.

On a company-managed PC, IT policy may block an unsigned download. Install Jal on a personal computer.

McAfee on some personal PCs quarantines the unsigned installer. The dispute text, with the v0.1.3 SHA-256 hashes, is in `docs/mcafee-false-positive.md`. A Defender submission draft is in `docs/defender-submission.md`. This repository does not send either form.

**macOS.** Open the disk image and drag Jal to Applications, or to `~/Applications`. There is no package installer and no privileged helper. The app is ad-hoc signed on the build machine. There is no Apple Developer ID, so macOS still shows an unidentified-developer warning.

Right-click Jal and choose **Open**. On macOS 15 and later, if that dialog only offers Done, use System Settings → Privacy & Security → **Open Anyway**. Then allow Accessibility and Screen Recording.

If Finder says Jal is damaged and can’t be opened, double-click **Fix Jal if blocked** on the disk image. It runs `xattr -cr` on `/Applications/Jal.app` and on `~/Applications/Jal.app`, then opens Jal. If macOS blocks the script, right-click it and choose **Open**, or paste this in Terminal:

```sh
xattr -cr /Applications/Jal.app
```

Use `~/Applications/Jal.app` instead if that is where you dragged Jal.

## Why Electron

Windows and macOS installers are the product. [Opensky](https://github.com/saadkamal/opensky) and [Opendive](https://github.com/BOT-HARI-01/opendive) are the two of the six source projects that already ship both desktops, and both are Electron. Jal uses that packaging path: one JavaScript app, `electron-builder`, an NSIS `.exe` for Windows x64, and `.dmg` files for Apple silicon and Intel.

The other four are native Mac apps (Freefall, Altitude, OpenSkydive) or a Python assistant (localdive). Their licences allow copying. A single installable v0.1 cannot be those trees dropped on top of each other, so Jal reimplements the shared ideas: dry-run, local commands, a safety gate, 0–1000 coordinates, guide versus act, and pluggable Gemini, Groq, Ollama, LM Studio, and OpenAI-compatible endpoints. `docs/comparison.md` says what came from each project.

The planner is plain Node. Tests run without a display.

## What v0.1 includes

- Desktop bar: typed requests, push-to-talk, provider picker, dry run, guide mode, confirm-every-action.
- Always-on-top water pointer (Option B: 45° tip, stretch up to 1.4×, 24px click ripple, 180ms ease-out).
- Screen capture sent to the selected vision model.
- Loopback WebSocket on `127.0.0.1:47321` with a pairing code, for the website.
- Landing page with OS-aware download buttons, setup notes, a small in-browser guide, and the same pointer.
- GitHub Actions: tests on Ubuntu, installers on `windows-latest` and `macos-latest`.

The illustrated “how it works” and the explainer film are placeholders on the page. They are not in this version.

## Run it from source

Node.js 22.

```sh
cd desktop
npm ci
npm test
npm start
```

Dry run is on until you turn it off in the bar. With no API key, choose **Demo, no key** or type a local command:

```text
point 500 400
click 500 400
type hello
scroll down
```

Coordinates are 0–1000 across the primary display. `point` only moves the water pointer. `click` moves it and, when dry run is off, clicks.

When dry run is off, Jal hides its own window, looks at the screen, does one click, keystroke, or typed string, then looks again. It keeps going until the task is done, the screen stops changing, or you press the stop shortcut. It does not fire a whole list of clicks from a single picture. While a task is running it takes a screenshot about every 100 ms when the screen is changing, and slows to about 800 ms when the screen is still. It sends the newest frame and one from about a second earlier. That is the continuous view Ollama can actually take. Ollama does not accept a live video stream, even from lfm3-omni. Dry run still only shows the plan and speaks it. Jal does not change that setting for you. Turn **Dry run** off in the bar when you want real clicks. Send, delete, pay, and passwords still wait for Allow. Ctrl+Shift+Esc stops the current task, and so does moving the physical mouse. Replies are spoken with the system voice. `highlight`, `draw`, `ellipse`, `arrow`, `path`, and `label` mark the screen and do not click.

`npm run doctor` prints the provider and whether a key is present. It does not print the key.

## Keys

Environment variables, or a gitignored `jal.config.json` / the settings file in the Jal config directory. Never commit them.

| Provider | Variable | Default |
| --- | --- | --- |
| Gemini | `GEMINI_API_KEY` | `auto`: the current Flash model from the Gemini model list |
| Groq | `GROQ_API_KEY` | `llama-3.3-70b-versatile`, Whisper `whisper-large-v3-turbo` |
| Ollama | none | `http://127.0.0.1:11434`, model chosen from what is installed |
| LM Studio | none | `http://127.0.0.1:1234/v1` |
| OpenAI-compatible | `OPENAI_API_KEY` if the server wants one | `OPENAI_BASE_URL` |

```sh
export GEMINI_API_KEY=...
export JAL_PROVIDER=gemini
```

Leave `geminiModel` unset, or set it to `auto`, and Jal asks Gemini which Flash model can generate content right now. That includes model names that did not exist when this version was built. A name you set with `geminiModel` or `JAL_MODEL` is used as-is. If Gemini says that model is no longer available, Jal switches to the model named in that reply, or to the newest listed Flash model, and saves that name. The previous built-in default, `gemini-2.0-flash`, is treated as `auto`.

Copy `.env.example` for the full list. When Ollama is running, Jal uses a local model that fits in 12 GB of GPU memory. It prefers `lfm3-omni` because that model sees screenshots and hears WAV. If it is not installed, Jal uses `qwen3.5:4b` or `gemma4:12b` to see, and `lfm3-audio` or `gemma4:12b` to hear. `gemma4:12b` thinks before it answers, so it is the slower choice. Models larger than 12 GB are not used for this loop. Set `JAL_LOCAL=0` to stay on the configured provider. Jal does not rewrite the settings file to do this.

Speech: hold Talk, or press `` Ctrl+` ``. The second press still sends. Those two stay as they are when Always listening is on; Jal lets go of the always-on microphone while you hold Talk. With `lfm3-omni` or another local hearing model, Jal records 16-bit WAV and can act on a phrase while you are still speaking. A later phrase interrupts the task. Always listening is a separate switch, off by default. It downloads a sherpa-onnx streaming model and a CPU websocket server the first time you turn it on, into `%APPDATA%\Jal\speech` on Windows (the Jal config directory on other systems). Recognition stays on the CPU so `lfm3-omni` can keep the GPU. A stable partial transcript can start or correct a task while you are still talking. Say stop, pause, or resume during a task. The speech pack is not sent anywhere, and screenshots are not sent to a hosted service unless you already chose a cloud planner. The same WAV path is how Ollama hears; it does not take a live audio socket, and its `audio` field is ignored, so the clip is sent as an image blob. Without a local hearing model, Jal sends the clip to Gemini when `GEMINI_API_KEY` is set. That is the same key planning already uses. With no Gemini key, Jal uses Groq Whisper when `GROQ_API_KEY` is set, or a Whisper server at `JAL_WHISPER_URL` (default `http://127.0.0.1:8178/v1/audio/transcriptions`). The desktop app does not use the browser speech recognizer, because that request fails inside Electron. If the microphone or transcription fails, the bar shows the reason. lfm3-omni has spoken voices, and Jal asks it for text. The reply is then spoken with the operating system voice. Typing always works. You can ask Jal to say something or to type it, and it can switch on the next look.

## Hotkeys

| Chord | Action |
| --- | --- |
| `` Ctrl+` `` | Open the bar and start talking. Press again to send |
| Ctrl+Shift+J | Show the bar |
| Ctrl+Shift+Space | Start or stop talking |
| Ctrl+Shift+Esc | Emergency stop |

On a Mac this is the Control key, not Command. Hold the Talk button and release it to send. Electron's global shortcut fires when the chord is pressed and cannot see the key come up, so `` Ctrl+` `` and Ctrl+Shift+Space start on the first press and send on the next press. Holding the chord does not stop the recording. A press while the key is still repeating is ignored.

## Windows installer

Produced on a Windows runner, or on your own PC:

```sh
cd desktop
npm ci
npm run dist:win
```

Artifacts:

- `desktop/dist/Jal-Setup-0.1.3-x64.exe` — per-user installer
- `desktop/dist/Jal-0.1.3-portable-x64.exe` — no installer
- `desktop/dist/Jal-0.1.3-win-x64.zip` — extract and run `Jal.exe`

See [Install](#install) for Edge and SmartScreen. Jal cannot click a window that is already running as administrator.

## macOS disk images

Produced on a Mac. The release workflow builds both architectures. Each `.app` is ad-hoc signed (`codesign --sign -`) with the Electron hardened-runtime entitlements, then checked with `codesign --verify --deep --strict`. There is no Apple Developer ID and no notarization, so `spctl` still rejects the app.

```sh
cd desktop
npm ci
npm run dist:mac:arm64
npm run dist:mac:x64
```

`desktop/build/icon.png` is the icon. electron-builder turns it into an `.icns` on the Mac. `scripts/make-icns.sh` does the same step by hand if you want the file first.

Artifacts:

- `desktop/dist/Jal-0.1.3-arm64.dmg`
- `desktop/dist/Jal-0.1.3-x64.dmg`

Each disk image also contains `Fix Jal if blocked.command`. See [Install](#install).

## Release workflow

This machine cannot cross-compile the Windows or macOS installers. `.github/workflows/release.yml` does:

| Runner | Command | File |
| --- | --- | --- |
| `windows-latest` | `npm run dist:win` | `Jal-Setup-0.1.3-x64.exe`, `Jal-0.1.3-portable-x64.exe`, `Jal-0.1.3-win-x64.zip` |
| `macos-latest` | `npm run dist:mac:arm64` | `Jal-0.1.3-arm64.dmg` |
| `macos-latest` | `npm run dist:mac:x64` | `Jal-0.1.3-x64.dmg` |

Tag `v0.1.3` is the current release. The Mac jobs log `codesign --verify --deep --strict` and `spctl -a -vv`. The Windows job updates Defender signatures and scans the setup exe, the portable exe, and the zip, including `Jal.exe` inside the zip. A tag is published when at least one of those Windows scans is clean. The release attaches `SHA256SUMS.txt`, and the notes list a SHA-256 for every file.

A manual run of the same workflow also has a `store` job. It builds the Microsoft Store package (`Jal-<version>-store.appx`) and keeps it as a workflow artifact. That job does not run on a tag, and the package is not attached to the public release. The Partner Center identity in `desktop/package.json` is still a TODO. See `docs/store-listing.md`.

The site reads `web/public/downloads.json`, where `repo` is `pradyumn10-alt/jal`. The download buttons point at:

`https://github.com/pradyumn10-alt/jal/releases/download/v0.1.3/<file>`

CI (`.github/workflows/ci.yml`) runs `npm test` in `desktop/` and `node web/build.mjs` on Ubuntu.

## Website

```sh
node web/build.mjs
```

Output directory: `web/dist`. Publish that folder to Cloudflare Pages. No server. Do not deploy from this repo’s automation.

The page detects Windows or macOS and leads with that download. It also has a **Try in the browser** guide: screen share, hold-to-talk or typed text, highlight on the preview. That guide does not click the computer. Pairing to `ws://127.0.0.1:47321` may be blocked from `https://jal.shunyabots.com` (mixed content). The Jal window does not need the socket.

API keys typed into the page stay in `localStorage`.

## Demo

1. `cd desktop && npm ci && npm start`
2. Leave dry run on. Type `point 500 400`. The water pointer moves. Nothing is clicked.
3. Choose **Demo, no key** and type `delete the draft`. Jal plans a point and reports that a real run would ask first.
4. Turn dry run off only when you want a real click. Ctrl+Shift+Esc stops the current turn.

## Layout

```text
desktop/src        planner, safety, providers, input, Electron shell
desktop/renderer   bar, overlay pointer, macOS permission sheet
desktop/test       unit tests and the mock dry-run
assets/pointer     shared water pointer
assets/brand       drop, wordmark, colours
web/               landing page source
web/dist           static build, after node web/build.mjs
docs/comparison.md what was taken from the six projects
docs/design/       Option B board and how the pointer matches it
```

## Limits

- Installers are built by GitHub Actions, not by a Linux checkout.
- Builds are unsigned.
- One primary display.
- macOS scrolling uses arrow keys. Windows uses the mouse wheel.
- The in-browser guide highlights a shared preview. It does not move the OS pointer unless the desktop app is paired, and Chrome may refuse that socket on an https page.
- No telemetry. Screenshots and audio go only to the provider you select, or stay on the machine for Ollama and LM Studio.

## Licence

Apache-2.0. See `LICENSE` and `NOTICE`.
