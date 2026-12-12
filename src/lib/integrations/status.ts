import "server-only";
import type { IntegrationName, IntegrationStatus } from "@/lib/admin/api-types";
import { getSettings } from "@/lib/content/site";
import { getAnilistList, refreshAnilist } from "./anilist";
import type { Cached } from "./cache";
import { getContributions, githubMissing, refreshGithub } from "./github";
import { getUmamiStats, refreshUmami, umamiMissing } from "./umami";

/*
 * What the admin's setup page shows for each service: whether it is set up
 * (names of missing environment variables, never their values), when it was
 * last fetched, and a one-line summary.
 */

const fmt = (n: number) => n.toLocaleString("en-US");

function line<T>(name: IntegrationName, configured: boolean, missing: string[], hit: Cached<T> | null, summary: (d: T) => string): IntegrationStatus {
  return {
    name,
    configured,
    missing,
    fetchedAt: hit ? hit.fetchedAt.toISOString() : null,
    stale: hit ? hit.stale : false,
    summary: hit ? summary(hit.data) : "",
  };
}

async function quiet<T>(job: Promise<T>): Promise<T | null> {
  try {
    return await job;
  } catch {
    return null;
  }
}

export async function integrationStatus(name: IntegrationName, refresh = false): Promise<IntegrationStatus> {
  const s = await getSettings();
  if (name === "github") {
    const missing = githubMissing();
    const hit = await quiet(refresh ? refreshGithub() : getContributions());
    return line(name, !missing.length && !!s.github.username.trim(), missing, hit, (d) => {
      const total = d.counts.reduce((t, c) => t + c, 0);
      return `${fmt(total)} contributions in the last year`;
    });
  }
  if (name === "umami") {
    const missing = umamiMissing();
    const hit = await quiet(refresh ? refreshUmami() : getUmamiStats());
    return line(name, !missing.length, missing, hit, (d) => `${fmt(d.month.visits)} visits in 30 days, ${fmt(d.all.visits)} all time`);
  }
  const hit = await quiet(refresh ? refreshAnilist() : getAnilistList());
  return line(name, !!s.anilist.username.trim(), [], hit, (d) => `${fmt(d.shows.length)} shows on the list`);
}

export async function allIntegrationStatus(): Promise<IntegrationStatus[]> {
  return Promise.all((["github", "umami", "anilist"] as const).map((n) => integrationStatus(n)));
}
