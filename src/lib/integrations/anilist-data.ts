/*
 * AniList list -> the "watching" shelf. Pure functions (no network, no
 * database) so they can be unit-tested. Ported from the mockup's data builder
 * (build_data.py) and the shelf module's own grouping and totals.
 *
 * Adult-rated entries are dropped in normaliseAnilist() and never reach the
 * cache, the page or the admin.
 */

/* ---------- what the GraphQL API answers ---------- */

type GqlDate = { year?: number | null; month?: number | null; day?: number | null } | null;
export type GqlMedia = {
  id: number;
  title: { romaji?: string | null; english?: string | null } | null;
  siteUrl: string;
  format?: string | null;
  episodes?: number | null;
  duration?: number | null;
  seasonYear?: number | null;
  startDate?: GqlDate;
  genres?: string[] | null;
  isAdult?: boolean | null;
  coverImage?: { color?: string | null } | null;
  studios?: { nodes?: { name?: string | null }[] | null } | null;
};
export type GqlEntry = {
  status: string;
  score?: number | null;
  progress?: number | null;
  updatedAt?: number | null;
  completedAt?: GqlDate;
  media: GqlMedia;
};
export type GqlAnilist = {
  data?: {
    User?: { name?: string | null; favourites?: { anime?: { nodes?: { id: number }[] | null } | null } | null } | null;
    MediaListCollection?: { lists?: { isCustomList?: boolean | null; entries?: GqlEntry[] | null }[] | null } | null;
  };
  errors?: { message: string }[];
};

/* ---------- what the cache keeps (every non-adult show, no filters) ---------- */

export type AnilistStatus = "done" | "prog" | "plan" | "paused" | "dropped";
export type AnilistShow = {
  id: number;
  /** title (English, else romaji) */
  t: string;
  /** release year */
  y: number | null;
  /** format, lowercase (tv, movie, ova, ona, special, tv_short, music) */
  f: string;
  /** episodes, when known */
  e: number | null;
  /** minutes per episode */
  d: number;
  /** episodes watched */
  p: number;
  s: AnilistStatus;
  /** score out of 10, 0 when unscored */
  sc: number;
  g: string[];
  /** cover colour, e.g. "#5daee4" */
  c: string | null;
  u: string;
  /** last change to the entry, YYYY-MM-DD */
  upd: string | null;
  /** completed on, YYYY-MM-DD */
  done: string | null;
  /** studio */
  st: string | null;
  /** position among the owner's favourites, from 1 */
  fav: number | null;
};
export type AnilistList = { user: string; url: string; shows: AnilistShow[] };

