import "server-only";
import { KV, kvGet, kvSet } from "@/lib/content/kv";

/*
 * Cache for data fetched from other services (GitHub, Umami, AniList).
 *
 * Two layers: memory for speed, and a copy in the database so a restart or a
 * failing upstream still has the last good answer to show. A fetch that fails
 * never replaces good data; the page gets the stale copy and its date.
 */

export type Cached<T> = {
  data: T;
  /** when the data was fetched from the service */
  fetchedAt: Date;
  /** true when the copy is older than its time to live (the refresh failed) */
  stale: boolean;
};

type Entry = { data: unknown; fetchedAt: number };
type Stored = { data: unknown; fetchedAt: string };

const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<Entry | null>>();
/** after a failed refresh, wait this long before asking the service again */
const RETRY_MS = 60_000;
const failedAt = new Map<string, number>();

async function load(name: string): Promise<Entry | null> {
  const hit = memory.get(name);
  if (hit) return hit;
  try {
    const row = await kvGet<Stored>(KV.cache(name));
    if (row?.value && typeof row.value.fetchedAt === "string") {
      const entry = { data: row.value.data, fetchedAt: Date.parse(row.value.fetchedAt) };
      memory.set(name, entry);
      return entry;
    }
  } catch {
    /* database unavailable: behave as if nothing is cached */
  }
  return null;
}

/**
 * Read `name` from the cache, refreshing it with `fetcher` when it is older than
 * `ttlSeconds`. Returns null only when there is no data at all (never fetched
 * and the fetch failed, or the fetcher returned null because it is not set up).
 */
export async function cached<T>(name: string, ttlSeconds: number, fetcher: () => Promise<T | null>): Promise<Cached<T> | null> {
  const now = Date.now();
  const have = await load(name);
  const fresh = have && now - have.fetchedAt < ttlSeconds * 1000;
  if (have && fresh) return { data: have.data as T, fetchedAt: new Date(have.fetchedAt), stale: false };

  const lastFail = failedAt.get(name) ?? 0;
  if (now - lastFail < RETRY_MS) {
    return have ? { data: have.data as T, fetchedAt: new Date(have.fetchedAt), stale: true } : null;
  }

  let job = inflight.get(name);
  if (!job) {
    job = (async () => {
      try {
        const data = await fetcher();
        if (data === null || data === undefined) return null;
        const entry = { data, fetchedAt: Date.now() };
        memory.set(name, entry);
        kvSet(KV.cache(name), { data, fetchedAt: new Date(entry.fetchedAt).toISOString() } satisfies Stored).catch(() => {});
        return entry;
      } catch (err) {
        failedAt.set(name, Date.now());
        console.warn(`[cache] refresh of "${name}" failed: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      } finally {
        inflight.delete(name);
      }
    })();
    inflight.set(name, job);
  }
  const next = await job;
  if (next) return { data: next.data as T, fetchedAt: new Date(next.fetchedAt), stale: false };
  return have ? { data: have.data as T, fetchedAt: new Date(have.fetchedAt), stale: true } : null;
}

/** Forget a cached value (after its settings change). */
export function invalidate(name: string): void {
  memory.delete(name);
  failedAt.delete(name);
}
