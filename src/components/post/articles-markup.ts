/*
 * Articles index markup (mockup: the AR module), shared by the server page (initial state from the
 * URL) and the client module (instant filtering), so both produce the same DOM.
 */
import { miniHTML, stripHTML, type AocYear } from "./aoc-markup";

export type ArPost = {
  slug: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  /** category id or "" */
  cat: string;
  mins: number;
  views: number;
  /** series id (e.g. "aoc-2026") or "" */
  series: string;
  /** day within the series */
  day: number;
};

export type ArticlesData = {
  posts: ArPost[];
  /** categories that have posts, in the admin's order: [id, name] */
  cats: [string, string][];
  /** every category name by id (for rows) */
  names: Record<string, string>;
  /** configured Advent of Code years */
  aoc: AocYear[];
  /** the category AoC posts are filed under */
  aocCat: string | null;
  /** view counts available (Umami on) */
  views: boolean;
};

export type ArState = { filter: string; q: string; sort: "new" | "read"; page: number };

export const PER = 10;

const esc = (t: string) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const PLUS = '<svg class="ar-plus" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><path d="M1 5h8M5 1v8"/></svg>';
const yearOfSeries = (s: string) => { const m = /^aoc-(\d{4})$/.exec(s); return m ? Number(m[1]) : null; };

/** A valid state from loose input (URL parameters or the client). */
export function normalize(d: ArticlesData, raw: { q?: string | null; cat?: string | null; sort?: string | null; page?: string | number | null }): ArState {
  const filter = raw.cat && d.cats.some(c => c[0] === raw.cat) ? raw.cat : "all";
  const sort = raw.sort === "read" && d.views ? "read" : "new";
  const p = Number(raw.page);
  return { filter, q: (raw.q || "").slice(0, 100), sort, page: Number.isFinite(p) && p >= 1 ? Math.floor(p) - 1 : 0 };
}

/** The URL for a state (defaults left out). */
export function hrefFor(st: ArState): string {
  const u = new URLSearchParams();
  if (st.q) u.set("q", st.q);
  if (st.filter !== "all") u.set("cat", st.filter);
  if (st.sort !== "new") u.set("sort", st.sort);
  if (st.page > 0) u.set("page", String(st.page + 1));
  const s = u.toString();
  return "/articles" + (s ? "?" + s : "");
}

type Row =
  | { kind: "post"; p: ArPost; date: string; views: number }
  | { kind: "series"; id: string; year: number; date: string; title: string; cat: string; days: ArPost[]; views: number };

const matchQ = (st: ArState, p: ArPost) => !st.q || p.title.toLowerCase().indexOf(st.q.toLowerCase()) > -1;
export const filtered = (d: ArticlesData, st: ArState) => d.posts.filter(p => (st.filter === "all" || p.cat === st.filter) && matchQ(st, p));

export function rowsFor(d: ArticlesData, st: ArState, list = filtered(d, st)): Row[] {
  const rows: Row[] = [];
  const ser: Record<string, Row> = {};
  const collapse = st.filter === "all" && !st.q.trim();
  list.forEach(p => {
    const year = p.series ? yearOfSeries(p.series) : null;
    if (collapse && year != null) {
      if (!ser[p.series]) {
        const days = list.filter(x => x.series === p.series).sort((a, b) => a.day - b.day);
        ser[p.series] = { kind: "series", id: p.series, year, date: p.date, title: "Advent of Code " + year, cat: p.cat, days, views: days.reduce((s, x) => s + x.views, 0) };
        rows.push(ser[p.series]);
      }
    } else rows.push({ kind: "post", p, date: p.date, views: p.views });
  });
  if (st.sort === "read") rows.sort((a, b) => b.views - a.views);
  return rows;
}

export const pagesFor = (n: number) => Math.max(1, Math.ceil(n / PER));

