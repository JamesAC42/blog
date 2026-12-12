/*
 * 07 telemetry: country highlight (map + list), the 24-hour dial and its
 * clock hand, the LED counters. Ported from the mockup (index.html 6606-6724).
 *
 * The server draws the dial in UTC; here it is turned to the visitor's own
 * hours so the bars and the clock hand agree.
 */
import { dial, dialLabel, pad2 } from "@/components/viz/dial";

export type TelemetryClient = {
  /** visits by UTC hour, 24 entries */
  hours: number[];
  /** visits per lit country (lowercase code) */
  counts: Record<string, number>;
};

const SVG = "http://www.w3.org/2000/svg";
const F: Record<string, string> = {
  "0": "01110100011001110101110011000101110", "1": "00100011000010000100001000010001110", "2": "01110100010000100010001000100011111",
  "3": "11111000100010000010000011000101110", "4": "00010001100101010010111110001000010", "5": "11111100001111000001000011000101110",
  "6": "00110010001000011110100011000101110", "7": "11111000010001000100010000100001000", "8": "01110100011000101110100011000101110",
  "9": "01110100011000101111000010001001100",
};
const PITCH = 4, R = 1.4;
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const plural = (n: number) => n + (n === 1 ? " visit" : " visits");

export function init(root: HTMLElement, data: TelemetryClient): () => void {
  root.classList.add("tx-js");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const off: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(el: EventTarget, type: K | string, fn: (e: Event) => void) => {
    el.addEventListener(type, fn);
    off.push(() => el.removeEventListener(type, fn));
  };

  /* ---------- country highlight: legend rows and lit map dots ---------- */
  const ro = root.querySelector<HTMLElement>(".tx-rot");
  const roRest = ro ? ro.innerHTML : "";
  const rows = Array.from(root.querySelectorAll<HTMLElement>(".tx-geo .tx-row"));
  const marks = Array.from(root.querySelectorAll<SVGElement>(".tx-c, .tx-ring"));
  function hl(c: string | null) {
    if (c) root.setAttribute("data-tx-hl", c); else root.removeAttribute("data-tx-hl");
    for (const r of rows) r.classList.toggle("tx-on", r.getAttribute("data-tx-c") === c);
    for (const m of marks) m.classList.toggle("tx-on", m.getAttribute("data-tx-c") === c);
    if (ro) ro.innerHTML = c ? "<b>" + c.toUpperCase() + "</b> · " + plural(data.counts[c] ?? 0) : roRest;
  }
  function bind(el: Element, enter: string, leave: string) {
    const c = el.getAttribute("data-tx-c");
    if (!c) return;
    on(el, enter, () => hl(c));
    on(el, leave, () => { if (root.getAttribute("data-tx-hl") === c) hl(null); });
  }
  for (const r of rows) { bind(r, "mouseenter", "mouseleave"); bind(r, "focus", "blur"); }
  for (const h of Array.from(root.querySelectorAll(".tx-hit"))) { bind(h, "pointerenter", "pointerleave"); bind(h, "pointerdown", "pointercancel"); }

  /* ---------- 24 hour dial, in the visitor's hours ---------- */
  const dialSvg = root.querySelector<SVGSVGElement>(".tx-dial");
  const dialt = root.querySelector<HTMLElement>(".tx-dialt");
  const busy = root.querySelector<HTMLElement>("[data-tx-busy]");
  const shift = Math.round(-new Date().getTimezoneOffset() / 60);
  const local = Array.from({ length: 24 }, (_, h) => data.hours[(((h - shift) % 24) + 24) % 24] || 0);
  const bars = dialSvg ? Array.from(dialSvg.querySelectorAll<SVGLineElement>(".tx-hr")) : [];
  const bh = dialSvg ? Array.from(dialSvg.querySelectorAll<SVGLineElement>(".tx-bh")) : [];
  if (dialSvg && shift % 24 !== 0 && bars.length === 24 && bh.length === 24) {
    const D = dial(local);
    D.bars.forEach((b, h) => {
      const l = bars[h];
      for (const k of ["x1", "y1", "x2", "y2"] as const) l.setAttribute(k, b[k]);
      l.classList.toggle("tx-z", b.zero);
      l.classList.toggle("tx-pk", b.pk);
    });
    D.hits.forEach((b, h) => { bh[h].setAttribute("data-tx-v", String(b.v)); });
    const pkt = dialSvg.querySelector<SVGTextElement>(".tx-pkt");
    if (pkt && D.label) {
      pkt.setAttribute("x", D.label.x);
      pkt.setAttribute("y", D.label.y);
      if (D.label.anchor === "end") pkt.setAttribute("text-anchor", "end"); else pkt.removeAttribute("text-anchor");
      pkt.textContent = pad2(D.peak) + ":00";
    }
    dialSvg.setAttribute("aria-label", dialLabel(local, D.peak));
    if (dialt && D.peak >= 0) dialt.innerHTML = "<b>by hour</b> · peak " + pad2(D.peak) + ":00";
    if (busy && D.peak >= 0) busy.textContent = pad2(D.peak) + ":00";
  }
  const dialRest = dialt ? dialt.innerHTML : "";
  bh.forEach((el) => {
    const h = +(el.getAttribute("data-tx-h") ?? 0);
    on(el, "pointerenter", () => {
      const v = +(el.getAttribute("data-tx-v") ?? 0);
      bars[h]?.classList.add("tx-on");
      if (dialt) dialt.innerHTML = "<b>" + pad2(h) + ":00</b> · " + plural(v);
    });
    on(el, "pointerleave", () => { bars[h]?.classList.remove("tx-on"); if (dialt) dialt.innerHTML = dialRest; });
  });
  const hand = dialSvg?.querySelector<SVGLineElement>(".tx-hand") ?? null;
  const nowEl = root.querySelector<HTMLElement>(".tx-now");
  let clockT = 0;
  function tick() {
    const d = new Date(), h = d.getHours(), m = d.getMinutes();
    if (hand) hand.style.transform = "rotate(" + (((h + m / 60) / 24) * 360).toFixed(2) + "deg)";
    if (nowEl) nowEl.textContent = "now " + pad2(h) + ":" + pad2(m);
    clearTimeout(clockT);
    clockT = window.setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
  }
  tick();
  let inView = false;
  const setRun = () => root.classList.toggle("tx-run", inView && !document.hidden && !reduce);
  on(document, "visibilitychange", () => { if (!document.hidden) tick(); else clearTimeout(clockT); setRun(); });

  /* ---------- 5x7 led numerals ---------- */
  type Led = { n: number; len: number; slots: { comma: boolean; cells: SVGCircleElement[] }[] };
  const leds: Led[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>(".tx-num"))) {
    const n = +(el.getAttribute("data-tx-n") ?? 0), s = fmt(n), slots: Led["slots"] = [];
    let x = 0;
    const svg = document.createElementNS(SVG, "svg");
    svg.setAttribute("aria-hidden", "true");
    for (let b = 0; b < s.length; b++) {
      const comma = s[b] === ",", w = comma ? 2 : 5, cells: SVGCircleElement[] = [];
      for (let r = 0; r < 7; r++) for (let c = 0; c < w; c++) {
        const ci = document.createElementNS(SVG, "circle");
        ci.setAttribute("cx", String(x + c * PITCH + PITCH / 2));
        ci.setAttribute("cy", String(r * PITCH + PITCH / 2));
        ci.setAttribute("r", String(R));
        if (comma && ((r === 5 && c === 1) || (r === 6 && c === 0))) ci.setAttribute("class", "tx-lit");
        svg.appendChild(ci);
        cells.push(ci);
      }
      slots.push({ comma, cells });
      x += w * PITCH + PITCH;
    }
    svg.setAttribute("width", String(x - PITCH));
    svg.setAttribute("height", String(7 * PITCH));
    svg.setAttribute("viewBox", "0 0 " + (x - PITCH) + " " + 7 * PITCH);
    const sr = document.createElement("span");
    sr.className = "tx-sr";
    sr.textContent = s;
    el.textContent = "";
    el.appendChild(svg);
    el.appendChild(sr);
    leds.push({ n, len: s.length, slots });
  }
  function draw(L: Led, v: number) {
    let s = fmt(v);
    while (s.length < L.len) s = " " + s;
    for (let i = 0; i < L.slots.length; i++) {
      const sl = L.slots[i];
      if (sl.comma) continue;
      const g = F[s[i]];
      for (let qd = 0; qd < 35; qd++) sl.cells[qd].classList.toggle("tx-lit", !!g && g[qd] === "1");
    }
  }
  const showFinal = () => leds.forEach((L) => draw(L, L.n));
  let counted = false, raf = 0;
  function countUp() {
    counted = true;
    if (reduce) { showFinal(); return; }
    let t0 = 0;
    const DUR = 1100;
    const frame = (t: number) => {
      if (!t0) t0 = t;
      const p = Math.min(1, (t - t0) / DUR), e = 1 - Math.pow(1 - p, 3);
      leds.forEach((L) => draw(L, Math.round(L.n * e)));
      raf = p < 1 ? requestAnimationFrame(frame) : 0;
    };
    raf = requestAnimationFrame(frame);
  }

  /* ---------- run loops only while visible ---------- */
  const observers: IntersectionObserver[] = [];
  if ("IntersectionObserver" in window) {
    showFinal();
    const ledBox = root.querySelector(".tx-leds");
    let primed = false;
    const io1 = new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; setRun(); });
    io1.observe(root);
    observers.push(io1);
    if (ledBox) {
      const io2 = new IntersectionObserver((es) => {
        const e = es[0];
        if (counted) return;
        if (e.isIntersecting && e.intersectionRatio >= 0.6) countUp();
        else if (!primed && !reduce) { primed = true; leds.forEach((L) => draw(L, 0)); }
      }, { threshold: [0, 0.6] });
      io2.observe(ledBox);
      observers.push(io2);
    }
  } else { showFinal(); inView = true; setRun(); }

  return () => {
    off.forEach((f) => f());
    observers.forEach((o) => o.disconnect());
    clearTimeout(clockT);
    if (raf) cancelAnimationFrame(raf);
    hl(null);
    root.classList.remove("tx-run");
  };
}
