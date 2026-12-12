/*
 * Article page behaviours (mockup: post page script + the TOC and progress parts of the main script):
 * heading anchors that copy a link, footnote arrival highlight, sidenotes, code copy, the nested
 * table of contents, the reading progress bar, the health-check timeline replay, and client-side
 * navigation for the links inside the rendered Markdown.
 */

export type PostInitOptions = {
  /** client-side navigation for same-origin links inside the article body */
  navigate?: (href: string) => void;
};

const isEl = (t: EventTarget | null): t is Element => t instanceof Element;

export function init(root: HTMLElement, opts: PostInitOptions = {}): () => void {
  const offs: (() => void)[] = [];
  const timers = new Set<number>();
  const on = (target: EventTarget, type: string, fn: (e: Event) => void, o?: AddEventListenerOptions) => {
    target.addEventListener(type, fn, o);
    offs.push(() => target.removeEventListener(type, fn, o));
  };
  const later = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => { timers.delete(id); fn(); }, ms);
    timers.add(id);
    return id;
  };
  const cancel = (id: number) => { clearTimeout(id); timers.delete(id); };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionOK = () => !reduce.matches;
  const byHash = (href: string | null): HTMLElement | null => {
    if (!href || href.charAt(0) !== "#" || href.length < 2) return null;
    try { return document.getElementById(decodeURIComponent(href.slice(1))); } catch { return null; }
  };
  const scrollToEl = (el: Element) => el.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });

  /* ---------- heading anchors: copy a link to the section ---------- */
  const anchorTimers = new WeakMap<Element, number>();
  function copyAnchor(btn: HTMLElement) {
    const h = btn.parentElement;
    if (!h) return;
    const url = location.origin + location.pathname + "#" + encodeURIComponent(h.id);
    const done = (state: string) => {
      h.setAttribute("data-ax-state", state);
      btn.setAttribute("aria-label", state === "link copied" ? "Link copied" : "Couldn't copy link");
      const prev = anchorTimers.get(h);
      if (prev) cancel(prev);
      anchorTimers.set(h, later(() => {
        h.removeAttribute("data-ax-state");
        btn.setAttribute("aria-label", "Copy link to this section");
      }, 1400));
    };
    try {
      navigator.clipboard.writeText(url).then(() => done("link copied"), () => done("couldn't copy"));
    } catch { done("couldn't copy"); }
  }

  /* ---------- code copy ---------- */
  const copyTimers = new WeakMap<Element, number>();
  function copyCode(btn: HTMLElement) {
    const code = btn.closest(".code")?.querySelector("code");
    if (!code) return;
    const done = (label: string) => {
      btn.textContent = label;
      const prev = copyTimers.get(btn);
      if (prev) cancel(prev);
      copyTimers.set(btn, later(() => { btn.textContent = "copy"; }, 1500));
    };
    try {
      navigator.clipboard.writeText(code.textContent || "").then(() => done("copied"), () => done("couldn't copy"));
    } catch { done("couldn't copy"); }
  }

  /* ---------- footnotes: scroll there, brief highlight on arrival ---------- */
  function flash(target: HTMLElement) {
    const el = target.closest("li") || target.closest("p") || target;
    el.classList.add("ax-flash");
    later(() => el.classList.remove("ax-flash"), 1600);
  }

  /* ---------- one delegated click handler for the article ---------- */
  on(root, "click", e => {
    const t = e.target;
    if (!isEl(t)) return;
    const anchor = t.closest<HTMLElement>(".ax-anchor");
    if (anchor) { e.preventDefault(); copyAnchor(anchor); return; }
    const copy = t.closest<HTMLElement>(".code .copy");
    if (copy) { copyCode(copy); return; }
    const sn = t.closest<HTMLElement>(".sn-ref");
    if (sn) { sn.setAttribute("aria-expanded", String(sn.getAttribute("aria-expanded") !== "true")); return; }
    const a = t.closest<HTMLAnchorElement>("a[href]");
    if (!a || e.defaultPrevented) return;
    const me = e as MouseEvent;
    if (me.button !== 0 || me.metaKey || me.ctrlKey || me.shiftKey || me.altKey) return;
    const href = a.getAttribute("href") || "";
    if (href.charAt(0) === "#") {
      const el = byHash(href);
      if (!el) return;
      e.preventDefault();
      scrollToEl(el);
      if (a.matches(".ax-fnref a, .ax-back")) flash(el);
      return;
    }
    // links written in the Markdown (and older / newer) navigate without a full reload
    if (opts.navigate && a.closest(".a-body") && !a.target && !a.hasAttribute("download") && /^\/(?!\/)/.test(href)) {
      e.preventDefault();
      opts.navigate(href);
    }
  });

  /* ---------- table of contents ---------- */
  const tocLinks = Array.from(root.querySelectorAll<HTMLAnchorElement>(".toc a"));
  const heads = tocLinks.map(a => byHash(a.getAttribute("href")));
  // activation line sits TOC_OFF px from the top, then slides to the viewport
  // bottom over the last stretch of scroll so every section, including the
  // last one, becomes active before the page runs out
  const TOC_OFF = 120;
  let tocPin = -1, tocSettle = 0, tocQ = 0, tocSettled = true;
  function updateToc() {
    if (!heads.length) return;
    const vh = innerHeight, off = Math.min(TOC_OFF, vh * 0.3);
    const max = document.documentElement.scrollHeight - vh, y = window.scrollY;
    const span = vh - off, rest = max - y;
    const t = max <= 0 ? 1 : (rest >= span ? 0 : Math.min(1, Math.max(0, 1 - rest / Math.max(1, Math.min(span, max)))));
    const line = off + (vh - off) * t;
    let current = 0;
    heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top <= line + 1) current = i; });
    if (tocPin > -1) current = tocPin;
    tocLinks.forEach((a, i) => a.setAttribute("aria-current", i === current ? "true" : "false"));
  }
  function queueToc() { if (!tocQ) tocQ = requestAnimationFrame(() => { tocQ = 0; updateToc(); }); }
  if (tocLinks.length) {
    tocLinks.forEach((a, i) => {
      on(a, "click", () => {
        tocPin = i; tocSettled = false;
        cancel(tocSettle);
        tocSettle = later(() => { tocSettled = true; }, 200);
        queueToc();
      });
    });
    const releaseToc = () => { if (tocPin > -1) { tocPin = -1; queueToc(); } };
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(ev => {
      on(window, ev, e => {
        if (e.type === "pointerdown" && isEl(e.target) && e.target.closest(".toc")) return;
        releaseToc();
      }, { passive: true });
    });
    on(window, "scroll", () => {
      if (tocPin > -1) {
        if (tocSettled) tocPin = -1;
        else { cancel(tocSettle); tocSettle = later(() => { tocSettled = true; }, 200); }
      }
      queueToc();
    }, { passive: true });
    on(window, "resize", queueToc);
    updateToc();
  }

  /* ---------- reading progress ---------- */
  const bar = root.querySelector<HTMLElement>(".progress");
  if (bar) {
    const cssProgress = typeof CSS !== "undefined" && CSS.supports && CSS.supports("animation-timeline: scroll()");
    if (cssProgress) bar.classList.add("css");
    const jsProgress = () => {
      if (cssProgress && motionOK()) return;
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.transform = "scaleX(" + (max > 0 ? Math.min(1, window.scrollY / max) : 0) + ")";
    };
    on(window, "scroll", jsProgress, { passive: true });
    on(window, "resize", jsProgress);
    jsProgress();
  }

  /* ---------- health check timeline: replay (static final state without JS) ---------- */
  const hc = root.querySelector<HTMLElement>("[data-ax-hc]");
  let io: IntersectionObserver | null = null;
  let hcTimer = 0;
  if (hc) {
    const btn = hc.querySelector<HTMLButtonElement>(".ax-replay");
    const runs = Array.from(hc.querySelectorAll<HTMLElement>(".ax-hc-run"));
    let tick = 0, played = false;
    const stop = () => {
      cancel(hcTimer); hcTimer = 0;
      hc.classList.remove("ax-play");
      hc.querySelectorAll(".ax-pend").forEach(n => n.classList.remove("ax-pend"));
    };
    const step = () => {
      tick++;
      runs.forEach(r => {
        const end = Number(r.getAttribute("data-end"));
        if (tick <= end) r.querySelectorAll('.ax-d[data-i="' + tick + '"]').forEach(d => d.classList.remove("ax-pend"));
        if (tick === end) r.querySelector(".ax-hc-res")?.classList.remove("ax-pend");
      });
      if (tick < 30) hcTimer = later(step, 70);
      else stop();
    };
    const play = () => {
      if (reduce.matches) return;
      stop();
      played = true;
      hc.classList.add("ax-play");
      hc.querySelectorAll(".ax-d, .ax-hc-res").forEach(n => n.classList.add("ax-pend"));
      tick = 0;
      hcTimer = later(step, 250);
    };
    if (btn) {
      btn.hidden = false;
      on(btn, "click", play);
      offs.push(() => { btn.hidden = true; });
    }
    // first time it scrolls into view, play once; leaving the screen finishes it
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver(es => {
        es.forEach(en => {
          if (en.isIntersecting && !played && en.intersectionRatio > 0.6) play();
          else if (!en.isIntersecting && hcTimer) stop();
        });
      }, { threshold: [0, 0.6] });
      io.observe(hc);
    }
    offs.push(stop);
  }

  return () => {
    offs.forEach(f => f());
    timers.forEach(id => clearTimeout(id));
    timers.clear();
    if (tocQ) cancelAnimationFrame(tocQ);
    io?.disconnect();
  };
}
