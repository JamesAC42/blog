import { $, $$, Bag, closestEl, motionOK, glyphSvg } from "./dom";
import { toggleTheme } from "./theme";

/* ---------- scrolling ---------- */
export function scrollToId(id: string, smooth: boolean): void {
  const behavior: ScrollBehavior = smooth && motionOK() ? "smooth" : "auto";
  if (id === "top") {
    window.scrollTo({ top: 0, behavior });
    return;
  }
  document.getElementById(id)?.scrollIntoView({ behavior, block: "start" });
}

/**
 * Header name and nav: smooth scroll when the target is on this page; otherwise
 * the link (next/link to "/" or "/#id") navigates. Runs in the capture phase so
 * next/link sees the prevented default and stays out of the way.
 */
function initNavScroll(bag: Bag) {
  bag.on(
    document,
    "click",
    (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = closestEl<HTMLAnchorElement>(e.target, "a");
      if (!a) return;
      if (a.classList.contains("noop")) {
        e.preventDefault();
        return;
      }
      const id = a.getAttribute("data-scroll");
      if (!id) return;
      const onPage = id === "top" ? !!document.getElementById("home") : !!document.getElementById(id);
      if (!onPage) return;
      e.preventDefault();
      scrollToId(id, true);
    },
    true,
  );
}

/* ---------- keyboard ---------- */
/* typing never triggers shortcuts: form fields, editable text, the editor */
export function keyBlocked(e: KeyboardEvent): boolean {
  const t = e.target;
  if (!(t instanceof Element)) return false;
  return (t instanceof HTMLElement && t.isContentEditable) || !!t.closest("input, textarea, select, [contenteditable], .cm-editor");
}

function navTargets(): HTMLElement[] {
  if (document.getElementById("home"))
    return $$("#home details.row > summary, #home .posts li:not([hidden]) > a, #home .all-posts a");
  if (document.getElementById("articles"))
    return $$("#articles .ar-list .ar-go").filter((el) => el.getClientRects().length > 0);
  return [];
}

// easter-egg words: while the last keys spell the start of one, j/k don't move focus
const EGG = ["miku", "39"];
function eggPrefix(buf: string) {
  for (const w of EGG) {
    for (let n = Math.min(buf.length, w.length - 1); n >= 2; n--) {
      if (buf.slice(-n) === w.slice(0, n)) return true;
    }
  }
  return false;
}

function leekRain(bag: Bag) {
  if (!motionOK() || document.querySelector(".leeks")) return;
  const box = bag.node(document.createElement("div"));
  box.className = "leeks";
  box.setAttribute("aria-hidden", "true");
  document.body.appendChild(box);
  const H = innerHeight + 80,
    left = 12;
  for (let i = 0; i < left; i++) {
    const s = glyphSvg("gl-leek", "");
    s.style.left = ((4 + (92 * (i + Math.random() * 0.8)) / left).toFixed(1)) + "vw";
    box.appendChild(s);
    const r0 = (Math.random() - 0.5) * 60,
      r1 = r0 + (Math.random() - 0.5) * 140;
    s.animate(
      [{ transform: "translateY(-60px) rotate(" + r0 + "deg)" }, { transform: "translateY(" + H + "px) rotate(" + r1 + "deg)" }],
      { duration: 1100 + Math.random() * 500, delay: Math.random() * 300, easing: "cubic-bezier(.5,0,.9,.6)", fill: "both" },
    );
  }
  bag.timeout(() => box.remove(), 1950);
}

