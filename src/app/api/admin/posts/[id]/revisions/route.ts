import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth-server";
import { listRevisions } from "@/lib/content/posts-admin";
import type { RevisionListResponse } from "@/lib/admin/api-types";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(request: Request, ctx: Ctx) {
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const { id } = await ctx.params;
  const revisions = z.uuid().safeParse(id).success ? await listRevisions(id) : null;
  if (!revisions) return NextResponse.json({ error: "post not found" }, { status: 404 });
  return NextResponse.json({ revisions } satisfies RevisionListResponse);
}
