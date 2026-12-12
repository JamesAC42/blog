import "server-only";
import { getSettings } from "@/lib/content/site";
import { cached, invalidate, type Cached } from "./cache";
import { fetchJson } from "./http";
import { nextCursor, parseContributions, toActivity, type ActivityData, type ActivityRaw, type GqlContributions } from "./github-data";

/*
 * GitHub: contributions of the last 12 months for the activity heatmap.
 * Needs GITHUB_TOKEN in the environment and a username in settings.
 */

export const GITHUB_CACHE = "github";
const TTL = 3 * 3600;
const API = "https://api.github.com/graphql";
const MAX_PAGES = 5;

const QUERY = `query($login: String!, $after: String, $first: Boolean!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar @include(if: $first) { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories: 100) {
        repository { nameWithOwner name isPrivate }
        contributions(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { occurredAt commitCount } }
      }
    }
  }
}`;

export function githubMissing(): string[] {
  return process.env.GITHUB_TOKEN ? [] : ["GITHUB_TOKEN"];
}

async function fetchContributions(login: string): Promise<ActivityRaw | null> {
  const token = process.env.GITHUB_TOKEN;
  if (!token || !login) return null;
  const pages: GqlContributions[] = [];
  let after: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page: GqlContributions = await fetchJson<GqlContributions>(API, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: { query: QUERY, variables: { login, after, first: i === 0 } },
    });
    if (page.errors?.length) throw new Error(`github: ${page.errors[0].message}`);
    if (!page.data?.user) throw new Error("github: no such user");
    pages.push(page);
    after = nextCursor(page);
    if (!after) break;
  }
  return parseContributions(login, pages);
}

/** The cached contributions (raw, private names included: server only). */
export async function getContributions(ttl = TTL): Promise<Cached<ActivityRaw> | null> {
  const s = await getSettings();
  const login = s.github.username.trim();
  // with no token or user the fetcher answers null, and cached() hands back a stored copy only if one exists
  const same = (h: Cached<ActivityRaw> | null) => !h || h.data.user.toLowerCase() === login.toLowerCase();
  let hit = await cached<ActivityRaw>(GITHUB_CACHE, ttl, () => fetchContributions(login));
  // the username changed in settings: the stored copy belongs to someone else
  if (!same(hit)) hit = await cached<ActivityRaw>(GITHUB_CACHE, 0, () => fetchContributions(login));
  return same(hit) ? hit : null;
}

/** The activity section's data, or null when it is off, not set up, or empty. */
export async function getActivity(): Promise<ActivityData | null> {
  const s = await getSettings();
  if (!s.github.on) return null;
  const hit = await getContributions();
  if (!hit) return null;
  const data = toActivity(hit.data, s.github.privateNames);
  return data.total > 0 ? data : null;
}

/** Forget the cached copy and ask GitHub again (a failed fetch keeps the last good copy). */
export async function refreshGithub(): Promise<Cached<ActivityRaw> | null> {
  invalidate(GITHUB_CACHE);
  return getContributions(0);
}
