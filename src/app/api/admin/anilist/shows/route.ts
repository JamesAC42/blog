import { guard, ok } from "@/admin/server/http";
import type { AnilistShowsResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { getAnilistList } from "@/lib/integrations/anilist";
import { adminShows } from "@/lib/integrations/anilist-data";

/* GET -> AnilistShowsResponse: every show on the list (adult entries never included), ignoring the owner's filters. */
export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("anilist shows GET", async () => {
    const hit = await getAnilistList();
    return ok<AnilistShowsResponse>({ user: hit?.data.user ?? "", shows: hit ? adminShows(hit.data) : [] });
  });
}
