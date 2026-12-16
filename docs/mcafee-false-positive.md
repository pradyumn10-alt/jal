# McAfee false-positive dispute for Jal 0.1.2

Do not submit this from automation. A person at Trust Gem (Shunya Bots) can paste it into McAfee’s dispute form:

https://www.mcafee.com/en-us/consumer-support/dispute-detection-allowlisting.html

The form accepts ZIP, RAR, or already-extracted files, each under 500 MB. It asks for the installer and the extracted program. Upload one zip that contains these three files and this note:

- `Jal-Setup-0.1.2-x64.exe` (the per-user installer)
- `Jal-0.1.2-portable-x64.exe` (the same app, with nothing to install)
- `Jal-0.1.2-win-x64.zip` (the extracted app folder; unzip it and run `Jal.exe`)

Together they are about 274 MB, under the 500 MB limit. The two disk images are macOS files. They are not part of this Windows dispute.

## Text to paste

Subject: False positive on Jal 0.1.2 for Windows, by Trust Gem (Shunya Bots)

I am the publisher of Jal, a free open-source desktop app. McAfee on a personal Windows 11 PC quarantined `Jal-Setup-0.1.2-x64.exe` on download and reported that the file contains a virus or potentially unwanted software. Please analyze the three Windows files below and allowlist them if you agree they are clean.

Detection name shown by McAfee: (paste the name from the McAfee alert)

Product: Jal  
Version: 0.1.2  
Publisher: Trust Gem (Shunya Bots)  
Product page: https://jal.shunyabots.com  
Source: https://github.com/pradyumn10-alt/jal  
Licence: Apache-2.0  
Release: https://github.com/pradyumn10-alt/jal/releases/tag/v0.1.2

What it does: the user talks or types. Jal looks at the screen, moves a pointer, and can click or type only after the user asks. Risky actions ask for confirmation. Hotkeys are Ctrl+Shift+J, Ctrl+Shift+Space, and Ctrl+Shift+Esc through the normal Windows shortcut API. Jal does not record a hidden key log, does not start at login, does not install a service, and does not need an administrator account. The installer writes only to the current user’s `%LOCALAPPDATA%\Programs\Jal`.

These builds are unsigned. There is no paid code-signing certificate. Nothing in the package is packed with UPX, and the app does not download or run an obfuscated script.

Files to allowlist:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Jal-Setup-0.1.2-x64.exe | 81689564 | `65c3e75ab999ec297d1e2694f5e657735378e1c062a52013ee415657cc0b34e6` |
| Jal-0.1.2-portable-x64.exe | 81537044 | `603f0c67417c80559efc350f4b1a61b4a211d06bc4bd37bbb7a40e3517e67039` |
| Jal-0.1.2-win-x64.zip | 111256161 | `c72f7408de58c441ec53414fd7859b82cd6742c10da0c98d973aa7d8eda27d9b` |

Download each file from:

- https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-Setup-0.1.2-x64.exe
- https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-portable-x64.exe
- https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-win-x64.zip

The same release also contains these macOS disk images. They are not the files McAfee quarantined:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| Jal-0.1.2-arm64.dmg | 97333504 | `160dfc2bb67125e88851935c048a230bee2be82c789bc125218c36c6e7219497` |
| Jal-0.1.2-x64.dmg | 104441926 | `7489edecc9c50b65b4577b2464770f55e27f3872ed51b51725c80f64a45a5e5d` |

- https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-arm64.dmg
- https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-x64.dmg

Please tell us the detection name you used, and allowlist these exact SHA-256 values if the files are clean.
