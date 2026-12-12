/*
 * Small helpers shared by the admin modules: escaping, number formatting, the
 * glyphs, the dot-matrix numerals, sparklines and the label barcode. Pure
 * functions; safe to import on the server (the shell is rendered there too).
 */

export function esc(s: unknown): string {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}
export function clone<T>(o: T): T {
  return JSON.parse(JSON.stringify(o)) as T;
}
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function rng(seed: number): () => number {
  let x = seed || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 10000) / 10000;
  };
}
export function fmt(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
export function pad(n: number): string {
  return (n < 10 ? "0" : "") + n;
}
export function wc(s: string): number {
  const m = String(s).trim().match(/\S+/g);
  return m ? m.length : 0;
}
/** Lowercase slug for ids (projects, categories). */
export function slug(s: string, max = 40): string {
  return String(s)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}
/** A slug of `name` that is not in `taken`. */
export function uniqueSlug(name: string, taken: Iterable<string>, fallback: string, max = 40): string {
  const set = new Set(taken);
  const base = slug(name, max) || fallback;
  if (!set.has(base)) return base;
  for (let i = 2; ; i++) {
    const s = `${base.slice(0, max - String(i).length - 1)}-${i}`;
    if (!set.has(s)) return s;
  }
}

const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DOW = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** "sat 12 dec 2026" */
export function longDate(d: Date): string {
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`;
}
/** "12 dec 2026" from an ISO date */
export function shortDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || "");
  return m ? `${+m[3]} ${MON[+m[2] - 1]} ${m[1]}` : "";
}
/** "just now", "12 min ago", "3 hours ago", "2 days ago", then the date */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? "1 hour ago" : `${h} hours ago`;
  const d = Math.round(h / 24);
  if (d < 30) return d === 1 ? "1 day ago" : `${d} days ago`;
  return new Date(t).toISOString().slice(0, 10);
}

/* ---------- glyphs ---------- */
export const IC = {
  grip: '<svg viewBox="0 0 8 14" aria-hidden="true"><g fill="currentColor"><rect x="0" y="0" width="2" height="2"/><rect x="5" y="0" width="2" height="2"/><rect x="0" y="6" width="2" height="2"/><rect x="5" y="6" width="2" height="2"/><rect x="0" y="12" width="2" height="2"/><rect x="5" y="12" width="2" height="2"/></g></svg>',
  star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 .5C8.5 5.6 10.4 7.5 15.5 8 10.4 8.5 8.5 10.4 8 15.5 7.5 10.4 5.6 8.5.5 8 5.6 7.5 7.5 5.6 8 .5Z"/></svg>',
  search: '<svg viewBox="0 0 12 12" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="5" cy="5" r="3.8"/><path d="M8 8l3.4 3.4"/></g></svg>',
  plus: '<svg viewBox="0 0 11 11" aria-hidden="true"><path stroke="currentColor" stroke-width="1.3" d="M5.5 1v9M1 5.5h9"/></svg>',
  frame: '<svg viewBox="0 0 46 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><rect x="1.5" y="1.5" width="43" height="29" rx="1"/><path d="M1.5 8.5h43" /></g><g fill="currentColor"><rect x="5" y="4" width="2" height="2"/><rect x="9" y="4" width="2" height="2"/><rect x="13" y="4" width="2" height="2"/><rect x="7" y="14" width="16" height="2"/><rect x="7" y="19" width="26" height="2"/><rect x="7" y="24" width="12" height="2"/></g></svg>',
  page: '<svg viewBox="0 0 46 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><path d="M13.5 1.5h14l6 6v23h-20z"/><path d="M27.5 1.5v6h6"/></g><g fill="currentColor"><rect x="17" y="13" width="12" height="2"/><rect x="17" y="18" width="12" height="2"/><rect x="17" y="23" width="7" height="2"/></g></svg>',
  image: '<svg viewBox="0 0 46 32" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1"><rect x="6.5" y="3.5" width="33" height="25" rx="1"/><path d="M6.5 23.5l9-8 7 6 5-4 12 9"/></g><g fill="currentColor"><rect x="28" y="8" width="3" height="3"/></g></svg>',
};

/** Barcode rects for the build label, deterministic from the LOT. */
export function barcode(lot: string): string {
  const r = rng(hash(lot));
  let x = 0;
  let out = "";
  while (x < 175) {
    const w = r() < 0.35 ? 2 : 1;
    out += `<rect x="${x}" width="${w}" height="22"/>`;
    x += w + (r() < 0.4 ? 2 : 1);
  }
  return out + '<rect class="ad-scan" x="0" width="2" height="22"/>';
}

/* dot-matrix numerals, 5x7 */
const LED: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};
export function led(str: string | number): string {
  const s = String(str);
  const step = 6;
  const w = s.length * 5 * step + (s.length - 1) * step;
  const h = 7 * step;
  let out = "";
  for (let c = 0; c < s.length; c++) {
    const g = LED[s[c]] || LED["0"];
    for (let y = 0; y < 7; y++)
      for (let x = 0; x < 5; x++) {
        out += `<circle class="${g[y][x] === "1" ? "on" : "off"}" cx="${c * 6 * step + x * step + step / 2}" cy="${y * step + step / 2}" r="2.2"/>`;
      }
  }
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${out}</svg>`;
}
export function spark(vals: number[]): string {
  const max = Math.max(...vals, 1);
  let out = "";
  vals.forEach((v, i) => {
    const n = Math.round((v / max) * 5);
    for (let y = 0; y < 5; y++) out += `<circle class="${4 - y < n ? "on" : "off"}" cx="${i * 5 + 2}" cy="${y * 4 + 2}" r="1.3"/>`;
  });
  return `<svg class="ad-spark" width="${vals.length * 5}" height="20" viewBox="0 0 ${vals.length * 5} 20" aria-hidden="true">${out}</svg>`;
}

/** The drag handle used by every sortable list. */
export function handle(label: string): string {
  return `<button class="ad-handle ad-k" type="button" aria-pressed="false" aria-label="reorder ${esc(label)}" title="drag, or space then arrow keys">${IC.grip}</button>`;
}

/* ---------- typed DOM access ---------- */
export function closest<T extends Element = HTMLElement>(t: EventTarget | null, sel: string): T | null {
  return t instanceof Element ? (t.closest(sel) as T | null) : null;
}
export function attr(el: Element | null, name: string): string {
  return (el && el.getAttribute(name)) || "";
}
export function isInput(t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement {
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;
}
