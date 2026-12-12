/*
 * Articles index (mockup: the AR module). The server renders the initial state from the URL;
 * this takes over with the same data: instant search and filters, sort, series rows that open,
 * paging with view transitions, and the state mirrored into the URL.
 */
import {
  READOUT_COLS,
  captionHTML,
  filtered,
  filtersHTML,
  hrefFor,
  listHTML,
  normalize,
  pagesFor,
  readoutLit,
  readoutStr,
  rowsFor,
  type ArState,
  type ArticlesData,
} from "@/components/post/articles-markup";

export type { ArticlesData };
export type ArticlesInitOptions = { navigate?: (href: string) => void };

const isEl = (t: EventTarget | null): t is Element => t instanceof Element;

/** typing never triggers shortcuts */
function keyBlocked(e: KeyboardEvent): boolean {
  const t = e.target;
  return isEl(t) && ((t as HTMLElement).isContentEditable || !!t.closest("input, textarea, select, [contenteditable], .cm-editor"));
}

/** The dot-matrix count: repaints column by column, left to right. */
function makeReadout(svg: SVGSVGElement | null, motionOK: () => boolean, timers: Set<number>, initial: number) {
  if (!svg) return () => {};
  const dots: SVGCircleElement[][] = [];
  svg.querySelectorAll<SVGCircleElement>("circle").forEach(c => {
    const col = Number(c.getAttribute("data-c")), row = Number(c.getAttribute("data-r"));
    (dots[col] = dots[col] || [])[row] = c;
  });
  // the server painted the first value
  let shown: string | null = readoutStr(initial);
  const local: number[] = [];
  const paintCol = (str: string, c: number, mode?: "hd") => {
    if (c === 5 || !dots[c]) return;
    for (let r = 0; r < 7; r++) {
      const el = dots[c][r];
      if (el) el.setAttribute("class", mode === "hd" ? "hd" : readoutLit(str, c, r) ? "on" : "");
    }
  };
  return (n: number) => {
    const str = readoutStr(n);
    if (str === shown) return;
    local.forEach(id => { clearTimeout(id); timers.delete(id); });
    local.length = 0;
    if (shown === null || !motionOK()) {
      for (let c = 0; c < READOUT_COLS; c++) paintCol(str, c);
      shown = str;
      return;
    }
    shown = str;
    for (let k = 0; k <= READOUT_COLS; k++) {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (k < READOUT_COLS) paintCol(str, k, "hd");
        if (k > 0) paintCol(str, k - 1);
      }, k * 26);
      timers.add(id);
      local.push(id);
    }
  };
}

