/**
 * CPU streaming speech for the always-on microphone.
 * The model id and checksum are the streaming Zipformer pack used by
 * Valen-Team/open-skydive (Apache-2.0).
 * See desktop/third_party/open-skydive/LICENSE.
 * Jal downloads it on first use into the Jal config directory and runs the
 * sherpa-onnx websocket server with provider=cpu. Nothing is sent to a
 * hosted speech service.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { spawn } = require("child_process");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");

const MODEL_NAME = "sherpa-onnx-x-asr-160ms-streaming-zipformer-transducer-zh-en-punct-int8-2026-06-05";
const MODEL = {
  name: MODEL_NAME,
  url: "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" + MODEL_NAME + ".tar.bz2",
  sha256: "8a6fca056e1a342546edd78be4d50274e2c01898e7b8ae8fc336f6410319c399",
  bytes: 133898007,
};

const RUNTIMES = {
  win32: {
    file: "sherpa-onnx-v2.0.4-win-x64-shared-MT-Release-no-tts.tar.bz2",
    sha256: "156c0bc9d11c2e487988af145b1884e52b407930e4fbe5f0ff16fb65c7a639a8",
    bytes: 32427158,
    binary: "sherpa-onnx-online-websocket-server.exe",
  },
  linux: {
    file: "sherpa-onnx-v2.0.4-linux-x64-shared-no-tts.tar.bz2",
    sha256: "cfcec5d93bf52bd3d4653fe766a6cf6018ca2986563a4245617b9353c1eb1327",
    bytes: 41877951,
    binary: "sherpa-onnx-online-websocket-server",
  },
};

function runtimeFor(platform) {
  return RUNTIMES[platform] || null;
}

function runtimeUrl(spec) {
  return "https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/" + spec.file;
}

function speechRoot(dir) {
  return path.join(dir, "speech");
}

function parseSherpaMessage(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw || "");
  const trimmed = text.trim();
  if (trimmed === "Done!") return { done: true, text: "", segment: -1, isFinal: true };
  try {
    const data = JSON.parse(trimmed);
    const spoken = data && (data.text || data.result) ? String(data.text || data.result) : "";
    const segment = data && data.segment != null ? Number(data.segment) : -1;
    return { done: false, text: spoken.trim(), segment: segment, isFinal: Boolean(data && data.is_final) };
  } catch (err) {
    return { done: false, text: trimmed, segment: -1, isFinal: false };
  }
}

function joinSpeech(left, right) {
  return [left, right].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

function englishUtterance(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(raw)) return "";
  const latin = raw.replace(/[^A-Za-z]/g, "").length;
  const junk = raw.replace(/[A-Za-z0-9\s'.,?!;:()/"-]/g, "").length;
  if (junk > 0 && junk >= latin) return "";
  if (!latin && raw.length > 1) return "";
  return raw;
}

function noteSherpa(state, raw) {
  const current = state || { segment: -1, live: "", committed: "" };
  const parsed = parseSherpaMessage(raw);
  if (parsed.done) {
    const text = joinSpeech(current.committed, current.live);
    return { text: text, final: true, done: true, state: { segment: -1, live: "", committed: "" } };
  }
  const next = { segment: current.segment, live: current.live, committed: current.committed };
  if (parsed.segment >= 0 && parsed.segment !== next.segment) {
    if (next.live) next.committed = joinSpeech(next.committed, next.live);
    next.segment = parsed.segment;
    next.live = "";
  }
  if (parsed.text) next.live = englishUtterance(parsed.text);
  const text = joinSpeech(next.committed, next.live);
  if (parsed.isFinal) {
    return { text: text, final: true, done: false, state: { segment: next.segment, live: "", committed: text } };
  }
  return { text: text, final: false, done: false, state: next };
}

function consumeSherpa(state) {
  return { segment: state && state.segment != null ? state.segment : -1, live: "", committed: "" };
}

const SPEECH_HOST = "127.0.0.1";

const LOOPBACK_C = [
  "#define _GNU_SOURCE",
  "#include <dlfcn.h>",
  "#include <netinet/in.h>",
  "#include <arpa/inet.h>",
  "#include <string.h>",
  "int bind(int sockfd, const struct sockaddr *addr, socklen_t addrlen) {",
  "  static int (*real_bind)(int, const struct sockaddr *, socklen_t) = 0;",
  "  struct sockaddr_in copy;",
  "  if (!real_bind) real_bind = dlsym(RTLD_NEXT, \"bind\");",
  "  if (addr && addr->sa_family == AF_INET && addrlen >= (socklen_t)sizeof(copy)) {",
  "    memcpy(&copy, addr, sizeof(copy));",
  "    if (copy.sin_addr.s_addr == htonl(INADDR_ANY)) {",
  "      copy.sin_addr.s_addr = htonl(INADDR_LOOPBACK);",
  "      return real_bind(sockfd, (struct sockaddr *)&copy, addrlen);",
  "    }",
  "  }",
  "  return real_bind(sockfd, addr, addrlen);",
  "}",
  "",
].join("\n");

function speechEnv(pack, preload) {
  const env = Object.assign({}, process.env);
  if (pack && pack.lib) {
    env.LD_LIBRARY_PATH = pack.lib + (env.LD_LIBRARY_PATH ? path.delimiter + env.LD_LIBRARY_PATH : "");
    env.PATH = pack.lib + path.delimiter + (env.PATH || "");
  }
  if (preload) env.LD_PRELOAD = preload + (env.LD_PRELOAD ? " " + env.LD_PRELOAD : "");
  return env;
}

function ensureLoopbackPreload(dir, execFileSyncImpl) {
  const root = dir || path.join(require("os").tmpdir(), "jal-speech");
  fs.mkdirSync(root, { recursive: true });
  const source = path.join(root, "jal-loopback.c");
  const library = path.join(root, "jal-loopback.so");
  if (!fs.existsSync(library)) {
    fs.writeFileSync(source, LOOPBACK_C);
    const execFileSync = execFileSyncImpl || require("child_process").execFileSync;
    execFileSync("gcc", ["-shared", "-fPIC", "-o", library, source, "-ldl"], { stdio: "ignore" });
  }
  return library;
}

function serverArgs(files, port) {
  return [
    "--provider=cpu",
    "--num-threads=2",
    "--decoding-method=greedy_search",
    "--enable-endpoint=true",
    "--rule2-min-trailing-silence=0.55",
    "--model-type=zipformer2",
    "--port=" + String(port),
    "--tokens=" + files.tokens,
    "--encoder=" + files.encoder,
    "--decoder=" + files.decoder,
    "--joiner=" + files.joiner,
  ];
}

function pickOnnx(names, component) {
  const matches = names.filter(function (name) {
    return name.startsWith(component) && name.endsWith(".onnx");
  });
  return matches.find(function (name) { return name.indexOf("int8") !== -1; }) || matches[0] || "";
}

function modelFilesIn(dir) {
  if (!dir || !fs.existsSync(dir)) return null;
  const names = fs.readdirSync(dir);
  const encoder = pickOnnx(names, "encoder");
  const decoder = pickOnnx(names, "decoder");
  const joiner = pickOnnx(names, "joiner");
  if (!encoder || !decoder || !joiner || names.indexOf("tokens.txt") === -1) return null;
  return {
    tokens: path.join(dir, "tokens.txt"),
    encoder: path.join(dir, encoder),
    decoder: path.join(dir, decoder),
    joiner: path.join(dir, joiner),
  };
}

function findModelDir(root) {
  const modelRoot = path.join(speechRoot(root), "model");
  const direct = path.join(modelRoot, MODEL_NAME);
  const directFiles = modelFilesIn(direct);
  if (directFiles) return directFiles;
  if (!fs.existsSync(modelRoot)) return null;
  const nested = fs.readdirSync(modelRoot);
  for (let i = 0; i < nested.length; i += 1) {
    const files = modelFilesIn(path.join(modelRoot, nested[i]));
    if (files) return files;
  }
  return null;
}

function findBinary(root, platform) {
  const spec = runtimeFor(platform);
  if (!spec) return "";
  const runtimeRoot = path.join(speechRoot(root), "runtime", platform);
  if (!fs.existsSync(runtimeRoot)) return "";
  const stack = [runtimeRoot];
  while (stack.length) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === spec.binary) return full;
    }
  }
  return "";
}

async function downloadVerified(url, dest, sha256, fetchImpl) {
  const fetchFn = fetchImpl || fetch;
  const response = await fetchFn(url, { redirect: "follow" });
  if (!response || !response.ok || !response.body) {
    const status = response && response.status ? response.status : "no body";
    throw new Error("Speech download failed: " + status);
  }
  const hash = crypto.createHash("sha256");
  const partial = dest + ".partial";
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  await pipeline(
    Readable.fromWeb(response.body),
    async function * (source) {
      for await (const chunk of source) {
        hash.update(chunk);
        yield chunk;
      }
    },
    fs.createWriteStream(partial)
  );
  const got = hash.digest("hex");
  if (got !== sha256) {
    fs.rmSync(partial, { force: true });
    throw new Error("Speech download did not match the pinned checksum");
  }
  fs.renameSync(partial, dest);
}

function extractArchive(archive, dest, execFile) {
  fs.mkdirSync(dest, { recursive: true });
  return new Promise(function (resolve, reject) {
    execFile("tar", ["-xjf", archive, "-C", dest], function (err) {
      if (err) reject(err);
      else resolve();
    });
  });
}

async function prepareSpeechPack(root, platform, options) {
  const opts = options || {};
  const spec = runtimeFor(platform);
  if (!spec) {
    throw new Error("Always-on speech is set up for Windows and Linux. Hold Talk still works on this computer.");
  }
  const execFile = opts.execFile || require("child_process").execFile;
  const fetchImpl = opts.fetchImpl || fetch;
  let files = findModelDir(root);
  if (!files) {
    const archive = path.join(speechRoot(root), MODEL.sha256.slice(0, 12) + ".tar.bz2");
    if (!fs.existsSync(archive)) await downloadVerified(MODEL.url, archive, MODEL.sha256, fetchImpl);
    await extractArchive(archive, path.join(speechRoot(root), "model"), execFile);
    files = findModelDir(root);
  }
  let binary = findBinary(root, platform);
  if (!binary) {
    const archive = path.join(speechRoot(root), spec.sha256.slice(0, 12) + ".tar.bz2");
    if (!fs.existsSync(archive)) await downloadVerified(runtimeUrl(spec), archive, spec.sha256, fetchImpl);
    await extractArchive(archive, path.join(speechRoot(root), "runtime", platform), execFile);
    binary = findBinary(root, platform);
  }
  if (!files || !binary) throw new Error("The local speech pack did not unpack completely.");
  return { files: files, binary: binary, lib: path.resolve(path.dirname(binary), "..", "lib") };
}

function startSherpaServer(pack, port, spawnImpl, opts) {
  const spawnFn = spawnImpl || spawn;
  const options = opts || {};
  let preload = options.preload || "";
  if (!preload && !options.skipPreload && process.platform === "linux") {
    try {
      preload = ensureLoopbackPreload(options.preloadDir || path.dirname(pack.binary));
    } catch (err) {
      preload = "";
    }
  }
  const child = spawnFn(pack.binary, serverArgs(pack.files, port), {
    env: speechEnv(pack, preload),
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return child;
}

module.exports = {
  MODEL: MODEL,
  RUNTIMES: RUNTIMES,
  runtimeFor: runtimeFor,
  runtimeUrl: runtimeUrl,
  englishUtterance: englishUtterance,
  parseSherpaMessage: parseSherpaMessage,
  noteSherpa: noteSherpa,
  consumeSherpa: consumeSherpa,
  SPEECH_HOST: SPEECH_HOST,
  LOOPBACK_C: LOOPBACK_C,
  speechEnv: speechEnv,
  ensureLoopbackPreload: ensureLoopbackPreload,
  serverArgs: serverArgs,
  modelFilesIn: modelFilesIn,
  findModelDir: findModelDir,
  findBinary: findBinary,
  downloadVerified: downloadVerified,
  prepareSpeechPack: prepareSpeechPack,
  startSherpaServer: startSherpaServer,
  speechRoot: speechRoot,
};
