/**
 * Loopback WebSocket so jal.shunyabots.com can ask the desktop app to act.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const { WebSocketServer } = require("ws");

const ALLOWED = [
  /^https:\/\/jal\.shunyabots\.com$/,
  /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/,
];

function isAllowedOrigin(origin) {
  if (!origin) return true;
  return ALLOWED.some(function (rule) { return rule.test(origin); });
}

function send(socket, message) {
  if (socket.readyState === 1) socket.send(JSON.stringify(message));
}

function pairingCode(randomInt) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const roll = randomInt || require("crypto").randomInt;
  let code = "";
  for (let i = 0; i < 6; i += 1) code += alphabet[roll(alphabet.length)];
  return code;
}

function startBridge(options) {
  const opts = options || {};
  const wss = new WebSocketServer({
    host: opts.host || "127.0.0.1",
    port: opts.port || 0,
  });
  wss.on("error", function (err) {
    if (typeof opts.onError === "function") opts.onError(err);
  });
  wss.on("connection", function (socket, request) {
    const origin = request.headers.origin || "";
    if (!isAllowedOrigin(origin)) {
      send(socket, { type: "error", error: "origin" });
      socket.close(4003, "origin");
      return;
    }
    let authed = false;
    socket.on("message", async function (buffer) {
      let message;
      try {
        message = JSON.parse(buffer.toString());
      } catch (err) {
        send(socket, { type: "error", error: "bad json" });
        return;
      }
      if (!authed) {
        if (message.type === "hello" && message.code === opts.code) {
          authed = true;
          send(socket, { type: "welcome", dryRun: Boolean(opts.dryRun) });
        } else {
          send(socket, { type: "error", error: "pairing" });
          socket.close(4001, "pairing");
        }
        return;
      }
      try {
        if (message.type === "stop" && opts.onStop) {
          await opts.onStop();
          send(socket, { type: "stopped" });
        } else if (message.type === "confirm" && opts.onConfirm) {
          await opts.onConfirm(message);
          send(socket, { type: "confirm_ack" });
        } else if (message.type === "task" && opts.onTask) {
          const result = await opts.onTask(message);
          send(socket, { type: "result", result: result });
        } else if (message.type === "ping") {
          send(socket, { type: "pong" });
        }
      } catch (err) {
        send(socket, { type: "error", error: err.message || "failed" });
      }
    });
  });
  return wss;
}

function listen(wss) {
  return new Promise(function (resolve, reject) {
    const fail = function (err) {
      wss.removeListener("listening", ok);
      reject(err);
    };
    function ok() {
      wss.removeListener("error", fail);
      resolve(wss.address());
    }
    wss.once("error", fail);
    if (wss.address()) ok();
    else wss.once("listening", ok);
  });
}

module.exports = {
  startBridge: startBridge,
  isAllowedOrigin: isAllowedOrigin,
  pairingCode: pairingCode,
  listen: listen,
};
