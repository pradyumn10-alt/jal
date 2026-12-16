const kit = window.JalPointerKit;
if (kit) kit.attachCursor();

function paintStates() {
  ["st-idle", "st-move", "st-fly", "st-click", "st-hover"].forEach(function (id) {
    const canvas = document.getElementById(id);
    if (!canvas || !kit) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 140;
    const height = canvas.clientHeight || 110;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const x = width * 0.42;
    const y = height * 0.22;
    const specs = {
      "st-idle": { x: x, y: y, angle: Math.PI / 4, stretch: 1, scale: 0.55 },
      "st-move": {
        x: x + 6, y: y + 4, angle: Math.PI / 5, stretch: 1.15, scale: 0.5,
        trail: [{ x: x - 16, y: y + 16, angle: Math.PI / 5 }, { x: x - 28, y: y + 28, angle: Math.PI / 5 }],
      },
      "st-fly": {
        x: x + 8, y: y, angle: 0.4, stretch: 1.4, scale: 0.46,
        spray: [{ x: x + 28, y: y + 22, r: 2 }, { x: x + 36, y: y + 12, r: 1.4 }],
        trail: [{ x: x - 14, y: y + 14, angle: 0.4 }, { x: x - 26, y: y + 26, angle: 0.4 }],
      },
      "st-click": { x: x, y: y + 6, angle: Math.PI / 4, stretch: 1, scale: 0.5, ripples: [{ age: 90 }, { age: 30 }] },
      "st-hover": { x: x, y: y, angle: Math.PI / 4, stretch: 1, scale: 0.5, hoverAmount: 1 },
    };
    kit.drawJalCursor(ctx, specs[id]);
  });
}
paintStates();
window.addEventListener("resize", paintStates);

function releaseUrl(data, file) {
  if (!data.repo) return "#install";
  return "https://github.com/" + data.repo + "/releases/download/v" + data.version + "/" + file;
}

fetch("downloads.json").then(function (response) { return response.json(); }).then(function (data) {
  const win = document.getElementById("dl-win");
  const portable = document.getElementById("dl-win-portable");
  const zip = document.getElementById("dl-win-zip");
  const arm = document.getElementById("dl-mac-arm");
  const intel = document.getElementById("dl-mac-intel");
  win.href = releaseUrl(data, data.files.win64);
  if (portable && data.files.winPortable) portable.href = releaseUrl(data, data.files.winPortable);
  if (zip && data.files.winZip) zip.href = releaseUrl(data, data.files.winZip);
  arm.href = releaseUrl(data, data.files.macArm64);
  intel.href = releaseUrl(data, data.files.macX64);
  win.textContent = data.repo ? "Download for Windows" : "Windows installer";
  document.getElementById("file-win").textContent = data.files.win64;
  const portableName = document.getElementById("file-portable");
  if (portableName && data.files.winPortable) portableName.textContent = data.files.winPortable;
  const zipName = document.getElementById("file-zip");
  if (zipName && data.files.winZip) zipName.textContent = data.files.winZip;
  document.getElementById("file-mac").textContent = data.files.macArm64 + " · " + data.files.macX64;
  const platform = navigator.userAgent;
  const hero = document.getElementById("hero-download");
  const nav = document.getElementById("nav-download");
  if (/Windows/i.test(platform)) {
    hero.href = win.href;
    hero.textContent = "Download for Windows";
    nav.href = win.href;
  } else if (/Mac/i.test(platform)) {
    hero.href = arm.href;
    hero.textContent = "Download for macOS";
    nav.href = "#download";
  }
  if (!data.repo) {
    document.getElementById("download-note").textContent = "Set repo in web/public/downloads.json after the GitHub repository exists. Until then these buttons jump to the build commands. The release workflow uploads " + data.files.win64 + ", " + (data.files.winPortable || "") + ", " + (data.files.winZip || "") + ", " + data.files.macArm64 + ", and " + data.files.macX64 + ".";
  }
}).catch(function () {});

const store = {
  get: function (key, fallback) {
    try { return localStorage.getItem(key) || fallback; } catch (err) { return fallback; }
  },
  set: function (key, value) {
    try { localStorage.setItem(key, value); } catch (err) { /* private mode */ }
  },
};

