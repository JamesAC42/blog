/*
 * 02 activity: the commit heatmap, its LED readout and the "replay the year"
 * animation. Ported from the mockup (index.html 6051-6401); timings, sizes and
 * shapes are unchanged. The grid depends on the width, so it is drawn here.
 */
import type { ActivityData } from "@/lib/integrations/github-data";

const NS = "http://www.w3.org/2000/svg";
const DAY = 864e5;
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const PLAY = "▶ replay the year";
const STOP = "■ stop";

/* LED readout: 4 digits of 5x7 dots */
const FONT: Record<string, string[]> = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};

type Mark = SVGElement & { _x?: number; _y?: number };
type Geo = { p: number; n: number; w0: number; s: number; W: number; H: number };

function q<T extends Element>(root: ParentNode, sel: string, type: { new (): T }): T {
  const el = root.querySelector(sel);
  if (!(el instanceof type)) throw new Error(`activity: missing ${sel}`);
  return el;
}
function f1(v: number): number {
  return Math.round(v * 100) / 100;
}
function el<K extends keyof SVGElementTagNameMap>(tag: K, at: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const k in at) e.setAttribute(k, String(at[k]));
  if (parent) parent.appendChild(e);
  return e;
}
function setAttrs(e: Element, at: Record<string, string | number>): void {
  for (const k in at) e.setAttribute(k, String(at[k]));
}

