# Bug sweep

Live failures reported against Jal 0.1.3 build `7e564d4`, and what this branch does about them.

## A sentence was launched as an app

`Open Notepad and then open Calculator` became `Start-Process 'Notepad and then open Calculator'`. `Open Notepad and type: Hello from Jal` failed the same way, with `refusing to open that name`, and no model was called.

`parseLocalCommand` treated any text starting with `open` as one app name.

Every typed or spoken request now goes through `desktop/src/intent.js`. The local model (`lfm3-omni`) or Gemini returns an ordered step list. The deterministic splitter is only the offline fallback, and it splits on `and`, `then`, and commas when the next piece is a command. Each step is a schema action (`open_app`, `type`, `hotkey`, `click`, and the rest). `open_app` resolves through an allowlist or a Start Menu `.lnk` whose display name matches. Free text is never passed to `Start-Process`. The steps run one at a time, with a screen look after each, and the bar and bubble show the list.

## The mouse guard stopped a task on Jal's own cursor

A writing task ended with `Stopped because the mouse moved` after Jal moved the pointer. The guard compared the cursor to the original anchor, so Jal's own move looked like a grab.

`deliberateMouseMove` stops only when the pointer travels at least 24 px within 150 ms, and not while Jal is injecting the move. The bubble says to say `continue`.

## A second launch crashed on the bridge port

A second `Jal.exe` threw an uncaught `EADDRINUSE` on `127.0.0.1:47321`.

`claimInstance` takes the single-instance lock and focuses the running app. The bridge `listen` error is caught and reported instead of crashing the process.

## Ctrl+Shift+Esc could not be registered

Windows reserves that chord for Task Manager, so the emergency stop never bound.

`Control+Shift+Q` is registered as the fallback and shown as the stop key. The Stop button still works.

## The saved Ollama model was not installed

The laptop config named `qwen2.5vl:7b`, which is not installed. Planning still asked for that name.

When a local model is available, the planner uses the model `pickHardware` chose (`lfm3-omni` when it fits). If the saved `ollamaModel` is not in `/api/tags`, Jal writes that picked name back and leaves every other config field alone.

## The status said Gemini while the local model planned

`activeEngine` reports the model that will actually plan, and Gemini as the fallback, without changing the saved provider.

## Gemini 429 was an opaque failure

A 429 now throws `Gemini is rate limiting requests. Jal will keep trying a local model when Ollama is up.`

## Clicks and thumbnails at 125–200% scaling

`toOsPoint` adds the display origin in DIP, then multiplies by the Windows scale. `captureLayout` keeps the full frame aspect (longest side 1280) instead of cropping a corner. A secondary monitor origin is included so a display that does not start at 0,0 is not clicked on the primary.

## Planning sat on "Planning…" while Ollama crashed

On the laptop, every `lfm3-omni` load failed with `CUDA error: device kernel image is invalid`. The open-and-type demo waited on that call, then said `Stopped.`

A request whose every step is `open` of a known app or `type` uses the offline splitter immediately and does not call a model. Other requests give Ollama 8 seconds. A 5xx or a CUDA / kernel-image / llama-server body fails at once, then Gemini is tried, then the splitter. The bubble shows the server text. The settings window no longer says `Planning…`.

## The speech server listened on every interface

`sherpa-onnx-online-websocket-server` 2.0.4 has a `--port` flag and no host flag, and it binds `0.0.0.0`. On Linux, Jal compiles a small `bind()` preload and sets `LD_PRELOAD` so an any-address bind becomes `127.0.0.1`. The renderer already connects to `127.0.0.1`. The Windows binary in the pinned no-tts pack still has no host flag, so this hook is Linux-only until that binary can be wrapped.

## The top card and the idle circle stayed on screen

The command window is created hidden, is not always on top, and opens only from the tray Settings item. Idle shows no overlay. Ctrl+`, Ctrl+Shift+J, the tray, and "Hey Jal" show the water bubble. It fades about two seconds after the task ends. Jal does not call `minimize()`.

## Box test of the cursor bubble

A window manager had parked the transparent overlay away from the origin, and the cursor timer kept sending into a disposed frame, so the bubble sat near a fixed point and never followed. Jal now sets the overlay to the cursor display's work area after show, reads the bounds back, and places the cursor inside those bounds. The bubble eases toward that point while it is open.

The cyan edge glow and the orb at the cursor are gone. Only the feathered bubble is drawn.

On Linux under a window manager, Electron's cursor point stays put, so Jal reads the pointer with `xdotool` when that tool is installed and places the bubble from the window bounds it read back. Ctrl+` focuses the bubble with `xdotool windowfocus` on that same window. Windows keeps the screen-saver overlay and retries focus without that tool. Opening an app on Linux starts that program directly. `xdg-open` is only for http and https links, because a bare name is not a URL.

A key step is normalized more than once. The second pass used to read only `key` and drop `mods`, so `ctrl+a` became the letter a. `normalizeAction` now merges an existing `mods` list, and normalizing the same chord twice still yields ctrl+a.

Ctrl+` raises the overlay, focuses it, and focuses the type field again a moment later. On Windows the overlay stays at screen-saver level and uses the same focus retry. The field is a wrapping textarea. "Listening" is not drawn while the field is showing, and a long draft grows the bubble until it has to scroll.

The cursor timer ignores a destroyed webContents or frame. Quiet audio under the energy threshold is sent as silence, and a transcript that is Chinese or other non-Latin noise is dropped. The two-second fade is no longer postponed while Jal is still speaking.
