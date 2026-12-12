import { $, $$, Bag, closestEl, svgEl, glyphSvg } from "./dom";

/*
 * "before": a year ruler in the gutter. It spans from this year (or the newest
 * row) down to the oldest row; a marker sits at the hovered / focused / open
 * row's year and a dotted connector runs to that row.
 */
export function initRuler(bag: Bag): void {
  const box = $("#before .ruler"),
    sec = $("#before"),
    list = $("#before .rows"),
    lab = $("#l-before");
  if (!box || !sec || !list || !lab) return;
  const rows = $$<HTMLDetailsElement>("details.row", list);
  const years = rows.map((d) => Number(d.dataset.year) || NaN);
  const known = years.filter((y) => !isNaN(y));
  if (!rows.length || !known.length) return;
  // a row without a year takes the year of the row above it (or the newest)
  for (let i = 0; i < years.length; i++) if (isNaN(years[i])) years[i] = i > 0 ? years[i - 1] : Math.max(...known);
  const Y0 = Math.max(new Date().getFullYear(), ...known),
    Y1 = Math.min(...known),
    SPAN = Math.max(1, Y0 - Y1);

  box.replaceChildren();
  bag.add(() => {
    box.replaceChildren();
    box.classList.add("cold");
  });
  const line = document.createElement("div");
  line.className = "rl-line";
  box.appendChild(line);
  const yearEls: Record<number, HTMLElement> = {};
  for (let y = Y0; y >= Y1; y--) {
    const t = document.createElement("div");
    t.className = "rl-t rl-maj";
    t.style.top = (((Y0 - y) / SPAN) * 100).toFixed(3) + "%";
    const l = document.createElement("span");
    l.className = "rl-y";
    l.textContent = String(y);
    t.appendChild(l);
    box.appendChild(t);
    yearEls[y] = t;
    if (y > Y1) {
      const m = document.createElement("div");
      m.className = "rl-t rl-min";
      m.style.top = (((Y0 - y + 0.5) / SPAN) * 100).toFixed(3) + "%";
      box.appendChild(m);
    }
  }
  const cn = svgEl("svg", { class: "rl-cn", "aria-hidden": "true", focusable: "false" });
  const cnPath = svgEl("path");
  cn.appendChild(cnPath);
  box.appendChild(cn);
  const mkWrap = document.createElement("div");
  mkWrap.className = "rl-mk";
  mkWrap.appendChild(glyphSvg("gl-tri", "", "0 0 7 8"));
  box.appendChild(mkWrap);
  // rows that share a year step down through that year, newest first
  const byYear: Record<number, number> = {};
  years.forEach((yr) => (byYear[yr] = (byYear[yr] || 0) + 1));
  const seen: Record<number, number> = {};
  const frac = rows.map((_, i) => {
    const yr = years[i],
      k = (seen[yr] = (seen[yr] || 0) + 1);
    return (Y0 - yr + ((k - 1) / byYear[yr]) * 0.45) / SPAN;
  });
  let hov: HTMLDetailsElement | null = null,
    foc: HTMLDetailsElement | null = null,
    H = 0,
    top = 0;
  const cssD = typeof CSS !== "undefined" && CSS.supports && CSS.supports("d", 'path("M0 0")');
  function active() {
    if (hov) return hov;
    if (foc) return foc;
    for (const r of rows) if (r.open) return r;
    return rows[0];
  }
  function geometry() {
    if (!box!.offsetParent) return false;
    const sr = sec!.getBoundingClientRect(),
      lr = list!.getBoundingClientRect(),
      br = lab!.getBoundingClientRect();
    top = Math.max(lr.top, br.bottom + 22) - sr.top;
    H = Math.max(60, lr.bottom - sr.top - top - 10);
    box!.style.top = top.toFixed(1) + "px";
    box!.style.height = H.toFixed(1) + "px";
    return true;
  }
  function paint() {
    if (!geometry()) return;
    const d = active(),
      i = rows.indexOf(d),
      yr = years[i];
    const my = frac[i] * H;
    mkWrap.style.transform = "translateY(" + my.toFixed(1) + "px)";
    Object.keys(yearEls).forEach((k) => yearEls[+k].classList.toggle("on", +k === yr));
    const sum = d.querySelector("summary");
    if (!sum) return;
    const sr = sum.getBoundingClientRect(),
      bt = box!.getBoundingClientRect().top;
    const ry = sr.top + Math.min(sr.height, 44) / 2 - bt;
    const dd = "M48 " + my.toFixed(1) + " H112 L140 " + ry.toFixed(1) + " H156";
    if (cssD) cnPath.style.setProperty("d", 'path("' + dd + '")');
    else cnPath.setAttribute("d", dd);
  }
  let q = 0;
  function queue() {
    if (!q)
      q = bag.raf(() => {
        q = 0;
        paint();
      });
  }
  bag.on(list, "pointerover", (e: PointerEvent) => {
    const d = closestEl<HTMLDetailsElement>(e.target, "details.row");
    if (d && d !== hov) {
      hov = d;
      queue();
    }
  });
  bag.on(list, "pointerleave", () => {
    hov = null;
    queue();
  });
  bag.on(list, "focusin", (e: FocusEvent) => {
    const d = closestEl<HTMLDetailsElement>(e.target, "details.row");
    if (d) {
      foc = d;
      queue();
    }
  });
  bag.on(list, "focusout", () => {
    foc = null;
    queue();
  });
  rows.forEach((d) => bag.on(d, "toggle", queue));
  if ("ResizeObserver" in window) bag.observe(new ResizeObserver(queue)).observe(list);
  bag.on(window, "resize", queue);
  bag.on(window, "load", queue);
  paint();
  bag.raf(() => bag.raf(() => box.classList.remove("cold")));
}
