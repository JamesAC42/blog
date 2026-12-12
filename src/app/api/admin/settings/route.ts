import { z } from "zod";
import { body, fail, guard, ok } from "@/admin/server/http";
import type { SettingsResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { kvGet, KV } from "@/lib/content/kv";
import { SettingsSchema } from "@/lib/content/schema";
import { getSettings, saveSettings } from "@/lib/content/site";
import { ANILIST_CACHE } from "@/lib/integrations/anilist";
import { invalidate } from "@/lib/integrations/cache";
import { GITHUB_CACHE } from "@/lib/integrations/github";

/* GET -> { settings, updatedAt }   PUT { settings } replaces them. A changed username drops that service's cached data. */

const PutSchema = z.object({ settings: SettingsSchema }).strict();

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("settings GET", async () => {
    const [settings, row] = await Promise.all([getSettings(), kvGet(KV.settings)]);
    return ok<SettingsResponse>({ settings, updatedAt: row?.updatedAt.toISOString() ?? null });
  });
}

export async function PUT(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("settings PUT", async () => {
    const b = await body(request, PutSchema);
    if ("res" in b) return b.res;
    const before = await getSettings();
    const ids = b.data.settings.categories.map((c) => c.id);
    if (new Set(ids).size !== ids.length) return fail("two categories share an id", 400);
    const settings = await saveSettings(b.data.settings);
    if (before.github.username.trim().toLowerCase() !== settings.github.username.trim().toLowerCase()) invalidate(GITHUB_CACHE);
    if (before.anilist.username.trim().toLowerCase() !== settings.anilist.username.trim().toLowerCase()) invalidate(ANILIST_CACHE);
    const row = await kvGet(KV.settings);
    return ok<SettingsResponse>({ settings, updatedAt: row?.updatedAt.toISOString() ?? null });
  });
}