export function init(main: HTMLElement, data: ArticlesData, opts: ArticlesInitOptions = {}): () => void {
  const listEl = main.querySelector<HTMLElement>("#ar-list");
  const pagerEl = main.querySelector<HTMLElement>("#ar-pager");
  const qEl = main.querySelector<HTMLInputElement>("#ar-q");
  const capEl = main.querySelector<HTMLElement>("#ar-count");
  const headEl = main.querySelector<HTMLElement>(".ar-head");
  if (!listEl || !pagerEl || !qEl || !capEl || !headEl) return () => {};
  const list = listEl, pager = pagerEl, q = qEl, cap = capEl, head = headEl;
  const filtEl = main.querySelector<HTMLElement>("#ar-filters");
  const sortBtns = Array.from(main.querySelectorAll<HTMLButtonElement>(".ar-sort button"));

  const offs: (() => void)[] = [];
  const timers = new Set<number>();
  const on = (target: EventTarget, type: string, fn: (e: Event) => void) => {
    target.addEventListener(type, fn);
    offs.push(() => target.removeEventListener(type, fn));
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionOK = () => !reduce.matches;
  const canVT = typeof document.startViewTransition === "function";
  const root = document.documentElement;
  const url = new URL(location.href);
  const last = (k: string) => { const all = url.searchParams.getAll(k); return all.length ? all[all.length - 1] : null; };
  const st: ArState = normalize(data, { q: q.value || last("q"), cat: last("cat"), sort: last("sort"), page: last("page") });
  const setReadout = makeReadout(main.querySelector<SVGSVGElement>(".ar-readout svg"), motionOK, timers, filtered(data, st).length);
  const openSeries: Record<string, boolean> = {};
  let alive = true;

  function syncUrl() {
    const href = hrefFor(st);
    if (location.pathname + location.search !== href) history.replaceState(history.state, "", href);
  }

  function render() {
    const n = rowsFor(data, st).length;
    st.page = Math.min(st.page, pagesFor(n) - 1);
    if (filtEl) filtEl.innerHTML = filtersHTML(data, st);
    sortBtns.forEach(b => b.setAttribute("aria-pressed", String(b.getAttribute("data-sort") === st.sort)));
    setReadout(filtered(data, st).length);
    cap.textContent = captionHTML(data, st);
    const out = listHTML(data, st, openSeries);
    list.innerHTML = out.list;
    pager.innerHTML = out.pager;
    syncUrl();
  }

  function vt(fn: () => void, dir?: "fwd" | "back") {
    if (!canVT || !motionOK()) { fn(); return; }
    root.classList.add("vt-page");
    root.dataset.pageDir = dir || "";
    list.style.viewTransitionName = "ar-list";
    pager.style.viewTransitionName = "ar-pager";
    const t = document.startViewTransition(() => { if (alive) fn(); });
    t.finished.finally(() => {
      list.style.viewTransitionName = "";
      pager.style.viewTransitionName = "";
      root.classList.remove("vt-page");
      delete root.dataset.pageDir;
    });
  }
  function keepTop() {
    const r = head.getBoundingClientRect();
    if (r.bottom < 0 || list.getBoundingClientRect().top > innerHeight) {
      window.scrollTo({ top: window.scrollY + list.getBoundingClientRect().top - 72, behavior: "auto" });
    }
  }
  function go(target: number) {
    const pages = pagesFor(rowsFor(data, st).length);
    const p = Math.max(0, Math.min(pages - 1, target));
    if (p === st.page) return;
    const dir = p > st.page ? "fwd" : "back";
    st.page = p;
    vt(() => { render(); keepTop(); }, dir);
  }
  function set<K extends "filter" | "sort">(k: K, v: ArState[K]) {
    if (st[k] === v) return;
    st[k] = v;
    st.page = 0;
    vt(render);
  }

  if (filtEl) on(filtEl, "click", e => {
    const b = isEl(e.target) ? e.target.closest("button[data-filter]") : null;
    if (!b) return;
    e.preventDefault();
    set("filter", b.getAttribute("data-filter") || "all");
  });
  sortBtns.forEach(b => on(b, "click", e => {
    e.preventDefault();
    set("sort", b.getAttribute("data-sort") === "read" ? "read" : "new");
  }));
  on(q, "input", () => { st.q = q.value.slice(0, 100); st.page = 0; render(); });
  if (q.form) on(q.form, "submit", e => e.preventDefault());
  on(q, "keydown", e => {
    const ke = e as KeyboardEvent;
    if (ke.key === "Escape") {
      ke.preventDefault();
      if (q.value) { q.value = ""; st.q = ""; st.page = 0; render(); } else q.blur();
    } else if (ke.key === "Enter") {
      ke.preventDefault();
      list.querySelector<HTMLElement>(".ar-go")?.focus();
    }
  });
  on(pager, "click", e => {
    const b = isEl(e.target) ? e.target.closest<HTMLButtonElement>("button[data-p]") : null;
    if (!b) return;
    e.preventDefault();
    if (b.disabled) return;
    const v = b.getAttribute("data-p");
    go(v === "prev" ? st.page - 1 : v === "next" ? st.page + 1 : Number(v));
  });
  on(list, "click", e => {
    const t = e.target;
    if (!isEl(t)) return;
    if (t.closest("[data-clear]")) {
      q.value = ""; st.q = ""; st.filter = "all"; st.page = 0;
      render();
      q.focus();
      return;
    }
    const b = t.closest<HTMLButtonElement>("button[data-series]");
    if (b) {
      const id = b.getAttribute("data-series") || "", open = !openSeries[id];
      openSeries[id] = open;
      b.setAttribute("aria-expanded", String(open));
      b.parentElement?.classList.toggle("open", open);
      const ul = document.getElementById(b.getAttribute("aria-controls") || "");
      if (!ul) return;
      ul.hidden = !open;
      if (open && motionOK()) ul.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.2,.7,.2,1)" });
      return;
    }
    // rows open their post without a full reload
    const a = t.closest<HTMLAnchorElement>("a.ar-go");
    const me = e as MouseEvent;
    if (a && opts.navigate && me.button === 0 && !me.metaKey && !me.ctrlKey && !me.shiftKey && !me.altKey) {
      e.preventDefault();
      opts.navigate(a.getAttribute("href") || "/articles");
    }
  });
  on(document, "keydown", e => {
    const ke = e as KeyboardEvent;
    if (ke.metaKey || ke.ctrlKey || ke.altKey || ke.defaultPrevented) return;
    if (keyBlocked(ke)) return;
    if (ke.key === "/") { ke.preventDefault(); q.focus(); q.select(); return; }
    if (isEl(ke.target) && ke.target.closest(".stars")) return;
    if (ke.key === "ArrowLeft") { ke.preventDefault(); go(st.page - 1); }
    else if (ke.key === "ArrowRight") { ke.preventDefault(); go(st.page + 1); }
  });

  // the server already rendered this state; only clean up the URL (e.g. "?q=" from a form submit)
  syncUrl();

  return () => {
    alive = false;
    offs.forEach(f => f());
    timers.forEach(id => clearTimeout(id));
    timers.clear();
  };
}
