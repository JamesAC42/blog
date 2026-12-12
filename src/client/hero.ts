import { Bag } from "./dom";

/*
 * Hero: the name drawn as a dot matrix on a canvas. Dots spring back to their
 * place after the pointer pushes them; a click sends a shock ring; a scan line
 * passes every few seconds; the background field dissolves away from the letters.
 */
export function initHero(bag: Bag): void {
  const root = document.querySelector<HTMLElement>(".hx-hero");
  const cv = root?.querySelector<HTMLCanvasElement>(".hx-canvas");
  const ctx = cv?.getContext("2d");
  if (!root || !cv || !ctx) return;
  const canvas = cv,
    c2d = ctx,
    host = root;
  const NAME = (canvas.dataset.name || "").trim().toUpperCase();
  if (!NAME) return;
  const de = document.documentElement;
  const mqRM = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mqDark = window.matchMedia("(prefers-color-scheme: dark)");
  let reduced = mqRM.matches;

  /* ---------- deterministic noise ---------- */
  const PERM = new Uint8Array(512);
  {
    let s = 1337;
    const p: number[] = [];
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      s = (s * 16807) % 2147483647;
      const j = s % (i + 1);
      const t = p[i];
      p[i] = p[j];
      p[j] = t;
    }
    for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  }
  const hash2 = (x: number, y: number) => PERM[(PERM[x & 255] + y) & 255] / 255;
  const fade = (t: number) => t * t * (3 - 2 * t);
  function noise(x: number, y: number) {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      xf = x - xi,
      yf = y - yi;
    const a = hash2(xi, yi),
      b = hash2(xi + 1, yi),
      c = hash2(xi, yi + 1),
      d = hash2(xi + 1, yi + 1);
    const u = fade(xf),
      v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  const fbm = (x: number, y: number) => noise(x, y) * 0.65 + noise(x * 2.1 + 17.3, y * 2.1 + 5.1) * 0.35;
  let rs = 99991;
  const rnd = () => {
    rs = (rs * 16807) % 2147483647;
    return rs / 2147483647;
  };

  /* ---------- colors ---------- */
  const COL = { ink: "#888", muted: "#888", accent: "#0b8a80", accent2: "#e0558f" };
  function readColors() {
    const cs = getComputedStyle(de);
    const g = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
    COL.ink = g("--ink", COL.ink);
    COL.muted = g("--muted", COL.muted);
    COL.accent = g("--accent", COL.accent);
    COL.accent2 = g("--accent-2", COL.accent2);
  }

  /* ---------- state ---------- */
  let W = 0,
    H = 0,
    dpr = 1,
    pitch = 7,
    n = 0,
    nb = 0;
  let hx = new Float32Array(0),
    hy = hx,
    px = hx,
    py = hx,
    vx = hx,
    vy = hx,
    nr = hx,
    rad = hx;
  let cl = new Uint8Array(0);
  let bx = hx,
    by = hx,
    bs = hx;
  let built = false;
  const t0 = performance.now();
  let last = 0,
    raf = 0,
    visible = !document.hidden,
    onScreen = true;
  let settled = false,
    frameSkip = 0,
    introUntil = 0;
  const ptr = { on: false, x: -9999, y: -9999, vx: 0, vy: 0, lx: 0, ly: 0, lt: 0 };
  const shock = { on: false, x: 0, y: 0, t: 0, max: 260 };
  const SCAN_PERIOD = 7000,
    SCAN_DUR = 1700;

  const fontFamily = () => getComputedStyle(de).getPropertyValue("--display").trim() || "ui-sans-serif, system-ui, sans-serif";

  function layout() {
    const w = Math.max(280, Math.floor(host.clientWidth || canvas.clientWidth || 320));
    const wide = w >= 700;
    W = w;
    H = Math.round(w * (wide ? 0.26 : 0.6));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.height = H + "px";
    canvas.style.aspectRatio = "auto";
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    return wide;
  }

  function build(intro: boolean) {
    const wide = layout();
    const words = NAME.split(/\s+/).filter(Boolean);
    const lines = wide || words.length < 2 ? [words.join(" ")] : words;
    const fam = fontFamily();
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const o = off.getContext("2d", { willReadFrequently: true });
    if (!o) return;
    const weight = 800,
      track = -0.045,
      margin = Math.round(W * (wide ? 0.012 : 0.04));
    const setFont = (s: number) => (o.font = weight + " " + s + "px " + fam);
    function lineWidth(str: string, s: number) {
      setFont(s);
      let tw = 0;
      for (let i = 0; i < str.length; i++) tw += o!.measureText(str[i]).width + (i < str.length - 1 ? track * s : 0);
      return tw;
    }
    setFont(100);
    const m = o.measureText(words.join(""));
    const cap = (m.actualBoundingBoxAscent || 72) / 100;
    let maxW = 0;
    for (const l of lines) maxW = Math.max(maxW, lineWidth(l, 100) / 100);
    const gap = 0.24;
    const sW = (W - 2 * margin) / maxW;
    const sH = (H - 2 * margin) / (cap * (lines.length + gap * (lines.length - 1)));
    const s = Math.floor(Math.min(sW, sH));
    const blockH = s * cap * (lines.length + gap * (lines.length - 1));
    const top = (H - blockH) / 2;
    o.fillStyle = "#000";
    o.textBaseline = "alphabetic";
    lines.forEach((str, k) => {
      const lw = lineWidth(str, s);
      let x = (W - lw) / 2;
      const base = top + s * cap * (1 + k * (1 + gap));
      setFont(s);
      for (let c = 0; c < str.length; c++) {
        o.fillText(str[c], x, base);
        x += o.measureText(str[c]).width + track * s;
      }
    });
    const img = o.getImageData(0, 0, W, H).data;

    /* choose pitch: nominal 7 / 5, tightened slightly if count would be too low */
    const target = wide ? 1800 : 0;
    const candidates = wide ? [7, 6.5, 6, 5.5, 5] : [5];
    let cols = 0,
      rows = 0,
      ox = 0,
      oy = 0,
      mask = new Uint8Array(0),
      count = 0;
    for (const cand of candidates) {
      pitch = cand;
      cols = Math.floor(W / pitch);
      rows = Math.floor(H / pitch);
      ox = (W - (cols - 1) * pitch) / 2;
      oy = (H - (rows - 1) * pitch) / 2;
      mask = new Uint8Array(cols * rows);
      count = 0;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const sx = Math.round(ox + i * pitch),
            sy = Math.round(oy + j * pitch);
          if (img[(sy * W + sx) * 4 + 3] > 110) {
            mask[j * cols + i] = 1;
            count++;
          }
        }
      if (count >= target) break;
    }
    n = count;
    hx = new Float32Array(n);
    hy = new Float32Array(n);
    px = new Float32Array(n);
    py = new Float32Array(n);
    vx = new Float32Array(n);
    vy = new Float32Array(n);
    nr = new Float32Array(n);
    cl = new Uint8Array(n);
    rad = new Float32Array(n);
    const acc = new Float32Array(n);
    let q = 0;
    for (let idx = 0; idx < cols * rows; idx++)
      if (mask[idx]) {
        const gi = idx % cols,
          gj = (idx / cols) | 0;
        hx[q] = ox + gi * pitch;
        hy[q] = oy + gj * pitch;
        acc[q] = fbm(hx[q] / 46 + 40.7, hy[q] / 46 + 11.2);
        q++;
      }
    /* accent: top ~7% of a clustered noise field */
    const sorted = Array.from(acc).sort((a, b) => b - a);
    const thr = sorted[Math.max(0, Math.floor(n * 0.07) - 1)] || 2;
    for (q = 0; q < n; q++) nr[q] = acc[q] >= thr ? 1 : 0;

    /* background field: grid distance to the lettering, dissolving outward */
    const dist = new Int16Array(cols * rows),
      queue = new Int32Array(cols * rows);
    let qh = 0,
      qt = 0;
    for (let idx = 0; idx < cols * rows; idx++) {
      if (mask[idx]) {
        dist[idx] = 0;
        queue[qt++] = idx;
      } else dist[idx] = -1;
    }
    while (qh < qt) {
      const curI = queue[qh++],
        ci = curI % cols,
        cj = (curI / cols) | 0,
        d = dist[curI] + 1;
      if (ci > 0 && dist[curI - 1] < 0) {
        dist[curI - 1] = d;
        queue[qt++] = curI - 1;
      }
      if (ci < cols - 1 && dist[curI + 1] < 0) {
        dist[curI + 1] = d;
        queue[qt++] = curI + 1;
      }
      if (cj > 0 && dist[curI - cols] < 0) {
        dist[curI - cols] = d;
        queue[qt++] = curI - cols;
      }
      if (cj < rows - 1 && dist[curI + cols] < 0) {
        dist[curI + cols] = d;
        queue[qt++] = curI + cols;
      }
    }
    const tmpX: number[] = [],
      tmpY: number[] = [],
      tmpS: number[] = [];
    const reach = wide ? 14 : 10;
    for (let idx = 0; idx < cols * rows; idx++) {
      const dd = dist[idx];
      if (dd < 2) continue;
      const bi = idx % cols,
        bj = (idx / cols) | 0;
      const x0 = ox + bi * pitch,
        y0 = oy + bj * pitch;
      const ex = Math.min(x0, W - x0) / (W * 0.12),
        ey = Math.min(y0, H - y0) / (H * 0.22);
      const edge = Math.min(1, ex) * Math.min(1, ey);
      const near = Math.exp(-(dd - 2) / reach);
      const pr = (0.06 + 0.62 * near) * edge * (0.55 + 0.9 * fbm(x0 / 60 + 3.3, y0 / 60 + 8.8));
      const h = hash2(bi * 7 + 3, bj * 13 + (bi >> 8));
      if (h < pr) {
        tmpX.push(x0);
        tmpY.push(y0);
        tmpS.push(0.55 + 0.45 * hash2(bj + 91, bi + 37));
      }
    }
    nb = tmpX.length;
    bx = new Float32Array(tmpX);
    by = new Float32Array(tmpY);
    bs = new Float32Array(tmpS);

    /* intro displacement */
    for (q = 0; q < n; q++) {
      if (intro && !reduced) {
        const an = rnd() * 6.2832,
          mg = 6 + rnd() * 24;
        px[q] = hx[q] + Math.cos(an) * mg;
        py[q] = hy[q] + Math.sin(an) * mg;
      } else {
        px[q] = hx[q];
        py[q] = hy[q];
      }
      vx[q] = 0;
      vy[q] = 0;
    }
    shock.max = wide ? 300 : 170;
    if (intro && !reduced) introUntil = performance.now() + 1100;
    settled = false;
    built = true;
    host.setAttribute("data-hx-particles", n + "/" + nb);
  }

  /* ---------- simulation + render ---------- */
  const OMEGA = 8,
    ZETA = 0.92,
    KS = OMEGA * OMEGA,
    KD = 2 * ZETA * OMEGA;
  const PR = 90,
    PR2 = PR * PR;

  function step(now: number, dt: number) {
    let ax, ay, dx, dy, d2, d, f;
    const pOn = ptr.on,
      pX = ptr.x,
      pY = ptr.y,
      pvx = ptr.vx,
      pvy = ptr.vy;
    let sOn = shock.on;
    const sx = shock.x,
      sy = shock.y,
      sband = 22;
    let sr = 0,
      sk = 0;
    if (sOn) {
      const st = (now - shock.t) / 520;
      if (st >= 1) {
        shock.on = false;
        sOn = false;
      } else {
        sr = shock.max * (1 - Math.pow(1 - st, 2));
        sk = 2600 * (1 - st);
      }
    }
    let energy = 0;
    for (let i = 0; i < n; i++) {
      ax = (hx[i] - px[i]) * KS - vx[i] * KD;
      ay = (hy[i] - py[i]) * KS - vy[i] * KD;
      if (pOn) {
        dx = px[i] - pX;
        dy = py[i] - pY;
        if (dx < PR && dx > -PR && dy < PR && dy > -PR) {
          d2 = dx * dx + dy * dy;
          if (d2 < PR2) {
            d = Math.sqrt(d2) + 0.001;
            f = 1 - d / PR;
            f = f * f;
            ax += (dx / d) * 2600 * f + pvx * 9 * f;
            ay += (dy / d) * 2600 * f + pvy * 9 * f;
          }
        }
      }
      if (sOn) {
        dx = hx[i] - sx;
        dy = hy[i] - sy;
        d = Math.sqrt(dx * dx + dy * dy) + 0.001;
        f = d - sr;
        if (f < sband && f > -sband) {
          f = 1 - (f < 0 ? -f : f) / sband;
          ax += (dx / d) * sk * f * 4;
          ay += (dy / d) * sk * f * 4;
        }
      }
      vx[i] += ax * dt;
      vy[i] += ay * dt;
      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      energy +=
        (vx[i] < 0 ? -vx[i] : vx[i]) +
        (vy[i] < 0 ? -vy[i] : vy[i]) +
        ((px[i] - hx[i]) * (px[i] - hx[i]) + (py[i] - hy[i]) * (py[i] - hy[i])) * 20;
    }
    ptr.vx *= 0.86;
    ptr.vy *= 0.86;
    return energy / (n || 1);
  }

  function draw(now: number) {
    const tt = (now - t0) / 1000;
    let r, x, y;
    const drift = tt * 0.045,
      minR = pitch * 0.23,
      spanR = pitch * 0.25;
    const sp = (now - t0 + 2200) % SCAN_PERIOD,
      scanOn = !reduced && sp < SCAN_DUR;
    const bw = W * 0.06,
      sxp = scanOn ? -bw * 2 + (W + bw * 4) * (sp / SCAN_DUR) : -1e6,
      inv = 1 / bw;
    const sOn = shock.on && !reduced,
      sx = shock.x,
      sy = shock.y;
    let sr = 0;
    if (sOn) {
      const st = (now - shock.t) / 520;
      sr = shock.max * (1 - Math.pow(1 - Math.min(1, st), 2));
    }
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2d.clearRect(0, 0, W, H);

    /* background field */
    const pOn = ptr.on && !reduced,
      pX = ptr.x,
      pY = ptr.y,
      br = pitch * 0.16;
    let dx, dy, d2, g;
    c2d.fillStyle = COL.muted;
    c2d.globalAlpha = 0.34;
    c2d.beginPath();
    for (let i = 0; i < nb; i++) {
      x = bx[i];
      y = by[i];
      r = br * bs[i];
      if (pOn) {
        dx = x - pX;
        dy = y - pY;
        if (dx < 120 && dx > -120 && dy < 120 && dy > -120) {
          d2 = dx * dx + dy * dy;
          if (d2 < 14400) r *= 1 + 1.1 * (1 - d2 / 14400);
        }
      }
      if (scanOn) {
        g = (x - sxp) * inv;
        if (g < 2 && g > -2) r *= 1 + 0.6 * Math.exp(-g * g);
      }
      c2d.moveTo(x + r, y);
      c2d.arc(x, y, r, 0, 6.2832);
    }
    c2d.fill();
    c2d.globalAlpha = 1;

    /* letter dots: radius + class */
    for (let i = 0; i < n; i++) {
      let nv = (fbm(hx[i] / 34 + drift, hy[i] / 34 - drift * 0.6) - 0.22) * 1.9;
      nv = nv < 0 ? 0 : nv > 1 ? 1 : nv;
      r = minR + spanR * nv * nv * (3 - 2 * nv);
      let c = nr[i];
      if (scanOn) {
        g = (hx[i] - sxp) * inv;
        if (g < 2.5 && g > -2.5) {
          g = Math.exp(-g * g);
          r *= 1 + 0.38 * g;
          if (g > 0.55) c = 1;
        }
      }
      if (sOn) {
        dx = hx[i] - sx;
        dy = hy[i] - sy;
        g = Math.sqrt(dx * dx + dy * dy) - sr;
        if (g < 7 && g > -7) {
          c = 2;
          r *= 1.25;
        }
      }
      rad[i] = r;
      cl[i] = c;
    }
    for (let pass = 0; pass < 3; pass++) {
      c2d.fillStyle = pass === 0 ? COL.ink : pass === 1 ? COL.accent : COL.accent2;
      c2d.beginPath();
      for (let i = 0; i < n; i++)
        if (cl[i] === pass) {
          r = rad[i];
          x = px[i];
          y = py[i];
          c2d.moveTo(x + r, y);
          c2d.arc(x, y, r, 0, 6.2832);
        }
      c2d.fill();
    }
    return scanOn;
  }

  function frame(now: number) {
    raf = 0;
    if (!built || !visible || !onScreen) return;
    const dt = Math.min(0.033, Math.max(0.001, (now - (last || now)) / 1000));
    last = now;
    const active = ptr.on || shock.on || now < introUntil || !settled;
    if (active) {
      const sub = dt > 0.02 ? 2 : 1;
      let e = 0;
      for (let s = 0; s < sub; s++) e = step(now, dt / sub);
      settled = !ptr.on && !shock.on && now >= introUntil && e < 0.4;
      if (settled)
        for (let i = 0; i < n; i++) {
          px[i] = hx[i];
          py[i] = hy[i];
          vx[i] = 0;
          vy[i] = 0;
        }
      draw(now);
    } else {
      /* idle: breathing only; full rate during the scan, ~15fps otherwise */
      const sp = (now - t0 + 2200) % SCAN_PERIOD;
      if (sp < SCAN_DUR + 100 || ++frameSkip >= 4) {
        frameSkip = 0;
        draw(now);
      }
    }
    raf = bag.raf(frame);
  }
  function kick() {
    if (!reduced && !raf && built && visible && onScreen) {
      last = 0;
      raf = bag.raf(frame);
    }
  }
  function wake() {
    settled = false;
    kick();
  }

  /* ---------- input ---------- */
  function local(e: PointerEvent) {
    const b = canvas.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function onMove(e: PointerEvent) {
    const p = local(e),
      now = performance.now();
    if (ptr.on && ptr.lt) {
      const dt = Math.max(8, now - ptr.lt) / 16.67;
      ptr.vx = ptr.vx * 0.5 + ((p[0] - ptr.lx) / dt) * 0.5;
      ptr.vy = ptr.vy * 0.5 + ((p[1] - ptr.ly) / dt) * 0.5;
    }
    ptr.x = p[0];
    ptr.y = p[1];
    ptr.lx = p[0];
    ptr.ly = p[1];
    ptr.lt = now;
    ptr.on = true;
    wake();
  }
  function onLeave() {
    ptr.on = false;
    ptr.lt = 0;
    ptr.vx = ptr.vy = 0;
    wake();
  }
  function onDown(e: PointerEvent) {
    const p = local(e);
    shock.on = true;
    shock.x = p[0];
    shock.y = p[1];
    shock.t = performance.now();
    if (e.pointerType !== "mouse") {
      ptr.x = p[0];
      ptr.y = p[1];
      ptr.on = true;
      ptr.lt = 0;
    }
    wake();
  }
  function onUp(e: PointerEvent) {
    if (e.pointerType !== "mouse") onLeave();
  }

  /* ---------- lifecycle ---------- */
  let lastW = 0,
    rT = 0;
  function rebuild(intro: boolean) {
    build(intro);
    if (reduced) draw(t0 + 4000);
    else {
      draw(performance.now());
      wake();
    }
  }
  function onResize() {
    bag.clearTimeout(rT);
    rT = bag.timeout(() => {
      const w = host.clientWidth;
      if (Math.abs(w - lastW) > 0 || Math.min(2, window.devicePixelRatio || 1) !== dpr) {
        lastW = w;
        rebuild(false);
      }
    }, 160);
  }
  function retheme() {
    readColors();
    if (!built) return;
    if (reduced || !raf) draw(reduced ? t0 + 4000 : performance.now());
  }

  function start() {
    readColors();
    lastW = host.clientWidth;
    rebuild(true);
    if ("ResizeObserver" in window) bag.observe(new ResizeObserver(onResize)).observe(host);
    else bag.on(window, "resize", onResize);
    bag.observe(new MutationObserver(retheme)).observe(de, { attributes: true, attributeFilter: ["data-theme"] });
    bag.mq(mqDark, retheme);
    bag.mq(mqRM, () => {
      reduced = mqRM.matches;
      if (reduced) {
        ptr.on = false;
        shock.on = false;
        rebuild(false);
      } else wake();
    });
    if ("IntersectionObserver" in window)
      bag
        .observe(
          new IntersectionObserver((en) => {
            onScreen = en[en.length - 1].isIntersecting;
            if (onScreen) kick();
          }),
        )
        .observe(canvas);
    bag.on(document, "visibilitychange", () => {
      visible = !document.hidden;
      if (visible) kick();
    });
    bag.on(canvas, "pointermove", (e: PointerEvent) => !reduced && onMove(e), { passive: true });
    bag.on(canvas, "pointerdown", (e: PointerEvent) => !reduced && onDown(e), { passive: true });
    bag.on(canvas, "pointerup", (e: PointerEvent) => !reduced && onUp(e), { passive: true });
    bag.on(canvas, "pointercancel", onLeave, { passive: true });
    bag.on(canvas, "pointerleave", onLeave, { passive: true });
  }

  /* reserve the right height immediately so nothing shifts while fonts load */
  layout();
  let started = false;
  const go = () => {
    if (started || bag.disposed) return;
    started = true;
    start();
  };
  if (document.fonts && document.fonts.load) {
    const fam = fontFamily();
    Promise.race([
      Promise.all([document.fonts.load("800 100px " + fam, NAME.replace(/\s+/g, "")), document.fonts.ready]),
      new Promise((r) => bag.timeout(() => r(null), 1500)),
    ]).then(go, go);
  } else go();
}