const providerEl = document.getElementById("try-provider");
const modelEl = document.getElementById("try-model");
const keyEl = document.getElementById("try-key");
const baseEl = document.getElementById("try-base");
providerEl.value = store.get("jal.provider", "gemini");
modelEl.value = store.get("jal.model", "auto");
if (modelEl.value === "gemini-2.0-flash") modelEl.value = "auto";
keyEl.value = store.get("jal.key", "");
baseEl.value = store.get("jal.base", "http://127.0.0.1:11434/v1");
function remember() {
  store.set("jal.provider", providerEl.value);
  store.set("jal.model", modelEl.value);
  store.set("jal.key", keyEl.value);
  store.set("jal.base", baseEl.value);
}
[providerEl, modelEl, keyEl, baseEl].forEach(function (el) { el.addEventListener("change", remember); });

const preview = document.getElementById("preview");
const overlay = document.getElementById("preview-overlay");
const tryStatus = document.getElementById("try-status");
let socket = null;

document.getElementById("share").addEventListener("click", async function () {
  try {
    preview.srcObject = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    tryStatus.textContent = "Screen shared. Hold talk, or type a request. Jal will highlight the preview, not your desktop.";
  } catch (err) {
    tryStatus.textContent = "Screen share was cancelled.";
  }
});

function grabFrame() {
  if (!preview.videoWidth) return "";
  const canvas = document.createElement("canvas");
  const scale = 1280 / preview.videoWidth;
  canvas.width = 1280;
  canvas.height = Math.max(1, Math.round(preview.videoHeight * scale));
  canvas.getContext("2d").drawImage(preview, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
}

function parseActions(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model did not return a plan.");
  const data = JSON.parse(text.slice(start, end + 1));
  return data;
}

function risky(text) {
  return /\b(send|delete|remove|buy|purchase|pay|checkout|password|passcode|credential)\b/i.test(text);
}

function drawGuide(actions) {
  const ctx = overlay.getContext("2d");
  const width = overlay.clientWidth || preview.clientWidth;
  const height = overlay.clientHeight || preview.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  overlay.width = Math.floor(width * dpr);
  overlay.height = Math.floor(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const click = (actions || []).find(function (action) { return action.x != null; });
  if (!click || !kit) return;
  kit.drawJalCursor(ctx, {
    x: (Number(click.x) / 1000) * width,
    y: (Number(click.y) / 1000) * height,
    angle: Math.PI / 4,
    stretch: 1,
    scale: 0.7,
    ripples: [{ age: 80 }],
    label: click.label || click.op,
  });
}

function pickTryModel(models) {
  const ids = (models || []).map(function (model) {
    return String(model.name || "").replace(/^models\//, "");
  }).filter(function (id) {
    const methods = (models.find(function (model) { return String(model.name || "").replace(/^models\//, "") === id; }) || {}).supportedGenerationMethods || [];
    const generates = !methods.length || methods.some(function (method) { return String(method).toLowerCase().replace(/_/g, "") === "generatecontent"; });
    return generates && id && id.indexOf("embed") === -1 && id.indexOf("flash") !== -1 && id.indexOf("lite") === -1 && id.indexOf("preview") === -1;
  });
  ids.sort(function (a, b) {
    const av = (a.match(/\d+/g) || []).map(Number);
    const bv = (b.match(/\d+/g) || []).map(Number);
    const count = Math.max(av.length, bv.length);
    for (let i = 0; i < count; i += 1) {
      const diff = (bv[i] || 0) - (av[i] || 0);
      if (diff) return diff;
    }
    return a.length - b.length;
  });
  return ids[0] || "";
}

async function geminiTryModel(key) {
  const current = modelEl.value.trim();
  if (current && current !== "auto" && current !== "gemini-2.0-flash") return current;
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
    headers: { "x-goog-api-key": key },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error && payload.error.message ? payload.error.message : "Couldn't list Gemini models");
  const picked = pickTryModel(payload.models);
  if (!picked) throw new Error("Gemini did not list a Flash model.");
  modelEl.value = picked;
  remember();
  return picked;
}

async function askModel(goal) {
  remember();
  const provider = providerEl.value;
  const jpeg = grabFrame();
  const prompt = "You are Jal. Reply with JSON only: {\"say\":\"...\",\"actions\":[{\"op\":\"point\",\"x\":500,\"y\":400,\"label\":\"Save\"}]}. x and y are 0 to 1000. The person asked: " + goal;
  tryStatus.textContent = "Asking " + provider + "…";
  let text = "";
  if (provider === "gemini") {
    if (!keyEl.value) throw new Error("Add a Gemini key. It stays in localStorage.");
    let modelName = await geminiTryModel(keyEl.value);
    const parts = [{ text: prompt }];
    if (jpeg) parts.push({ inline_data: { mime_type: "image/jpeg", data: jpeg } });
    let response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelName) + ":generateContent", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": keyEl.value },
      body: JSON.stringify({ contents: [{ role: "user", parts: parts }] }),
    });
    let payload = await response.json();
    if (!response.ok && response.status === 404) {
      const message = payload.error && payload.error.message ? payload.error.message : "";
      const named = message.match(/use\s+models\/([A-Za-z0-9][A-Za-z0-9._-]*)/i);
      if (named && named[1] !== modelName) {
        modelName = named[1];
        modelEl.value = modelName;
        remember();
        response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelName) + ":generateContent", {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": keyEl.value },
          body: JSON.stringify({ contents: [{ role: "user", parts: parts }] }),
        });
        payload = await response.json();
      }
    }
    if (!response.ok) throw new Error(payload.error && payload.error.message ? payload.error.message : "Gemini refused the request");
    text = ((payload.candidates || [])[0].content.parts || []).map(function (part) { return part.text || ""; }).join("");
  } else {
    const base = provider === "groq" ? "https://api.groq.com/openai/v1" : baseEl.value.replace(/\/$/, "");
    const headers = { "content-type": "application/json" };
    if (keyEl.value) headers.authorization = "Bearer " + keyEl.value;
    const content = [{ type: "text", text: prompt }];
    if (jpeg) content.push({ type: "image_url", image_url: { url: "data:image/jpeg;base64," + jpeg } });
    const response = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: headers,
      body: JSON.stringify({ model: modelEl.value, temperature: 0.2, messages: [{ role: "user", content: content }] }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error && payload.error.message ? payload.error.message : "The model refused the request");
    text = payload.choices[0].message.content;
  }
  const plan = parseActions(typeof text === "string" ? text : JSON.stringify(text));
  drawGuide(plan.actions || []);
  tryStatus.textContent = plan.say || "Jal marked the preview.";
  if (window.speechSynthesis && plan.say) {
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(plan.say));
  }
  if (socket && socket.readyState === 1) {
    const blob = (goal + " " + JSON.stringify(plan.actions || []));
    if (risky(blob) && !window.confirm("Jal wants to act on the desktop: " + (plan.say || goal) + ". Allow once?")) {
      tryStatus.textContent = "Cancelled before the desktop app acted.";
      return;
    }
    socket.send(JSON.stringify({ type: "task", goal: goal, mode: "act" }));
  }
}

