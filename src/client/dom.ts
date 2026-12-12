/* Small DOM helpers shared by the public site's client modules. */

export const SVGNS = "http://www.w3.org/2000/svg";

export function $<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T | null {
  return root.querySelector<T>(sel);
}
export function $$<T extends Element = HTMLElement>(sel: string, root: ParentNode = document): T[] {
  return Array.from(root.querySelectorAll<T>(sel));
}

const reducedMQ = () => window.matchMedia("(prefers-reduced-motion: reduce)");
export const motionOK = () => !reducedMQ().matches;

export function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVGNS, tag);
  for (const k of Object.keys(attrs)) el.setAttribute(k, String(attrs[k]));
  return el;
}

/** <svg><use href="#id"/></svg> for a sprite glyph. */
export function glyphSvg(id: string, cls: string, vb = "0 0 16 16"): SVGSVGElement {
  const s = svgEl("svg", { class: cls, viewBox: vb, "aria-hidden": "true", focusable: "false" });
  s.appendChild(svgEl("use", { href: "#" + id }));
  return s;
}

export function closestEl<T extends Element = HTMLElement>(target: EventTarget | null, sel: string): T | null {
  return target instanceof Element ? target.closest<T>(sel) : null;
}

/**
 * Collects everything a module sets up (listeners, timers, frames, observers,
 * animations, nodes it added) so one call releases it all.
 */
export class Bag {
  private fns: (() => void)[] = [];
  private timers = new Set<number>();
  private frames = new Set<number>();
  disposed = false;

  add(fn: () => void): void {
    this.fns.push(fn);
  }
  on<K extends keyof WindowEventMap>(t: Window, type: K, fn: (e: WindowEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on<K extends keyof DocumentEventMap>(t: Document, type: K, fn: (e: DocumentEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on<K extends keyof HTMLElementEventMap>(t: Element, type: K, fn: (e: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions | boolean): void;
  on(t: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions | boolean): void;
  on(t: EventTarget, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions | boolean): void {
    t.addEventListener(type, fn, opts);
    this.fns.push(() => t.removeEventListener(type, fn, opts));
  }
  mq(q: MediaQueryList, fn: () => void): void {
    q.addEventListener("change", fn);
    this.fns.push(() => q.removeEventListener("change", fn));
  }
  timeout(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }
  clearTimeout(id: number): void {
    window.clearTimeout(id);
    this.timers.delete(id);
  }
  raf(fn: (t: number) => void): number {
    const id = requestAnimationFrame((t) => {
      this.frames.delete(id);
      if (!this.disposed) fn(t);
    });
    this.frames.add(id);
    return id;
  }
  cancelRaf(id: number): void {
    cancelAnimationFrame(id);
    this.frames.delete(id);
  }
  observe<T extends { disconnect(): void }>(o: T): T {
    this.fns.push(() => o.disconnect());
    return o;
  }
  /** IntersectionObserver callback per entry; calls cb(true) when unsupported. */
  watch(el: Element, cb: (visible: boolean) => void, margin?: string): void {
    if (!("IntersectionObserver" in window)) {
      cb(true);
      return;
    }
    const io = new IntersectionObserver((ents) => ents.forEach((en) => cb(en.isIntersecting)), { rootMargin: margin || "0px" });
    io.observe(el);
    this.observe(io);
  }
  node<T extends Node>(n: T): T {
    this.fns.push(() => n.parentNode?.removeChild(n));
    return n;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.timers.forEach((id) => window.clearTimeout(id));
    this.frames.forEach((id) => cancelAnimationFrame(id));
    this.timers.clear();
    this.frames.clear();
    const fns = this.fns.splice(0);
    for (let i = fns.length - 1; i >= 0; i--) {
      try {
        fns[i]();
      } catch {
        /* keep releasing the rest */
      }
    }
  }
}
