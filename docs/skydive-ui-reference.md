# Skydive UI reference

Notes for Jal's overlay, taken from public descriptions of OpenAI Skydive (announced 14 December 2026). Jal keeps its own water look. It does not copy a bar that stays at the top of the screen while Jal is idle.

## What the sources show

- [Meet Skydive](https://openai.com/index/meet-skydive/) (14 December 2026). Skydive turns words into actions. It draws overlay graphics, text, and annotations, and it can circle a click. The person can change text and background color. Stop is an on-screen control, Esc twice, or the start shortcut. It starts from a ChatGPT sidebar icon, a dock icon, or a keyboard shortcut. It often starts the first step while the person is still speaking. At launch it was macOS ChatGPT desktop only, with Windows described as coming later. The write-up does not describe a circle that stays on screen while the app is idle.

- [Using Skydive on your Mac](https://help.openai.com/en/articles/20001745-using-skydive-on-your-mac) (updated in the days before 17 December 2026). The window opens at the top center and can be dragged to either top corner. The default shortcut is Control+Space. The X only minimizes; Quit is in the Dock. Command+D switches voice and typing. The mic icon mutes. Stop ends the task and leaves Skydive open. Skydive uses its own cursor, separate from the person's. A pointer, drawing, or note clears on request, or by hovering and clicking the X at the drawing's upper left. Moving the mouse or typing can pause it, and it may take the pointer back. Esc twice within one second stops, unless a text field has a caret. Background listening counts toward usage even when silent. Notices at 10–40% disappear after 20 seconds. The first time usage hits 50% it pauses, stops listening, and asks to continue.

- [The Verge hands-on](https://www.theverge.com/ai-artificial-intelligence/1056919/chatgpt-skydive-voice-control-hands-on) (Allison Johnson, 16 December 2026). While a session is on, a text bar at the top says "Control computer". An indicator says it is listening, or gives a short description of what it is doing. It has its own cursor. It does not talk back. It uses text bubbles, circles, and underlines, and it stays mostly silent. It keeps listening through a correction mid-sentence.

- [ChatGPT Learn: Skydive](https://learn.chatgpt.com/docs/features/skydive). Voice mode sees the live screen and hears the mic. It can click, type, and scroll while the person is still talking. Continuing to talk interrupts it. The waveform stops listening. Esc twice stops.

- [ayautomate launch-day notes](https://www.ayautomate.com/blog/openai-skydive) (15 December 2026, updated 17 December). Their own Mac captures, about 0.9 seconds apart, are not an OpenAI screenshot. The orb label moves from Listening to Working (Listening until about 1.94 seconds, Working by about 3.71 seconds) above the text box. Text arrives in chunks. The pointer inside the box is Skydive's cursor, not the system pointer.

- [Launch video](https://www.youtube.com/watch?v=suIHOhNhgao) (14 December 2026). It starts from a button in the ChatGPT app, then listens, then writes on the screen and restyles text.

- [Meet Skydive](https://www.youtube.com/watch?v=PTuBIC_1tmc). The overlay is a soft translucent orb, not a window chrome. While it hears, a Listening label sits with the orb. Speech and the reply stream in the same shape, which stretches as the text grows. While it thinks, the orb becomes a segmented ring. After the task the reply stays briefly, then the shape collapses.

- [Varun Mayya demo](https://www.youtube.com/watch?v=nZ7w6HxRoNU). Skydive sees pixels and drives the real mouse and keyboard: Calendar, a browser, and a chain that reads one app and pastes into another. It confirms before sending.

- [Freefall test](https://www.youtube.com/watch?v=3I3YAlca58o). The open-source look-act-look loop shows each micro-step as it happens ("Clicked search box", "Typed …") next to what it saw.

## What Jal takes from that

Idle is empty. Nothing is drawn until Jal is asked: "Hey Jal" from the enrolled voice, Ctrl+`, Ctrl+Shift+J, or the tray. A tray icon is the only idle sign.

Invoked, the water bubble sits below and to the right of the cursor and flips near the screen edge. Its edges fade to fully transparent. There is no stroke. Text grows from the corner nearest the cursor. Width grows up to about 460 px, then height grows. Past about 60% of the screen height the extra text scrolls under a soft fade.

Nothing is drawn outside that bubble. There is no glow along the screen edges and no orb at the cursor. A Listening label, and a small ring clipped inside the bubble, show that Jal is hearing. Working… and a short arc, also inside the bubble, show that it is acting. Jal's own pointer is drawn only while it is acting, then hidden. Marks (ellipse, arrow, path, label) exist only during a task and do not click.

The bubble follows the cursor while it is open. It fades about two seconds after the task ends, including while a reply is still being spoken. Settings, the provider, safety, and voice enrollment live in a separate window opened from the tray. That window is not kept on top.

Jal still speaks, with a US English voice, because the request for this app asked for speech. Skydive's session is mostly silent. Jal does not keep a "Control computer" bar on screen.

## Capability match

| Capability | Status |
| --- | --- |
| Look, act, look again in any app (click, double-click, right-click, drag, scroll, keys, type), DPI-aware | Matched when dry run is off and a screen capture is available. Dry run stays on for a new install and does not click. |
| Live checklist of each micro-step | Matched. The bubble lists Open, Typed, Pressed, and Clicked lines, including when the screen did not change. |
| Confirm only before send, delete, pay, or a password, by voice or the bubble | Matched. Yes / no in speech answers the pending confirm. Ordinary clicks are not confirmed. |
| Say stop, double-tap Esc, barge-in | Matched. Esc is registered only while the bubble is up. Ctrl+Shift+Q remains. Speaking over a task aborts it. |
| "This" / "that" is the crop under the cursor | Matched. A webcam frame for "look at this" stays off unless the settings checkbox is on, and that checkbox does not start a camera by itself. |
| Fast mode for a plan that is already certain | Matched. Careful is the default and still looks between steps. Fast runs the listed keys and clicks from one look. |
| Take a screenshot and hand it to the next app | Partial. A screenshot action exists (Print Screen on Windows, `import` on Linux, `screencapture` on macOS). A short screen recording does not. |
| Rich text and toolbars | Partial. Select-all, bold, and underline are key chords (`ctrl+a`, `ctrl+b`, `ctrl+u`) the offline splitter and the planner can emit. Font menus are whatever the model clicks. |
| Arrange windows, switch apps, open URLs | Partial. Known apps and http(s) URLs open. Snap is `super+left` / `super+right`. There is no separate window-manager. |
| Spoken US English summary | Partial. Jal speaks with the Windows natural en-US voice (or espeak-ng / say) until Kokoro files are present. Jal does not download a voice during tests, and this build does not claim Kokoro is running. |
| Background virtual cursor | Missing. Left for later. |
