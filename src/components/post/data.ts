import "server-only";
import { aocYearOf, type PostSummary } from "@/lib/content/schema";

/**
 * The category Advent of Code posts are filed under: the most common category among posts that
 * belong to an AoC series. Strips link to the index filtered to it; null when there is none.
 */
export function aocCategory(posts: PostSummary[]): string | null {
  const n = new Map<string, number>();
  for (const p of posts) {
    if (aocYearOf(p.series) == null || !p.category) continue;
    n.set(p.category, (n.get(p.category) || 0) + 1);
  }
  let best: string | null = null, max = 0;
  for (const [k, v] of n) if (v > max) { best = k; max = v; }
  return best;
}

/** Articles index URL for a set of filters (defaults are left out so URLs stay short). */
export function articlesHref(st: { q?: string; cat?: string; sort?: string; page?: number }): string {
  const u = new URLSearchParams();
  if (st.q) u.set("q", st.q);
  if (st.cat && st.cat !== "all") u.set("cat", st.cat);
  if (st.sort && st.sort !== "new") u.set("sort", st.sort);
  if (st.page && st.page > 0) u.set("page", String(st.page + 1));
  const s = u.toString();
  return "/articles" + (s ? "?" + s : "");
}
