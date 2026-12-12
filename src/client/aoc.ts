/*
 * Advent of Code star strips: one delegated set of handlers for every strip on the page
 * (hover / focus reads a day into the fixed readout, arrow keys move between days), plus the
 * home strip's link into the articles index. The strips themselves are rendered on the server.
 */
import { readHTML } from "@/components/post/aoc-markup";

export type AocInitOptions = { navigate?: (href: string) => void };

const isEl = (t: EventTarget | null): t is Element => t instanceof Element;

function readFor(li: Element): string {
  return readHTML(Number(li.getAttribute("data-d")), Number(li.getAttribute("data-s")), li.classList.contains("lock"));
}

export function init(scope: Document | HTMLElement, opts: AocInitOptions = {}): () => void {
  const offs: (() => void)[] = [];
  const on = (target: EventTarget, type: string, fn: (e: Event) => void) => {
    target.addEventListener(type, fn);
    offs.push(() => target.removeEventListener(type, fn));
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionOK = () => !reduce.matches;
  const strip = (li: Element) => li.closest(".aoc");
  const liOf = (t: EventTarget | null) => (isEl(t) ? t.closest(".stars li") : null);

  function show(li: Element) {
    const r = strip(li)?.querySelector(".aoc-read");
    if (!r) return;
    r.innerHTML = readFor(li);
    r.classList.add("on");
    const svg = li.firstElementChild;
    if (motionOK() && svg) svg.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(90deg)" }], { duration: 280, easing: "cubic-bezier(.3,.7,.2,1)" });
  }
  function rest(s: Element | null) {
    const r = s?.querySelector(".aoc-read");
    if (!s || !r) return;
    const d = Number(r.getAttribute("data-rest"));
    const li = s.querySelector('.stars li[data-d="' + d + '"]');
    if (li) r.innerHTML = readFor(li);
    r.classList.remove("on");
  }

  on(scope, "pointerover", e => {
    const l = liOf(e.target), rel = (e as PointerEvent).relatedTarget;
    if (l && !(rel instanceof Node && l.contains(rel))) show(l);
  });
  on(scope, "pointerout", e => {
    const l = liOf(e.target), rel = (e as PointerEvent).relatedTarget;
    if (!l || (rel instanceof Node && l.contains(rel))) return;
    const to = liOf(rel);
    if (!to && document.activeElement !== l) rest(strip(l));
  });
  on(scope, "focusin", e => { const l = liOf(e.target); if (l) show(l); });
  on(scope, "focusout", e => { const l = liOf(e.target); if (l) rest(strip(l)); });
  on(scope, "keydown", e => {
    const ke = e as KeyboardEvent;
    const l = liOf(ke.target);
    if (!l || !l.parentElement) return;
    // the home strip opens the articles index on Enter
    const link = l.closest<HTMLElement>(".aoc-link[data-href]");
    if (ke.key === "Enter" && link && opts.navigate) { ke.preventDefault(); opts.navigate(link.getAttribute("data-href") || "/articles"); return; }
    const all = Array.from(l.parentElement.children) as HTMLElement[];
    const i = all.indexOf(l as HTMLElement), k = ke.key;
    let j = -1;
    if (k === "ArrowRight" || k === "ArrowDown") j = Math.min(all.length - 1, i + 1);
    else if (k === "ArrowLeft" || k === "ArrowUp") j = Math.max(0, i - 1);
    else if (k === "Home") j = 0;
    else if (k === "End") j = all.length - 1;
    if (j < 0) return;
    ke.preventDefault();
    all.forEach((o, n) => { o.tabIndex = n === j ? 0 : -1; });
    all[j].focus();
  });

  /* home strip: a click anywhere on it (or its count link) opens the index filtered to the series */
  on(scope, "click", e => {
    const t = e.target;
    if (!isEl(t) || e.defaultPrevented) return;
    const s = t.closest<HTMLElement>(".aoc-link[data-href]");
    if (!s || !opts.navigate) return;
    const me = e as MouseEvent;
    const a = t.closest("a");
    if (a && (me.metaKey || me.ctrlKey || me.shiftKey || me.altKey || me.button !== 0)) return;
    e.preventDefault();
    opts.navigate((a && a.getAttribute("href")) || s.getAttribute("data-href") || "/articles");
  });

  /* the today ring pauses while the home strip is off screen */
  const root = scope instanceof Document ? scope : scope.ownerDocument;
  const homes = Array.from(root.querySelectorAll<HTMLElement>(".aoc.aoc-link"));
  let io: IntersectionObserver | null = null;
  if (homes.length && "IntersectionObserver" in window) {
    io = new IntersectionObserver(ents => ents.forEach(en => en.target.classList.toggle("off", !en.isIntersecting)));
    homes.forEach(h => io!.observe(h));
  }

  return () => {
    offs.forEach(f => f());
    io?.disconnect();
  };
}
