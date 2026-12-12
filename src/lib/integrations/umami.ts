import "server-only";
import { getSettings } from "@/lib/content/site";
import { cached, invalidate, type Cached } from "./cache";
import { fetchJson, HttpError } from "./http";
import {
  countriesOf,
  hoursOf,
  languagesOf,
  num,
  onlineOf,
  pagesOf,
  pairOf,
  referrersOf,
  viewsBySlug,
  type TelemetryData,
  type TelemetryStats,
  type UmamiMetric,
  type UmamiSeries,
  type UmamiStats,
} from "./umami-data";

/*
 * Umami: visit statistics for the telemetry section and view counts beside
 * posts. Same environment variables as the previous site: UMAMI_TOKEN,
 * UMAMI_WEBSITE_ID and, optionally, UMAMI_API_URL.
 */

export const UMAMI_CACHE = "umami";
export const UMAMI_ONLINE_CACHE = "umami-online";
export const UMAMI_VIEWS_CACHE = "umami-views";
const TTL_STATS = 300;
const TTL_ONLINE = 60;
const TTL_VIEWS = 600;
/** the site's statistics start here; "all time" means since then */
const ALL_TIME = Date.parse("2024-01-01T00:00:00Z");
const DAY = 864e5;

export function umamiMissing(): string[] {
  return ["UMAMI_TOKEN", "UMAMI_WEBSITE_ID"].filter((k) => !process.env[k]);
}

function bases(): string[] {
  const own = (process.env.UMAMI_API_URL || "https://umami.is/api").replace(/\/$/, "");
  return [...new Set([own, "https://api.umami.is/v1"])];
}

/** GET a website endpoint, trying the configured API address first and Umami Cloud's second. */
async function api<T>(path: string, params: Record<string, string | number>): Promise<T> {
  const token = process.env.UMAMI_TOKEN as string;
  const site = encodeURIComponent(process.env.UMAMI_WEBSITE_ID as string);
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  let last: unknown = null;
  for (const base of bases()) {
    try {
      // self-hosted Umami takes a bearer token, Umami Cloud an API key header
      return await fetchJson<T>(`${base}/websites/${site}${path}${qs ? `?${qs}` : ""}`, {
        headers: { Authorization: `Bearer ${token}`, "x-umami-api-key": token },
      });
    } catch (err) {
      last = err;
    }
  }
  throw last instanceof Error ? last : new Error("umami: no API address answered");
}

/** Page metrics: newer Umami calls the dimension "path", older "url". */
async function pageMetric(startAt: number, endAt: number, limit: number): Promise<UmamiMetric[]> {
  try {
    return await api<UmamiMetric[]>("/metrics", { startAt, endAt, type: "url", limit });
  } catch (err) {
    if (err instanceof HttpError && err.status >= 500) throw err;
    return api<UmamiMetric[]>("/metrics", { startAt, endAt, type: "path", limit });
  }
}

const configured = () => umamiMissing().length === 0;

async function fetchStats(): Promise<TelemetryStats | null> {
  if (!configured()) return null;
  const endAt = Date.now();
  const month = endAt - 30 * DAY;
  const range = (startAt: number) => ({ startAt, endAt });
  const metric = (type: string, limit: number) => api<UmamiMetric[]>("/metrics", { ...range(month), type, limit });
  const [all, m30, w7, d1, series, countries, languages, referrers, pages] = await Promise.all([
    api<UmamiStats>("/stats", range(ALL_TIME)),
    api<UmamiStats>("/stats", range(month)),
    api<UmamiStats>("/stats", range(endAt - 7 * DAY)),
    api<UmamiStats>("/stats", range(endAt - DAY)),
    api<UmamiSeries>("/pageviews", { ...range(month), unit: "hour", timezone: "UTC" }).catch((): UmamiSeries => ({})),
    metric("country", 50).catch((): UmamiMetric[] => []),
    metric("language", 20).catch((): UmamiMetric[] => []),
    metric("referrer", 20).catch((): UmamiMetric[] => []),
    pageMetric(month, endAt, 20).catch((): UmamiMetric[] => []),
  ]);
  const allPair = pairOf(all);
  return {
    day: pairOf(d1),
    week: pairOf(w7),
    month: pairOf(m30),
    all: allPair,
    avgVisit: allPair.visits ? Math.round(num(all.totaltime) / allPair.visits) : 0,
    hours: hoursOf(series),
    countries: countriesOf(countries),
    languages: languagesOf(languages),
    referrers: referrersOf(referrers, null),
    pages: pagesOf(pages),
  };
}

async function fetchOnline(): Promise<number | null> {
  if (!configured()) return null;
  return onlineOf(await api<unknown>("/active", {}));
}

async function fetchViews(): Promise<Record<string, number> | null> {
  if (!configured()) return null;
  return viewsBySlug(await pageMetric(ALL_TIME, Date.now(), 5000));
}

export async function getUmamiStats(ttl = TTL_STATS): Promise<Cached<TelemetryStats> | null> {
  return cached<TelemetryStats>(UMAMI_CACHE, ttl, fetchStats);
}

/** The telemetry section's data, or null when it is off, not set up, or has nothing to show. */
export async function getTelemetry(): Promise<TelemetryData | null> {
  const s = await getSettings();
  if (!s.umami.on) return null;
  const [stats, online] = await Promise.all([getUmamiStats(), cached<number>(UMAMI_ONLINE_CACHE, TTL_ONLINE, fetchOnline)]);
  if (!stats) return null;
  const d = stats.data;
  if (!d.all.visits && !d.all.pageviews) return null;
  return { ...d, online: online?.data ?? 0 };
}

/** All-time views per post slug, or null when Umami is not set up or view counts are switched off. */
export async function getPostViews(): Promise<Record<string, number> | null> {
  const s = await getSettings();
  if (!s.umami.views) return null;
  const hit = await cached<Record<string, number>>(UMAMI_VIEWS_CACHE, TTL_VIEWS, fetchViews);
  return hit?.data ?? null;
}

export async function refreshUmami(): Promise<Cached<TelemetryStats> | null> {
  for (const name of [UMAMI_CACHE, UMAMI_ONLINE_CACHE, UMAMI_VIEWS_CACHE]) invalidate(name);
  await Promise.all([cached<number>(UMAMI_ONLINE_CACHE, 0, fetchOnline), cached<Record<string, number>>(UMAMI_VIEWS_CACHE, 0, fetchViews)]);
  return getUmamiStats(0);
}
