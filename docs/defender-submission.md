# Microsoft Defender false-positive submission for Jal 0.1.2

Do not submit this. On 16 December 2026 the Defender scan workflow [49720939521](https://github.com/pradyumn10-alt/jal/actions/runs/49720939521) updated signatures and scanned the published v0.1.2 setup exe, portable exe, and zip, plus `Jal.exe` and the rest of the zip. Every scan printed `found no threats` and exited 0. The same run rebuilt those three files with the new version-info and scanned them; those were clean too (`CLEAN_COUNT=3` both times). There is no Defender threat name. The laptop alert was McAfee, and Defender was passive there. Keep this text for a later detection. The McAfee text is `docs/mcafee-false-positive.md`.

Microsoft’s form is “Submit a file for malware analysis”:

https://www.microsoft.com/en-us/wdsi/filesubmission

Choose **Software developer**. Upload `Jal-Setup-0.1.2-x64.exe`. If the form allows more than one file, also upload the portable exe and the zip.

## Text to paste

I am submitting my own software. Jal is a false positive.

Company: Trust Gem (Shunya Bots)  
Product: Jal  
Version: 0.1.2  
Product page: https://jal.shunyabots.com  
Source code: https://github.com/pradyumn10-alt/jal  
Release: https://github.com/pradyumn10-alt/jal/releases/tag/v0.1.2  
Detection name: (paste the threat name from Windows Security, or from the Defender CI log)

Jal is a free open-source voice and screen desktop agent for Windows and macOS, licensed Apache-2.0. The user talks or types. Jal looks at the screen and can click or type only after the user asks. It asks before it sends, deletes, pays, or types a password. Hotkeys use Electron `globalShortcut` (Ctrl+Shift+J, Ctrl+Shift+Space, Ctrl+Shift+Esc). The program does not install a low-level keyboard hook, does not record keystrokes in the background, does not start at login, and does not need administrator rights. The Windows installer is per-user NSIS into `%LOCALAPPDATA%\Programs\Jal`.

The build is unsigned because there is no paid Authenticode certificate. It is not packed with UPX. The app ships as an asar archive inside a normal Electron binary. There are no extra native `.node` addons and no downloaded scripts.

`Jal-Setup-0.1.2-x64.exe`  
81689564 bytes  
SHA-256 `65c3e75ab999ec297d1e2694f5e657735378e1c062a52013ee415657cc0b34e6`  
https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-Setup-0.1.2-x64.exe

`Jal-0.1.2-portable-x64.exe`  
81537044 bytes  
SHA-256 `603f0c67417c80559efc350f4b1a61b4a211d06bc4bd37bbb7a40e3517e67039`  
https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-portable-x64.exe

`Jal-0.1.2-win-x64.zip`  
111256161 bytes  
SHA-256 `c72f7408de58c441ec53414fd7859b82cd6742c10da0c98d973aa7d8eda27d9b`  
https://github.com/pradyumn10-alt/jal/releases/download/v0.1.2/Jal-0.1.2-win-x64.zip

The zip’s root contains `Jal.exe`. Unzip it and run that file. Version info on the executable is CompanyName “Trust Gem (Shunya Bots)” on builds after 0.1.2, ProductName “Jal”, with a file description, copyright, and version. The 0.1.2 files above use CompanyName “Shunya Bots”.

If Defender reports no threat for these hashes, do not send this form.
