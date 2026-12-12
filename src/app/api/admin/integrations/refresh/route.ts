import { z } from "zod";
import { body, guard, ok } from "@/admin/server/http";
import type { IntegrationStatus } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { integrationStatus } from "@/lib/integrations/status";

/*
 * POST { name } -> IntegrationStatus: forget that service's cached copy and fetch
 * it again. A failed fetch keeps the last good copy (stale: true).
 */
const Refresh = z.object({ name: z.enum(["github", "umami", "anilist"]) });

export async function POST(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("integrations refresh", async () => {
    const parsed = await body(request, Refresh);
    if ("res" in parsed) return parsed.res;
    return ok<IntegrationStatus>(await integrationStatus(parsed.data.name, true));
  });
}
