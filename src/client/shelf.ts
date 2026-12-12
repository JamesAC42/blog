/*
 * 06 watching: the AniList shelf (one dot per show, stacked by release year),
 * its readout, lenses (status toggles and genre rows) and keyboard roving.
 * Ported from the mockup (index.html 7933-8354). The headline, the lists and
 * the caption are drawn by the server; the shelf depends on the width, so it
 * is drawn here. The owner's filters were applied on the server.
 */
import type { ShelfDot } from "@/lib/integrations/anilist-data";
import { esc, num, stateLine, type ShelfLabels } from "@/components/viz/shelf-markup";

export type ShelfClient = { dots: ShelfDot[]; y0: number; y1: number; labels: ShelfLabels };

const NS = "http://www.w3.org/2000/svg";
const FMT: Record<string, string> = { tv: "tv", movie: "movie", ova: "ova", ona: "ona", special: "special", tv_short: "tv short", music: "music" };

type Dot = { x: ShelfDot; i: number; yi: number; j: number; cx?: number; cy?: number; a?: SVGAElement; g?: SVGGElement };
type Geo = { W: number; N: number; colW: number; k: number; pitch: number; d: number; H: number };

const r2 = (v: number) => Math.round(v * 100) / 100;
const fx = (n: number) => n.toFixed(1);
function mean(a: number[]) {
  if (!a.length) return 0;
  return Math.round((a.reduce((t, x) => t + x, 0) / a.length) * 10) / 10;
}
function el<K extends keyof SVGElementTagNameMap>(tag: K, at: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const k in at) e.setAttribute(k, String(at[k]));
  if (parent) parent.appendChild(e);
  return e;
}
function need<T extends Element>(root: ParentNode, sel: string, type: { new (): T }): T {
  const e = root.querySelector(sel);
  if (!(e instanceof type)) throw new Error(`shelf: missing ${sel}`);
  return e;
}

