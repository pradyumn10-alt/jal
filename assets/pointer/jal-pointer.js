/**
 * Jal water pointer. Option B, Fluid Interactive Specification.
 * Copyright 2026 Shunya Bots
 * SPDX-License-Identifier: Apache-2.0
 *
 * The sharp tip is the click point, with a 0px hotspot offset.
 * The two tip edges meet at 45 degrees. The tail is the viscous drop.
 * Rest pose points the tip up-left, so the body lies on a 45-degree axis.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.JalPointerKit = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const PALETTE = {
    aquaApex: "#00F6FF",
    jalCyan: "#00C2FF",
    deepWater: "#004BFF",
    seaGlass: "#58A6FF",
    midnightCanvas: "#050914",
  };

  const MOTION_MS = 180;
  const MAX_STRETCH = 1.4;
  const RIPPLE_RADIUS = 24;
  const REST_ANGLE = Math.PI / 4;
  const TIP = { left: [-7.4558, 18], right: [7.4558, 18] };

  function easeOut(t) {
    const x = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - x, 3);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function stretchForSpeed(pxPerMs) {
    const t = clamp(pxPerMs / 1.6, 0, 1);
    return 1 + (MAX_STRETCH - 1) * t;
  }

  function stateForSpeed(pxPerMs, flags) {
    const opts = flags || {};
    if (opts.clicking) return "click";
    if (pxPerMs >= 0.7) return "velocity";
    if (pxPerMs >= 0.05) return "move";
    if (opts.hover) return "hover";
    return "idle";
  }

  function angleOfTip(left, right) {
    const a = left || TIP.left;
    const b = right || TIP.right;
    const dot = a[0] * b[0] + a[1] * b[1];
    const mag = Math.hypot(a[0], a[1]) * Math.hypot(b[0], b[1]);
    return (Math.acos(clamp(dot / mag, -1, 1)) * 180) / Math.PI;
  }

  const TIP_ANGLE_DEG = angleOfTip();

  function shortestAngle(from, to) {
    let d = (to - from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return from + d;
  }

  function traceDrop(ctx, wobble) {
    const w = wobble || 0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(TIP.left[0], TIP.left[1]);
    ctx.bezierCurveTo(-20, 32, -16 + w, 48, 0, 56 + w * 0.35);
    ctx.bezierCurveTo(16 - w, 48, 20, 32, TIP.right[0], TIP.right[1]);
    ctx.closePath();
  }

  function fillDrop(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 56);
    gradient.addColorStop(0, "rgba(0, 246, 255, 0.96)");
    gradient.addColorStop(0.42, "rgba(0, 194, 255, 0.84)");
    gradient.addColorStop(1, "rgba(0, 75, 255, 0.62)");
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-3, 24, 7, 12, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(0, 246, 255, 0.35)";
    ctx.beginPath();
    ctx.ellipse(6, 36, 8, 12, 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(231, 246, 255, 0.72)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-6, 26);
    ctx.quadraticCurveTo(2, 34, 8, 28);
    ctx.stroke();
    ctx.strokeStyle = "rgba(0, 246, 255, 0.9)";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-8, 40);
    ctx.quadraticCurveTo(0, 48, 10, 40);
    ctx.stroke();
    ctx.restore();
  }

  function drawDrop(ctx, wobble) {
    traceDrop(ctx, wobble);
    fillDrop(ctx);
  }

  function drawJalCursor(ctx, spec) {
    const o = spec || {};
    const x = o.x || 0;
    const y = o.y || 0;
    const stretch = clamp(o.stretch == null ? 1 : o.stretch, 1, MAX_STRETCH);
    const angle = o.angle == null ? REST_ANGLE : o.angle;
    const wobble = o.wobble || 0;
    const scale = o.scale == null ? 0.62 : o.scale;
    const alpha = o.alpha == null ? 1 : o.alpha;

    if (o.trail) {
      for (let i = 0; i < o.trail.length; i += 1) {
        const drop = o.trail[i];
        drawJalCursor(ctx, {
          x: drop.x,
          y: drop.y,
          angle: drop.angle || angle,
          stretch: 1,
          scale: scale * (0.28 + 0.12 * (i / o.trail.length)),
          alpha: 0.18 + 0.35 * (i / o.trail.length),
          wobble: 0,
        });
      }
    }

    const bulb = 36 * scale * stretch;
    const bx = x + Math.cos(angle) * bulb;
    const by = y + Math.sin(angle) * bulb;
    const glow = ctx.createRadialGradient(bx, by, 2, bx, by, 28 * scale);
    glow.addColorStop(0, "rgba(0, 246, 255, 0.45)");
    glow.addColorStop(1, "rgba(0, 75, 255, 0)");
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(bx, by, 28 * scale, 0, Math.PI * 2);
    ctx.fill();

    if (o.hoverAmount) {
      const rings = [18, 28];
      ctx.lineWidth = 1.4;
      for (let i = 0; i < rings.length; i += 1) {
        ctx.strokeStyle = i === 0 ? "rgba(0, 246, 255, 0.85)" : "rgba(88, 166, 255, 0.7)";
        ctx.globalAlpha = alpha * o.hoverAmount * (0.85 - i * 0.25);
        ctx.beginPath();
        ctx.arc(bx, by, rings[i], 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha;
    }

    if (o.spray) {
      for (let i = 0; i < o.spray.length; i += 1) {
        const s = o.spray[i];
        ctx.fillStyle = "rgba(0, 246, 255, 0.75)";
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.translate(x, y);
    ctx.rotate(angle - Math.PI / 2);
    ctx.scale(scale / Math.sqrt(stretch), scale * stretch);
    drawDrop(ctx, wobble);
    ctx.restore();

    if (o.ripples) {
      for (let i = 0; i < o.ripples.length; i += 1) {
        const ripple = o.ripples[i];
        const t = easeOut((ripple.age || 0) / MOTION_MS);
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.strokeStyle = i % 2 === 0 ? PALETTE.aquaApex : PALETTE.jalCyan;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, y, t * RIPPLE_RADIUS, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (o.label) {
      ctx.save();
      ctx.font = "700 13px Nunito, Segoe UI, sans-serif";
      const pad = 8;
      const text = String(o.label).slice(0, 42);
      const width = ctx.measureText(text).width;
      const lx = bx + 16;
      const ly = by - 10;
      ctx.fillStyle = "rgba(5, 9, 20, 0.78)";
      ctx.strokeStyle = "rgba(0, 246, 255, 0.45)";
      roundRect(ctx, lx, ly, width + pad * 2, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(text, lx + pad, ly + 16);
      ctx.restore();
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function JalPointer(canvas, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.mode = (options && options.mode) || "exact";
    this.scale = (options && options.scale) || 0.62;
    this.pos = { x: 80, y: 80 };
    this.from = { x: 80, y: 80 };
    this.to = { x: 80, y: 80 };
    this.moveStart = 0;
    this.moving = false;
    this.angle = REST_ANGLE;
    this.angleTarget = REST_ANGLE;
    this.stretch = 1;
    this.stretchTarget = 1;
    this.hoverAmount = 0;
    this.hoverTarget = 0;
    this.hidden = false;
    this.ripples = [];
    this.history = [];
    this.label = "";
    this.clickOnArrival = false;
    this.last = 0;
    this.reduced = false;
    if (typeof window !== "undefined" && window.matchMedia) {
      this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
  }

  JalPointer.prototype.start = function () {
    const self = this;
    if (this._loop) return;
    const tick = function (now) {
      self.frame(now);
      self._loop = requestAnimationFrame(tick);
    };
    this._loop = requestAnimationFrame(tick);
  };

  JalPointer.prototype.stop = function () {
    if (this._loop && typeof cancelAnimationFrame === "function") cancelAnimationFrame(this._loop);
    this._loop = 0;
  };

  JalPointer.prototype.exactTo = function (x, y) {
    this.mode = "exact";
    this.to.x = x;
    this.to.y = y;
    this.hidden = false;
  };

  JalPointer.prototype.flyTo = function (x, y, extra) {
    const opts = extra || {};
    this.mode = "fly";
    this.from.x = this.pos.x;
    this.from.y = this.pos.y;
    this.to.x = x;
    this.to.y = y;
    this.moveStart = this.last || (typeof performance !== "undefined" ? performance.now() : 0);
    this.moving = !this.reduced;
    if (this.reduced) {
      this.pos.x = x;
      this.pos.y = y;
    }
    this.label = opts.label || "";
    this.hidden = false;
    if (opts.click) this.clickOnArrival = true;
  };

  JalPointer.prototype.setHover = function (on) {
    this.hoverTarget = on ? 1 : 0;
  };

  JalPointer.prototype.hide = function (on) {
    this.hidden = Boolean(on);
  };

  JalPointer.prototype.click = function () {
    this.ripples.push({ age: 0 }, { age: -60 });
    if (this.ripples.length > 6) this.ripples.splice(0, this.ripples.length - 6);
  };

  JalPointer.prototype.frame = function (now) {
    const dt = this.last ? Math.min(48, now - this.last) : 16;
    this.last = now;
    const canvas = this.canvas;
    const ctx = this.ctx;
    const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
    const width = canvas.clientWidth || canvas.width;
    const height = canvas.clientHeight || canvas.height;
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (this.hidden) return;

    let speed = 0;
    if (this.mode === "fly" && this.moving) {
      const t = easeOut((now - this.moveStart) / MOTION_MS);
      const nextX = this.from.x + (this.to.x - this.from.x) * t;
      const nextY = this.from.y + (this.to.y - this.from.y) * t;
      speed = Math.hypot(nextX - this.pos.x, nextY - this.pos.y) / Math.max(dt, 1);
      this.pos.x = nextX;
      this.pos.y = nextY;
      if (t >= 1) {
        this.moving = false;
        this.pos.x = this.to.x;
        this.pos.y = this.to.y;
        if (this.clickOnArrival) {
          this.click();
          this.clickOnArrival = false;
        }
      }
    } else if (this.mode === "exact") {
      const prevX = this.pos.x;
      const prevY = this.pos.y;
      this.pos.x = this.to.x;
      this.pos.y = this.to.y;
      speed = Math.hypot(this.pos.x - prevX, this.pos.y - prevY) / Math.max(dt, 1);
    }

    if (this.reduced) speed = 0;
    this.history.push({ x: this.pos.x, y: this.pos.y, t: now });
    this.history = this.history.filter(function (p) { return now - p.t < 180; });

    const moving = speed >= 0.05;
    if (moving) {
      this.angleTarget = Math.atan2(this.pos.y - (this.history[0] ? this.history[0].y : this.pos.y), this.pos.x - (this.history[0] ? this.history[0].x : this.pos.x)) + Math.PI;
      if (!Number.isFinite(this.angleTarget)) this.angleTarget = REST_ANGLE;
    } else if (!this.moving) {
      this.angleTarget = REST_ANGLE;
    }
    this.stretchTarget = this.reduced ? 1 : stretchForSpeed(speed);
    const blend = this.reduced ? 1 : 1 - Math.pow(1 - clamp(dt / MOTION_MS, 0, 1), 3);
    this.stretch += (this.stretchTarget - this.stretch) * blend;
    this.angle = shortestAngle(this.angle, this.angleTarget);
    this.angle += (this.angleTarget - this.angle) * blend;
    this.hoverAmount += (this.hoverTarget - this.hoverAmount) * blend;

    for (let i = 0; i < this.ripples.length; i += 1) this.ripples[i].age += dt;
    this.ripples = this.ripples.filter(function (r) { return r.age < MOTION_MS; });

    const state = stateForSpeed(speed, {
      clicking: this.ripples.some(function (r) { return r.age >= 0 && r.age < MOTION_MS; }),
      hover: this.hoverAmount > 0.4,
    });
    const trail = [];
    if (!this.reduced && (state === "move" || state === "velocity")) {
      const step = Math.max(1, Math.floor(this.history.length / 5));
      for (let i = 0; i < this.history.length; i += step) {
        trail.push({ x: this.history[i].x, y: this.history[i].y, angle: this.angle });
      }
    }
    const spray = [];
    if (!this.reduced && state === "velocity") {
      const tail = 48 * this.scale * this.stretch;
      for (let i = 0; i < 4; i += 1) {
        const side = (i - 1.5) * 7;
        const back = tail + 8 + i * 6;
        spray.push({
          x: this.pos.x + Math.cos(this.angle) * back + Math.cos(this.angle + Math.PI / 2) * side,
          y: this.pos.y + Math.sin(this.angle) * back + Math.sin(this.angle + Math.PI / 2) * side,
          r: 1.6 + (i % 2),
        });
      }
    }
    const wobble = this.reduced ? 0 : Math.sin(now / 380) * (state === "idle" || state === "hover" ? 1.1 : 0.35);

    drawJalCursor(ctx, {
      x: this.pos.x,
      y: this.pos.y,
      angle: this.angle,
      stretch: this.stretch,
      wobble: wobble,
      scale: this.scale,
      trail: trail,
      spray: spray,
      hoverAmount: state === "hover" || this.hoverAmount > 0.05 ? this.hoverAmount : 0,
      ripples: this.ripples.filter(function (r) { return r.age >= 0; }),
      label: this.label,
    });
  };

  function attachCursor() {
    if (typeof window === "undefined" || typeof document === "undefined") return null;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fine) return null;
    const canvas = document.createElement("canvas");
    canvas.id = "jal-cursor-layer";
    canvas.setAttribute("aria-hidden", "true");
    document.body.appendChild(canvas);
    document.documentElement.classList.add("jal-cursor");
    const pointer = new JalPointer(canvas, { mode: "exact" });
    const place = function (event) {
      pointer.exactTo(event.clientX, event.clientY);
      const target = event.target && event.target.closest
        ? event.target.closest("a, button, summary, [role='button'], label")
        : null;
      const field = event.target && event.target.closest
        ? event.target.closest("input, textarea, select")
        : null;
      pointer.setHover(Boolean(target));
      pointer.hide(Boolean(field));
    };
    window.addEventListener("pointermove", place, { passive: true });
    window.addEventListener("pointerdown", function () { pointer.click(); }, { passive: true });
    document.addEventListener("mouseleave", function () { pointer.hide(true); });
    document.addEventListener("mouseenter", function () { pointer.hide(false); });
    pointer.start();
    return pointer;
  }

  return {
    PALETTE: PALETTE,
    MOTION_MS: MOTION_MS,
    MAX_STRETCH: MAX_STRETCH,
    RIPPLE_RADIUS: RIPPLE_RADIUS,
    REST_ANGLE: REST_ANGLE,
    TIP: TIP,
    TIP_ANGLE_DEG: TIP_ANGLE_DEG,
    easeOut: easeOut,
    stretchForSpeed: stretchForSpeed,
    stateForSpeed: stateForSpeed,
    angleOfTip: angleOfTip,
    drawJalCursor: drawJalCursor,
    JalPointer: JalPointer,
    attachCursor: attachCursor,
  };
});