document.getElementById("try-text").addEventListener("keydown", function (event) {
  if (event.key === "Enter") askModel(event.target.value).catch(function (err) { tryStatus.textContent = err.message; });
});

const hold = document.getElementById("hold");
let recognition = null;
hold.addEventListener("pointerdown", function () {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) {
    tryStatus.textContent = "This browser has no Web Speech API. Type the request, or use the desktop app.";
    return;
  }
  recognition = new Speech();
  recognition.onresult = function (event) {
    const said = event.results[0][0].transcript;
    document.getElementById("try-text").value = said;
    askModel(said).catch(function (err) { tryStatus.textContent = err.message; });
  };
  recognition.start();
  tryStatus.textContent = "Listening…";
});
hold.addEventListener("pointerup", function () { if (recognition) recognition.stop(); });

document.getElementById("pair").addEventListener("click", function () {
  const code = document.getElementById("pair-code").value.trim().toUpperCase();
  socket = new WebSocket("ws://127.0.0.1:47321");
  socket.onopen = function () { socket.send(JSON.stringify({ type: "hello", code: code })); };
  socket.onmessage = function (event) {
    const message = JSON.parse(event.data);
    if (message.type === "welcome") tryStatus.textContent = "Paired with the desktop app.";
    if (message.type === "error") tryStatus.textContent = message.error === "pairing" ? "That pairing code was refused." : message.error;
    if (message.type === "result") tryStatus.textContent = (message.result && message.result.say) || message.result.status;
  };
  socket.onerror = function () {
    tryStatus.textContent = "The browser blocked ws://127.0.0.1:47321 or Jal is not running. Use the Jal window, which does not need this socket.";
  };
});

document.addEventListener("keydown", function (event) {
  if (event.ctrlKey && event.shiftKey && event.key === "Escape" && socket && socket.readyState === 1) {
    socket.send(JSON.stringify({ type: "stop" }));
    tryStatus.textContent = "Emergency stop sent.";
  }
});