export function init(root: HTMLElement, data: ShelfClient): () => void {
  const L = data.labels;
  const WORD: Record<string, string> = { done: L.done, prog: L.prog, plan: L.plan };
  const mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const coarse = window.matchMedia ? window.matchMedia("(hover: none)") : null;
  const chart = need(root, ".wx-chart", HTMLElement);
  const plot = need(root, ".wx-plot", HTMLElement);
  const svg = need(root, ".wx-svg", SVGSVGElement);
  const rd = need(root, ".wx-rd", HTMLElement);
  const KEY = rd.innerHTML;
  const off: (() => void)[] = [];
  const on = (t: EventTarget, type: string, fn: (e: Event) => void) => {
    t.addEventListener(type, fn);
    off.push(() => t.removeEventListener(type, fn));
  };

  /* ---------- state ---------- */
  const N = data.y1 - data.y0 + 1;
  const byYear: Dot[][] = Array.from({ length: N }, () => []);
  const dots: Dot[] = data.dots.map((x, i) => {
    const yi = x.y - data.y0;
    const o: Dot = { x, i, yi, j: byYear[yi].length };
    byYear[yi].push(o);
    return o;
  });
  let geo: Geo | null = null, small = false;
  let pinned: string | null = null, preview: string | null = null;
  let hoverI = -1, listI = -1, focusI = -1, touchI = -1, cur = 0, wasTouch = false;

  const frac = (x: ShelfDot) => (!x.e ? 0.5 : Math.max(0.15, Math.min(0.85, x.p / x.e)));
  const bright = (x: ShelfDot) => { const sc = x.sc || 0; if (!sc) return 0.55; return sc >= 10 ? 1 : sc >= 9 ? 0.88 : sc >= 8 ? 0.75 : sc >= 7 ? 0.62 : 0.5; };
  const label = (o: Dot) => o.x.t + ", " + o.x.y + ", " + stateLine(o.x, L) + (o.x.fav ? ", " + L.fav : "");

  /* ---------- shelf ---------- */
  function layout() {
    const W = Math.floor(plot.clientWidth);
    if (!W || !dots.length) return;
    const colW = W / N;
    const k = colW >= 18 ? 3 : colW >= 8 ? 2 : 1;
    const pitch = Math.max(3, Math.min(8, Math.floor(colW / k)));
    const d = pitch - 1;
    small = d < 6;
    let maxRows = 0;
    byYear.forEach((a) => { maxRows = Math.max(maxRows, Math.ceil(a.length / k)); });
    /* readout sits in the empty top-left: make sure the stacks under it leave room */
    const narrow = window.matchMedia && window.matchMedia("(max-width: 760px)").matches;
    const RH = 92, gap = 14;
    let needH = maxRows * pitch;
    if (!narrow) {
      const rw = Math.min(400, W * 0.46), under = Math.min(N, Math.ceil(rw / colW) + 1);
      let lr = 0;
      for (let i = 0; i < under; i++) lr = Math.max(lr, Math.ceil(byYear[i].length / k));
      needH = Math.max(needH, RH + gap + lr * pitch);
    }
    const top = 10, H = top + needH, AX = 26;
    geo = { W, N, colW, k, pitch, d, H };
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H + AX));
    svg.setAttribute("viewBox", "0 0 " + W + " " + (H + AX));
    root.classList.toggle("wx-small", small);
    draw();
  }

  function dotShape(o: Dot, g: SVGGElement, cx: number, cy: number, r: number) {
    const x = o.x;
    if (x.k === "plan") { el("circle", small ? { class: "r", cx, cy, r } : { class: "r", cx, cy, r: r - 0.5 }, g); return; }
    if (x.k === "prog") {
      if (small) { el("circle", { class: "f", cx, cy, r, "fill-opacity": 0.5 }, g); return; }
      const rr = r - 0.5, xc = -rr + 2 * rr * frac(x), h = Math.sqrt(Math.max(0, rr * rr - xc * xc)), big = frac(x) > 0.5 ? 1 : 0;
      el("circle", { class: "r", cx, cy, r: rr }, g);
      el("path", { class: "f", d: "M" + r2(cx + xc) + " " + r2(cy - h) + "A" + rr + " " + rr + " 0 " + big + " 0 " + r2(cx + xc) + " " + r2(cy + h) + "Z" }, g);
      return;
    }
    const b = bright(x);
    if (x.sc >= 10 && !small) { el("circle", { class: "f", cx, cy, r: r - 1 }, g); el("circle", { class: "o", cx, cy, r: r + 0.5 }, g); }
    else el("circle", { class: "f", cx, cy, r, "fill-opacity": b }, g);
  }

  let hl: SVGGElement | null = null, hlC: SVGCircleElement | null = null, hlB: SVGPathElement | null = null;
  function draw() {
    const G = geo;
    if (!G) return;
    svg.textContent = "";
    const ax = el("g", { class: "wx-ax", "aria-hidden": "true" }, svg);
    el("line", { class: "wx-base", x1: 0, x2: G.W, y1: G.H + 3.5, y2: G.H + 3.5 }, ax);
    const labels: { yi: number; y: number; x: number; el?: SVGTextElement }[] = [];
    for (let yi = 0; yi < G.N; yi++) {
      const y = data.y0 + yi, cx = r2((yi + 0.5) * G.colW);
      el("line", { x1: Math.round(cx) + 0.5, x2: Math.round(cx) + 0.5, y1: G.H + 4, y2: G.H + 7 }, ax);
      if (yi === 0 || yi === G.N - 1 || y % 5 === 0) labels.push({ yi, y, x: cx });
    }
    const LW = 29, GAP = 8;
    let prevEnd = -999;
    let prevL: (typeof labels)[number] | null = null;
    labels.forEach((Lb, i) => {
      const isLast = i === labels.length - 1, first = i === 0;
      const anchor = first ? "start" : isLast ? "end" : "middle";
      const tx = first ? Math.max(0, Lb.x - G.colW / 2) : isLast ? Math.min(G.W, Lb.x + G.colW / 2) : Lb.x;
      const s0 = anchor === "start" ? tx : anchor === "end" ? tx - LW : tx - LW / 2;
      if (s0 < prevEnd + GAP) {
        if (!isLast) return;
        if (prevL && prevL.el && i > 1) prevL.el.remove();
        else return;
      }
      Lb.el = el("text", { x: r2(tx), y: G.H + 21, "text-anchor": anchor }, ax);
      Lb.el.textContent = String(Lb.y);
      prevEnd = s0 + LW;
      prevL = Lb;
    });
    const r = G.d / 2, sub = G.k * G.pitch;
    const cols = el("g", { class: "wx-cols" }, svg);
    byYear.forEach((arr, yi) => {
      const cg = el("g", { class: "wx-col" }, cols);
      cg.style.transitionDelay = Math.round(yi * (380 / G.N)) + "ms";
      const x0 = yi * G.colW + (G.colW - sub) / 2;
      arr.forEach((o, j) => {
        const c = j % G.k, row = Math.floor(j / G.k);
        const cx = r2(x0 + c * G.pitch + G.pitch / 2), cy = r2(G.H - row * G.pitch - G.pitch / 2);
        o.cx = cx;
        o.cy = cy;
        const a = el("a", { href: o.x.u || "#", target: "_blank", rel: "noopener", tabindex: o.i === cur ? "0" : "-1", "aria-label": label(o), "data-i": o.i }, cg);
        el("rect", { class: "wx-hit", x: r2(cx - G.pitch / 2), y: r2(cy - G.pitch / 2), width: G.pitch, height: G.pitch }, a);
        const g = el("g", { class: "wx-d" + (o.x.fav ? " wx-fav" : "") }, a);
        dotShape(o, g, cx, cy, r);
        o.a = a;
        o.g = g;
      });
    });
    hl = el("g", { class: "wx-hl", visibility: "hidden" }, svg);
    hlC = el("circle", { r: r + 2 }, hl);
    hlB = el("path", {}, hl);
    applyLens();
    paintHL();
  }

  /* ---------- lenses ---------- */
  function matches(o: Dot, lens: string | null) {
    if (!lens) return true;
    const t = lens.slice(0, 2), v = lens.slice(2);
    if (t === "s:") return o.x.k === v;
    return o.x.g.indexOf(v) >= 0;
  }
  const activeLens = () => preview || pinned;
  function applyLens() {
    const Ln = activeLens();
    if (Ln) root.setAttribute("data-wx-lens", Ln); else root.removeAttribute("data-wx-lens");
    dots.forEach((o) => { if (o.g) o.g.classList.toggle("wx-in", !!Ln && matches(o, Ln)); });
    root.querySelectorAll("[data-wx-lens]").forEach((b) => { if (b !== root) b.setAttribute("aria-pressed", String(b.getAttribute("data-wx-lens") === pinned)); });
    paintRD();
  }
  function lensSummary(Ln: string) {
    const m = dots.filter((o) => matches(o, Ln)), sc: number[] = [];
    let done = 0;
    m.forEach((o) => { if (o.x.sc) sc.push(o.x.sc); if (o.x.k === "done") done++; });
    const status = Ln.slice(0, 2) === "s:";
    const name = status ? WORD[Ln.slice(2)] : Ln.slice(2).toLowerCase(), bits = [m.length + " shows"];
    if (status) {
      let eps = 0;
      m.forEach((o) => { eps += o.x.p || 0; });
      if (Ln !== "s:plan") bits.push(num(eps) + " eps");
    } else bits.push(done + " " + L.done);
    if (sc.length) bits.push(L.mean + " " + fx(mean(sc)));
    return '<p class="wx-rt">' + esc(name) + '</p><p class="wx-rs">' + esc(bits.join(" · ")) + "</p>";
  }

  /* ---------- readout + reticle ---------- */
  const shown = () => (hoverI >= 0 ? hoverI : listI >= 0 ? listI : touchI >= 0 ? touchI : focusI);
  function paintRD() {
    const i = shown();
    let h: string;
    if (i >= 0 && dots[i]) {
      const x = dots[i].x;
      const meta = [x.y, FMT[x.f] || x.f, x.e ? x.e + (x.e === 1 ? " ep" : " eps") : "", x.st].filter(Boolean).join(" · ").toLowerCase();
      h = '<p class="wx-rt">' + esc(x.t) + '</p><p class="wx-rm">' + esc(meta) + '</p><p class="wx-rs">' + esc(stateLine(x, L)) + (x.fav ? " · <i>fav " + x.fav + "</i>" : "") +
        (i === touchI && x.u ? '<a href="' + esc(x.u) + '" target="_blank" rel="noopener">open ↗</a>' : "") + "</p>";
    } else {
      const Ln = activeLens();
      h = Ln ? lensSummary(Ln) : KEY;
    }
    if (rd.innerHTML !== h) rd.innerHTML = h;
  }
  function paintHL() {
    if (!hl || !hlC || !hlB || !geo) return;
    const o = dots[shown()];
    if (!o || o.cx == null || o.cy == null) { hl.setAttribute("visibility", "hidden"); return; }
    const r = geo.d / 2 + (small ? 1.5 : 2), e = Math.round(r + 3), cx = Math.round(o.cx) + 0.5, cy = Math.round(o.cy) + 0.5, Lh = small ? 3 : 4;
    hlC.setAttribute("cx", String(o.cx));
    hlC.setAttribute("cy", String(o.cy));
    hlC.setAttribute("r", String(r));
    hlC.setAttribute("fill", o.x.c || (o.x.fav ? "var(--accent-2)" : "var(--accent)"));
    const x0 = cx - e, x1 = cx + e, yt = cy - e, yb = cy + e;
    hlB.setAttribute("d", "M" + x0 + " " + (yt + Lh) + "V" + yt + "H" + (x0 + Lh) + "M" + (x1 - Lh) + " " + yt + "H" + x1 + "V" + (yt + Lh) +
      "M" + x1 + " " + (yb - Lh) + "V" + yb + "H" + (x1 - Lh) + "M" + (x0 + Lh) + " " + yb + "H" + x0 + "V" + (yb - Lh));
    hl.setAttribute("visibility", "visible");
  }
  function refresh() { paintRD(); paintHL(); }

  const idxOf = (t: EventTarget | null) => {
    const a = t instanceof Element ? t.closest("a[data-i]") : null;
    return a ? +(a.getAttribute("data-i") ?? -1) : -1;
  };
  on(svg, "pointerover", (e) => { if ((e as PointerEvent).pointerType === "touch") return; const i = idxOf(e.target); if (i !== hoverI) { hoverI = i; refresh(); } });
  on(svg, "pointerleave", () => { if (hoverI !== -1) { hoverI = -1; refresh(); } });
  on(svg, "pointerdown", (e) => { const t = (e as PointerEvent).pointerType; wasTouch = t === "touch" || t === "pen"; });
  on(svg, "click", (e) => {
    const i = idxOf(e.target);
    if (i < 0) return;
    if (wasTouch || (coarse && coarse.matches)) { e.preventDefault(); touchI = i; setCur(i, false); refresh(); }
  });
  on(svg, "focusin", (e) => { const i = idxOf(e.target); if (i >= 0) { focusI = i; cur = i; refresh(); } });
  on(svg, "focusout", (e) => { const rel = (e as FocusEvent).relatedTarget; if (!(rel instanceof Node && svg.contains(rel))) { focusI = -1; refresh(); } });
  on(document, "pointerdown", (e) => { if (touchI >= 0 && !(e.target instanceof Node && chart.contains(e.target))) { touchI = -1; refresh(); } });

  function setCur(i: number, focus: boolean) {
    const o = dots[i];
    if (!o || !o.a) return;
    dots[cur]?.a?.setAttribute("tabindex", "-1");
    cur = i;
    o.a.setAttribute("tabindex", "0");
    if (focus) o.a.focus();
  }
  const colOf = (o: Dot, G: Geo) => o.yi * G.k + (o.j % G.k);
  on(svg, "keydown", (ev) => {
    const e = ev as KeyboardEvent;
    const i = idxOf(e.target);
    if (i < 0 || !geo) return;
    const G = geo, o = dots[i], k = e.key;
    let t = -1;
    if (k === "ArrowUp" || k === "ArrowDown") {
      const arr = byYear[o.yi], j = o.j + (k === "ArrowUp" ? G.k : -G.k);
      t = j >= 0 && j < arr.length ? arr[j].i : i;
    } else if (k === "ArrowLeft" || k === "ArrowRight") {
      const dir = k === "ArrowRight" ? 1 : -1, row = Math.floor(o.j / G.k), total = G.N * G.k;
      t = i;
      for (let c = colOf(o, G) + dir; c >= 0 && c < total; c += dir) {
        const a2 = byYear[Math.floor(c / G.k)], sc = c % G.k;
        if (a2.length <= sc) continue;
        const rows = Math.floor((a2.length - 1 - sc) / G.k);
        t = a2[Math.min(row, rows) * G.k + sc].i;
        break;
      }
    } else if (k === "Home") t = 0;
    else if (k === "End") t = dots.length - 1;
    else if (k === "Escape" && pinned) { pinned = null; preview = null; applyLens(); e.stopPropagation(); return; }
    else if (k === "Enter" || k === " ") {
      e.stopPropagation();
      if (k === " ") { e.preventDefault(); o.a?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); }
      return;
    } else if (k.length === 1) { e.stopPropagation(); return; }
    if (t < 0) return;
    e.preventDefault();
    e.stopPropagation();
    setCur(t, true);
  });

  /* ---------- lists (drawn by the server) ---------- */
  const genL = root.querySelector<HTMLElement>(".wx-gen .wx-list");
  const favL = root.querySelector<HTMLElement>(".wx-fav .wx-list");
  const upL = root.querySelector<HTMLElement>(".wx-up .wx-list");
  const more = favL?.querySelector<HTMLButtonElement>(".wx-more") ?? null;
  if (more && favL) {
    on(more, "click", () => {
      const extra = Array.from(favL.querySelectorAll<HTMLElement>("li[hidden]"));
      extra.forEach((li) => { li.hidden = false; });
      const li = more.closest("li");
      if (li) li.hidden = true;
      more.setAttribute("aria-expanded", "true");
      extra[0]?.querySelector("a")?.focus();
    });
  }
  function rowShow(e: Event, show: boolean) {
    const a = e.target instanceof Element ? e.target.closest("[data-wx-i]") : null;
    if (!a) return;
    const rel = (e as MouseEvent | FocusEvent).relatedTarget;
    if (!show && rel instanceof Node && a.contains(rel)) return;
    listI = show ? +(a.getAttribute("data-wx-i") ?? -1) : -1;
    refresh();
  }
  for (const Lst of [favL, upL]) {
    if (!Lst) continue;
    on(Lst, "mouseover", (e) => rowShow(e, true));
    on(Lst, "mouseout", (e) => rowShow(e, false));
    on(Lst, "focusin", (e) => rowShow(e, true));
    on(Lst, "focusout", (e) => rowShow(e, false));
  }

  /* lens hover/focus/click (status toggles + genre rows) */
  const lensEl = (t: EventTarget | null): HTMLElement | null => {
    const b = t instanceof Element ? t.closest<HTMLElement>("[data-wx-lens]") : null;
    return b && b !== root && root.contains(b) ? b : null;
  };
  const setPreview = (v: string | null) => { if (preview !== v) { preview = v; applyLens(); } };
  on(root, "mouseover", (e) => { const b = lensEl(e.target); if (b) setPreview(b.getAttribute("data-wx-lens")); });
  on(root, "mouseout", (e) => {
    const b = lensEl(e.target);
    const rel = (e as MouseEvent).relatedTarget;
    if (b && !(rel instanceof Node && b.contains(rel))) {
      const act = lensEl(document.activeElement);
      setPreview(act ? act.getAttribute("data-wx-lens") : null);
    }
  });
  on(root, "focusin", (e) => { const b = lensEl(e.target); if (b && b.matches(":focus-visible")) setPreview(b.getAttribute("data-wx-lens")); });
  on(root, "focusout", (e) => { const b = lensEl(e.target); if (b && !lensEl((e as FocusEvent).relatedTarget)) setPreview(null); });
  const toggle = (b: HTMLElement) => { const v = b.getAttribute("data-wx-lens"); pinned = pinned === v ? null : v; if (pinned === null) preview = null; applyLens(); };
  on(root, "click", (e) => { const b = lensEl(e.target); if (b) toggle(b); });
  if (genL) {
    on(genL, "keydown", (ev) => {
      const e = ev as KeyboardEvent;
      const b = lensEl(e.target);
      if (!b) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); toggle(b); }
    });
  }
  on(document, "keydown", (e) => { if ((e as KeyboardEvent).key === "Escape" && (pinned || preview)) { pinned = null; preview = null; applyLens(); } });

  /* ---------- rise-in, once ---------- */
  let io: IntersectionObserver | null = null, riseRaf = 0;
  if (!(mq && mq.matches) && "IntersectionObserver" in window) {
    root.classList.add("wx-pre");
    io = new IntersectionObserver((en) => {
      if (!en.some((x) => x.isIntersecting)) return;
      io?.disconnect();
      void svg.getBoundingClientRect();
      riseRaf = requestAnimationFrame(() => root.classList.remove("wx-pre"));
    }, { threshold: 0.25 });
    io.observe(plot);
  }

  layout();
  let lastW = 0;
  const ro = new ResizeObserver(() => { const w = Math.floor(plot.clientWidth); if (w !== lastW) { lastW = w; if (w) layout(); } });
  ro.observe(plot);

  return () => {
    off.forEach((f) => f());
    io?.disconnect();
    ro.disconnect();
    if (riseRaf) cancelAnimationFrame(riseRaf);
    root.classList.remove("wx-pre");
    root.removeAttribute("data-wx-lens");
    rd.innerHTML = KEY;
  };
}
