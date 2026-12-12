/*
 * Umami answers -> view counts and the telemetry section's data. Pure
 * functions (no network, no database) so they can be unit-tested.
 */

/** Umami's summary numbers are plain numbers in newer versions and { value, prev } in older ones. */
export type UmamiValue = number | { value?: number | null } | null | undefined;
export type UmamiStats = { pageviews?: UmamiValue; visits?: UmamiValue; visitors?: UmamiValue; totaltime?: UmamiValue };
export type UmamiMetric = { x: string | null; y: number };
export type UmamiSeries = { pageviews?: { x: string | number; y: number }[]; sessions?: { x: string | number; y: number }[] };

export type Pair = { visits: number; pageviews: number };
export type TelemetryStats = {
  day: Pair;
  week: Pair;
  month: Pair;
  all: Pair;
  /** average visit length in seconds (all time) */
  avgVisit: number;
  /** visits by hour of day (UTC) over the last 30 days, 24 entries */
  hours: number[];
  /** last 30 days, most first: ISO country code (lowercase) */
  countries: { code: string; n: number }[];
  /** last 30 days, most first: language code (lowercase, primary subtag) */
  languages: { code: string; n: number }[];
  /** last 30 days, most first: referring site, short name */
  referrers: { name: string; n: number }[];
  /** last 30 days, most first: page path */
  pages: { path: string; n: number }[];
};
export type TelemetryData = TelemetryStats & {
  /** visitors on the site right now */
  online: number;
};

export function num(v: UmamiValue): number {
  if (v == null) return 0;
  const n = typeof v === "number" ? v : (v.value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export function pairOf(s: UmamiStats): Pair {
  return { visits: num(s.visits) || num(s.visitors), pageviews: num(s.pageviews) };
}

/** Umami's "active" answer: { visitors } in newer versions, { x } or [{ x }] in older ones. */
export function onlineOf(v: unknown): number {
  const o = Array.isArray(v) ? v[0] : v;
  if (typeof o === "number") return Math.max(0, Math.round(o));
  if (!o || typeof o !== "object") return 0;
  const r = o as Record<string, unknown>;
  for (const k of ["visitors", "active", "x", "value"]) if (typeof r[k] === "number") return Math.max(0, Math.round(r[k] as number));
  return 0;
}

/** Path part of a URL metric, without query, hash or trailing slash. */
export function cleanPath(x: string): string {
  let p = x.trim();
  try {
    if (/^https?:\/\//i.test(p)) p = new URL(p).pathname;
  } catch {
    /* keep as is */
  }
  p = p.replace(/[?#].*$/, "");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}

/** All-time pageviews per post slug, counting /articles/<slug> and the old /blog/<slug>. */
export function viewsBySlug(items: UmamiMetric[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const it of items) {
    if (!it?.x || !(it.y > 0)) continue;
    const m = /^\/(?:articles|blog)\/([^/]+)$/.exec(cleanPath(it.x));
    if (!m) continue;
    let slug = m[1];
    try {
      slug = decodeURIComponent(slug);
    } catch {
      /* keep the raw slug */
    }
    slug = slug.toLowerCase();
    out[slug] = (out[slug] ?? 0) + Math.round(it.y);
  }
  return out;
}

/** Visits per hour of day from an hourly series written in UTC ("2026-12-01 05:00:00", ISO, or a timestamp). */
export function hoursOf(series: UmamiSeries): number[] {
  const h = new Array<number>(24).fill(0);
  const pts = series.sessions?.length ? series.sessions : (series.pageviews ?? []);
  for (const p of pts) {
    let hour = -1;
    if (typeof p.x === "number") hour = new Date(p.x > 1e12 ? p.x : p.x * 1000).getUTCHours();
    else {
      const m = /[ T](\d{2}):/.exec(p.x);
      if (m) hour = +m[1];
      if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(p.x)) {
        const t = Date.parse(p.x);
        if (Number.isFinite(t)) hour = new Date(t).getUTCHours();
      }
    }
    if (hour >= 0 && hour < 24 && p.y > 0) h[hour] += Math.round(p.y);
  }
  return h;
}

function rank<T extends { n: number }>(m: Map<string, number>, make: (k: string, n: number) => T, limit: number): T[] {
  return [...m.entries()]
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, limit)
    .map(([k, n]) => make(k, n));
}
function sum(items: UmamiMetric[], key: (x: string) => string | null): Map<string, number> {
  const m = new Map<string, number>();
  for (const it of items) {
    if (!it?.x || !(it.y > 0)) continue;
    const k = key(it.x);
    if (k) m.set(k, (m.get(k) ?? 0) + Math.round(it.y));
  }
  return m;
}

/** "www.google.com" -> "google", "news.ycombinator.com" -> "ycombinator", "bbc.co.uk" -> "bbc". */
export function siteName(x: string): string | null {
  let host = x.trim().toLowerCase();
  try {
    if (/^[a-z]+:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    return null;
  }
  host = host.replace(/[/?#].*$/, "").replace(/:\d+$/, "").replace(/^www\./, "");
  if (!host) return null;
  const parts = host.split(".").filter(Boolean);
  if (parts.length < 2) return parts[0] ?? null;
  const sld = parts[parts.length - 2];
  const second = parts.length > 2 && parts[parts.length - 1].length === 2 && ["co", "com", "org", "net", "ac", "gov", "edu", "ne", "or"].includes(sld);
  return second ? parts[parts.length - 3] : sld;
}

export function countriesOf(items: UmamiMetric[], limit = 50): { code: string; n: number }[] {
  return rank(sum(items, (x) => (/^[a-z]{2}$/i.test(x) ? x.toLowerCase() : null)), (code, n) => ({ code, n }), limit);
}
export function languagesOf(items: UmamiMetric[], limit = 3): { code: string; n: number }[] {
  return rank(sum(items, (x) => (x.split(/[-_]/)[0] || "").toLowerCase() || null), (code, n) => ({ code, n }), limit);
}
export function referrersOf(items: UmamiMetric[], ownHost: string | null, limit = 3): { name: string; n: number }[] {
  const own = ownHost ? siteName(ownHost) : null;
  return rank(sum(items, (x) => { const s = siteName(x); return s && s !== own ? s : null; }), (name, n) => ({ name, n }), limit);
}
export function pagesOf(items: UmamiMetric[], limit = 3): { path: string; n: number }[] {
  return rank(sum(items, cleanPath), (path, n) => ({ path, n }), limit);
}