export function init(root: HTMLElement, data: ActivityData): () => void {
  const C = data.counts;
  const START = Date.parse(data.start + "T00:00:00Z");
  const ND = C.length;
  const WEEKS = Math.ceil(ND / 7);
  const cum: number[] = [];
  let acc = 0;
  for (let i = 0; i < ND; i++) { acc += C[i]; cum[i] = acc; }
  const total = data.total, active = data.active, streak = data.streak;
  const dateOf = (i: number) => new Date(START + i * DAY);
  const iso = (i: number) => dateOf(i).toISOString().slice(0, 10);
  const level = (n: number) => (n <= 0 ? 0 : n < 4 ? 1 : n < 10 ? 2 : n < 25 ? 3 : 4);
  const leadName = (i: number) => (data.lead[i] >= 0 ? (data.repos[data.lead[i]] ?? "") : "");

  const fig = q(root, ".gx-fig", HTMLElement);
  const svg = q(root, ".gx-svg", SVGSVGElement);
  const led = q(root, ".gx-led", SVGSVGElement);
  const l1 = q(root, ".gx-l1", HTMLElement);
  const l2 = q(root, ".gx-l2", HTMLElement);
  const btn = q(root, ".gx-replay", HTMLButtonElement);
  const span = root.querySelector<HTMLElement>(".gx-span");
  const spanLead = span?.dataset.lead === "1";
  const DEF1 = "commits in 12 months", DEF2 = active + " active days · longest streak " + streak;
  const mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const motionOK = () => !(mq && mq.matches);
  const timers = new Set<number>();
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };

  /* ---------- LED ---------- */
  const LP = 5, LCOLS = 23, ldots: SVGCircleElement[][] = [];
  led.textContent = "";
  led.setAttribute("viewBox", "0 0 " + LCOLS * LP + " " + 7 * LP);
  led.setAttribute("width", String(LCOLS * LP));
  led.setAttribute("height", String(7 * LP));
  for (let c = 0; c < LCOLS; c++) {
    ldots[c] = [];
    if (c % 6 === 5) continue;
    for (let r = 0; r < 7; r++) ldots[c][r] = el("circle", { cx: LP / 2 + c * LP, cy: LP / 2 + r * LP, r: 1.6 }, led);
  }
  const lit = (str: string, c: number, r: number) => {
    if (c % 6 === 5) return false;
    const ch = str.charAt(Math.floor(c / 6));
    return ch !== " " && FONT[ch][r].charAt(c % 6) === "1";
  };
  const paintCol = (str: string, c: number, hd?: boolean) => {
    if (c % 6 === 5) return;
    for (let r = 0; r < 7; r++) ldots[c][r].setAttribute("class", hd ? "gx-hd" : lit(str, c, r) ? "gx-on" : "");
  };
  let shown: string | null = null;
  let ltimers: number[] = [];
  function setLED(n: number, instant?: boolean) {
    let s = String(Math.min(9999, Math.max(0, n)));
    if (s.length < 2) s = "0" + s;
    while (s.length < 4) s = " " + s;
    if (s === shown) return;
    ltimers.forEach((t) => { clearTimeout(t); timers.delete(t); });
    ltimers = [];
    const prev = shown;
    shown = s;
    if (prev === null || instant || !motionOK()) { for (let c = 0; c < LCOLS; c++) paintCol(s, c); return; }
    for (let k = 0; k <= LCOLS; k++) {
      ltimers.push(later(() => {
        if (k < LCOLS) paintCol(s, k, true);
        if (k > 0) paintCol(s, k - 1);
      }, k * 11));
    }
  }
  function setLines(a: string, b: string) {
    if (l1.textContent !== a) l1.textContent = a;
    if (l2.textContent !== b) l2.textContent = b;
  }
  function showDefault() { setLED(total); setLines(DEF1, DEF2); }

  /* ---------- geometry ---------- */
  /* the grid closes the frame: on two-column layouts the weeks start on the column line
     (the label gutter) and the last week ends on the frame's right edge; on phones the
     axis gutter takes up the remainder so the last column still lands on the edge */
  let AX = 18;
  let G: Geo = { p: 16, n: WEEKS, w0: 0, s: 1, W: 866, H: 132 };
  const twoCol = window.matchMedia ? window.matchMedia("(min-width: 820px)") : null;
  function layout() {
    const w = Math.max(280, Math.floor(root.clientWidth || 280));
    const gut = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--gutter")) || 160;
    let p: number, n = WEEKS;
    if (twoCol && twoCol.matches && (w - gut) / WEEKS >= 9) { AX = gut; p = (w - AX) / WEEKS; }
    else {
      const avail = w - 18;
      p = Math.floor(avail / WEEKS);
      if (p >= 9) p = Math.min(16, p);
      else { p = avail >= 12 * 24 ? 12 : avail >= 11 * 22 ? 11 : 10; n = Math.min(WEEKS, Math.floor(avail / p)); }
      AX = w - n * p;
    }
    G = { p, n, w0: WEEKS - n, s: p / 16, W: w, H: Math.ceil(7 * p + 20) };
  }
  const idx = (w: number, d: number) => w * 7 + d;
  const inView = (w: number, d: number) => w >= G.w0 && w < WEEKS && d >= 0 && d < 7 && idx(w, d) < ND;
  const cx = (w: number) => AX + (w - G.w0) * G.p + G.p / 2;
  const cy = (d: number) => d * G.p + G.p / 2;

  /* fused full cells: each cell = 4 quadrants (square where a 4-neighbour continues the
     shape, rounded otherwise) + concave fillets in the empty corner of an L. One path. */
  function pieces(isFull: (w: number, d: number) => boolean): { w: number; d: number; s: string }[] {
    const p = G.p, h = p / 2, r = 6 * G.s, f = 5.5 * G.s, e = 0.35, out: { w: number; d: number; s: string }[] = [];
    const pt = (v: [number, number]) => f1(v[0]) + " " + f1(v[1]);
    for (let w = G.w0; w < WEEKS; w++) for (let d = 0; d < 7; d++) {
      if (!isFull(w, d)) continue;
      const X = cx(w), Y = cy(d);
      let s = "";
      for (let qd = 0; qd < 4; qd++) {
        const sx = qd & 1 ? 1 : -1, sy = qd & 2 ? 1 : -1;
        const Kx = X + sx * h, Ky = Y + sy * h;
        const H = isFull(w + sx, d), V = isFull(w, d + sy);
        const ox = X - sx * e, oy = Y - sy * e, fw = sx * sy > 0;
        /* every subpath is emitted clockwise so overlaps never cancel under nonzero */
        if (H || V) {
          const kx = Kx + (H ? sx * e : 0), ky = Ky + (V ? sy * e : 0);
          s += fw ? "M" + f1(ox) + " " + f1(oy) + "H" + f1(kx) + "V" + f1(ky) + "H" + f1(ox) + "Z"
                  : "M" + f1(ox) + " " + f1(oy) + "V" + f1(ky) + "H" + f1(kx) + "V" + f1(oy) + "Z";
          if (H && V && !isFull(w + sx, d + sy)) {
            const A1: [number, number] = [Kx - sx * e, Ky - sy * e], A2: [number, number] = [Kx + sx * f, Ky - sy * e], A3: [number, number] = [Kx + sx * f, Ky],
              A4: [number, number] = [Kx, Ky + sy * f], A5: [number, number] = [Kx - sx * e, Ky + sy * f], ar = "A" + f1(f) + " " + f1(f) + " 0 0 0 ";
            s += fw ? "M" + pt(A1) + "L" + pt(A2) + "L" + pt(A3) + ar + pt(A4) + "L" + pt(A5) + "Z"
                    : "M" + pt(A1) + "L" + pt(A5) + "L" + pt(A4) + ar + pt(A3) + "L" + pt(A2) + "Z";
          }
        } else {
          const R1 = f1(Kx) + " " + f1(Ky - sy * r), R2 = f1(Kx - sx * r) + " " + f1(Ky), ra = "A" + f1(r) + " " + f1(r) + " 0 0 1 ";
          s += fw ? "M" + f1(ox) + " " + f1(oy) + "H" + f1(Kx) + "V" + f1(Ky - sy * r) + ra + R2 + "H" + f1(ox) + "Z"
                  : "M" + f1(ox) + " " + f1(oy) + "V" + f1(Ky) + "H" + f1(Kx - sx * r) + ra + R1 + "V" + f1(oy) + "Z";
        }
      }
      out.push({ w, d, s });
    }
    return out;
  }
  const fullBy = (limit: number) => (w: number, d: number) => inView(w, d) && idx(w, d) < limit && C[idx(w, d)] >= 10;
  const fusedD = (limit: number) => pieces(fullBy(limit)).map((o) => o.s).join("");

  /* ---------- build ---------- */
  let gFull: SVGGElement | null = null, gPieces: SVGGElement | null = null, fusedPath: SVGPathElement | null = null;
  let ring: SVGRectElement | null = null, hx: SVGLineElement | null = null, hy: SVGLineElement | null = null;
  let dayEls: Mark[][] = [], colEls: Mark[][] = [];
  let sel = -1, keySel = false, raf = 0, replaying = false;

  function build() {
    stopAll();
    layout();
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    svg.setAttribute("viewBox", "0 0 " + G.W + " " + G.H);
    svg.setAttribute("width", String(G.W));
    svg.setAttribute("height", String(G.H));
    const p = G.p, s = G.s;
    const axes = el("g", { class: "gx-ax" }, svg);
    ["m", "w", "f"].forEach((t, j) => { el("text", { x: 0, y: f1(cy(1 + 2 * j) + 3.5) }, axes).textContent = t; });
    let lastLab = -9;
    for (let w = G.w0; w < WEEKS; w++) {
      let lab: number | null = null;
      for (let d = 0; d < 7 && idx(w, d) < ND; d++) if (dateOf(idx(w, d)).getUTCDate() === 1) lab = dateOf(idx(w, d)).getUTCMonth();
      if (w === G.w0 && lab === null) {
        let nxt = false;
        for (let j = 1; j < 3; j++) for (let d = 0; d < 7; d++) if (idx(w + j, d) < ND && dateOf(idx(w + j, d)).getUTCDate() === 1) nxt = true;
        if (!nxt) lab = dateOf(idx(w, 0)).getUTCMonth();
      }
      if (lab !== null && w - lastLab >= 3) {
        el("text", { x: f1(AX + (w - G.w0) * p + (p - 6) / 2 + 0.5), y: 7 * p + 14 }, axes).textContent = MON[lab];
        lastLab = w;
      }
    }
    const gUI = el("g", { class: "gx-ui" }, svg);
    hx = el("line", { class: "gx-hair" }, gUI);
    hy = el("line", { class: "gx-hair" }, gUI);
    const gDots = el("g", { class: "gx-dots" }, svg);
    const gMarks = el("g", { class: "gx-marks" }, svg);
    gFull = el("g", { class: "gx-full" }, svg);
    fusedPath = el("path", {}, gFull);
    gPieces = el("g", { class: "gx-full" }, svg);
    const gHot = el("g", { class: "gx-hot" }, svg);
    ring = el("rect", { class: "gx-ring", width: p - 1, height: p - 1, rx: f1(Math.min(3, 3 * s)), visibility: "hidden" }, svg);
    dayEls = [];
    colEls = [];
    for (let w = G.w0; w < WEEKS; w++) {
      colEls[w] = [];
      for (let d = 0; d < 7; d++) {
        const k = idx(w, d);
        if (k >= ND) continue;
        const X = cx(w), Y = cy(d), lv = level(C[k]), arr: Mark[] = [];
        el("circle", { cx: X, cy: Y, r: f1(Math.max(0.75, 0.9 * s)) }, gDots);
        if (lv === 1) arr.push(el("circle", { class: "gx-m1", cx: X, cy: Y, r: f1(3 * s) }, gMarks));
        else if (lv === 2) arr.push(el("rect", { class: "gx-m2", x: f1(X - 5 * s), y: f1(Y - 5 * s), width: f1(10 * s), height: f1(10 * s), rx: f1(3 * s) }, gMarks));
        if (lv === 4) arr.push(el("rect", { x: f1(X - 2.5 * s), y: f1(Y - 2.5 * s), width: f1(5 * s), height: f1(5 * s), rx: f1(1 * s) }, gHot));
        arr.forEach((m) => { m._x = X; m._y = Y; colEls[w].push(m); });
        dayEls[k] = arr;
      }
    }
    fusedPath.setAttribute("d", fusedD(ND));
    if (span) span.textContent = G.n < WEEKS ? (spanLead ? " · " : "") + "last " + G.n + " weeks" : "";
    if (sel >= 0 && !inView(Math.floor(sel / 7), sel % 7)) sel = -1;
    drawSel();
  }

  /* ---------- selection ---------- */
  function drawSel() {
    if (!ring || !hx || !hy) return;
    if (sel < 0) {
      ring.setAttribute("visibility", "hidden");
      hx.setAttribute("visibility", "hidden");
      hy.setAttribute("visibility", "hidden");
      if (!replaying) showDefault();
      return;
    }
    const w = Math.floor(sel / 7), d = sel % 7, X = cx(w), Y = cy(d), h = G.p / 2;
    ring.setAttribute("x", String(f1(X - h + 0.5)));
    ring.setAttribute("y", String(f1(Y - h + 0.5)));
    ring.setAttribute("visibility", "visible");
    setAttrs(hx, { x1: AX - 4, y1: f1(Y), x2: f1(X - h), y2: f1(Y), visibility: "visible" });
    setAttrs(hy, { x1: f1(X), y1: f1(Y + h), x2: f1(X), y2: 7 * G.p + 3, visibility: "visible" });
    if (replaying) return;
    const n = C[sel];
    setLED(n);
    setLines(iso(sel) + " " + WD[dateOf(sel).getUTCDay()], n ? leadName(sel) : "nothing pushed");
  }
  function select(k: number) { if (k !== sel) { sel = k; drawSel(); } }
  function cellAt(ev: PointerEvent) {
    const b = svg.getBoundingClientRect(), sc = b.width / G.W;
    const x = (ev.clientX - b.left) / sc - AX, y = (ev.clientY - b.top) / sc;
    if (x < 0 || y < 0 || y >= 7 * G.p) return -1;
    const w = G.w0 + Math.floor(x / G.p), d = Math.floor(y / G.p);
    return inView(w, d) ? idx(w, d) : -1;
  }
  const onMove = (ev: PointerEvent) => {
    if (ev.pointerType === "touch") return;
    const k = cellAt(ev);
    if (k >= 0) { keySel = false; select(k); } else if (!keySel) select(-1);
  };
  const onLeave = (ev: PointerEvent) => { if (ev.pointerType !== "touch" && !keySel) select(-1); };
  const onDown = (ev: PointerEvent) => {
    if (ev.pointerType !== "touch") return;
    const k = cellAt(ev);
    select(k === sel ? -1 : k);
  };
  const STEP: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  const onKey = (ev: KeyboardEvent) => {
    let dx: number | undefined = STEP[ev.key];
    if (ev.key === "Escape") { keySel = false; select(-1); return; }
    if (ev.key === "Home" || ev.key === "End") dx = 0;
    if (dx === undefined) return;
    ev.preventDefault();
    const lo = G.w0 * 7;
    let k: number;
    if (ev.key === "Home") k = lo;
    else if (ev.key === "End" || sel < 0) k = ND - 1;
    else { k = sel + dx; if (k < lo || k >= ND) k = sel; }
    keySel = true;
    select(k);
  };
  const onBlur = () => { if (keySel) { keySel = false; select(-1); } };
  svg.addEventListener("pointermove", onMove);
  svg.addEventListener("pointerleave", onLeave);
  svg.addEventListener("pointerdown", onDown);
  fig.addEventListener("keydown", onKey);
  fig.addEventListener("blur", onBlur);

  /* ---------- animation: scroll-in develop + replay ---------- */
  const ease = (t: number) => 1 - Math.pow(1 - t, 3);
  function scaleEl(m: Mark, sc: number) {
    if (sc >= 1) { m.removeAttribute("transform"); m.removeAttribute("visibility"); return; }
    if (sc <= 0) { m.setAttribute("visibility", "hidden"); return; }
    m.removeAttribute("visibility");
    const x = m._x ?? 0, y = m._y ?? 0;
    m.setAttribute("transform", "translate(" + f1(x) + " " + f1(y) + ") scale(" + sc.toFixed(3) + ") translate(" + f1(-x) + " " + f1(-y) + ")");
  }
  function setPlaying(on: boolean) {
    replaying = on;
    btn.textContent = on ? STOP : PLAY;
    btn.setAttribute("aria-pressed", String(on));
  }
  function stopAll() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (gPieces) while (gPieces.firstChild) gPieces.removeChild(gPieces.firstChild);
    if (gFull) gFull.removeAttribute("visibility");
    dayEls.forEach((a) => a && a.forEach((m) => scaleEl(m, 1)));
    if (fusedPath) fusedPath.setAttribute("d", fusedD(ND));
    if (replaying) setPlaying(false);
  }
  function develop() {
    if (!motionOK() || !gPieces || !gFull) return;
    stopAll();
    const cols: Mark[][] = [];
    for (const o of pieces(fullBy(ND))) {
      const g: Mark = el("path", { d: o.s }, gPieces);
      g._x = cx(o.w);
      g._y = cy(o.d);
      (cols[o.w] = cols[o.w] || []).push(g);
    }
    gFull.setAttribute("visibility", "hidden");
    const t0 = performance.now(), STAG = 7, DUR = 260;
    const each = (t: number, fn: (w: number, sc: number) => void) => {
      for (let w = G.w0; w < WEEKS; w++) {
        const qv = (t - (w - G.w0) * STAG) / DUR, sc = qv <= 0 ? 0 : qv >= 1 ? 1 : ease(qv);
        fn(w, sc);
      }
    };
    const frame = (now: number) => {
      const t = now - t0;
      each(t, (w, sc) => {
        (colEls[w] || []).forEach((m) => scaleEl(m, sc));
        (cols[w] || []).forEach((m) => scaleEl(m, sc));
      });
      if (t < (G.n - 1) * STAG + DUR) raf = requestAnimationFrame(frame);
      else {
        raf = 0;
        if (gPieces) while (gPieces.firstChild) gPieces.removeChild(gPieces.firstChild);
        gFull?.removeAttribute("visibility");
      }
    };
    each(0, (w) => (colEls[w] || []).forEach((m) => scaleEl(m, 0)));
    raf = requestAnimationFrame(frame);
  }
  function replay() {
    if (replaying) { stopAll(); select(-1); showDefault(); return; }
    stopAll();
    if (!motionOK()) { sel = -1; drawSel(); showDefault(); return; }
    setPlaying(true);
    sel = -1;
    keySel = false;
    drawSel();
    const lo = G.w0 * 7, span2 = ND - lo, DUR = 4500, t0 = performance.now();
    let last = -1;
    dayEls.forEach((a) => a && a.forEach((m) => scaleEl(m, 0)));
    fusedPath?.setAttribute("d", "");
    setLED(0, true);
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / DUR), k = lo + Math.floor(t * span2);
      if (k !== last) {
        for (let i = Math.max(lo, last); i < k; i++) (dayEls[i] || []).forEach((m) => scaleEl(m, 1));
        fusedPath?.setAttribute("d", fusedD(k));
        const j = Math.min(ND - 1, Math.max(lo, k - 1));
        setLED(cum[j] - (lo ? cum[lo - 1] : 0), true);
        setLines(iso(j) + " " + WD[dateOf(j).getUTCDay()], "replaying the year");
        last = k;
      }
      if (t < 1) raf = requestAnimationFrame(frame);
      else {
        raf = 0;
        setPlaying(false);
        later(() => { if (!replaying && sel < 0) showDefault(); }, 900);
      }
    };
    raf = requestAnimationFrame(frame);
  }
  btn.addEventListener("click", replay);

  build();
  showDefault();

  let io: IntersectionObserver | null = null;
  if ("IntersectionObserver" in window) {
    let first = true;
    io = new IntersectionObserver((ents) => {
      const en = ents[0];
      if (first) { first = false; if (en.isIntersecting) io?.disconnect(); return; }
      if (en.isIntersecting && en.boundingClientRect.top > 0) { io?.disconnect(); develop(); }
    }, { threshold: 0.3 });
    io.observe(fig);
  }
  let lastW = root.clientWidth;
  let ro: ResizeObserver | null = null;
  if ("ResizeObserver" in window) {
    ro = new ResizeObserver(() => {
      const w = root.clientWidth;
      if (w !== lastW) { lastW = w; build(); if (sel < 0) showDefault(); }
    });
    ro.observe(root);
  }

  return () => {
    io?.disconnect();
    ro?.disconnect();
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
    svg.removeEventListener("pointermove", onMove);
    svg.removeEventListener("pointerleave", onLeave);
    svg.removeEventListener("pointerdown", onDown);
    fig.removeEventListener("keydown", onKey);
    fig.removeEventListener("blur", onBlur);
    btn.removeEventListener("click", replay);
    if (replaying) setPlaying(false);
  };
}
