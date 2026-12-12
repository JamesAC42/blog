import { guard, ok } from "@/admin/server/http";
import type { IntegrationsResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { allIntegrationStatus } from "@/lib/integrations/status";

/* GET -> IntegrationsResponse: github, umami and anilist, each set up or not, last fetch, summary. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("integrations GET", async () => ok<IntegrationsResponse>({ integrations: await allIntegrationStatus() }));
}
