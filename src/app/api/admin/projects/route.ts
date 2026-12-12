import { z } from "zod";
import { body, fail, guard, ok } from "@/admin/server/http";
import type { ProjectsResponse } from "@/lib/admin/api-types";
import { requireAdmin } from "@/lib/auth-server";
import { kvGet, KV } from "@/lib/content/kv";
import { ProjectsDocSchema } from "@/lib/content/schema";
import { getProjectsDoc, saveProjectsDoc } from "@/lib/content/site";

/* GET -> { projects, updatedAt }   PUT { projects } replaces the document (array order is display order). */

const PutSchema = z.object({ projects: ProjectsDocSchema }).strict();

export async function GET(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("projects GET", async () => {
    const [projects, row] = await Promise.all([getProjectsDoc(), kvGet(KV.projects)]);
    return ok<ProjectsResponse>({ projects, updatedAt: row?.updatedAt.toISOString() ?? null });
  });
}

export async function PUT(request: Request) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  return guard("projects PUT", async () => {
    const b = await body(request, PutSchema);
    if ("res" in b) return b.res;
    const ids = [...b.data.projects.now, ...b.data.projects.before].map((p) => p.id);
    if (new Set(ids).size !== ids.length) return fail("two projects share an id", 400);
    const projects = await saveProjectsDoc(b.data.projects);
    const row = await kvGet(KV.projects);
    return ok<ProjectsResponse>({ projects, updatedAt: row?.updatedAt.toISOString() ?? null });
  });
}