function vbar(d: ArticlesData, v: number, max: number): string {
  if (!d.views) return "";
  const f = max ? Math.max(0.04, v / max) : 0;
  return '<span class="v"><i class="bar" aria-hidden="true"><b style="transform:scaleX(' + f.toFixed(3) + ')"></b></i><span class="vn">' + fmt(v) + '</span><span class="vh"> views</span></span>';
}
function postRow(d: ArticlesData, p: ArPost, max: number, cls?: string): string {
  const name = p.cat ? d.names[p.cat] : "";
  return '<li class="ar-r' + (cls ? " " + cls : "") + '" style="--tk:' + (d.views && max ? (p.views / max).toFixed(3) : 0) + '"><a class="ar-go" href="/articles/' + encodeURIComponent(p.slug) + '"><span class="d">' + p.date + '</span><span class="t">' + esc(p.title) +
    "</span>" + (name ? '<span class="c">' + esc(name) + "</span>" : "") + '<span class="m">' + p.mins + " min</span>" + vbar(d, p.views, max) + "</a></li>";
}
function seriesRow(d: ArticlesData, r: Extract<Row, { kind: "series" }>, max: number, open: boolean): string {
  const id = "ser-" + r.id;
  const y = d.aoc.find(a => a.year === r.year);
  const name = r.cat ? d.names[r.cat] : "";
  const days = r.days.map(p => postRow(d, p, max, "ar-day")).join("");
  return '<li class="ar-r ar-s' + (open ? " open" : "") + '" style="--tk:' + (d.views && max ? Math.min(1, r.views / max) : 0).toFixed(3) + '"><button class="ar-go" type="button" aria-expanded="' + open + '" aria-controls="' + id + '" data-series="' + esc(r.id) + '">' +
    '<span class="d">' + r.date + '</span><span class="t">' + esc(r.title) + PLUS + (y ? miniHTML(y) : "") + "</span>" + (name ? '<span class="c">' + esc(name) + "</span>" : "") + '<span class="m">' + r.days.length + (r.days.length === 1 ? " post" : " posts") + "</span>" + vbar(d, r.views, max) +
    '</button><ul class="ar-days" id="' + id + '"' + (open ? "" : " hidden") + ">" + days + "</ul></li>";
}

/** Pager buttons. They are submit buttons of the search form, so paging works without JavaScript. */
export function pagerHTML(st: ArState, n: number, pages: number): string {
  if (!n) return "";
  const p = st.page;
  const btn = (v: number | "prev" | "next", label: string, attrs: string, to: number) =>
    '<button type="submit" form="ar-form" name="page" value="' + (to + 1) + '" data-p="' + v + '"' + attrs + ">" + label + "</button>";
  let h = '<div class="body ar-pg">' + btn("prev", "&larr;", ' aria-label="Previous page"' + (p === 0 ? " disabled" : ""), Math.max(0, p - 1));
  const show: number[] = [];
  for (let i = 0; i < pages; i++) if (pages <= 7 || i === 0 || i === pages - 1 || Math.abs(i - p) <= 1) show.push(i);
  show.forEach((i, k) => {
    if (k && i - show[k - 1] > 1) h += '<span class="ar-gap" aria-hidden="true">&middot;&middot;</span>';
    h += btn(i, ("0" + (i + 1)).slice(-2), (i === p ? ' aria-current="page"' : "") + ' aria-label="Page ' + (i + 1) + '"', i);
  });
  h += btn("next", "&rarr;", ' aria-label="Next page"' + (p >= pages - 1 ? " disabled" : ""), Math.min(pages - 1, p + 1));
  h += '<span class="ar-range">' + (p * PER + 1) + "&ndash;" + Math.min(n, (p + 1) * PER) + " of " + n + "</span></div>";
  return h;
}

/** Filter buttons; counts follow the search. Submit buttons too (cat=…), for use without JavaScript. */
export function filtersHTML(d: ArticlesData, st: ArState): string {
  const base = d.posts.filter(p => matchQ(st, p));
  const all: [string, string][] = [["all", "all"], ...d.cats];
  return all.map(([id, name]) => {
    const c = base.filter(p => id === "all" || p.cat === id).length;
    return '<button type="submit" form="ar-form" name="cat" value="' + esc(id) + '" data-filter="' + esc(id) + '" aria-pressed="' + (st.filter === id) + '">' + esc(name) + '<span class="n">' + c + "</span></button>";
  }).join("");
}

export function captionHTML(d: ArticlesData, st: ArState): string {
  const n = filtered(d, st).length, total = d.posts.length;
  return n === total ? total + " posts" : n + " of " + total + " posts";
}

