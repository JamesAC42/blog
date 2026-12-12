import { $$, Bag, closestEl } from "./dom";

/*
 * Screenshot filmstrip: an opened project's screenshots in a band as wide as the
 * viewport, starting on the column's left edge. Mouse drag with momentum and
 * snapping (touch and wheel stay native), arrow keys, buttons, a draggable
 * progress thumb, and one set of corner brackets that glides between slides.
 */
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pad = (n: number) => (n < 10 ? "0" : "") + n;

export function initFilmstrips(bag: Bag): void {
  const gals = $$(".sg");
  if (!gals.length) return;
  const inst = gals.map((g) => initOne(g, bag)).filter((x): x is { layout: (keep: boolean) => void } => !!x);
  let rt = 0;
  bag.on(window, "resize", () => {
    bag.cancelRaf(rt);
    rt = bag.raf(() => inst.forEach((f) => f.layout(true)));
  });
}

function initOne(g: HTMLElement, bag: Bag) {
  const tr = g.querySelector<HTMLElement>(".sg-track"),
    ret = g.querySelector<HTMLElement>(".sg-ret");
  if (!tr || !ret) return null;
  const track = tr,
    reticle = ret;
  const slides = Array.from(track.querySelectorAll<HTMLElement>(".sg-slide"));
  const n = slides.length,
    one = n < 2;
  if (!n) return null;
  const cur = g.querySelector<HTMLElement>(".sg-cur"),
    cap = g.querySelector<HTMLElement>(".sg-cap");
  const prog = g.querySelector<HTMLElement>(".sg-prog"),
    thumb = g.querySelector<HTMLElement>(".sg-thumb");
  const prev = g.querySelector<HTMLButtonElement>(".sg-prev"),
    next = g.querySelector<HTMLButtonElement>(".sg-next");
  const row = g.closest("details");
  let active = -1,
    pos: number[] = [],
    ws: number[] = [],
    raf = 0,
    settleT = 0,
    gap = 0;
  g.classList.add("sg-on");
  if (one) g.classList.add("sg-one");
  bag.add(() => {
    g.classList.remove("sg-on", "sg-one");
    g.style.removeProperty("--sg-vw");
    g.style.removeProperty("--sg-off");
    g.style.removeProperty("--sg-line");
    g.style.removeProperty("--sg-pr");
  });

  function layout(keep: boolean) {
    const r = g.getBoundingClientRect();
    if (!r.width) return;
    const vw = document.documentElement.clientWidth;
    const host = g.closest(".grid") || g.closest(".frame") || document.body;
    const hr = host.getBoundingClientRect(),
      cs = getComputedStyle(host);
    const line = Math.max(0, Math.round(hr.left + parseFloat(cs.paddingLeft || "0")));
    g.style.setProperty("--sg-vw", vw + "px");
    g.style.setProperty("--sg-off", r.left + "px");
    g.style.setProperty("--sg-line", line + "px");
    const lastW = slides[n - 1].offsetWidth;
    g.style.setProperty("--sg-pr", Math.max(line, vw - line - lastW) + "px");
    gap = parseFloat(getComputedStyle(track).columnGap) || 0;
    const max = track.scrollWidth - track.clientWidth;
    pos = slides.map((s) => Math.max(0, Math.min(max, s.offsetLeft - line)));
    ws = slides.map((s) => s.offsetWidth);
    if (!keep) track.scrollLeft = 0;
    reticle.classList.remove("sg-glide");
    active = -1;
    update(keep ? null : 0, true);
    bag.raf(() => bag.raf(() => reticle.classList.add("sg-glide")));
  }

  function nearest(x: number) {
    let b = 0,
      bd = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(pos[i] - x);
      if (d < bd - 0.5) {
        bd = d;
        b = i;
      }
    }
    return b;
  }

  function place(i: number) {
    const s = slides[i],
      im = s.querySelector("img");
    if (!im) return;
    reticle.style.transform = "translate(" + s.offsetLeft + "px," + (s.offsetTop + im.offsetTop) + "px)";
    reticle.style.width = im.offsetWidth + "px";
    reticle.style.height = im.offsetHeight + "px";
  }

  function tick(el: HTMLElement | null) {
    if (!el) return;
    el.classList.remove("sg-tick");
    void el.offsetWidth;
    el.classList.add("sg-tick");
  }

  function setActive(i: number, quiet?: boolean) {
    if (i === active) return;
    active = i;
    place(i);
    slides.forEach((s, k) => {
      if (k === i) s.setAttribute("aria-current", "true");
      else s.removeAttribute("aria-current");
    });
    if (cur) {
      const sp = document.createElement("span");
      sp.textContent = pad(i + 1);
      cur.replaceChildren(sp);
      if (!quiet) tick(cur);
    }
    if (cap) {
      cap.textContent = slides[i].getAttribute("data-cap") || "";
      if (!quiet) tick(cap);
    }
    if (prev) prev.disabled = i === 0;
    if (next) next.disabled = i === n - 1;
  }

  function update(force?: number | null, quiet?: boolean) {
    raf = 0;
    if (!pos.length) return;
    const x = track.scrollLeft;
    for (let i = 0; i < n; i++) {
      const d = Math.min(1, Math.abs(pos[i] - x) / ((ws[i] || 1) + gap));
      slides[i].style.setProperty("--sg-d", one ? "0" : d.toFixed(3));
    }
    setActive(typeof force === "number" ? force : nearest(x), quiet);
    if (prog && thumb) {
      const max = track.scrollWidth - track.clientWidth,
        tw = prog.clientWidth;
      const th = Math.max(18, Math.round((tw * track.clientWidth) / Math.max(1, track.scrollWidth)));
      thumb.style.width = th + "px";
      thumb.style.transform = "translateX(" + (max > 0 ? ((tw - th) * x) / max : 0).toFixed(1) + "px)";
    }
  }
  function req() {
    if (!raf) raf = bag.raf(() => update());
  }

  function goTo(i: number) {
    i = Math.max(0, Math.min(n - 1, i));
    track.scrollTo({ left: pos[i], behavior: still() ? "auto" : "smooth" });
    if (still()) update();
  }

  let pendingDone: (() => void) | null = null;
  function settle(i: number) {
    const done = () => {
      bag.clearTimeout(settleT);
      track.removeEventListener("scrollend", done);
      pendingDone = null;
      track.classList.remove("sg-drag");
      req();
    };
    track.scrollTo({ left: pos[i], behavior: still() ? "auto" : "smooth" });
    if (still() || Math.abs(track.scrollLeft - pos[i]) < 1) {
      done();
      return;
    }
    if (pendingDone) track.removeEventListener("scrollend", pendingDone);
    pendingDone = done;
    track.addEventListener("scrollend", done);
    settleT = bag.timeout(done, 900);
  }
  bag.add(() => {
    if (pendingDone) track.removeEventListener("scrollend", pendingDone);
  });

  if (row)
    bag.on(row, "toggle", () => {
      if (!row.open) return;
      layout(false);
      bag.timeout(() => layout(true), 360);
    });
  if (!row || row.open) layout(false);
  if (one) return { layout };

  bag.on(track, "scroll", req, { passive: true });

  /* mouse drag; touch and wheel stay native */
  let a0 = 0,
    down = false,
    moved = false,
    sx = 0,
    ss = 0,
    lx = 0,
    lt = 0,
    v = 0;
  bag.on(track, "pointerdown", (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    e.preventDefault();
    track.focus({ preventScroll: true });
    a0 = active;
    down = true;
    moved = false;
    sx = lx = e.clientX;
    ss = track.scrollLeft;
    lt = e.timeStamp;
    v = 0;
  });
  bag.on(track, "pointermove", (e: PointerEvent) => {
    if (!down) return;
    const dx = e.clientX - sx;
    if (!moved && Math.abs(dx) > 4) {
      moved = true;
      bag.clearTimeout(settleT);
      track.classList.add("sg-drag");
      try {
        track.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    }
    if (!moved) return;
    track.scrollLeft = ss - dx;
    const dt = e.timeStamp - lt;
    if (dt > 0) v = 0.7 * ((e.clientX - lx) / dt) + 0.3 * v;
    lx = e.clientX;
    lt = e.timeStamp;
  });
  function end(e: PointerEvent) {
    if (!down) return;
    down = false;
    if (moved) {
      if (e.timeStamp - lt > 90) v = 0;
      const target = track.scrollLeft - (still() ? 0 : v * 220);
      let i = nearest(target);
      const dragged = track.scrollLeft - ss;
      if (i === a0 && Math.abs(dragged) > 60) i = a0 + (dragged > 0 ? 1 : -1);
      settle(Math.max(0, Math.min(n - 1, i)));
    } else if (e.type === "pointerup") {
      const s = closestEl(e.target, ".sg-slide");
      const k = s ? slides.indexOf(s) : -1;
      if (k > -1 && k !== active) goTo(k);
    }
  }
  bag.on(track, "pointerup", end);
  bag.on(track, "pointercancel", end);
  bag.on(
    track,
    "click",
    (e: MouseEvent) => {
      if (moved) {
        e.preventDefault();
        e.stopPropagation();
        moved = false;
      }
    },
    true,
  );
  bag.on(track, "dragstart", (e: DragEvent) => e.preventDefault());

  bag.on(track, "keydown", (e: KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(active + (e.key === "ArrowRight" ? 1 : -1));
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      goTo(e.key === "Home" ? 0 : n - 1);
    }
  });
  if (prev) bag.on(prev, "click", () => goTo(active - 1));
  if (next) bag.on(next, "click", () => goTo(active + 1));

  /* progress track: click or drag the thumb */
  if (prog && thumb) {
    let pd = false;
    const seek = (e: PointerEvent) => {
      const r = prog.getBoundingClientRect(),
        th = thumb.offsetWidth;
      const f = Math.max(0, Math.min(1, (e.clientX - r.left - th / 2) / Math.max(1, r.width - th)));
      track.scrollLeft = f * (track.scrollWidth - track.clientWidth);
    };
    bag.on(prog, "pointerdown", (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      pd = true;
      bag.clearTimeout(settleT);
      track.classList.add("sg-drag");
      try {
        prog.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
      seek(e);
    });
    bag.on(prog, "pointermove", (e: PointerEvent) => {
      if (pd) seek(e);
    });
    const pend = () => {
      if (!pd) return;
      pd = false;
      settle(nearest(track.scrollLeft));
    };
    bag.on(prog, "pointerup", pend);
    bag.on(prog, "pointercancel", pend);
  }
  return { layout };
}
