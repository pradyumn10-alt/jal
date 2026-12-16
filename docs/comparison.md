# What Jal took from each project

Jal is a new Windows and macOS app. It does not vendor the six repositories. Every one of them is MIT or Apache-2.0, so copying was allowed, but each codebase is a different stack (Swift, Electron, or Python) and none of them is both a Windows/macOS installer and the Jal website. The action layer, pointer, and shell are original. The table is the design debt: which idea came from where, and what was left behind.

| Project | Licence | Platforms | Taken | Left behind |
| --- | --- | --- | --- | --- |
| [Freefall](https://github.com/walidboulanouar/freefall) | MIT | macOS first, Windows preview | Dry-run as the safe default. A local command grammar (`scroll`, `type`, `press`, `open`) that never calls a model. A safety gate in front of the executor. Esc-style emergency stop. One HTTP adapter per provider, no vendor SDK. First-run permission coaching and an unsigned-app Gatekeeper note. | The Swift menu-bar app, screen-stream change detection, the fast decision-model split, MCP, and the Python brain. Those are the right shape for a Mac-first tool. Jal's planner is one JSON turn so the same code runs in CI without a display. |
| [Opensky](https://github.com/saadkamal/opensky) | MIT | Windows, macOS, Linux | The product shape Jal actually ships: one Electron app, text and voice, a bar you can type into, and installers for Windows and macOS. Provider choice that includes Ollama and any OpenAI-compatible base URL. Stop during a task. Local commands for the cases that do not need a screenshot. | Codex sign-in, Gemini Live streaming, the 74-language UI, gamepad pointer tolerance, and the large command catalog. Live audio/video sessions send more data than Jal's one-shot screenshot. |
| [Altitude](https://github.com/carbongotfound/altitude) | Apache-2.0 | macOS | Guide behaviour: show where to act and do not click. One compressed JPEG instead of a full-resolution stream. Pluggable local servers (Ollama, LM Studio) next to hosted APIs. A visible overlay while the agent works. | The SwiftUI shell, Claude Code and Codex CLI backends, Kokoro, and the menu of window-management gestures. Altitude's permission UX informed Jal's macOS sheet, which is rewritten for Electron. |
| [localdive](https://github.com/EschatiaLabs/localdive) | Apache-2.0 | Windows, macOS, Linux | The safety policy Jal enforces in tests: confirm send, delete, purchase, and passwords; `--dry-run` performs nothing; a stop control aborts the rest of the plan. Show-me versus do, mapped to Jal's Guide and Act. No telemetry. Offline as a first-class provider, not a fallback. | Deixis grounding weights, the logprob decision model, VoxCPM, the Qt overlay, and MCP. Those need model files Jal does not bundle. Jal asks a vision model for 0–1000 coordinates instead. |
| [Opendive](https://github.com/BOT-HARI-01/opendive) | MIT | Linux first, Windows and macOS experimental | Coordinates from 0 to 1000 across the frame. A visible agent cursor with a click pulse (Jal's cursor is the water drop from the design system, not the lime beacon). An emergency chord. A local Whisper URL on loopback. An approval gate before consequential actions. Packaging with electron-builder for an NSIS installer and a dmg. | XDG portals, Gemini Live / OpenAI Realtime streaming, the dynamic-island chrome, and the line-oriented `act` tool. Jal's planner returns JSON so the parser can be unit-tested without a desktop session. |
| [OpenSkydive](https://github.com/nafisfaysal/OpenSkydive) | MIT | macOS | Review as an optional stricter mode: confirm every real action, not only the risky ones (`confirmAll` in settings). Guide versus act. A practice path that needs no API key (Jal's Demo provider and local commands). The rule that cloud sharing stays off until the person opts in, which is why dry run starts enabled. | Apple Vision OCR, the Practice note, Dexter, Apple Intelligence, and the SwiftUI canopy. Label matching is a strong Mac-only shortcut. Jal does not pretend to have it. |

## Now in this one app

Jal still does not vendor those repositories. The behaviors below are rewritten here so one Windows app and one Mac app can do the work, instead of leaving it in six projects.

- Look, do one action, look again, for up to eight steps. A list of later clicks from the same screenshot is not executed.
- Hide Jal before the screenshot and before the click, then show the bar again without taking the keyboard.
- Speak the reply with the operating system voice.
- Spoken opens for Notepad, Calculator, Explorer, Chrome, Edge, and Settings run with no model call.
- If the screen does not change, the same click is not repeated.
- A saved Gemini model that Google retires is replaced from the error text or the live model list. `geminiModel: auto` asks for the current Flash model, including names this build has never seen.
- On a machine with Ollama, planning and hearing use a local model that fits in 12 GB. `lfm3-omni` is preferred. It sees still screenshots and hears WAV. The loop keeps the newest frame and one from about a second earlier. A phrase can start or correct a task before the button is released. Highlight and draw mark the screen. Moving the physical mouse stops the task.

Ollama does not accept a live video stream or a duplex audio socket for these models. lfm3-omni can speak, and Jal asks it for text, then uses the system voice. Gemini Live, OpenAI Realtime streaming, Codex sign-in, and bundled OCR model files are still not in Jal.

## Why this base

Opensky and Opendive are the projects that already treat Windows and macOS as downloadable Electron apps. localdive is the strongest written safety and offline model. Freefall is the clearest dry-run and local-command design. Jal's shell follows the Electron installer path. Jal's planner follows the localdive and Freefall safety rules, with Opendive's 0–1000 coordinates. The pointer, site, and copy are Jal's, from the Option B design system in `docs/design/`.
