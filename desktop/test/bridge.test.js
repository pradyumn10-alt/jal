const test = require("node:test");
const assert = require("node:assert/strict");
const { WebSocket } = require("ws");
const { startBridge, listen, isAllowedOrigin, pairingCode } = require("../src/bridge");

function open(url, origin) {
  return new WebSocket(url, { headers: origin ? { origin: origin } : {} });
}

function once(socket, event) {
  return new Promise(function (resolve, reject) {
    socket.once(event, resolve);
    socket.once("error", reject);
  });
}

function message(socket) {
  return new Promise(function (resolve) {
    socket.once("message", function (buf) { resolve(JSON.parse(buf.toString())); });
  });
}

test("origin allow-list is the site and loopback only", () => {
  assert.equal(isAllowedOrigin("https://jal.shunyabots.com"), true);
  assert.equal(isAllowedOrigin("http://127.0.0.1:47321"), true);
  assert.equal(isAllowedOrigin("https://evil.example"), false);
  assert.match(pairingCode(() => 0), /^[A-Z2-9]{6}$/);
});

test("pairing code gates a dry-run task", async () => {
  const server = startBridge({
    port: 0,
    code: "ABC123",
    onTask: async function (msg) {
      assert.equal(msg.goal, "point 500 400");
      return { status: "dry_run", say: "Pointing" };
    },
  });
  const address = await listen(server);
  const url = "ws://127.0.0.1:" + address.port;
  try {
    const bad = open(url);
    await once(bad, "open");
    const denied = message(bad);
    bad.send(JSON.stringify({ type: "hello", code: "NOPE00" }));
    assert.equal((await denied).error, "pairing");

    const good = open(url, "https://jal.shunyabots.com");
    await once(good, "open");
    const welcome = message(good);
    good.send(JSON.stringify({ type: "hello", code: "ABC123" }));
    assert.equal((await welcome).type, "welcome");
    const result = message(good);
    good.send(JSON.stringify({ type: "task", goal: "point 500 400" }));
    const body = await result;
    assert.equal(body.result.status, "dry_run");
    good.close();
  } finally {
    await new Promise(function (resolve) { server.close(resolve); });
  }
});