function initKeys(bag: Bag) {
  let typed = "";
  bag.on(document, "keydown", (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (keyBlocked(e)) return;
    if (e.key === "t") {
      e.preventDefault();
      toggleTheme();
      return;
    }
    if (e.key !== "j" && e.key !== "k") return;
    if (eggPrefix(typed + e.key)) return;
    const list = navTargets();
    if (!list.length) return;
    e.preventDefault();
    const active = document.activeElement;
    const i = active instanceof HTMLElement ? list.indexOf(active) : -1;
    let next: number;
    if (i === -1) {
      let before = -1;
      if (active && active !== document.body) {
        list.forEach((el, n) => {
          if (el.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING) before = n;
        });
      }
      next = e.key === "j" ? before + 1 : Math.max(0, before);
    } else {
      next = e.key === "j" ? i + 1 : i - 1;
    }
    next = Math.max(0, Math.min(list.length - 1, next));
    const el = list[next];
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", behavior: motionOK() ? "smooth" : "auto" });
  });
  /* easter egg: miku / 39 */
  bag.on(document, "keydown", (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.key.length !== 1) return;
    if (keyBlocked(e)) return;
    typed = (typed + e.key.toLowerCase()).slice(-4);
    if (typed === "miku" || typed.slice(-2) === "39") {
      typed = "";
      leekRain(bag);
    }
  });
}

/* ---------- click sparkle ---------- */
function initSparkle(bag: Bag) {
  bag.on(
    document,
    "click",
    (e: MouseEvent) => {
      if (!motionOK()) return;
      const hit = closestEl(e.target, "a, button");
      if (!hit) return;
      let x = e.clientX,
        y = e.clientY;
      if (!e.detail) {
        const r = hit.getBoundingClientRect();
        x = r.left + r.width / 2;
        y = r.top + r.height / 2;
      }
      const s = glyphSvg("gl-star", "spark");
      s.style.translate = x + "px " + y + "px";
      document.body.appendChild(s);
      const a = s.animate(
        [
          { transform: "scale(.2) rotate(0deg)", opacity: 1 },
          { transform: "scale(1.1) rotate(30deg)", opacity: 1, offset: 0.55 },
          { transform: "scale(1) rotate(45deg)", opacity: 0 },
        ],
        { duration: 350, easing: "cubic-bezier(.2,.7,.2,1)" },
      );
      a.onfinish = a.oncancel = () => s.remove();
    },
    true,
  );
}

/* ---------- label glyphs: one small move on first view and on hover ---------- */
type Play = (g: SVGSVGElement) => Animation[];
const one = <T extends Element>(sel: string, g: Element, f: (el: T) => Animation): Animation[] => {
  const el = g.querySelector<T>(sel);
  return el ? [f(el)] : [];
};
const glyphPlays: Record<string, Play> = {
  "lg-star": (g) => [g.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], { duration: 620, easing: "cubic-bezier(.3,.7,.2,1)" })],
  "lg-target": (g) =>
    one(".ring", g, (el) =>
      el.animate(
        [
          { transform: "scale(1)", opacity: 1 },
          { transform: "scale(1.5)", opacity: 0.25, offset: 0.45 },
          { transform: "scale(1)", opacity: 1 },
        ],
        { duration: 700, easing: "ease-out" },
      ),
    ),
  "lg-orbit": (g) => {
    const k: Keyframe[] = [],
      n = 36;
    for (let i = 0; i <= n; i++) {
      const a = (-2 * Math.PI * i) / n;
      k.push({ transform: "translate(" + (7 * Math.cos(a) - 7).toFixed(2) + "px," + (2.8 * Math.sin(a)).toFixed(2) + "px)" });
    }
    return one(".moon", g, (el) => el.animate(k, { duration: 1100, easing: "cubic-bezier(.45,.05,.55,.95)" }));
  },
  "lg-slider": (g) =>
    one(".knob", g, (el) =>
      el.animate([{ transform: "translateX(0)" }, { transform: "translateX(6px)", offset: 0.5 }, { transform: "translateX(0)" }], {
        duration: 900,
        easing: "cubic-bezier(.45,.05,.55,.95)",
      }),
    ),
  "lg-burst": (g) => [
    g.animate([{ transform: "rotate(0deg) scale(1)" }, { transform: "rotate(22deg) scale(1.18)", offset: 0.45 }, { transform: "rotate(45deg) scale(1)" }], {
      duration: 640,
      easing: "cubic-bezier(.3,.7,.2,1)",
    }),
  ],
  "lg-globe": (g) =>
    one(".mer", g, (el) => el.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(-1)" }], { duration: 760, easing: "cubic-bezier(.45,.05,.55,.95)" })),
  "lg-moon": (g) =>
    one(".ph", g, (el) =>
      el.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(-1)", offset: 0.5 }, { transform: "scaleX(1)" }], {
        duration: 1000,
        easing: "cubic-bezier(.45,.05,.55,.95)",
      }),
    ),
  "lg-pin": (g) => {
    const a = +(g.getAttribute("data-a") || 0);
    g.setAttribute("data-a", String(a + 45));
    return [g.animate([{ transform: "rotate(" + a + "deg)" }, { transform: "rotate(" + (a + 45) + "deg)" }], { duration: 560, easing: "cubic-bezier(.3,.7,.2,1)", fill: "forwards" })];
  },
};

