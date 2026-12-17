const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jal", {
  submit: (goal) => ipcRenderer.invoke("submit", goal),
  confirm: (allow) => ipcRenderer.invoke("confirm", allow),
  stop: () => ipcRenderer.invoke("stop"),
  transcribe: (bytes, mime) => ipcRenderer.invoke("transcribe", bytes, mime),
  utter: (text) => ipcRenderer.invoke("utter", text),
  partial: (text) => ipcRenderer.invoke("partial", text),
  barge: () => ipcRenderer.invoke("barge"),
  enrollVoice: (clips) => ipcRenderer.invoke("enroll-voice", clips),
  forgetVoice: () => ipcRenderer.invoke("forget-voice"),
  bubbleBox: (box) => ipcRenderer.send("bubble-box", box),
  updateSettings: (patch) => ipcRenderer.invoke("settings", patch),
  state: () => ipcRenderer.invoke("state"),
  openPrivacy: (kind) => ipcRenderer.invoke("open-privacy", kind),
  requestMic: () => ipcRenderer.invoke("request-mic"),
  requestAccessibility: () => ipcRenderer.invoke("request-accessibility"),
  on: (channel, callback) => {
    const allowed = ["pointer", "status", "say", "talk-toggle", "talk-cancel", "state", "cursor", "bubble", "chime", "focus-ask"];
    if (allowed.indexOf(channel) === -1) return function () {};
    const listener = function (_event, data) { callback(data); };
    ipcRenderer.on(channel, listener);
    return function () { ipcRenderer.removeListener(channel, listener); };
  },
});
