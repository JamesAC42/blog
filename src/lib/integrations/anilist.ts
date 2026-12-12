import "server-only";
import { getSettings } from "@/lib/content/site";
import { cached, invalidate, type Cached } from "./cache";
import { fetchJson } from "./http";
import { normaliseAnilist, toWatching, type AnilistList, type GqlAnilist, type WatchingData } from "./anilist-data";

/*
 * AniList: the owner's public anime list for the "watching" shelf. Public
 * API, no token; the username comes from settings. The cache holds the whole
 * normalised list (adult entries already dropped); the owner's filters are
 * applied when reading, so a change in the admin shows at once.
 */

export const ANILIST_CACHE = "anilist";
const TTL = 3600;
const API = "https://graphql.anilist.co";

const QUERY = `query($n: String) {
  User(name: $n) { name favourites { anime(perPage: 25) { nodes { id } } } }
  MediaListCollection(userName: $n, type: ANIME) {
    lists {
      isCustomList
      entries {
        status score(format: POINT_10) progress updatedAt completedAt { year month day }
        media {
          id title { romaji english } siteUrl format episodes duration seasonYear startDate { year }
          genres isAdult coverImage { color } studios { nodes { name } }
        }
      }
    }
  }
}`;

async function fetchList(user: string): Promise<AnilistList | null> {
  if (!user) return null;
  const res = await fetchJson<GqlAnilist>(API, { method: "POST", body: { query: QUERY, variables: { n: user } } });
  if (res.errors?.length) throw new Error(`anilist: ${res.errors[0].message}`);
  return normaliseAnilist(res);
}

/** The cached list (every non-adult show, no filters). */
export async function getAnilistList(ttl = TTL): Promise<Cached<AnilistList> | null> {
  const s = await getSettings();
  const user = s.anilist.username.trim();
  const same = (h: Cached<AnilistList> | null) => !h || h.data.user.toLowerCase() === user.toLowerCase();
  let hit = await cached<AnilistList>(ANILIST_CACHE, ttl, () => fetchList(user));
  // the username changed in settings: the stored list belongs to someone else
  if (!same(hit)) hit = await cached<AnilistList>(ANILIST_CACHE, 0, () => fetchList(user));
  return same(hit) ? hit : null;
}

/** The watching section's data, or null when it is off or there is nothing to show. */
export async function getWatching(): Promise<WatchingData | null> {
  const s = await getSettings();
  if (!s.anilist.on) return null;
  const hit = await getAnilistList();
  if (!hit) return null;
  return toWatching(hit.data, { plan: s.anilist.plan, hidden: s.anilist.hidden, hideGenres: s.anilist.hideGenres });
}

export async function refreshAnilist(): Promise<Cached<AnilistList> | null> {
  invalidate(ANILIST_CACHE);
  return getAnilistList(0);
}
