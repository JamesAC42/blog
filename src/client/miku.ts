import { $, $$, Bag, motionOK } from "./dom";

/*
 * The ASCII drawing in "about" (the default drawing only): an idle shimmer where
 * a couple of glyphs step along a coverage ramp and back, and on mouse hover a
 * ripple through the twin tails with notes drifting up.
 */
export function initMiku(bag: Bag): void {
  const box = $(".aa"),
    pre = box && $("pre", box);
  if (!box || !pre) return;
  const rowEls = $$(".r", pre),
    R = rowEls.length,
    C = 96;
  if (!R) return;
  const original = rowEls.map((el) => el.innerHTML);
  bag.add(() => rowEls.forEach((el, i) => (el.innerHTML = original[i])));
  const pad = (str: string, ch: string) => {
    while (str.length < C) str += ch;
    return str;
  };
  const FILL: string[] = [],
    FMASK: string[] = [];
  rowEls.forEach((el) => {
    let chars = "",
      mask = "";
    el.childNodes.forEach((n) => {
      const t = n.textContent || "",
        k = n instanceof Element ? n.className || "." : ".";
      chars += t;
      for (let i = 0; i < t.length; i++) mask += k;
    });
    FILL.push(pad(chars, " "));
    FMASK.push(pad(mask, "."));
  });
  const base = FILL,
    baseM = FMASK;
  const cur = FILL.map((l) => l.split(""));
  const curM = FMASK.map((m) => m.split(""));
  let dirty: Record<number, 1> = {},
    flushQ = 0;
  const esc = (ch: string) => (ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === "&" ? "&amp;" : ch);
  function renderRow(r: number) {
    let out = "",
      k: string | null = null,
      buf = "";
    for (let c = 0; c < C; c++) {
      const m = curM[r][c] === "." ? null : curM[r][c];
      if (m !== k) {
        if (buf) out += k ? '<span class="' + k + '">' + buf + "</span>" : buf;
        buf = "";
        k = m;
      }
      buf += esc(cur[r][c]);
    }
    if (buf) out += k ? '<span class="' + k + '">' + buf.replace(/\s+$/, "") + "</span>" : buf.replace(/\s+$/, "");
    rowEls[r].innerHTML = out;
  }
  function flush() {
    flushQ = 0;
    for (const r in dirty) renderRow(+r);
    dirty = {};
  }
  function put(r: number, c: number, ch: string, m?: string) {
    if (cur[r][c] === ch && (m === undefined || curM[r][c] === m)) return;
    cur[r][c] = ch;
    if (m !== undefined) curM[r][c] = m;
    dirty[r] = 1;
    if (!flushQ) flushQ = bag.raf(flush);
  }
  let visible = false,
    busy = false;
  const artOK = () => visible && motionOK() && pre.isConnected;
  bag.watch(pre, (v) => (visible = v));

  // idle shimmer: a couple of cells step one place along the coverage ramp and back
  const RAMP = ".:irljtJYLTVXSEUAKPZHDRNBWM";
  const shimmer = () => {
    bag.timeout(shimmer, 2400 + Math.random() * 2200);
    if (!artOK() || busy) return;
    let n = 2 + Math.floor(Math.random() * 2),
      tries = 0;
    while (n > 0 && tries++ < 60) {
      const r = Math.floor(Math.random() * R),
        c = Math.floor(Math.random() * C);
      const ch = base[r].charAt(c),
        i = RAMP.indexOf(ch);
      if (i < 0) continue;
      n--;
      const to = RAMP.charAt(Math.max(0, Math.min(RAMP.length - 1, i + (Math.random() < 0.5 ? -1 : 1))));
      put(r, c, to);
      bag.timeout(() => {
        if (!busy) put(r, c, base[r].charAt(c));
      }, 260 + Math.random() * 220);
    }
  };
  shimmer();

  // notes drifting up
  function notes() {
    const n = 2 + Math.floor(Math.random() * 2),
      w = pre!.offsetWidth;
    for (let k = 0; k < n; k++) {
      const s = bag.node(document.createElement("span"));
      s.className = "note";
      s.setAttribute("aria-hidden", "true");
      s.textContent = k % 2 ? "♫" : "♪";
      s.style.left = (pre!.offsetLeft + w * (0.2 + Math.random() * 0.6)).toFixed(0) + "px";
      s.style.top = (pre!.offsetTop + 10).toFixed(0) + "px";
      box!.appendChild(s);
      const dx = (Math.random() - 0.5) * 26;
      const a = s.animate(
        [
          { transform: "translate(0,0)", opacity: 0 },
          { transform: "translate(" + dx * 0.3 + "px,-10px)", opacity: 1, offset: 0.2 },
          { transform: "translate(" + dx + "px,-50px)", opacity: 0 },
        ],
        { duration: 1500 + Math.random() * 400, delay: k * 180, easing: "cubic-bezier(.3,.6,.4,1)", fill: "both" },
      );
      a.onfinish = a.oncancel = () => s.remove();
    }
  }

  // ripple through the twin tails
  function ripple() {
    if (busy || !motionOK()) return;
    busy = true;
    notes();
    const start = performance.now(),
      D = 1200;
    const frame = (now: number) => {
      const t = (now - start) / D;
      for (let r = 0; r < R; r++) {
        const env = Math.sin(Math.PI * Math.min(1, t));
        const k = t >= 1 ? 0 : Math.round((0.4 + (1.8 * r) / R) * env * Math.sin(r * 0.45 - t * 13));
        for (let c = 0; c < C; c++) {
          if (baseM[r].charAt(c) !== "t") continue;
          const sc = c - k,
            ok = sc >= 0 && sc < C && baseM[r].charAt(sc) === "t";
          put(r, c, ok ? base[r].charAt(sc) : " ");
        }
      }
      if (t < 1) bag.raf(frame);
      else busy = false;
    };
    bag.raf(frame);
  }
  bag.on(pre, "pointerenter", (e: PointerEvent) => {
    if (e.pointerType === "mouse") ripple();
  });
}