function initLabelGlyphs(bag: Bag) {
  $$<SVGSVGElement>(".label .lg").forEach((g) => {
    const kind = Object.keys(glyphPlays).find((k) => g.classList.contains(k));
    const label = g.closest(".label");
    if (!kind || !label) return;
    let busy = false,
      seen = false;
    const anims: Animation[] = [];
    function play() {
      if (busy || !motionOK() || bag.disposed) return;
      busy = true;
      const list = glyphPlays[kind!](g);
      anims.push(...list);
      Promise.all(list.map((a) => a.finished))
        .catch(() => {})
        .then(() => {
          busy = false;
        });
    }
    bag.on(label, "pointerenter", (e: PointerEvent) => {
      if (e.pointerType === "mouse") play();
    });
    bag.watch(
      label,
      (v) => {
        if (v && !seen) {
          seen = true;
          bag.timeout(play, 150);
        }
      },
      "0px 0px -12% 0px",
    );
    bag.add(() => anims.forEach((a) => a.playState !== "finished" && a.cancel()));
  });
}

/* ---------- viewport registration marks ---------- */
function initRegMarks(bag: Bag) {
  const marks = $$<SVGSVGElement>(".reg svg");
  if (!marks.length) return;
  const wideMQ = window.matchMedia("(min-width: 1100px)");
  const SIGN = [1, -1, -1, 1];
  let k = 0,
    kv = 0,
    lastY = window.scrollY,
    lastT = 0,
    raf = 0;
  function set(a: number) {
    marks.forEach((m, i) => (m.style.transform = "rotate(" + (SIGN[i] * a).toFixed(2) + "deg)"));
  }
  function base() {
    const max = document.documentElement.scrollHeight - innerHeight;
    return max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) * 180 : 0;
  }
  function frame(now: number) {
    raf = 0;
    const dt = lastT ? Math.max(8, Math.min(64, now - lastT)) : 16;
    lastT = now;
    const y = window.scrollY,
      v = (y - lastY) / dt;
    lastY = y;
    const tgt = Math.max(-40, Math.min(40, v * 16));
    kv += (tgt - k) * 0.16;
    kv *= 0.74;
    k += kv;
    set(base() + k);
    if (Math.abs(k) > 0.05 || Math.abs(kv) > 0.05 || v !== 0) raf = bag.raf(frame);
    else lastT = 0;
  }
  function onScroll() {
    if (!wideMQ.matches) return;
    if (!motionOK()) {
      set(0);
      return;
    }
    if (!raf) raf = bag.raf(frame);
  }
  bag.on(window, "scroll", onScroll, { passive: true });
  if (motionOK()) set(base());
}

/** Behaviour every public page shares. */
export function initSite(bag: Bag): void {
  initNavScroll(bag);
  initKeys(bag);
  initSparkle(bag);
  initLabelGlyphs(bag);
  initRegMarks(bag);
  // arriving at /#id from another page: settle on the section once the page's own pieces have sized themselves
  const id = decodeURIComponent(location.hash.slice(1));
  if (id && /^[\w-]+$/.test(id) && document.getElementById(id)) bag.raf(() => bag.raf(() => scrollToId(id, false)));
  // the theme button lives in the persistent header
  const btn = $("#theme-btn");
  if (btn) bag.on(btn, "click", () => toggleTheme());
}
