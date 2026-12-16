import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const require = createRequire(import.meta.url);
const WebSocket = require("../desktop/node_modules/ws");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const frames = path.join("/tmp", "jal-frames");
const outDir = path.join(root, "web", "public", "video");
const FPS = 12;
const DURATION = 48;

function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

async function waitFor(url) {
  for (let i = 0; i < 50; i += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch (err) { /* chrome still booting */ }
    await sleep(200);
  }
  throw new Error("Chrome did not open a debugging port");
}

function cdp(ws) {
  let next = 0;
  const pending = new Map();
  ws.on("message", function (data) {
    const message = JSON.parse(data.toString());
    if (!message.id || !pending.has(message.id)) return;
    const handler = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) handler.reject(new Error(JSON.stringify(message.error)));
    else handler.resolve(message.result);
  });
  return function send(method, params) {
    const id = ++next;
    ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    return new Promise(function (resolve, reject) { pending.set(id, { resolve: resolve, reject: reject }); });
  };
}

const chrome = spawn("google-chrome", [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  "--no-first-run",
  "--remote-debugging-port=9333",
  "--window-size=1920,1080",
  "--force-device-scale-factor=1",
  "--allow-file-access-from-files",
  "about:blank",
], { stdio: "ignore" });

try {
  const version = await waitFor("http://127.0.0.1:9333/json/version");
  const browser = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise(function (resolve) { browser.on("open", resolve); });
  const browserSend = cdp(browser);
  const fileUrl = "file://" + path.join(root, "scripts", "explainer.html");
  const created = await browserSend("Target.createTarget", { url: fileUrl, width: 1920, height: 1080 });
  await sleep(400);
  const pages = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = pages.find(function (item) { return item.id === created.targetId; }) || pages.find(function (item) { return item.type === "page" && item.url.includes("explainer"); });
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(function (resolve) { socket.on("open", resolve); });
  const send = cdp(socket);
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await send("Runtime.evaluate", { expression: "document.fonts ? document.fonts.ready : true", awaitPromise: true });
  fs.rmSync(frames, { recursive: true, force: true });
  fs.mkdirSync(frames, { recursive: true });
  const total = FPS * DURATION;
  for (let i = 0; i < total; i += 1) {
    const time = i / FPS;
    await send("Runtime.evaluate", { expression: "window.renderAt(" + time + ")" });
    const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 84 });
    fs.writeFileSync(path.join(frames, String(i).padStart(4, "0") + ".jpg"), Buffer.from(shot.data, "base64"));
    if (i % 24 === 0) console.log("frame", i, "/", total);
  }
  fs.mkdirSync(outDir, { recursive: true });
  fs.copyFileSync(path.join(frames, String(Math.round(27 * FPS)).padStart(4, "0") + ".jpg"), path.join(outDir, "poster.jpg"));
  const run = (args) => new Promise(function (resolve, reject) {
    const child = spawn("ffmpeg", args, { stdio: "inherit" });
    child.on("exit", function (code) { if (code === 0) resolve(); else reject(new Error("ffmpeg " + code)); });
  });
  await run(["-y", "-framerate", String(FPS), "-i", path.join(frames, "%04d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-crf", "20", path.join(outDir, "jal-how-it-works.mp4")]);
  await run(["-y", "-framerate", String(FPS), "-i", path.join(frames, "%04d.jpg"), "-c:v", "libvpx-vp9", "-deadline", "realtime", "-cpu-used", "8", "-b:v", "2M", "-row-mt", "1", path.join(outDir, "jal-how-it-works.webm")]);
  console.log("wrote", outDir);
} finally {
  chrome.kill();
}
