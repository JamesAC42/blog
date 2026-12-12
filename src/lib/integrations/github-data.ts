/*
 * GitHub contributions -> the activity heatmap's data. Pure functions (no
 * network, no database) so they can be unit-tested.
 */

/* ---------- what the GraphQL API answers ---------- */

export type GqlCalendar = {
  totalContributions: number;
  weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
};
export type GqlRepoContributions = {
  repository: { nameWithOwner: string; name: string; isPrivate: boolean };
  contributions: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: { occurredAt: string; commitCount: number }[];
  };
};
export type GqlContributions = {
  data?: {
    user: {
      contributionsCollection: {
        contributionCalendar?: GqlCalendar;
        commitContributionsByRepository: GqlRepoContributions[];
      };
    } | null;
  };
  errors?: { message: string }[];
};

/* ---------- what the cache keeps ---------- */

/** One repository's commits per day (ISO date -> commits). Private names stay on the server. */
export type ActivityRepo = { name: string; private: boolean; days: Record<string, number> };
export type ActivityRaw = {
  /** the GitHub login these contributions belong to */
  user: string;
  /** first day of `counts`, always a Sunday (the heatmap's columns are weeks) */
  start: string;
  /** contributions per day from `start` to the last day of the calendar */
  counts: number[];
  repos: ActivityRepo[];
};

/* ---------- what the page gets ---------- */

export type ActivityData = {
  /** first day of `counts` (YYYY-MM-DD, a Sunday) */
  start: string;
  /** contributions per day, from `start` to today */
  counts: number[];
  /** per day: index into `repos` of the repository with the most commits that day, or -1 */
  lead: number[];
  /** repository names that lead at least one day; private ones are folded into "private" unless the owner prints their names */
  repos: string[];
  /** contributions in the last 12 months (the sum of `counts`) */
  total: number;
  /** days with at least one contribution */
  active: number;
  /** longest run of consecutive active days */
  streak: number;
};

const DAY = 864e5;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * GitHub reports a contribution day as midnight in the user's time zone,
 * written in UTC. Twelve hours later is always on that local date.
 */
export function contributionDate(occurredAt: string): string | null {
  const t = Date.parse(occurredAt);
  return Number.isFinite(t) ? isoDay(t + 12 * 3600e3) : null;
}

/** Calendar + every page of per-repository commits -> the cached form. Null when the answer has no calendar. */
export function parseContributions(user: string, pages: GqlContributions[]): ActivityRaw | null {
  const first = pages[0]?.data?.user?.contributionsCollection;
  const cal = first?.contributionCalendar;
  if (!cal) return null;
  const days = cal.weeks.flatMap((w) => w.contributionDays).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date));
  if (!days.length) return null;
  days.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const firstMs = Date.parse(days[0].date + "T00:00:00Z");
  const startMs = firstMs - new Date(firstMs).getUTCDay() * DAY;
  const lastMs = Date.parse(days[days.length - 1].date + "T00:00:00Z");
  const counts = new Array<number>(Math.round((lastMs - startMs) / DAY) + 1).fill(0);
  for (const d of days) {
    const i = Math.round((Date.parse(d.date + "T00:00:00Z") - startMs) / DAY);
    if (i >= 0 && i < counts.length) counts[i] = Math.max(0, d.contributionCount | 0);
  }

  const repos = new Map<string, ActivityRepo>();
  for (const page of pages) {
    for (const r of page.data?.user?.contributionsCollection.commitContributionsByRepository ?? []) {
      const key = r.repository.nameWithOwner;
      let repo = repos.get(key);
      if (!repo) {
        repo = { name: r.repository.name, private: r.repository.isPrivate, days: {} };
        repos.set(key, repo);
      }
      for (const n of r.contributions.nodes) {
        const date = contributionDate(n.occurredAt);
        if (date && n.commitCount > 0) repo.days[date] = (repo.days[date] ?? 0) + n.commitCount;
      }
    }
  }
  return { user, start: isoDay(startMs), counts, repos: [...repos.values()].filter((r) => Object.keys(r.days).length) };
}

/** The cursor for the next page of per-repository commits, or null when every repository is complete. */
export function nextCursor(page: GqlContributions): string | null {
  for (const r of page.data?.user?.contributionsCollection.commitContributionsByRepository ?? []) {
    if (r.contributions.pageInfo.hasNextPage && r.contributions.pageInfo.endCursor) return r.contributions.pageInfo.endCursor;
  }
  return null;
}

/** Cached form -> what the page gets. `privateNames` false folds private repositories into one "private" entry. */
export function toActivity(raw: ActivityRaw, privateNames: boolean): ActivityData {
  const startMs = Date.parse(raw.start + "T00:00:00Z");
  const n = raw.counts.length;

  // fold private repositories before anything is counted, so their names never leave this function
  const folded = new Map<string, number[]>();
  for (const r of raw.repos) {
    const name = r.private && !privateNames ? "private" : r.name;
    let arr = folded.get(name);
    if (!arr) folded.set(name, (arr = new Array<number>(n).fill(0)));
    for (const [date, c] of Object.entries(r.days)) {
      const i = Math.round((Date.parse(date + "T00:00:00Z") - startMs) / DAY);
      if (i >= 0 && i < n) arr[i] += c;
    }
  }
  const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);
  const ranked = [...folded.entries()].map(([name, days]) => ({ name, days, total: sum(days) })).sort((a, b) => b.total - a.total || (a.name < b.name ? -1 : 1));

  const leadName: (string | null)[] = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (!raw.counts[i]) continue;
    let best = 0;
    for (const r of ranked) if (r.days[i] > best) { best = r.days[i]; leadName[i] = r.name; }
  }
  const repos = ranked.map((r) => r.name).filter((name) => leadName.includes(name));
  const index = new Map(repos.map((name, i) => [name, i]));
  const lead = leadName.map((name) => (name === null ? -1 : (index.get(name) ?? -1)));

  let total = 0, active = 0, streak = 0, run = 0;
  for (const c of raw.counts) {
    total += c;
    if (c > 0) { active++; run++; if (run > streak) streak = run; } else run = 0;
  }
  return { start: raw.start, counts: raw.counts.slice(), lead, repos, total, active, streak };
}
