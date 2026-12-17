/**
 * Short spoken phrases from PCM samples, encoded as 16-bit WAV.
 * The same file loads in the bar and in node tests.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof root !== "undefined") root.JalLive = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function rms(samples) {
    if (!samples || !samples.length) return 0;
    let sum = 0;
    for (let i = 0; i < samples.length; i += 1) sum += samples[i] * samples[i];
    return Math.sqrt(sum / samples.length);
  }

  function encodeWav(samples, sampleRate) {
    const rate = sampleRate || 16000;
    const data = samples || [];
    const buffer = new ArrayBuffer(44 + data.length * 2);
    const view = new DataView(buffer);
    function write(offset, text) {
      for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
    }
    write(0, "RIFF");
    view.setUint32(4, 36 + data.length * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, data.length * 2, true);
    let offset = 44;
    for (let i = 0; i < data.length; i += 1) {
      const sample = Math.max(-1, Math.min(1, data[i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
    return new Uint8Array(buffer);
  }

  function createPhraseEar(options) {
    const opts = options || {};
    const rate = opts.sampleRate || 16000;
    const speechRms = opts.speechRms == null ? 0.015 : opts.speechRms;
    const silenceMs = opts.silenceMs || 700;
    const partialMs = opts.partialMs || 1600;
    let samples = [];
    let heard = false;
    let silenceAt = 0;
    let speechAt = 0;
    let lastPartial = 0;

    function reset() {
      samples = [];
      heard = false;
      silenceAt = 0;
      speechAt = 0;
      lastPartial = 0;
    }

    function snapshot() {
      return encodeWav(samples, rate);
    }

    return {
      push: function (chunk, now) {
        const incoming = chunk || [];
        for (let i = 0; i < incoming.length; i += 1) samples.push(incoming[i]);
        const level = rms(incoming);
        const time = now == null ? 0 : now;
        const events = [];
        if (level >= speechRms) {
          if (!heard) speechAt = time;
          heard = true;
          silenceAt = 0;
          if (time - speechAt >= partialMs && time - lastPartial >= partialMs && samples.length > rate / 2) {
            lastPartial = time;
            events.push({ type: "partial", wav: snapshot() });
          }
        } else if (heard) {
          if (!silenceAt) silenceAt = time;
          if (time - silenceAt >= silenceMs && samples.length > rate / 5) {
            events.push({ type: "phrase", wav: snapshot() });
            reset();
          }
        }
        if (samples.length > rate * 20) {
          events.push({ type: "phrase", wav: snapshot() });
          reset();
        }
        return events;
      },
      flush: function () {
        if (samples.length < rate / 10) {
          reset();
          return null;
        }
        const wav = snapshot();
        reset();
        return wav;
      },
    };
  }

  function resampleLinear(samples, fromRate, toRate) {
    if (!samples || !samples.length) return new Float32Array(0);
    if (!fromRate || !toRate || fromRate === toRate) {
      const same = new Float32Array(samples.length);
      same.set(samples);
      return same;
    }
    const outLen = Math.max(1, Math.round(samples.length * toRate / fromRate));
    const out = new Float32Array(outLen);
    const scale = fromRate / toRate;
    for (let i = 0; i < outLen; i += 1) {
      const pos = i * scale;
      const index = Math.floor(pos);
      const mix = pos - index;
      const left = samples[index] || 0;
      const right = samples[Math.min(index + 1, samples.length - 1)] || 0;
      out[i] = left + (right - left) * mix;
    }
    return out;
  }

  function pcmBytes(samples) {
    const copy = samples instanceof Float32Array ? samples : Float32Array.from(samples || []);
    return new Uint8Array(copy.buffer.slice(0));
  }

  return {
    rms: rms,
    encodeWav: encodeWav,
    createPhraseEar: createPhraseEar,
    resampleLinear: resampleLinear,
    pcmBytes: pcmBytes,
  };
});