const STATUS: Record<string, AnilistStatus> = { COMPLETED: "done", CURRENT: "prog", REPEATING: "prog", PLANNING: "plan", PAUSED: "paused", DROPPED: "dropped" };
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
function dayOf(ts: number | null | undefined): string | null {
  return ts && ts > 86400 ? new Date(ts * 1000).toISOString().slice(0, 10) : null;
}
function fuzzy(d: GqlDate | undefined): string | null {
  return d && d.year ? `${pad(d.year, 4)}-${pad(d.month || 1)}-${pad(d.day || 1)}` : null;
}
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Only a plain hex colour is kept: the value ends up in a style on the page. */
const hexColour = (c: unknown): string | null => (typeof c === "string" && /^#[0-9a-f]{3,8}$/i.test(c) ? c : null);

/** API answer -> the cached list. Adult entries are left out here. Null when the answer has no list. */
export function normaliseAnilist(src: GqlAnilist): AnilistList | null {
  const D = src.data;
  const lists = D?.MediaListCollection?.lists;
  if (!D || !lists) return null;
  const favIds = (D.User?.favourites?.anime?.nodes ?? []).map((n) => n.id);
  const seen = new Set<number>();
  const shows: AnilistShow[] = [];
  for (const l of lists) {
    if (l.isCustomList) continue;
    for (const e of l.entries ?? []) {
      const m = e.media;
      if (!m || seen.has(m.id)) continue;
      seen.add(m.id);
      if (m.isAdult) continue;
      const studio = m.studios?.nodes?.[0]?.name ?? null;
      const fav = favIds.indexOf(m.id);
      shows.push({
        id: m.id,
        t: m.title?.english || m.title?.romaji || "untitled",
        y: m.startDate?.year || m.seasonYear || null,
        f: (m.format || "tv").toLowerCase(),
        e: m.episodes || null,
        d: m.duration || 0,
        p: e.progress || 0,
        s: STATUS[e.status] ?? "plan",
        sc: e.score || 0,
        g: (m.genres ?? []).filter((g) => typeof g === "string" && g),
        c: hexColour(m.coverImage?.color),
        u: `https://anilist.co/anime/${Number(m.id)}`,
        upd: dayOf(e.updatedAt),
        done: fuzzy(e.completedAt),
        st: studio || null,
        fav: fav >= 0 ? fav + 1 : null,
      });
    }
  }
  shows.sort((a, b) => (a.y || 0) - (b.y || 0) || cmp(a.t.toLowerCase(), b.t.toLowerCase()));
  const user = D.User?.name || "";
  return { user, url: `https://anilist.co/user/${encodeURIComponent(user)}/animelist`, shows };
}

/* ---------- what the page gets (owner's filters applied) ---------- */

export type ShelfKind = "done" | "prog" | "plan";
/** One dot on the shelf, in shelf order (its index is its id on the page). */
export type ShelfDot = {
  t: string;
  y: number;
  f: string;
  e: number | null;
  p: number;
  k: ShelfKind;
  /** in progress but paused on AniList */
  paused: boolean;
  sc: number;
  g: string[];
  c: string | null;
  u: string;
  /** year finished */
  done: string | null;
  st: string | null;
  fav: number | null;
};
export type WatchingData = {
  /** the owner's list on AniList */
  url: string;
  /** latest change on the list, YYYY-MM-DD */
  updated: string | null;
  /** planned shows are on the shelf */
  plan: boolean;
  counts: Record<ShelfKind, number>;
  /** the LED readout, e.g. "15.2" */
  days: string;
  episodes: number;
  /** mean score of scored shows, 0 when none */
  mean: number;
  scored: number;
  /** first and last release year on the shelf */
  y0: number;
  y1: number;
  dots: ShelfDot[];
  /** genre list (top 8), hidden genres left out */
  genres: { name: string; n: number }[];
  /** favourites in the owner's order, as indexes into dots */
  favs: number[];
  /** the eight latest updates, as indexes into dots, with their dates */
  updates: { i: number; upd: string }[];
};
export type AnilistFilters = { plan: boolean; hidden: number[]; hideGenres: string[] };

const ORDER: Record<ShelfKind, number> = { done: 0, prog: 1, plan: 2 };
function kindOf(s: AnilistStatus): ShelfKind | null {
  return s === "done" ? "done" : s === "prog" || s === "paused" ? "prog" : s === "plan" ? "plan" : null;
}
export function meanOf(a: number[]): number {
  if (!a.length) return 0;
  return Math.round((a.reduce((t, x) => t + x, 0) / a.length) * 10) / 10;
}

/** Cached list + the owner's filters -> the section's data. Null when nothing is left to show. */
export function toWatching(list: AnilistList, f: AnilistFilters): WatchingData | null {
  const hidden = new Set(f.hidden);
  const hideG = new Set(f.hideGenres.map((g) => String(g).toLowerCase()));
  type Item = { x: AnilistShow; k: ShelfKind; y: number };
  const items: Item[] = [];
  for (const x of list.shows) {
    const k = kindOf(x.s);
    if (!k || hidden.has(x.id) || !x.y) continue;
    if (k === "plan" && !f.plan) continue;
    items.push({ x, k, y: x.y });
  }
  if (!items.length) return null;

  const counts: Record<ShelfKind, number> = { done: 0, prog: 0, plan: 0 };
  let mins = 0, eps = 0;
  const sc: number[] = [];
  let updated: string | null = null;
  for (const { x, k } of items) {
    counts[k]++;
    eps += x.p || 0;
    mins += (x.p || 0) * (x.d || 0);
    if (x.sc) sc.push(x.sc);
    if (x.upd && (!updated || x.upd > updated)) updated = x.upd;
  }
  const days = mins / 1440;

  // the shelf: one column per release year, each stack sorted done -> in progress -> planned
  let y0 = Infinity, y1 = -Infinity;
  for (const o of items) { y0 = Math.min(y0, o.y); y1 = Math.max(y1, o.y); }
  const byYear: Item[][] = Array.from({ length: y1 - y0 + 1 }, () => []);
  for (const o of items) byYear[o.y - y0].push(o);
  const prog = (o: Item) => (o.x.e ? o.x.p / o.x.e : 0.5);
  for (const a of byYear) {
    a.sort((a, b) => {
      if (a.k !== b.k) return ORDER[a.k] - ORDER[b.k];
      if (a.k === "done") return (b.x.sc || 0) - (a.x.sc || 0) || (a.x.fav || 999) - (b.x.fav || 999);
      if (a.k === "prog") return prog(b) - prog(a);
      return 0;
    });
  }
  const ordered = byYear.flat();
  const dots: ShelfDot[] = ordered.map(({ x, k, y }) => ({
    t: x.t,
    y,
    f: x.f,
    e: x.e,
    p: x.p,
    k,
    paused: x.s === "paused",
    sc: x.sc,
    g: x.g.filter((g) => !hideG.has(g.toLowerCase())),
    c: x.c,
    u: x.u,
    done: x.done ? x.done.slice(0, 4) : null,
    st: x.st,
    fav: x.fav,
  }));

  const gc = new Map<string, number>();
  for (const d of dots) for (const g of d.g) gc.set(g, (gc.get(g) ?? 0) + 1);
  const genres = [...gc.entries()].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 8).map(([name, n]) => ({ name, n }));
  const favs = dots.map((d, i) => ({ d, i })).filter((o) => o.d.fav).sort((a, b) => (a.d.fav ?? 0) - (b.d.fav ?? 0)).map((o) => o.i);
  const updates = ordered
    .map((o, i) => ({ i, upd: o.x.upd }))
    .filter((o): o is { i: number; upd: string } => !!o.upd)
    .sort((a, b) => cmp(b.upd, a.upd))
    .slice(0, 8);

  return {
    url: list.url,
    updated,
    plan: f.plan,
    counts,
    days: days < 100 ? (Math.round(days * 10) / 10).toFixed(1) : String(Math.round(days)),
    episodes: eps,
    mean: meanOf(sc),
    scored: sc.length,
    y0,
    y1,
    dots,
    genres,
    favs,
    updates,
  };
}

/** Every show for the admin's "hide shows" list (adult entries are already gone). */
export function adminShows(list: AnilistList): { id: number; title: string; year: number | null; format: string; status: AnilistStatus; genres: string[] }[] {
  return list.shows.map((x) => ({ id: x.id, title: x.t, year: x.y, format: x.f, status: x.s, genres: x.g }));
}
