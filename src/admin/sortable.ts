import { closest } from "./dom";

/*
 * Reorder a list by dragging its handle (pointer) or with the keyboard
 * (space/enter to pick up, arrows to move, space/escape to drop; alt+arrow
 * moves without picking up). Same behaviour as the mockup.
 */

export const EASE = "cubic-bezier(.2, .7, .2, 1)";

type Opts = {
  item: string;
  grid?: boolean;
  label?: (it: HTMLElement) => string;
  onEnd?: (order: string[], it: HTMLElement) => void;
};
type Env = { say(msg: string): void; motion(): boolean; signal: AbortSignal };

function flip(els: HTMLElement[], fn: () => void, motion: boolean) {
  const before = els.map((e) => e.getBoundingClientRect());
  fn();
  if (!motion) return;
  els.forEach((e, i) => {
    const a = e.getBoundingClientRect();
    const dx = before[i].left - a.left;
    const dy = before[i].top - a.top;
    if (dx || dy) e.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 200, easing: EASE });
  });
}

export function sortable(list: HTMLElement | null, o: Opts, env: Env): void {
  if (!list) return;
  const signal = env.signal;
  const items = () => Array.from(list.children).filter((c): c is HTMLElement => c instanceof HTMLElement && c.matches(o.item));
  const done = (it: HTMLElement) => {
    if (o.onEnd) o.onEnd(items().map((c) => c.getAttribute("data-id") || ""), it);
  };
  const name = (it: HTMLElement) => (o.label ? o.label(it) : "item");
  /** moving a focused element out and back in blurs it; that is not a drop */
  let moving = false;

  list.addEventListener(
    "pointerdown",
    (e) => {
      const h = closest<HTMLElement>(e.target, ".ad-handle");
      if (!h || !list.contains(h) || e.button !== 0) return;
      const it = closest<HTMLElement>(h, o.item);
      if (!it || it.parentNode !== list) return;
      e.preventDefault();
      try {
        h.setPointerCapture(e.pointerId);
      } catch {
        /* capture is optional */
      }
      const sx = e.clientX;
      const sy = e.clientY;
      const r0 = it.getBoundingClientRect();
      let lay = { x: r0.left, y: r0.top };
      let moved = false;
      it.classList.add("ad-dragging");
      list.classList.add("ad-sorting");
      const pos = (ev: PointerEvent) => {
        it.style.transform = `translate(${o.grid ? ev.clientX - sx - (lay.x - r0.left) : 0}px,${ev.clientY - sy - (lay.y - r0.top)}px)`;
      };
      const mv = (ev: PointerEvent) => {
        const all = items();
        const idx = all.indexOf(it);
        for (let i = 0; i < all.length; i++) {
          const s = all[i];
          if (s === it) continue;
          const r = s.getBoundingClientRect();
          const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
          const go = o.grid ? inside : i > idx ? ev.clientY > r.top + r.height / 2 : ev.clientY < r.top + r.height / 2;
          if (go) {
            const target = i > idx ? s.nextSibling : s;
            const others = all.filter((x) => x !== it);
            flip(others, () => list.insertBefore(it, target), env.motion());
            const t = it.style.transform;
            it.style.transform = "";
            const nr = it.getBoundingClientRect();
            lay = { x: nr.left, y: nr.top };
            it.style.transform = t;
            moved = true;
            break;
          }
        }
        pos(ev);
      };
      const up = () => {
        h.removeEventListener("pointermove", mv);
        h.removeEventListener("pointerup", up);
        h.removeEventListener("pointercancel", up);
        const t = it.style.transform;
        it.style.transform = "";
        if (env.motion() && t) it.animate([{ transform: t }, { transform: "none" }], { duration: 180, easing: EASE });
        it.classList.remove("ad-dragging");
        list.classList.remove("ad-sorting");
        if (moved) {
          const all = items();
          const label = name(it);
          const at = all.indexOf(it) + 1;
          done(it);
          env.say(`${label}, position ${at} of ${all.length}`);
        }
      };
      h.addEventListener("pointermove", mv);
      h.addEventListener("pointerup", up);
      h.addEventListener("pointercancel", up);
    },
    { signal },
  );

  list.addEventListener(
    "keydown",
    (e) => {
      const h = closest<HTMLElement>(e.target, ".ad-handle");
      if (!h || !list.contains(h)) return;
      const it = closest<HTMLElement>(h, o.item);
      if (!it) return;
      const grabbed = h.getAttribute("aria-pressed") === "true";
      const label = name(it);
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        h.setAttribute("aria-pressed", grabbed ? "false" : "true");
        env.say(grabbed ? `${label} dropped` : `${label} picked up. use arrow keys to move, space to drop`);
        if (grabbed) done(it);
        return;
      }
      if (e.key === "Escape" && grabbed) {
        e.stopPropagation();
        h.setAttribute("aria-pressed", "false");
        done(it);
        env.say(`${label} dropped`);
        return;
      }
      let dir = 0;
      if (e.key === "ArrowUp" || (o.grid && e.key === "ArrowLeft")) dir = -1;
      if (e.key === "ArrowDown" || (o.grid && e.key === "ArrowRight")) dir = 1;
      if (!dir || !(grabbed || e.altKey)) return;
      e.preventDefault();
      const all = items();
      const idx = all.indexOf(it);
      const ni = idx + dir;
      if (ni < 0 || ni >= all.length) return;
      moving = true;
      try {
        flip(all, () => list.insertBefore(it, dir > 0 ? all[ni].nextSibling : all[ni]), env.motion());
      } finally {
        moving = false;
      }
      h.focus({ preventScroll: false });
      env.say(`${label}, position ${ni + 1} of ${all.length}`);
      if (!grabbed) done(it);
    },
    { signal },
  );

  list.addEventListener(
    "focusout",
    (e) => {
      if (moving) return;
      const h = closest<HTMLElement>(e.target, ".ad-handle");
      const next = e.relatedTarget instanceof Node ? e.relatedTarget : null;
      if (h && h.getAttribute("aria-pressed") === "true" && !(next && list.contains(next))) {
        h.setAttribute("aria-pressed", "false");
        const it = closest<HTMLElement>(h, o.item);
        if (it) done(it);
      }
    },
    { signal },
  );
}

/** Drop target for files. */
export function bindDrop(el: HTMLElement | null, cb: (files: FileList) => void, signal: AbortSignal): void {
  if (!el || el.dataset.adDrop) return;
  el.dataset.adDrop = "1";
  el.addEventListener("dragover", (e) => { e.preventDefault(); el.classList.add("is-over"); }, { signal });
  el.addEventListener("dragleave", () => el.classList.remove("is-over"), { signal });
  el.addEventListener(
    "drop",
    (e) => {
      e.preventDefault();
      el.classList.remove("is-over");
      if (e.dataTransfer && e.dataTransfer.files.length) cb(e.dataTransfer.files);
    },
    { signal },
  );
}
