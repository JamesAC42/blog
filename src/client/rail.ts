import { $, $$, Bag, motionOK } from "./dom";
import { scrollToId } from "./site";

/*
 * Left scroll rail (home, wide screens): one tick per rendered section at the
 * scroll position where that section starts, labelled with its section number.
 */
export function initRail(bag: Bag): void {
  const home = document.getElementById("home");
  const rail = $(".rail");
  const railFill = rail && $(".fill", rail);
  if (!home || !rail || !railFill) return;
  const railSecs = $$(":scope > .section", home);
  const cssRail = typeof CSS !== "undefined" && CSS.supports && CSS.supports("animation-timeline: scroll()");
  if (cssRail) rail.classList.add("css");
  rail.querySelectorAll(".tk").forEach((t) => t.remove());
  const railTicks = railSecs.map((sec) => {
    const t = document.createElement("span");
    t.className = "tk";
    const num = document.createElement("i");
    num.textContent = sec.id === "hello" ? "00" : (sec.querySelector(".label .ix")?.textContent || "").trim();
    t.appendChild(num);
    rail.appendChild(t);
    return t;
  });
  bag.add(() => {
    railTicks.forEach((t) => t.remove());
    rail.classList.remove("ready");
  });
  let railStops: number[] = [],
    railAct: number[] = [],
    railQ = 0;

  function updateRail() {
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    if (!(cssRail && motionOK())) railFill!.style.transform = "scaleY(" + p + ")";
    let cur = 0;
    railStops.forEach((f, i) => {
      if (p >= f - 0.002) cur = railAct[i];
    });
    railTicks.forEach((t, i) => t.classList.toggle("on", i === cur));
  }
  function layoutRail() {
    const h = rail!.clientHeight;
    const max = document.documentElement.scrollHeight - innerHeight;
    railAct = [];
    railSecs.forEach((s, i) => {
      const on = s.getClientRects().length > 0;
      railTicks[i].hidden = !on;
      if (on) railAct.push(i);
    });
    railStops = railAct.map((i) => {
      const y = railSecs[i].getBoundingClientRect().top + window.scrollY - 40;
      return max > 0 ? Math.max(0, Math.min(1, y / max)) : 0;
    });
    // short sections near the end can share the bottom stop: keep ticks apart
    const gap = 0.035,
      n = railStops.length;
    for (let i = n - 1; i >= 0; i--) railStops[i] = Math.min(railStops[i], i === n - 1 ? 1 : railStops[i + 1] - gap);
    for (let j = 1; j < n; j++) railStops[j] = Math.max(railStops[j], railStops[j - 1] + 0.004);
    railStops.forEach((f, i) => {
      if (h) railTicks[railAct[i]].style.transform = "translateY(" + (f * h).toFixed(1) + "px)";
    });
    updateRail();
    if (h && !rail!.classList.contains("ready")) bag.raf(() => rail!.classList.add("ready"));
  }
  function queueRail() {
    if (!railQ)
      railQ = bag.raf(() => {
        railQ = 0;
        layoutRail();
      });
  }
  bag.on(window, "scroll", updateRail, { passive: true });
  bag.on(window, "resize", queueRail);
  bag.on(window, "anilistchange", queueRail);
  bag.on(window, "load", layoutRail);
  if ("ResizeObserver" in window) bag.observe(new ResizeObserver(queueRail)).observe(home);
  $$<HTMLDetailsElement>("details.row", home).forEach((d) => {
    bag.on(d, "toggle", () => {
      // follow the open/close animation frame by frame, then settle
      const until = performance.now() + 380;
      const follow = () => {
        layoutRail();
        if (performance.now() < until) bag.raf(follow);
      };
      follow();
    });
  });
  bag.on(rail, "click", (e: MouseEvent) => {
    const r = rail.getBoundingClientRect(),
      y = e.clientY - r.top;
    let best = 0,
      bd = Infinity;
    railAct.forEach((ti, i) => {
      const ty = railTicks[ti].getBoundingClientRect().top - r.top,
        d = Math.abs(ty - y);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    if (!railAct.length) return;
    const sec = railSecs[railAct[best]];
    const max = document.documentElement.scrollHeight - innerHeight;
    const natural = sec.getBoundingClientRect().top + window.scrollY - 40;
    if (max > 0 && natural >= max - 2 && best < railAct.length - 1) {
      window.scrollTo({ top: Math.ceil(railStops[best] * max) + 1, behavior: motionOK() ? "smooth" : "auto" });
    } else scrollToId(sec.id, true);
  });
  layoutRail();
}
