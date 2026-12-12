import type { Overview } from "@/admin/pages/overview";
import { guard, ok } from "@/admin/server/http";
import type { IntegrationName, IntegrationStatus } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { kvGet, KV } from "@/lib/content/kv";
import { getProjectsDoc, getSettings } from "@/lib/content/site";
import { ANILIST_CACHE } from "@/lib/integrations/anilist";
import { GITHUB_CACHE, githubMissing } from "@/lib/integrations/github";
import { UMAMI_CACHE, getTelemetry, getUmamiStats, umamiMissing } from "@/lib/integrations/umami";
import { prisma } from "@/lib/prisma";

/*
 * GET -> OverviewResponse (+ umami: last-30-day numbers when Umami is set up).
 * The integration list here is a plain fallback; the setup page reads the
 * full status from /api/admin/integrations.
 */

async function fetchedAt(name: string): Promise<string | null> {
  const row = await kvGet<{ fetchedAt?: string }>(KV.cache(name)).catch(() => null);
  return typeof row?.value?.fetchedAt === "string" ? row.value.fetchedAt : null;
}

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("overview GET", async () => {
    const now = new Date();
    const [published, scheduled, drafts, media, projects, settings] = await Promise.all([
      prisma.blogPost.count({ where: { status: "PUBLISHED", publishedAt: { lte: now } } }),
      prisma.blogPost.count({ where: { status: "PUBLISHED", publishedAt: { gt: now } } }),
      prisma.blogPost.count({ where: { status: "DRAFT" } }),
      prisma.mediaAsset.count(),
      getProjectsDoc(),
      getSettings(),
    ]);
    const status = async (name: IntegrationName, missing: string[], hasUser: boolean, cache: string): Promise<IntegrationStatus> => ({
      name,
      configured: missing.length === 0 && hasUser,
      missing,
      fetchedAt: await fetchedAt(cache),
      stale: false,
      summary: "",
    });
    const integrations = await Promise.all([
      status("github", githubMissing(), !!settings.github.username.trim(), GITHUB_CACHE),
      status("umami", umamiMissing(), true, UMAMI_CACHE),
      status("anilist", [], !!settings.anilist.username.trim(), ANILIST_CACHE),
    ]);
    let umami: Overview["umami"] = null;
    if (!umamiMissing().length) {
      const [stats, tele] = await Promise.all([getUmamiStats().catch(() => null), getTelemetry().catch(() => null)]);
      if (stats) umami = { visits: stats.data.month.visits, pageviews: stats.data.month.pageviews, visitsAll: stats.data.all.visits, online: tele ? tele.online : null };
    }
    return ok<Overview>({
      posts: { published, drafts, scheduled },
      projects: { now: projects.now.length, before: projects.before.length },
      media,
      integrations,
      umami,
    });
  });
}