/** The list (year groups, or the no-match box) and the pager. */
export function listHTML(d: ArticlesData, st: ArState, openSeries: Record<string, boolean> = {}): { list: string; pager: string } {
  const list = filtered(d, st), rows = rowsFor(d, st, list), n = rows.length, pages = pagesFor(n);
  const page = Math.min(st.page, pages - 1);
  let max = 0;
  rows.forEach(r => { if (r.kind === "post") max = Math.max(max, r.views); else r.days.forEach(x => { max = Math.max(max, x.views); }); });
  let smax = 0;
  rows.forEach(r => { smax = Math.max(smax, r.views); });
  if (!n) {
    const catName = st.filter !== "all" ? d.names[st.filter] || st.filter : "";
    return {
      list: '<div class="ar-none grid"><div class="body"><div class="ar-box"><p class="mono">nothing matches' + (st.q ? " <q>" + esc(st.q) + "</q>" : "") +
        '</p><p class="mono muted">' + (catName ? "in " + esc(catName) + ". " : "") + '<button type="button" class="ul" data-clear>clear search' + (st.filter !== "all" ? " and filter" : "") + "</button></p></div></div></div>",
      pager: "",
    };
  }
  const slice = rows.slice(page * PER, (page + 1) * PER);
  const groups: { key: string; rows: Row[] }[] = [];
  if (st.sort === "new") {
    slice.forEach(r => {
      const y = r.date.slice(0, 4), g = groups[groups.length - 1];
      if (!g || g.key !== y) groups.push({ key: y, rows: [r] });
      else g.rows.push(r);
    });
  } else groups.push({ key: "most read", rows: slice });
  const yearCount: Record<string, number> = {};
  list.forEach(p => { const y = p.date.slice(0, 4); yearCount[y] = (yearCount[y] || 0) + 1; });
  const html = groups.map((g, gi) => {
    const sub = st.sort === "new" ? yearCount[g.key] + (yearCount[g.key] === 1 ? " post" : " posts") : "by views";
    const prev = rows[page * PER - 1];
    const cont = st.sort === "new" && gi === 0 && page > 0 && !!prev && prev.date.slice(0, 4) === g.key;
    const y = d.aoc.find(a => String(a.year) === g.key);
    const strip = st.filter === d.aocCat && st.sort === "new" && !st.q && !cont && y ? '<div class="ar-strip" data-year="' + g.key + '">' + stripHTML(y) + "</div>" : "";
    return '<section class="ar-g grid" aria-label="' + esc(g.key) + '"><h2 class="label ar-y">' + esc(g.key) + (cont ? '<span class="sub">continued</span>' : '<span class="sub">' + sub + "</span>") +
      '</h2><div class="body">' + strip + '<ul class="ar-rows">' + g.rows.map(r => (r.kind === "series" ? seriesRow(d, r, max, !!openSeries[r.id]) : postRow(d, r.p, smax))).join("") + "</ul></div></section>";
  }).join("");
  return { list: html, pager: pagerHTML({ ...st, page }, n, pages) };
}

/* ---------- dot-matrix readout (mockup makeReadout): 2 digits, 5x7 dots each ---------- */
export const READOUT_FONT: Record<string, string[]> = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
};
export const READOUT_COLS = 11;
export const readoutStr = (n: number) => String(Math.min(99, Math.max(0, n))).padStart(2, "0");
export function readoutLit(str: string, c: number, r: number): boolean {
  if (c === 5) return false;
  const digit = str.charAt(c < 5 ? 0 : 1), col = c < 5 ? c : c - 6;
  return READOUT_FONT[digit][r].charAt(col) === "1";
}
/** The readout's circles for a number, column by column (the client repaints them in place). */
export function readoutSVG(n: number): string {
  const str = readoutStr(n);
  let h = "";
  for (let c = 0; c < READOUT_COLS; c++) {
    if (c === 5) continue;
    for (let r = 0; r < 7; r++) h += '<circle cx="' + (2 + c * 4) + '" cy="' + (2 + r * 4) + '" r="1.35" data-c="' + c + '" data-r="' + r + '"' + (readoutLit(str, c, r) ? ' class="on"' : "") + "></circle>";
  }
  return h;
}
